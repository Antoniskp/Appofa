const { logFailure } = require('../utils/logFailure');
const { Op, fn, col } = require('sequelize');
const { Location, Suggestion, Poll, LocationSection, Article, LocationLink, VideoPin, LocationEvent } = require('../models');
const { filterActivityType } = require('../utils/municipalActivityTypes');
const filterOptions = require('../../config/mapFilters.json');
const { hasEnded } = require('../services/calendarSources/locationEvents');

const fields = ['id', 'name', 'name_local', 'slug', 'type', 'parent_id', 'lat', 'lng'];
const point = item => item?.lat != null && item?.lng != null && item.lat !== '' && item.lng !== ''
  && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng))
  && Math.abs(Number(item.lat)) <= 90 && Math.abs(Number(item.lng)) <= 180;
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const mapLayers = require('../../config/mapLayers.json');
const activityKinds = Object.keys(mapLayers).filter(kind => mapLayers[kind].mode !== 'districts');
const empty = () => Object.fromEntries(activityKinds.map(kind => [kind, 0]));
const watchUrl = pin => {
  try {
    const url = new URL(pin.canonicalUrl || pin.sourceUrl);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
};

// This feed is always public, including when the visitor is an administrator.
exports.list = async (req, res) => {
  const { locationId, search, marker, layer = 'issues', detail = 'false', page = '1' } = req.query;
  const layers = typeof layer === 'string' ? layer.split(',') : [];
  const { issueType, issueStatus, camera: cameraState, days, within } = req.query;
  const values = ['north', 'south', 'east', 'west'].map(key => req.query[key]);
  const hasBounds = values.some(value => value !== undefined);
  if ((locationId !== undefined && (typeof locationId !== 'string' || !/^\d+$/.test(locationId) || !Number.isSafeInteger(Number(locationId)) || Number(locationId) < 1))
    || (marker !== undefined && (typeof marker !== 'string' || !/^(issue|poll|camera|news|video|event|live)-\d{1,10}([:-]\d{1,10})?$/.test(marker)))
    || (search !== undefined && (typeof search !== 'string' || search.length > 100))
    || !layers.length || new Set(layers).size !== layers.length || layers.some(kind => !activityKinds.includes(kind))
    || Object.entries(filterOptions).some(([key, options]) => req.query[key] !== undefined && !options.includes(req.query[key]))
    || !['true', 'false'].includes(detail)
    || typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page))
    || (detail === 'true' && !hasBounds)
    || (hasBounds && (values.some(value => typeof value !== 'string' || !value.trim() || !Number.isFinite(Number(value)))
      || Math.abs(Number(values[0])) > 90 || Math.abs(Number(values[1])) > 90 || Number(values[0]) < Number(values[1])
      || Math.abs(Number(values[2])) > 180 || Math.abs(Number(values[3])) > 180))) {
    return res.status(400).json({ success: false, message: 'Invalid map query.' });
  }
  try {
    const all = await Location.findAll({ attributes: fields, raw: true });
    const country = all.find(location => location.type === 'country' && location.slug === 'greece')
      || await Location.findOne({ where: { type: 'country', code: 'GR' }, attributes: fields, raw: true });
    if (!country) return res.json({ success: true, location: null, areas: [], totals: empty(), items: [], pagination: { total: 0, page: 1, totalPages: 0 } });
    const children = new Map();
    all.forEach(location => children.set(location.parent_id, [...(children.get(location.parent_id) || []), location]));
    const descendants = root => {
      const ids = new Set([root]);
      const queue = [root];
      for (let i = 0; i < queue.length; i++) (children.get(queue[i]) || []).forEach(child => {
        if (!ids.has(child.id)) { ids.add(child.id); queue.push(child.id); }
      });
      return [...ids];
    };
    const countryIds = new Set(descendants(country.id));
    if (req.query.municipalities === 'true') {
      const byId = new Map(all.map(place => [place.id, place]));
      const locations = all.filter(place => countryIds.has(place.id) && place.type === 'municipality')
        .map(place => ({ ...place, parent: byId.get(place.parent_id) }));
      return res.json({ success: true, locations });
    }
    // Area suggestions stay country-wide. Detail searches also look for pins
    // inside the selected scope, before paging the matching content.
    let locations;
    const term = normalize(search?.trim());
    if (search !== undefined) {
      locations = term ? all.filter(location => countryIds.has(location.id)
        && (layer !== 'cameras' || location.type !== 'electoral_district')
        && normalize(`${location.name} ${location.name_local || ''}`).includes(term)).slice(0, 20) : [];
      if (detail !== 'true' || term.length < 2) return res.json({ success: true, locations, items: [] });
    }
    const rootId = locationId ? Number(locationId) : country.id;
    if (!countryIds.has(rootId)) return res.status(404).json({ success: false, message: 'Location not found.' });
    const ids = descendants(rootId);
    const mapFields = [...fields, 'bounding_box'];
    const boundaryFields = [...mapFields, 'boundary_geojson'];
    const root = term ? null : await Location.findByPk(rootId, { attributes: rootId === country.id ? mapFields : boundaryFields, raw: true });
    // SQLite raw JSON columns are strings; consumers need a bounds object.
    if (typeof root?.bounding_box === 'string') {
      try { root.bounding_box = JSON.parse(root.bounding_box); } catch { root.bounding_box = null; }
    }
    const now = new Date();
    const since = days && new Date(now.getTime() - Number(days) * 86400000);
    const until = within && new Date(now.getTime() + Number(within) * 86400000);
    const issueWhere = { visibility: 'public', locationId: { [Op.in]: ids }, status: issueStatus || { [Op.in]: ['open', 'under_review'] },
      ...(issueType && { mapIssueType: issueType }), ...(since && { createdAt: { [Op.gte]: since } }),
      mapLat: { [Op.between]: [-90, 90] }, mapLng: { [Op.between]: [-180, 180] } };
    filterActivityType(issueWhere, 'issues');
    const pollWhere = { visibility: 'public', locationId: { [Op.in]: ids }, status: 'active',
      ...(until ? { deadline: { [Op.gt]: now, [Op.lte]: until } }
        : { [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: now } }] }) };
    // Autocomplete needs only selected sources, never boundaries or area counts.
    const needs = kind => !term || layers.includes(kind);
    const groupCount = (model, where) => term ? [] : model.findAll({ where, attributes: ['locationId', [fn('COUNT', col('id')), 'count']], group: ['locationId'], raw: true });
    const [issueCounts, pollCounts, sections, areaRows, articles, livePins, eventRows] = await Promise.all([
      groupCount(Suggestion, issueWhere), groupCount(Poll, pollWhere),
      !needs('cameras') ? [] : LocationSection.findAll({ where: { locationId: { [Op.in]: ids }, type: 'webcams', isPublished: true }, attributes: ['id', 'locationId', 'content'], order: [['id', 'ASC']] }),
      term ? [] : Location.findAll({ where: { parent_id: rootId, type: { [Op.ne]: 'electoral_district' } },
        attributes: detail === 'true' ? mapFields : boundaryFields, raw: true }),
      !needs('news') && !needs('videos') ? [] : Article.findAll({
        where: { status: 'published', [Op.or]: [
          { type: 'news', newsApprovedAt: since ? { [Op.gte]: since } : { [Op.ne]: null } },
          { type: 'video', mapLat: { [Op.ne]: null }, mapLng: { [Op.ne]: null }, ...(since && { publishedAt: { [Op.gte]: since } }) },
        ] },
        attributes: ['id', 'type', 'title', 'mapLat', 'mapLng'],
        order: [['newsApprovedAt', 'DESC'], ['publishedAt', 'DESC'], ['id', 'DESC']], raw: true }),
      !needs('live') ? [] : VideoPin.findAll({ where: { contentType: 'live', status: 'approved',
        [Op.and]: [
          { [Op.or]: [{ expiresAt: null }, { expiresAt: { [Op.gt]: new Date() } }] },
          { [Op.or]: [{ locationId: { [Op.in]: ids } }, ...(rootId === country.id ? [{ locationId: null, lat: { [Op.between]: [34.5, 42] }, lng: { [Op.between]: [19, 30] } }] : [])] },
        ] }, attributes: ['id', 'title', 'lat', 'lng', 'locationId', 'expiresAt', 'sourceUrl', 'canonicalUrl'], order: [['createdAt', 'DESC'], ['id', 'DESC']], raw: true }),
      !needs('events') ? [] : LocationEvent.findAll({
        where: { status: 'published', ...(until && { start: { [Op.lte]: until } }), locationId: { [Op.in]: ids },
          mapLat: { [Op.between]: [-90, 90] }, mapLng: { [Op.between]: [-180, 180] },
          [Op.or]: [{ end: { [Op.gt]: now } }, { allDay: true, end: { [Op.gt]: new Date(now.getTime() - 86400000) } }],
        },
        attributes: ['id', 'title', 'locationId', 'mapLat', 'mapLng', 'start', 'end', 'allDay', 'timezone'],
        order: [['start', 'ASC'], ['id', 'ASC']],
      }),
    ]);
    const links = articles.length ? await LocationLink.findAll({
      where: { entity_type: 'article', entity_id: { [Op.in]: articles.map(article => article.id) } },
      attributes: ['entity_id', 'location_id'], raw: true,
    }) : [];
    const byId = new Map(all.map(location => [location.id, location]));
    const linkedAreas = new Map();
    for (const link of links) {
      if (!linkedAreas.has(link.entity_id)) linkedAreas.set(link.entity_id, []);
      linkedAreas.get(link.entity_id).push(link.location_id);
    }
    const scopeIds = new Set(ids);
    const editorialPins = articles.flatMap(article => {
      const kind = article.type === 'video' ? 'videos' : 'news';
      const base = { articleId: article.id, title: article.title, kind, href: `/${kind}/${article.id}` };
      const exact = { lat: article.mapLat, lng: article.mapLng };
      const areaIds = (linkedAreas.get(article.id) || [country.id]).filter(id => scopeIds.has(id));
      if (!areaIds.length) return [];
      if (point(exact)) {
        return [{ ...base, ...exact, areaIds, id: `${article.type}-${article.id}`, approximate: false, location: byId.get(areaIds[0]) }];
      }
      if (kind !== 'news' || !linkedAreas.has(article.id)) return [];
      return areaIds.map(id => {
        const location = byId.get(id);
        return { ...base, areaIds: [id], id: `news-${article.id}-${id}`, location, lat: location.lat, lng: location.lng, approximate: true };
      });
    });
    const cameras = sections.flatMap(section => (Array.isArray(section.content?.webcams) ? section.content.webcams : []).map((camera, index) => {
      const exact = point(camera);
      const source = byId.get(section.locationId);
      return { id: `camera-${section.id}:${index}`, sectionId: section.id, index, title: camera.label, href: camera.url, kind: 'cameras',
        locationId: section.locationId, location: source, lat: exact ? Number(camera.lat) : source?.lat,
        lng: exact ? Number(camera.lng) : source?.lng, approximate: !exact, isWorking: camera.isWorking !== false };
    }).filter(camera => {
      if (cameraState && camera.isWorking !== (cameraState === 'working')) return false;
      try { return ['https:', 'http:'].includes(new URL(camera.href).protocol); } catch { return false; }
    }));
    const counts = new Map(ids.map(id => [id, empty()]));
    const eventPins = eventRows.filter(event => !hasEnded(event, now));
    issueCounts.forEach(row => { counts.get(row.locationId).issues = Number(row.count); });
    pollCounts.forEach(row => { counts.get(row.locationId).polls = Number(row.count); });
    cameras.forEach(camera => { counts.get(camera.locationId).cameras += 1; });
    livePins.filter(pin => watchUrl(pin) && point(pin)).forEach(pin => { counts.get(pin.locationId || country.id).live += 1; });
    eventPins.forEach(event => { counts.get(event.locationId).events += 1; });
    const summarize = scope => {
      const total = empty();
      for (const id of scope) {
        for (const key of Object.keys(total)) total[key] += counts.get(id)?.[key] || 0;
      }
      const included = new Set(scope);
      const stories = new Set();
      for (const pin of editorialPins) {
        if (!pin.areaIds.some(id => included.has(id))) continue;
        if (pin.kind === 'news') stories.add(pin.articleId);
        else total.videos++;
      }
      total.news = stories.size;
      return total;
    };
    const totals = term ? null : summarize(ids);
    // Some municipalities have no geometry at all, even when their webcams have exact pins.
    const scopePoints = scope => {
      const places = scope.map(id => byId.get(id)).filter(point);
      if (!layers.includes('cameras')) return places;
      const pins = cameras.filter(camera => !camera.approximate && scope.includes(camera.locationId));
      return [...places, ...pins];
    };
    const areas = areaRows.map(area => {
      const scope = descendants(area.id);
      const points = point(area) ? [] : scopePoints(scope);
      return { ...area, ...(point(area) || !points.length ? {} : {
        lat: points.reduce((sum, item) => sum + Number(item.lat), 0) / points.length,
        lng: points.reduce((sum, item) => sum + Number(item.lng), 0) / points.length,
      }), totals: summarize(scope) };
    });
    if (root && !point(root) && !root.bounding_box) {
      const points = scopePoints(ids);
      if (points.length) root.bounding_box = {
        north: Math.max(...points.map(item => Number(item.lat))) + 0.1,
        south: Math.min(...points.map(item => Number(item.lat))) - 0.1,
        east: Math.max(...points.map(item => Number(item.lng))) + 0.1,
        west: Math.min(...points.map(item => Number(item.lng))) - 0.1,
      };
    }
    let items = [], total = 0;
    // Each active layer gets a page so a busy layer cannot crowd out smaller ones.
    const limit = term ? 8 : Math.floor(100 / layers.length);
    let totalPages = 0;
    if (detail === 'true') {
      const [north, south, east, west] = values.map(Number);
      const coordinateWhere = (latKey, lngKey) => ({ [latKey]: { [Op.between]: [south, north] },
        ...(west <= east ? { [lngKey]: { [Op.between]: [west, east] } }
          : { [Op.or]: [{ [lngKey]: { [Op.gte]: west } }, { [lngKey]: { [Op.lte]: east } }] }) });
      const matchesTerm = item => !term || normalize(item.kind === 'cameras'
        ? [item.title, item.location?.name, item.location?.name_local].join(' ') : item.title).includes(term);
      const visiblePoint = item => matchesTerm(item) && point(item) && Number(item.lat) >= south && Number(item.lat) <= north
        && (west <= east ? Number(item.lng) >= west && Number(item.lng) <= east : Number(item.lng) >= west || Number(item.lng) <= east);
      const offset = (Number(page) - 1) * limit;
      // A shared pin may be on a later page. Keep ordinary pagination intact
      // and use the exact same visibility, geography and field restrictions.
      const withSharedPin = async (model, prefix, options) => {
        if (term) {
          // Keep the visibility and bounds predicates, including the poll location join.
          const like = model.sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
          const title = { [like]: '%' + search.trim().replace(/[\\%_]/g, character => '\\' + character) + '%' };
          options = { ...options, where: { ...options.where, title } };
        }
        const result = await model.findAndCountAll({ ...options, order: [['createdAt', 'DESC'], ['id', 'DESC']], limit, offset });
        if (!offset && result.count > limit && marker?.startsWith(prefix)) {
          const id = Number(marker.slice(prefix.length));
          if (Number.isInteger(id) && id > 0 && id <= 2147483647 && !result.rows.some(row => row.id === id)) {
            const pin = await model.findOne({ ...options, where: { ...options.where, id } });
            if (pin) result.rows.unshift(pin);
          }
        }
        return result;
      };
      const visiblePage = visible => {
        const rows = visible.slice(offset, offset + limit);
        if (!offset && marker) {
          const pin = visible.find(item => item.id === marker);
          if (pin && !rows.includes(pin)) rows.unshift(pin);
        }
        return rows;
      };
      const layerPage = async layer => {
        let items, total;
        if (layer === 'issues') {
          const result = await withSharedPin(Suggestion, 'issue-', { where: { ...issueWhere, ...coordinateWhere('mapLat', 'mapLng') },
            attributes: ['id', 'title', 'mapLat', 'mapLng', 'mapIssueType', 'locationId', 'status'],
            raw: true });
          total = result.count;
          items = result.rows.map(item => ({ id: `issue-${item.id}`, title: item.title, lat: item.mapLat, lng: item.mapLng,
            issueType: item.mapIssueType, kind: 'issues', status: item.status, location: byId.get(item.locationId), href: `/suggestions/${item.id}` }));
        } else if (layer === 'polls') {
          const result = await withSharedPin(Poll, 'poll-', { where: pollWhere, attributes: ['id', 'title', 'locationId', 'deadline'],
            include: [{ model: Location, as: 'location', attributes: fields, required: true, where: coordinateWhere('lat', 'lng') }] });
          total = result.count;
          items = result.rows.map(item => ({ id: `poll-${item.id}`, title: item.title, lat: item.location.lat, lng: item.location.lng,
            kind: 'polls', approximate: true, deadline: item.deadline, location: item.location, href: `/polls/${item.id}` }));
        } else if (layer === 'events') {
          const visible = eventPins.map(event => ({
            id: `event-${event.id}`, title: event.title, lat: event.mapLat, lng: event.mapLng, kind: 'events',
            start: event.start, timezone: event.timezone, allDay: event.allDay,
            location: byId.get(event.locationId), href: `/events/${event.id}`,
          })).filter(visiblePoint);
          total = visible.length;
          items = visiblePage(visible);
        } else if (['news', 'videos', 'live'].includes(layer)) {
          const candidates = layer === 'live' ? livePins.filter(pin => watchUrl(pin)).map(pin => ({
            id: `live-${pin.id}`, title: pin.title, lat: pin.lat, lng: pin.lng, expiresAt: pin.expiresAt, kind: 'live',
            location: byId.get(pin.locationId) || country, href: watchUrl(pin) }))
            : editorialPins.filter(pin => pin.kind === layer).map(({ areaIds: _areas, articleId: _id, ...pin }) => pin);
          const visible = candidates.filter(visiblePoint);
          total = visible.length;
          items = visiblePage(visible);
        } else {
          const visible = cameras.filter(visiblePoint);
          total = visible.length;
          items = visiblePage(visible);
        }
        return { items, total };
      };
      const pages = await Promise.all(layers.map(layerPage));
      total = pages.reduce((sum, result) => sum + result.total, 0);
      totalPages = Math.max(...pages.map(result => Math.ceil(result.total / limit)));
      if (term) {
        // Interleave suggestions so a busy layer cannot hide another layer's hits.
        const matches = [];
        for (let i = 0; i < limit; i++) {
          for (const result of pages) if (result.items[i]) matches.push(result.items[i]);
        }
        return res.json({ success: true, locations, items: matches.slice(0, limit) });
      }
      items = pages.flatMap(result => result.items);
    }
    res.set('Cache-Control', layers.includes('cameras') || cameraState ? 'no-store' : 'public, max-age=30');
    return res.json({ success: true, location: { ...root, totals }, areas, totals, items,
      pagination: { total, page: Number(page), totalPages } });
  } catch (error) {
    logFailure('Home map error:', error);
    return res.status(500).json({ success: false, message: 'Map activity unavailable.' });
  }
};

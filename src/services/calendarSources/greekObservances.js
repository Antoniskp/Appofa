const { Location } = require('../../models');
const { getDescendantLocationIds } = require('../../utils/locationUtils');
const { OBSERVANCE_CATEGORIES } = require('../../../lib/calendar/categories');
const { localDateTime, shiftDate } = require('../../../lib/calendar/dates');
const { observancesForYear } = require('../../../lib/calendar/greekObservances');

const timezone = 'Europe/Athens';

async function applyLocationFilters(candidates, { locationId, descendants, selection, localEventLocationIds }) {
  const slugs = new Set(candidates.flatMap(entry => entry.locationSlugs ?? []));
  const hasLocalEvents = slugs.size > 0;
  if ((locationId || selection) && candidates.some(entry => !entry.locationSlugs)) slugs.add('greece');
  const locations = slugs.size ? await Location.findAll({
    where: { slug: [...slugs] }, attributes: ['id', 'slug', 'type', 'name', 'name_local'], raw: true,
  }) : [];
  const bySlug = new Map(locations.map(location => [location.slug, location]));
  const greece = bySlug.get('greece');
  const greeceId = greece?.type === 'country' ? greece.id : null;
  const localIds = locationId
    ? new Set(descendants && hasLocalEvents ? await getDescendantLocationIds(locationId, true) : [locationId])
    : selection || localEventLocationIds ? new Set(selection?.locationIds ?? localEventLocationIds) : null;

  return candidates.flatMap(({ locationSlugs, ...entry }) => {
    const categorySelected = selection?.categories.includes(entry.category);
    if (!locationSlugs) {
      if (locationId && locationId !== greeceId) return [];
      return !selection || categorySelected || selection.locationIds.includes(greeceId) ? [entry] : [];
    }
    // Choose the matching location when a festival is represented by multiple area records.
    const location = locationSlugs.map(slug => bySlug.get(slug))
      .find(row => row && (categorySelected || !localIds || localIds.has(row.id)));
    return location ? [{ ...entry, locationId: location.id, location }] : [];
  });
}

async function list(query) {
  const { start, end, view, categories, limit, offset = 0, period } = query;
  if (view !== 'public' || (categories && !categories.some(category => OBSERVANCE_CATEGORIES.includes(category)))) {
    return { data: [], total: 0 };
  }

  const firstYear = start.getUTCFullYear();
  const lastYear = Math.min(end.getUTCFullYear(), 9999);
  const cutoff = period ? localDateTime(period === 'past' ? end : start, timezone).slice(0, 10) : null;
  const candidates = [];

  for (let year = firstYear; year <= lastYear; year += 1) {
    for (const { id, date, titles, category, href, locationSlugs } of observancesForYear(year)) {
      if (categories && !categories.includes(category)) continue;
      const sourceId = `gr-${id}-${year}`;
      const startTime = `${date}T00:00:00.000Z`;
      const endDate = shiftDate(date, 1);
      const endTime = `${endDate}T00:00:00.000Z`;
      const afterStart = period === 'upcoming' ? endDate > cutoff : new Date(endTime) > start;
      const beforeEnd = period === 'past' ? endDate <= cutoff : new Date(startTime) < end;
      if (!afterStart || !beforeEnd) continue;
      candidates.push({
        id: `greek-observance:${sourceId}`, source: 'greek-observance', sourceId, title: titles.el, titles,
        start: startTime, end: endTime, allDay: true, timezone, category, href, locationSlugs,
      });
    }
  }

  const rows = await applyLocationFilters(candidates, query);
  const direction = period === 'past' ? -1 : 1;
  rows.sort((a, b) => direction * (a.start.localeCompare(b.start) || a.id.localeCompare(b.id, 'en', { numeric: true })));
  return { data: rows.slice(offset, limit == null ? undefined : offset + limit), total: rows.length };
}

module.exports = { list };

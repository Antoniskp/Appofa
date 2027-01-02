const { logFailure } = require('../utils/logFailure');
const { Op, fn, json, col, literal, where: sqlWhere } = require('sequelize');
const { Location, Suggestion, Solution, Organization } = require('../models');
const { getDescendantLocationIds } = require('../utils/locationUtils');
const { canRespondForMunicipality } = require('../services/municipalResponsePermissions');

const DAY_MS = 86400000;
const PAGE_SIZE = 8;
const openStatuses = ['open', 'under_review'];
const { problems, filterActivityType } = require('../utils/municipalActivityTypes');

async function publicOverview(ids) {
  const scope = { locationId: ids, visibility: 'public', organizationId: null };
  const recent = [['updatedAt', 'DESC'], ['id', 'DESC']];
  // Rank across the whole area, independently of the paginated activity feed.
  const support = literal(`(SELECT COUNT(*) FROM "SuggestionVotes" v
    WHERE v."targetType" = 'suggestion' AND v."targetId" = "Suggestion"."id" AND v."value" = 1)`);
  const [issues, solutions, projects, organizations] = await Promise.all([
    Suggestion.findAll({
      where: { ...scope, type: problems, status: openStatuses, [Op.and]: sqlWhere(support, Op.gt, 0) },
      attributes: ['id', 'title', [support, 'support']],
      order: [[support, 'DESC'], ...recent], limit: 3,
    }),
    Solution.findAll({
      attributes: ['id', 'suggestionId', [fn('substr', col('Solution.body'), 1, 150), 'excerpt']],
      // Other suggestion types use the same table for comments and replies.
      include: [{ model: Suggestion, as: 'suggestion', attributes: ['title'], required: true, where: { ...scope, type: 'problem' } }],
      order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: 3,
    }),
    Suggestion.findAll({
      where: { ...scope, progress: { stage: { [Op.in]: ['delivery', 'completed'] } } },
      attributes: ['id', 'title', 'updatedAt', [json('progress.stage'), 'stage']],
      order: recent, limit: 3,
    }),
    Organization.findAndCountAll({
      where: { locationId: ids, isPublic: true }, attributes: ['name', 'slug'],
      order: [['name', 'ASC'], ['id', 'ASC']], limit: 6,
    }),
  ]);
  return { issues, solutions, projects, organizations: organizations.rows, organizationCount: organizations.count };
}

exports.list = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const { view, area, category, olderThan, page } = req.query;
  const locationId = Number(req.params.locationId);
  if (!Number.isSafeInteger(locationId) || locationId < 1
      || (view && !['issues', 'proposals', 'needs-response', 'overview'].includes(view))
      || (area && (!/^\d+$/.test(area) || typeof area !== 'string'))
      || (category && (typeof category !== 'string' || category.length > 40))
      || (olderThan && !['7', '30', '90'].includes(olderThan))) {
    return res.status(400).json({ success: false, message: 'Invalid activity filters.' });
  }
  try {
    const location = await Location.findByPk(locationId, { attributes: ['id', 'type'] });
    if (!location) return res.status(404).json({ success: false, message: 'Location not found.' });
    const canRespond = view !== 'overview' && location.type === 'municipality' && await canRespondForMunicipality(req.user, locationId);
    const needsResponse = view === 'needs-response' || req.query.needsResponse === 'true';
    if (needsResponse && !canRespond) return res.status(403).json({ success: false, message: 'Access denied.' });

    const ids = req.query.includeDescendants === 'false' ? [locationId] : await getDescendantLocationIds(locationId, true);
    if (view === 'overview') return res.json({ success: true, data: await publicOverview(ids) });
    const areaId = area ? Number(area) : null;
    if (areaId && !ids.includes(areaId)) return res.status(400).json({ success: false, message: 'Area is outside this location.' });
    const filters = { locationId: areaId || { [Op.in]: ids }, visibility: 'public' };
    filterActivityType(filters, view);
    if (category) filters[view === 'proposals' ? 'category' : 'mapIssueType'] = category;
    if (olderThan) filters.updatedAt = { [Op.lte]: new Date(Date.now() - Number(olderThan) * DAY_MS) };
    if (needsResponse) {
      filters.organizationId = null;
      filters.status = { [Op.in]: openStatuses };
      filters[Op.and] = sqlWhere(fn('coalesce', fn('trim', json('progress.response')), ''), '');
    }

    const currentPage = Math.max(1, Math.min(10000, Number.parseInt(page, 10) || 1));
    const areaFields = ['id', 'name', 'name_local'];
    const [{ rows, count }, areas] = await Promise.all([
      Suggestion.findAndCountAll({
        where: filters,
        attributes: ['id', 'title', 'type', 'status', 'mapIssueType', 'mapLat', 'mapLng', 'category', 'photos', 'progress', 'updatedAt'],
        include: [{ model: Location, as: 'location', attributes: areaFields }],
        order: [['updatedAt', needsResponse ? 'ASC' : 'DESC'], ['id', needsResponse ? 'ASC' : 'DESC']],
        limit: PAGE_SIZE, offset: (currentPage - 1) * PAGE_SIZE,
      }),
      Location.findAll({ where: { id: ids }, attributes: areaFields, order: [['name', 'ASC']] }),
    ]);

    const data = rows.map(row => {
      const { id, title, type, status, mapIssueType, mapLat, mapLng, category, photos, progress, updatedAt, location } = row.get({ plain: true });
      return {
        id, title, kind: problems.includes(type) ? 'issue' : 'proposal', status, mapIssueType, updatedAt, location,
        mapLat, mapLng,
        category, photoUrl: Array.isArray(photos) ? photos.find(photo => photo?.url)?.url ?? null : null,
        stage: progress?.stage, hasResponse: Boolean(progress?.response?.trim()),
      };
    });
    return res.json({
      success: true, data, areas, canRespond, pagination: { page: currentPage, total: count, totalPages: Math.ceil(count / PAGE_SIZE) },
    });
  } catch (error) {
    logFailure('Municipal activity error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load municipal activity.' });
  }
};

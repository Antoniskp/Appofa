const { logFailure } = require('../utils/logFailure');
const { Op } = require('sequelize');
const { Location, LocationEvent, LocationImprovement } = require('../models');
const { getRegionalAdminLocationIds, REGIONAL_LOCATION_TYPES } = require('../services/locationManagementPermissions');

const locationFields = ['id', 'name', 'name_local', 'slug'];
const pageSize = 20;

exports.list = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const locationIds = await getRegionalAdminLocationIds(req.user);
    if (!locationIds.length) {
      return res.json({ success: true, items: [], totalPages: 0 });
    }

    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    const pagination = { limit: pageSize, offset: (page - 1) * pageSize };
    if (req.query.view === 'events') {
      const { count, rows } = await LocationEvent.findAndCountAll({
        ...pagination,
        where: { locationId: { [Op.in]: locationIds }, status: 'pending' },
        attributes: ['id', 'title', 'start', 'allDay', 'timezone'],
        include: [{ model: Location, as: 'location', attributes: locationFields }],
        order: [['start', 'ASC'], ['id', 'ASC']],
      });
      return res.json({ success: true, items: rows, totalPages: Math.ceil(count / pageSize) });
    }

    const { count, rows } = await Location.findAndCountAll({
      ...pagination,
      where: { id: { [Op.in]: locationIds } },
      attributes: [...locationFields, 'type', 'parent_id'],
      order: [['name', 'ASC'], ['id', 'ASC']],
    });
    const pending = await LocationImprovement.count({
      where: { locationId: { [Op.in]: rows.map(row => row.id) }, status: 'pending' },
      group: ['locationId'],
    });
    const pendingByLocation = new Map(pending.map(row => [Number(row.locationId), row.count]));
    const scopedIds = new Set(locationIds);
    const items = rows.map(row => ({
      ...row.toJSON(),
      pendingContributions: pendingByLocation.get(row.id) || 0,
      canDelegate: scopedIds.has(row.parent_id) && REGIONAL_LOCATION_TYPES.includes(row.type),
    }));
    return res.json({ success: true, items, totalPages: Math.ceil(count / pageSize) });
  } catch (error) {
    logFailure('Regional admin dashboard error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load the regional admin dashboard.' });
  }
};

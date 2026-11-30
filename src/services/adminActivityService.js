const { Op, col, fn, where: sqlWhere } = require('sequelize');
const AdminActivity = require('../models/AdminActivity');

function recordAdminActivity(actor, action, targetId, details, transaction) {
  return AdminActivity.create({ actorId: actor.id, actorUsername: actor.username, action, targetId, details }, { transaction });
}

async function listAdminActivity({ action, q, page } = {}) {
  const limit = 25;
  const currentPage = Math.max(1, Math.min(100000, Number.parseInt(page, 10) || 1));
  const where = {};
  if (typeof action === 'string' && action.length <= 40 && action) where.action = action;
  const search = typeof q === 'string' ? q.trim().slice(0, 100).toLowerCase() : '';
  if (search) {
    const substring = AdminActivity.sequelize.getDialect() === 'postgres' ? 'strpos' : 'instr';
    where[Op.or] = [sqlWhere(fn(substring, fn('lower', col('actorUsername')), search), { [Op.gt]: 0 })];
    if (/^\d+$/.test(search) && Number(search) <= 2147483647) {
      where[Op.or].push({ actorId: Number(search) }, { targetId: Number(search) });
    }
  }
  const { count, rows } = await AdminActivity.findAndCountAll({
    where, limit, offset: (currentPage - 1) * limit, order: [['createdAt', 'DESC'], ['id', 'DESC']],
  });
  return { items: rows, pagination: { total: count, totalPages: Math.ceil(count / limit) } };
}

module.exports = { recordAdminActivity, listAdminActivity };

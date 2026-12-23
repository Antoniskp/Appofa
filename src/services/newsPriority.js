'use strict';

const { Op, literal } = require('sequelize');
const { Article } = require('../models');

const normal = { newsPriority: 'normal', priorityUntil: null, prioritySetAt: null };

function resolvePriority({ newsPriority, priorityHours }, role, eligible) {
  if (newsPriority === undefined && priorityHours === undefined) {
    return { fields: eligible ? {} : normal };
  }
  if (!['admin', 'moderator'].includes(role)) {
    return { status: 403, message: 'Only news reviewers can change priority.' };
  }
  if (newsPriority === 'normal') return { fields: normal };
  if (!eligible || !['breaking', 'featured'].includes(newsPriority) ||
      !Number.isInteger(priorityHours) || priorityHours < 1 || priorityHours > (newsPriority === 'breaking' ? 3 : 48)) {
    return { status: 400, message: 'Invalid priority, duration or publication status.' };
  }
  const prioritySetAt = new Date();
  const priorityUntil = new Date(prioritySetAt.getTime() + priorityHours * 3600000);
  return { fields: { newsPriority, prioritySetAt, priorityUntil } };
}

// Select only the promoted IDs within the same filters. Rank them in the
// original query so counts and page boundaries include each article once.
async function newsPlacement(where, mode) {
  const now = new Date();
  async function select(newsPriority, limit) {
    return Article.findAll({
      where: { ...where, newsPriority, priorityUntil: { [Op.gt]: now } },
      attributes: ['id', 'newsPriority'],
      order: [['prioritySetAt', 'DESC'], ['id', 'DESC']],
      limit, raw: true,
    });
  }
  const [breaking, featured] = await Promise.all([
    mode === 'category' ? [] : select('breaking', 1),
    mode === 'banner' ? [] : select('featured', mode === 'category' ? 1 : 3),
  ]);
  const selected = [...breaking, ...featured];
  const placements = new Map(selected.map(row => [row.id, row.newsPriority]));
  if (!selected.length) return { placements };
  const clauses = selected.map(({ id }, index) => 'WHEN ' + Number(id) + ' THEN ' + index);
  const rank = literal('CASE "Article"."id" ' + clauses.join(' ') + ' ELSE ' + selected.length + ' END');
  return { placements, rank };
}

module.exports = { resolvePriority, newsPlacement };

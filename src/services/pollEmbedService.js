'use strict';

const { Op } = require('sequelize');
const { Poll, PollOption, Location, sequelize } = require('../models');
const { getPollVoteCounts } = require('./pollService');

const athensDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens' });
const dailyCriteria = now => ({
  visibility: 'public', voteRestriction: 'anyone', status: 'active',
  organizationId: null, purpose: null, type: ['simple', 'binary'],
  [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: now } }],
});

async function dailyId(now) {
  const candidates = await Poll.findAll({
    attributes: ['id', 'createdAt'],
    where: dailyCriteria(now),
    include: [{ model: PollOption, as: 'options', attributes: [], required: true }],
    group: ['Poll.id', 'Poll.createdAt'],
    having: sequelize.where(sequelize.fn('COUNT', sequelize.col('options.id')), Op.gte, 2),
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    raw: true,
  });
  if (!candidates.length) return null;

  // Keep new submissions out of today's rotation unless there's no older poll.
  const today = athensDate.format(now);
  const first = candidates.findIndex(row => athensDate.format(new Date(row.createdAt)) < today);
  if (first === -1) return candidates.at(-1).id;
  // Advance from oldest to newest so new arrivals don't cancel the daily step.
  const pool = candidates.slice(first, first + 30).reverse();
  const day = Date.parse(today) / 86400000;
  return pool[day % pool.length].id;
}

// Only send public fields to the iframe, never individual voters or hidden counts.
async function getPollEmbed(key, now = new Date()) {
  const daily = key === 'daily';
  const id = daily ? await dailyId(now) : Number(key);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
  const row = await Poll.findOne({
    where: { id, ...(daily ? dailyCriteria(now) : { visibility: 'public' }) },
    attributes: ['id', 'title', 'description', 'createdAt', 'deadline', 'status', 'type', 'locationId',
      'visibility', 'voteRestriction', 'resultsVisibility', 'organizationId', 'purpose', 'useCustomColors'],
    include: [
      { model: Location, as: 'location', attributes: ['name'] },
      { model: PollOption, as: 'options', attributes: ['id', 'text', 'displayText', 'color', 'photoUrl'] },
    ],
    order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC'], [{ model: PollOption, as: 'options' }, 'id', 'ASC']],
  });
  if (!row) return null;
  const poll = row.toJSON();
  const expired = poll.deadline && new Date(poll.deadline) <= now;
  if (expired && poll.status === 'active') poll.status = 'closed';
  if (poll.resultsVisibility === 'always' ||
      (poll.resultsVisibility === 'after_deadline' && (expired || poll.status === 'closed'))) {
    const counts = await getPollVoteCounts(poll, true);
    for (const option of poll.options) {
      option.voteCount = counts.voteCounts[option.id] ?? 0;
      option.authenticatedVotes = counts.authenticatedVoteCounts[option.id] ?? 0;
      if (counts.localVoteCounts) option.localVotes = counts.localVoteCounts[option.id] ?? 0;
    }
  }
  return poll;
}

module.exports = { getPollEmbed };

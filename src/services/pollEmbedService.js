'use strict';

const { Op } = require('sequelize');
const { Poll, PollOption, PollVote, Location, sequelize } = require('../models');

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
    attributes: ['id', 'title', 'description', 'createdAt', 'deadline', 'status', 'type',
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
    const counts = await PollVote.findAll({
      where: { pollId: id },
      attributes: ['optionId', 'isAuthenticated', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['optionId', 'isAuthenticated'],
      raw: true,
    });
    const options = new Map(poll.options.map(option => [option.id, option]));
    for (const option of options.values()) {
      option.voteCount = 0;
      option.authenticatedVotes = 0;
    }
    for (const vote of counts) {
      const option = options.get(vote.optionId);
      if (!option) continue;
      option.voteCount += Number(vote.count);
      if (vote.isAuthenticated) option.authenticatedVotes += Number(vote.count);
    }
  }
  return poll;
}

module.exports = { getPollEmbed };

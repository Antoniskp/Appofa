'use strict';

const { Op, literal } = require('sequelize');
const { PollVote } = require('../models');

const DAY = 86400000;

async function detachExpiredGuestVotes(now = Date.now()) {
  await PollVote.update({ sessionId: null, voterKey: null }, {
    silent: true,
    where: {
      userId: null,
      isAuthenticated: false,
      [Op.or]: [{ sessionId: { [Op.ne]: null } }, { voterKey: { [Op.ne]: null } }],
      updatedAt: { [Op.lt]: new Date(now - 365 * DAY) },
      pollId: { [Op.in]: literal(`(SELECT "id" FROM "Polls" WHERE "status" IN ('closed', 'archived') OR "deadline" <= CURRENT_TIMESTAMP)`) },
    },
  });
}

function startGuestVoteCleanup() {
  const clean = () => detachExpiredGuestVotes().catch(() => console.error('Guest vote cleanup failed'));
  void clean();
  setInterval(clean, DAY).unref();
}

module.exports = { detachExpiredGuestVotes, startGuestVoteCleanup };

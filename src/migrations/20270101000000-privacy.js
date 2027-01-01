'use strict';

const { Op } = require('sequelize');
const { isIP } = require('node:net');
const { guestPollKey } = require('../utils/guestPollKey');

const fields = [
  ['Users', 'termsAcceptedAt'], ['Users', 'termsVersion'], ['Users', 'politicsConsentAt'],
  ['UserPoliticalAffiliations', 'consentAt'], ['PollVotes', 'consentVersion'],
];

module.exports = {
  async up(q, S) {
    await q.sequelize.transaction(async transaction => {
      for (const [table, column] of fields) {
        await q.addColumn(table, column, {
          type: column.endsWith('At') ? S.DATE : S.STRING(32), allowNull: true,
        }, { transaction });
      }
      await q.addIndex('PollVotes', ['sessionId', 'pollId'], { name: 'poll_guest_session_lookup', transaction });
      // Keep every historical ballot. Reserve the network slot on the earliest
      // ballot for each address only. Never infer consent from an old vote.
      let cursor = 0;
      for (;;) {
        const rows = await q.select(null, 'PollVotes', {
          attributes: ['id', 'pollId', 'ipAddress'],
          where: { id: { [Op.gt]: cursor }, isAuthenticated: false, ipAddress: { [Op.ne]: null } },
          order: [['id', 'ASC']], limit: 500, transaction,
        });
        if (!rows.length) break;
        for (const { id, pollId, ipAddress } of rows) {
          cursor = id;
          if (!isIP(ipAddress)) continue;
          const voterKey = guestPollKey(pollId, ipAddress);
          const existing = await q.select(null, 'PollVotes', {
            attributes: ['id'], where: { pollId, voterKey }, limit: 1, transaction,
          });
          if (!existing.length) await q.bulkUpdate('PollVotes', { voterKey }, { id }, { transaction });
        }
      }
      await q.bulkUpdate('PollVotes', { ipAddress: null, userAgent: null }, {}, { transaction });
    });
  },
  async down(q) {
    // Removed IP addresses and browser strings cannot be restored.
    await q.sequelize.transaction(async transaction => {
      await q.removeIndex('PollVotes', 'poll_guest_session_lookup', { transaction });
      for (const [table, column] of fields) {
        // SQLite's Sequelize table rebuild changes composite unique indexes into
        // single-column constraints. Native DROP COLUMN preserves those indexes.
        if (q.sequelize.getDialect() === 'sqlite') {
          await q.sequelize.query('ALTER TABLE ' + q.quoteIdentifier(table) + ' DROP COLUMN ' + q.quoteIdentifier(column), { transaction });
        } else {
          await q.removeColumn(table, column, { transaction });
        }
      }
    });
  },
};

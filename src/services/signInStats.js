const { createHash } = require('crypto');
const { fn, col, literal } = require('sequelize');
const { SignInAttempt } = require('../models');

// Correlate only one code or OAuth round trip. Never persist an address,
// browser cookie, provider token, IP or account identifier here.
async function recordAttempt(method, reference, outcome, expiresAt) {
  if (!reference) return;
  try {
    const id = createHash('sha256').update(method + ':' + reference).digest('hex');
    if (expiresAt) {
      await SignInAttempt.create({ id, method, outcome, expiresAt });
    } else {
      await SignInAttempt.update({ outcome }, { where: { id, outcome: 'pending' } });
    }
  } catch {
    // Metrics must not break sign-in, including during a rolling migration.
    console.warn('Could not record sign-in statistics.');
  }
}

async function getSignInStats(dateFilter) {
  const counts = () => ({ started: 0, pending: 0, expired: 0, failed: 0, completed: 0, newAccounts: 0 });
  const result = { email: counts(), google: counts() };
  const rows = await SignInAttempt.findAll({
    attributes: ['method', 'outcome', [fn('COUNT', col('id')), 'count'],
      [fn('SUM', literal('CASE WHEN "expiresAt" <= CURRENT_TIMESTAMP THEN 1 ELSE 0 END')), 'expired']],
    where: dateFilter ? { createdAt: dateFilter } : {},
    group: ['method', 'outcome'],
    raw: true,
  });
  for (const row of rows) {
    const totals = result[row.method];
    const count = Number(row.count);
    totals.started += count;
    if (row.outcome === 'pending') {
      totals.expired = Number(row.expired);
      totals.pending = count - totals.expired;
    } else if (row.outcome === 'failed') {
      totals.failed = count;
    } else {
      totals.completed += count;
      if (row.outcome === 'signup') totals.newAccounts = count;
    }
  }
  return result;
}

module.exports = { recordAttempt, getSignInStats };

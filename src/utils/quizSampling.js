'use strict';

const { createHash } = require('crypto');

// Equal probability for each eligible party, not each published card.
// Seeded order stays stable across pages. Choose each party once per pass,
// preferring underrepresented categories only AFTER the party has been chosen.
function rankQuizCandidates(candidates, seed) {
  const key = (scope, value) => createHash('sha256').update(String(seed) + ':' + scope + ':' + value).digest('hex');
  const byParty = new Map();
  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    if (!byParty.has(candidate.partyId)) byParty.set(candidate.partyId, []);
    byParty.get(candidate.partyId).push({ ...candidate, order: key('position', candidate.id) });
  }
  const parties = [...byParty.keys()].sort((a, b) => key('party', a).localeCompare(key('party', b)));
  for (const rows of byParty.values()) rows.sort((a, b) => a.order.localeCompare(b.order));
  const usedCategories = new Map();
  const ranked = [];
  let remaining = seen.size;
  while (remaining) {
    for (const partyId of parties) {
      const rows = byParty.get(partyId);
      if (!rows.length) continue;
      const index = rows.reduce((best, row, i) => (usedCategories.get(row.categoryId) || 0) < (usedCategories.get(rows[best].categoryId) || 0) ? i : best, 0);
      const [row] = rows.splice(index, 1);
      ranked.push(row.id);
      usedCategories.set(row.categoryId, (usedCategories.get(row.categoryId) || 0) + 1);
      remaining -= 1;
    }
  }
  return ranked;
}

module.exports = { rankQuizCandidates };

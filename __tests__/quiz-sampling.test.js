'use strict';

const { rankQuizCandidates } = require('../src/utils/quizSampling');
test('party-first ordering is independent of each party’s number of positions', () => {
  let id = 0;
  const candidates = Array.from({ length: 22 }, (_, party) => Array.from({ length: party === 0 ? 212 : party === 1 ? 94 : 5 }, (_, i) => ({ id: ++id, partyId: party, categoryId: i % 12 }))).flat();
  const byId = new Map(candidates.map(candidate => [candidate.id, candidate]));
  const firstCounts = Array(22).fill(0);
  for (let seed = 1; seed <= 1100; seed++) {
    const ordered = rankQuizCandidates(candidates, seed);
    expect(new Set(ordered.slice(0, 22).map(id => byId.get(id).partyId)).size).toBe(22);
    firstCounts[byId.get(ordered[0]).partyId]++;
    if (seed === 1) {
      expect(ordered).toHaveLength(candidates.length);
      expect(new Set(ordered).size).toBe(candidates.length);
      expect(rankQuizCandidates([...candidates].reverse(), seed)).toEqual(ordered);
    }
  }
  expect(Math.min(...firstCounts)).toBeGreaterThan(25);
  expect(Math.max(...firstCounts)).toBeLessThan(80);
});
test('category diversity is preferred without promoting a larger party', () => {
  const rows = [{ id: 1, partyId: 1, categoryId: 1 }, { id: 2, partyId: 1, categoryId: 2 }, { id: 3, partyId: 2, categoryId: 1 }, { id: 4, partyId: 3, categoryId: 1 }];
  const order = rankQuizCandidates(rows, 5);
  expect(new Set(order.slice(0, 3).map(id => rows.find(row => row.id === id).partyId)).size).toBe(3);
  expect(order).toHaveLength(4);
});

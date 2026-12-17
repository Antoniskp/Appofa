const { summarize } = require('../scripts/platform-cost.cjs');

test('orders author times, includes exactly 90 minutes and excludes longer breaks', () => {
  expect(summarize([5400, 0, 10801, 86400])).toMatchObject({
    commits: 4, days: 2, sessions: 3, elapsedSeconds: 5400,
  });
  expect(summarize([0])).toMatchObject({ sessions: 1, elapsedSeconds: 0 });
  expect(() => summarize([])).toThrow('No matching commits');
});

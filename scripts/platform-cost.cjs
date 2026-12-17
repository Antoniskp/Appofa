const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const path = require('node:path');

function summarize(timestamps, gapMinutes = 90) {
  const times = [...timestamps].sort((a, b) => a - b);
  if (!times.length) throw new Error('No matching commits');
  let sessions = 1;
  let elapsedSeconds = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap > gapMinutes * 60) sessions++;
    else elapsedSeconds += gap;
  }
  const date = time => new Date(time * 1000).toISOString().slice(0, 10);
  return {
    from: date(times[0]), to: date(times.at(-1)), commits: times.length,
    days: new Set(times.map(date)).size, gapMinutes, sessions, elapsedSeconds,
  };
}

if (require.main === module) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const revision = git('rev-parse', '--verify', (process.argv[2] || 'origin/main') + '^{commit}');
  const rows = git('log', '--no-merges', '--format=%at %an', revision);
  const timestamps = rows.split(/\r?\n/).filter(row => /^\d+ Antonis$/.test(row))
    .map(row => Number.parseInt(row, 10));
  const snapshot = { revision, ...summarize(timestamps) };
  writeFileSync(path.join(__dirname, '../app/(statics)/platform/cost/history.json'), JSON.stringify(snapshot, null, 2) + '\n');
}

module.exports = { summarize };

const { Location } = require('../../models');
const { localDateTime, shiftDate } = require('../../../lib/calendar/dates');
const { observancesForYear } = require('../../../lib/calendar/greekObservances');

const timezone = 'Europe/Athens';

function greekLocation(id) {
  return Location.findOne({ where: { id, type: 'country', slug: 'greece' }, attributes: ['id'] });
}

async function list({ start, end, locationId, view, categories, selection, limit, offset = 0, period }) {
  if (view !== 'public' || (locationId && !await greekLocation(locationId))) return { data: [], total: 0 };

  // Personal selections match an enabled category or an enabled location.
  const includesGreece = selection?.locationIds.length && await greekLocation(selection.locationIds);
  const filteredCategories = includesGreece ? undefined : selection?.categories ?? categories;
  if (filteredCategories && !filteredCategories.some(category => ['name-days', 'celebrations'].includes(category))) {
    return { data: [], total: 0 };
  }

  const firstYear = start.getUTCFullYear();
  const lastYear = Math.min(end.getUTCFullYear(), 9999);
  const cutoff = period ? localDateTime(period === 'past' ? end : start, timezone).slice(0, 10) : null;
  const rows = [];

  for (let year = firstYear; year <= lastYear; year += 1) {
    for (const { id, date, titles, category, href } of observancesForYear(year)) {
      if (filteredCategories && !filteredCategories.includes(category)) continue;
      const sourceId = `gr-${id}-${year}`;
      const startTime = `${date}T00:00:00.000Z`;
      const endDate = shiftDate(date, 1);
      const endTime = `${endDate}T00:00:00.000Z`;
      const afterStart = period === 'upcoming' ? endDate > cutoff : new Date(endTime) > start;
      const beforeEnd = period === 'past' ? endDate <= cutoff : new Date(startTime) < end;
      if (!afterStart || !beforeEnd) continue;
      rows.push({
        id: `greek-observance:${sourceId}`, source: 'greek-observance', sourceId, title: titles.el, titles,
        start: startTime, end: endTime, allDay: true, timezone, category, href,
      });
    }
  }

  const direction = period === 'past' ? -1 : 1;
  rows.sort((a, b) => direction * (a.start.localeCompare(b.start) || a.id.localeCompare(b.id, 'en', { numeric: true })));
  return { data: rows.slice(offset, limit == null ? undefined : offset + limit), total: rows.length };
}

module.exports = { list };

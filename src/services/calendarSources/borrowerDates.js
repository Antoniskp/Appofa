const dates = require('../../../lib/borrowers/dates.json');
const { localDateTime, shiftDate } = require('../../../lib/calendar/dates');
const { Location } = require('../../models');

const timezone = 'Europe/Athens';

// National, date-only records. These are never personal case reminders.
async function list({ start, end, view, categories, locationId, selection, period, offset = 0, limit }) {
  const empty = { data: [], total: 0 };
  if (view !== 'public' || (categories && !categories.includes('borrowers'))) return empty;
  if (locationId || (selection && !selection.categories.includes('borrowers'))) {
    const country = await Location.findOne({ where: { slug: 'greece', type: 'country' }, attributes: ['id'] });
    if (!country || !(locationId ? locationId === country.id : selection.locationIds.includes(country.id))) return empty;
  }

  const cutoff = period && localDateTime(period === 'past' ? end : start, timezone).slice(0, 10);
  const rows = dates.flatMap(({ date, source, titles }) => {
    const first = date + 'T00:00:00.000Z';
    const last = shiftDate(date, 1) + 'T00:00:00.000Z';
    if (period === 'upcoming' ? date < cutoff : new Date(last) <= start) return [];
    if (period === 'past' ? date >= cutoff : new Date(first) >= end) return [];
    const sourceId = source + '-' + date;
    return [{
      source: 'borrower-date', id: 'borrower-date:' + sourceId, sourceId, category: 'borrowers',
      title: titles.el, titles, start: first, end: last, timezone, allDay: true,
      href: '/funds#' + sourceId,
    }];
  });
  rows.sort((a, b) => a.start.localeCompare(b.start) * (period === 'past' ? -1 : 1));
  return { data: rows.slice(offset, limit == null ? undefined : offset + limit), total: rows.length };
}

module.exports = { list };

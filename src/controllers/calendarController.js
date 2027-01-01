const { logFailure } = require('../utils/logFailure');
const { Op } = require('sequelize');
const { sequelize, CalendarSubscription, LocationEvent, Location, User } = require('../models');
const { getAncestorLocationIds } = require('../utils/locationUtils');
const { canManage } = require('../services/locationManagementPermissions');
const { listEntries, findNextEventDay } = require('../services/calendarService');
const notificationService = require('../services/notificationService');
const { CALENDAR_CATEGORIES, EVENT_CATEGORIES } = require('../../lib/calendar/categories');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const idOf = value => {
  const id = Number(value);
  if (!/^\d+$/.test(String(value)) || id < 1 || id > 2147483647) fail(400, 'Invalid ID.');
  return id;
};
const text = (value, max, required = false) => {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) fail(400, 'Invalid event text.');
  return value.trim();
};
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) fail(400, 'Use an ISO date with a timezone offset.');
  const calendarDate = value.slice(0, 10);
  if (new Date(`${calendarDate}T00:00:00Z`).toISOString().slice(0, 10) !== calendarDate || Number(value.slice(11, 13)) > 23) fail(400, 'Invalid date.');
  return new Date(value);
}
function mapPin(body) {
  const { mapLat, mapLng } = body;
  if (mapLat === undefined && mapLng === undefined) return {};
  if (mapLat === null && mapLng === null) return { mapLat, mapLng };
  if (!Number.isFinite(mapLat) || Math.abs(mapLat) > 90 || !Number.isFinite(mapLng) || Math.abs(mapLng) > 180) {
    fail(400, 'Choose a valid map point or clear both coordinates.');
  }
  return { mapLat, mapLng };
}
function validate(body) {
  const start = date(body.start), end = date(body.end);
  if (end <= start) fail(400, 'End must be after start.');
  if (typeof body.allDay !== 'boolean') fail(400, 'Invalid all-day setting.');
  const timezone = text(body.timezone, 100, true);
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(start); } catch { fail(400, 'Invalid timezone.'); }
  // All-day dates are floating calendar dates encoded as UTC midnight; end is exclusive.
  if (body.allDay && (start.toISOString().slice(11) !== '00:00:00.000Z' || end.toISOString().slice(11) !== '00:00:00.000Z')) fail(400, 'All-day events require whole dates.');
  const sourceUrl = text(body.sourceUrl, 2048);
  if (sourceUrl) {
    try { const url = new URL(sourceUrl); if (url.protocol !== 'https:' || url.username || url.password) throw new Error(); } catch { fail(400, 'Use an HTTPS link.'); }
  }
  if (!EVENT_CATEGORIES.includes(body.category)) fail(400, 'Invalid category.');
  return { title: text(body.title, 200, true), description: text(body.description, 10000, true), start, end, timezone, allDay: body.allDay,
    venue: text(body.venue, 500), organizer: text(body.organizer, 200), sourceUrl, category: body.category, ...mapPin(body) };
}
const handle = fn => async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try { await fn(req, res); } catch (e) { if (!e.status) logFailure('Calendar error:', e); res.status(e.status || 500).json({ success: false, message: e.status ? e.message : 'Unable to process event.' }); }
};
async function filtersOf(query, user) {
  const view = query.view || 'public';
  if (!['public', 'mine', 'review'].includes(view)) fail(400, 'Invalid view.');
  if (query.category != null && (query.categories != null || query.locationIds != null)) fail(400, 'Invalid calendar filter combination.');
  const split = value => {
    if (value == null) return [];
    if (typeof value !== 'string' || !value) fail(400, 'Invalid calendar selection.');
    return [...new Set(value.split(','))];
  };
  const categories = query.category ? [query.category] : split(query.categories);
  if (categories.some(category => !CALENDAR_CATEGORIES.includes(category))) fail(400, 'Invalid category.');
  let selection;
  if (query.locationIds != null) {
    if (view !== 'public' || query.locationId || query.descendants === 'true') fail(400, 'Invalid calendar filter combination.');
    selection = { categories, locationIds: split(query.locationIds).map(idOf) };
  }
  const locationId = query.locationId ? idOf(query.locationId) : null;
  const descendants = query.descendants === 'true';
  const filters = { view, categories: !selection && categories.length ? categories : undefined, locationId, descendants, selection };
  if (query.localEvents == null) return filters;
  if (query.localEvents !== 'account' || view !== 'public' || locationId || descendants || selection) {
    fail(400, 'Invalid calendar filter combination.');
  }
  if (!user) return { ...filters, localEventLocationIds: [] };

  const [account, subscriptions] = await Promise.all([
    User.findByPk(user.id, { attributes: ['homeLocationId'] }),
    CalendarSubscription.findAll({
      where: { userId: user.id, locationId: { [Op.ne]: null } }, attributes: ['locationId'], raw: true,
    }),
  ]);
  const homeLocationIds = await getAncestorLocationIds(account?.homeLocationId, true);
  const localEventLocationIds = [...new Set([...homeLocationIds, ...subscriptions.map(row => row.locationId)])];
  return { ...filters, localEventLocationIds };
}
async function subscriptionsFor(userId) {
  const rows = await CalendarSubscription.findAll({
    where: { userId },
    include: [{ model: Location, as: 'location', attributes: ['id', 'name', 'name_local'] }],
    order: [['id', 'ASC']],
  });
  return {
    categories: rows.map(row => row.category).filter(Boolean),
    locations: rows.map(row => row.location).filter(Boolean),
  };
}
exports.subscriptions = handle(async (req, res) => {
  res.json({ success: true, data: await subscriptionsFor(req.user.id) });
});
exports.setSubscription = handle(async (req, res) => {
  const { category, locationId, subscribed } = req.body || {};
  if ((category == null) === (locationId == null) || typeof subscribed !== 'boolean') fail(400, 'Choose one calendar subscription.');
  const where = { userId: req.user.id };
  if (category != null) {
    if (!CALENDAR_CATEGORIES.includes(category)) fail(400, 'Invalid category.');
    where.category = category;
  } else {
    where.locationId = idOf(locationId);
    if (subscribed && !await Location.findByPk(where.locationId)) fail(404, 'Location not found.');
  }
  if (subscribed) await CalendarSubscription.bulkCreate([where], { ignoreDuplicates: true });
  else await CalendarSubscription.destroy({ where });
  res.json({ success: true, data: await subscriptionsFor(req.user.id) });
});
exports.list = handle(async (req, res) => {
  const start = date(req.query.start), end = date(req.query.end);
  if (end <= start || end - start > 370 * 86400000) fail(400, 'Choose a date range of up to one year.');
  const complete = req.query.complete === 'true';
  if (complete && end - start > 34 * 86400000) fail(400, 'Complete calendar queries are limited to 34 days.');
  if (req.query.period && !['upcoming', 'past'].includes(req.query.period)) fail(400, 'Invalid period.');
  const page = Math.max(1, Math.min(100, parseInt(req.query.page, 10) || 1));
  const filters = await filtersOf(req.query, req.user);
  const result = await listEntries({ ...filters, start, end, page, complete, period: req.query.period, source: req.query.source }, req.user);
  res.json({ success: true, ...result });
});
exports.nextDay = handle(async (req, res) => {
  const { from } = req.query;
  if (typeof from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(from)) fail(400, 'Use a calendar date.');
  const start = date(`${from}T00:00:00Z`);
  const day = await findNextEventDay(start, await filtersOf(req.query, req.user), req.user);
  res.json({ success: true, day });
});
exports.create = handle(async (req, res) => {
  const locationId = idOf(req.body.locationId);
  if (!await Location.findByPk(locationId)) fail(404, 'Location not found.');
  const values = validate(req.body);
  const data = await LocationEvent.create({ ...values, locationId, authorId: req.user.id, status: await canManage(req.user, locationId) ? 'published' : 'pending' });
  res.status(201).json({ success: true, data });
});
exports.detail = handle(async (req, res) => {
  const data = await LocationEvent.findByPk(idOf(req.params.id), { include: [{ model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug'] }] });
  if (!data) fail(404, 'Event not found.');
  const allowed = await canManage(req.user, data.locationId);
  if (!['published', 'cancelled'].includes(data.status) && data.authorId !== req.user?.id && !allowed) fail(404, 'Event not found.');
  const output = data.toJSON();
  if (!allowed && data.authorId !== req.user?.id) delete output.reviewNote;
  res.json({ success: true, data: output, canManage: allowed, canEdit: allowed || data.authorId === req.user?.id });
});
exports.update = handle(async (req, res) => {
  const data = await sequelize.transaction(async transaction => {
    const event = await LocationEvent.findByPk(idOf(req.params.id), { transaction, lock: transaction.LOCK.UPDATE });
    if (!event) fail(404, 'Event not found.');
    const allowed = await canManage(req.user, event.locationId);
    if (!allowed && event.authorId !== req.user.id) fail(403, 'You cannot change this event.');
    if (req.body.revision !== event.revision) fail(409, 'Event changed. Refresh and try again.');
    let values;
    if (req.body.action) {
      if (!['publish', 'reject', 'cancel'].includes(req.body.action)) fail(400, 'Invalid action.');
      if (req.body.action !== 'cancel' && !allowed) fail(403, 'Moderator approval required.');
      if (req.body.action !== 'cancel' && event.status !== 'pending') fail(409, 'Only pending events can be reviewed.');
      if (req.body.action === 'cancel' && event.status !== 'published') fail(409, 'Only published events can be cancelled.');
      values = {
        status: { publish: 'published', reject: 'rejected', cancel: 'cancelled' }[req.body.action],
        reviewNote: text(req.body.reviewNote, 2000, req.body.action === 'reject'),
      };
    } else { values = { ...validate(req.body), reviewNote: '', status: allowed ? 'published' : 'pending' }; }
    return event.update({ ...values, revision: event.revision + 1 }, { transaction });
  });
  if (req.body.action && data.authorId && data.authorId !== req.user.id) {
    // Notify only after the event transaction commits; delivery failure must not
    // turn a successful review into a failed request that could be retried.
    await notificationService.createNotification({
      userId: data.authorId, actorId: req.user.id, type: 'system_announcement',
      title: { publish: 'Your event was approved', reject: 'Your event needs changes', cancel: 'Your event was cancelled' }[req.body.action],
      body: data.title, actionUrl: `/events/${data.id}`,
      metadata: { kind: 'calendar_review', status: data.status, eventId: data.id },
    }).catch(error => logFailure('Event notification failed:', error));
  }
  res.json({ success: true, data });
});

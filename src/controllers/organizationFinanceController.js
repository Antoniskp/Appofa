const { logFailure } = require('../utils/logFailure');
const { Organization, OrganizationFinanceEntry: Entry } = require('../models');
const { isOrgAdmin } = require('../utils/organizationUtils');
const { normalizePublicHttpUrl } = require('../utils/validators');

const fields = ['id', 'date', 'kind', 'amountCents', 'description', 'sourceUrl', 'published', 'version'];

function fail(status, message, code) {
  throw Object.assign(new Error(message), { status, code });
}

function parseId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647) fail(400, 'Invalid ID.');
  return Number(value);
}

function values(body, organization) {
  const { date, kind, amountCents, description, sourceUrl, published = false } = body || {};
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    fail(400, 'Invalid reporting date.');
  }
  if (!['income', 'expense', 'stateFunding', 'debt'].includes(kind)
      || !Number.isSafeInteger(amountCents) || amountCents < 0 || amountCents > 99999999999999
      || typeof description !== 'string' || !description.trim() || description.length > 300
      || typeof published !== 'boolean' || (published && !organization.isPublic)) {
    fail(400, 'Invalid financial entry.');
  }
  const url = normalizePublicHttpUrl(sourceUrl, 'Source URL', false);
  if (url.error || url.value?.length > 2048) fail(400, 'Invalid source URL.', 'INVALID_SOURCE');
  return { date, kind, amountCents, description: description.trim(), sourceUrl: url.value ?? null, published };
}

function serialize(entry) {
  // PostgreSQL returns BIGINT as a string. Each individual amount fits in a safe integer.
  return Object.fromEntries(fields.map(key => [key, key === 'amountCents' ? Number(entry[key]) : entry[key]]));
}

function handle(action) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const id = parseId(req.params.id);
      const organization = await Organization.findByPk(id, { attributes: ['id', 'isPublic'] });
      if (!organization) fail(404, 'Organization not found.');
      const canManage = await isOrgAdmin(id, req.user?.id, req.user?.role);
      if (!canManage && (req.method !== 'GET' || !organization.isPublic)) fail(403, 'Management access required.');
      const data = await action(organization, canManage, req);
      res.status(req.method === 'POST' ? 201 : 200).json({ success: true, data });
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        return res.status(409).json({ success: false, code: 'DUPLICATE_DEBT', message: 'Debt already recorded for this date.' });
      }
      if (error.name === 'SequelizeOptimisticLockError' || error.status === 409) {
        return res.status(409).json({ success: false, code: 'STALE_ENTRY', message: 'Entry changed. Reload before editing.' });
      }
      if (!error.status) logFailure('Organization finances error:', error);
      res.status(error.status || 500).json({
        success: false, code: error.status ? error.code : undefined,
        message: error.status ? error.message : 'Unable to process financial records.',
      });
    }
  };
}

exports.list = handle(async (organization, canManage) => {
  const entries = await Entry.findAll({
    where: { organizationId: organization.id, ...(!canManage && { published: true }) },
    attributes: fields, order: [['date', 'DESC'], ['id', 'DESC']],
  });
  return { entries: entries.map(serialize), canManage };
});

exports.create = handle(async (organization, _canManage, req) => {
  const entry = await Entry.create({
    ...values(req.body, organization), organizationId: organization.id, authorId: req.user.id,
  });
  return { entry: serialize(entry) };
});

async function findEntry(organization, req) {
  const entry = await Entry.findOne({ where: { id: parseId(req.params.entryId), organizationId: organization.id } });
  if (!entry) fail(404, 'Entry not found.');
  if (entry.version !== req.body?.version) fail(409, 'Entry changed.');
  return entry;
}

exports.update = handle(async (organization, _canManage, req) => {
  const entry = await findEntry(organization, req);
  await entry.update(values(req.body, organization));
  return { entry: serialize(entry) };
});

exports.remove = handle(async (organization, _canManage, req) => {
  const entry = await findEntry(organization, req);
  const removed = await Entry.destroy({ where: { organizationId: organization.id, id: entry.id, version: entry.version } });
  if (!removed) fail(409, 'Entry changed.');
  return { id: entry.id };
});

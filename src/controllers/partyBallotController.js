const { logFailure } = require('../utils/logFailure');
const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Location, Organization, PartyBallot, User } = require('../models');
const { isRepresentative } = require('../utils/organizationUtils');
const { normalizeGreek, transliterateGreek } = require('../utils/greekNormalize');
const { searchPersons } = require('../services/personService');

function fail(status, code) {
  throw Object.assign(new Error(code), { status, code });
}

const validId = id => Number.isSafeInteger(id) && id > 0;
const publicProfile = {
  disabledAt: null, slug: { [Op.ne]: null },
  [Op.or]: [
    { profileVisibility: 'public' },
    // Legacy public placeholders follow the same rule as the people directory.
    { profileVisibility: 'registered', username: null, claimStatus: ['unclaimed', 'pending'] },
  ],
  claimStatus: { [Op.in]: ['unclaimed', 'pending', 'claimed'] },
};

function handle(action) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const id = Number(req.params.id);
      if (!validId(id)) fail(400, 'invalid');
      res.json({ success: true, data: await action(id, req) });
    } catch (error) {
      if (!error.status) logFailure('Party ballot error', error);
      const code = error.status ? error.code : 'failed';
      res.status(error.status || 500).json({ success: false, code, message: 'Unable to process party ballot.' });
    }
  };
}

async function access(id, user, edit, transaction) {
  const party = await Organization.findByPk(id, {
    attributes: ['id', 'type', 'isVerified', 'isPublic'], lock: transaction?.LOCK.UPDATE, transaction,
  });
  if (party?.type !== 'party' || !party.isPublic) fail(404, 'missing');
  if (edit && !await isRepresentative(party, user?.id, transaction)) fail(403, 'denied');
  return party;
}

function person(row) {
  const name = [row.firstNameNative, row.lastNameNative].filter(Boolean).join(' ')
    || [row.firstNameEn, row.lastNameEn].filter(Boolean).join(' ') || row.nickname || row.slug;
  return { personId: row.id, name, slug: row.slug };
}

async function profiles(entries, transaction) {
  const ids = [...new Set(entries.map(entry => entry.personId).filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = await User.findAll({
    where: { ...publicProfile, id: ids }, transaction,
    attributes: ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname'],
  });
  return new Map(rows.map(row => [row.id, person(row)]));
}

exports.search = handle(async (id, req) => {
  await access(id, req.user, true);
  const { search } = req.query;
  if (typeof search !== 'string' || search.trim().length < 2 || search.length > 100) fail(400, 'invalid');
  return (await searchPersons(search, 20, publicProfile)).map(person);
});

// Resolve references on every read so removed or private profiles stay off public lists.
async function present(rows, edit, transaction) {
  const people = await profiles(rows.flatMap(row => [...(row.published || []), ...(edit ? row.draft ?? [] : [])]), transaction);
  const resolve = entries => entries?.map(entry => entry.personId ? people.get(entry.personId) : entry).filter(Boolean) ?? null;
  return rows.map(row => ({
    districtId: row.districtId, publishedAt: row.publishedAt, published: resolve(row.published),
    ...(edit ? { draft: resolve(row.draft), version: row.version } : {}),
  }));
}

exports.read = handle(async (id, req) => {
  const edit = req.query.edit === 'true';
  const party = await access(id, req.user, edit);
  const rows = party.isVerified ? await PartyBallot.findAll({
    where: { organizationId: id, ...(!edit && { publishedAt: { [Op.ne]: null } }) },
    attributes: ['districtId', 'publishedAt', 'published', ...(edit ? ['draft', 'version'] : [])],
  }) : [];
  const districts = await Location.findAll({
    where: { type: 'electoral_district', ...(!edit && { id: rows.map(row => row.districtId) }) },
    attributes: ['id', 'name', 'name_local'], order: [['name_local', 'ASC'], ['name', 'ASC']],
  });
  return { districts, ballots: await present(rows, edit) };
});

function cleanName(value) {
  if (typeof value !== 'string') fail(400, 'invalid');
  const name = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name.length > 100 || !/^\p{L}[\p{L}\p{M} .’'-]*$/u.test(name)) fail(400, 'invalid');
  return name;
}

async function candidates(input, publish, authorId, transaction) {
  if (!Array.isArray(input) || input.length > 100 || (publish && !input.length)) fail(400, 'invalid');
  const entries = input.map(entry => {
    if (validId(entry?.personId)) return { personId: entry.personId };
    if (entry?.personId != null) fail(400, 'invalid');
    return { firstName: cleanName(entry?.firstName), lastName: cleanName(entry?.lastName) };
  });
  const people = await profiles(entries, transaction);
  const ids = new Set();
  const names = new Set();
  for (const { personId } of entries) {
    if (!personId) continue;
    if (!people.has(personId)) fail(400, 'unavailable');
    if (ids.has(personId)) fail(400, 'duplicate');
    ids.add(personId);
    names.add(normalizeGreek(people.get(personId).name.toUpperCase()));
  }
  for (const entry of entries) {
    if (entry.personId) continue;
    const { firstName, lastName } = entry;
    const key = normalizeGreek((firstName + ' ' + lastName).toUpperCase());
    if (names.has(key)) fail(400, 'duplicate');
    names.add(key);
    if (!publish) continue;
    // Do not create credentials, party membership or change an existing person's affiliations.
    const profile = await User.create({
      firstNameNative: firstName, lastNameNative: lastName,
      firstNameEn: transliterateGreek(firstName).slice(0, 100), lastNameEn: transliterateGreek(lastName).slice(0, 100),
      slug: 'person-' + randomUUID(), role: 'viewer', claimStatus: 'unclaimed',
      profileVisibility: 'public', createdByUserId: authorId,
    }, { transaction });
    entry.personId = profile.id;
  }
  return publish ? entries.map(({ personId }) => ({ personId })) : entries;
}

exports.save = handle((organizationId, req) => sequelize.transaction(async transaction => {
  await access(organizationId, req.user, true, transaction);
  const districtId = Number(req.params.districtId);
  if (!validId(districtId) || !await Location.findOne({
    where: { id: districtId, type: 'electoral_district' }, attributes: ['id'], transaction,
  })) fail(400, 'invalid');
  const { version, action, entries } = req.body || {};
  const where = { organizationId, districtId };
  const row = await PartyBallot.findOne({ where, transaction });
  if (version !== (row?.version ?? 0)) fail(409, 'conflict');
  const values = { ...where, version: version + 1, authorId: req.user.id };
  if (action === 'withdraw' && row?.publishedAt) {
    values.draft = row.draft ?? row.published;
    values.published = values.publishedAt = values.publishedById = null;
  } else if (action === 'publish' || action === 'draft') {
    const list = await candidates(entries, action === 'publish', req.user.id, transaction);
    if (action === 'draft') values.draft = list;
    else Object.assign(values, { draft: null, published: list, publishedAt: new Date(), publishedById: req.user.id });
  } else fail(400, 'invalid');
  const saved = row ? await row.update(values, { transaction }) : await PartyBallot.create(values, { transaction });
  return (await present([saved], true, transaction))[0];
}));

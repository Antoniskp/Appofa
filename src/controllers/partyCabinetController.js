const { logFailure } = require('../utils/logFailure');
const { sequelize, GovernmentPosition, Organization, PartyCabinet } = require('../models');
const { isRepresentative } = require('../utils/organizationUtils');

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function handle(action) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) fail(400, 'Invalid party.');
      const data = await action(id, req);
      res.json({ success: true, data });
    } catch (error) {
      if (!error.status) logFailure('Cabinet error', error);
      res.status(error.status || 500).json({
        success: false, message: error.status ? error.message : 'Unable to load the cabinet.',
      });
    }
  };
}

async function checkAccess(id, user, edit, transaction) {
  const party = await Organization.findByPk(id, {
    transaction, lock: transaction?.LOCK.UPDATE, attributes: ['id', 'type', 'isPublic', 'isVerified'],
  });
  if (party?.type !== 'party' || !party.isPublic) fail(404, 'Party not found.');
  if (edit && !await isRepresentative(party, user?.id, transaction)) fail(403, 'Party approval required.');
  return party;
}

function offices(transaction) {
  return GovernmentPosition.findAll({
    where: {
      countryCode: 'GR', scope: 'national', isActive: true,
      positionTypeKey: ['prime_minister', 'minister'],
    },
    attributes: ['slug', 'title', 'titleEn'], order: [['order', 'ASC'], ['id', 'ASC']], transaction,
  });
}

function latest(organizationId, publishedOnly, transaction) {
  return PartyCabinet.findOne({
    where: { organizationId, ...(publishedOnly ? { published: true } : {}) },
    attributes: ['id', 'picks', 'published', 'createdAt'], order: [['id', 'DESC']], transaction,
  });
}

exports.read = handle(async (id, req) => {
  const edit = req.query.edit === 'true';
  const party = await checkAccess(id, req.user, edit);
  const [positions, published, current] = await Promise.all([
    offices(), party.isVerified ? latest(id, true) : null, edit ? latest(id, false) : null,
  ]);
  return { positions, published, ...(edit ? { current } : {}) };
});

exports.save = handle((id, req) => sequelize.transaction(async transaction => {
  await checkAccess(id, req.user, true, transaction);
  const { baseId, picks, publish } = req.body || {};
  const current = await latest(id, false, transaction);
  if (baseId !== (current?.id ?? null)) fail(409, 'Cabinet changed. Reload before editing.');
  const positions = await offices(transaction);
  if (typeof publish !== 'boolean' || !Array.isArray(picks) || picks.length > positions.length || (publish && !picks.length)) {
    fail(400, 'Invalid cabinet.');
  }
  const available = new Set(positions.map(position => position.slug));
  const clean = picks.map(pick => {
    if (!available.delete(pick?.slug) || typeof pick.name !== 'string' || !pick.name.trim() || pick.name.length > 200) {
      fail(400, 'Each office must be valid and have one proposed name.');
    }
    return { slug: pick.slug, name: pick.name.trim() };
  });
  const saved = await PartyCabinet.create({
    organizationId: id, authorId: req.user.id, published: publish, picks: clean,
  }, { transaction });
  return { id: saved.id, createdAt: saved.createdAt, published: saved.published, picks: saved.picks };
}));

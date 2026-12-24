const router = require('express').Router();
const { Op, fn, col } = require('sequelize');
const { User, PersonPick, PersonVote } = require('../models');
const { searchPersons, buildNameSearchWhere } = require('../services/personService');
const { sanitizeForLike } = require('../utils/greekNormalize');
const auth = require('../middleware/auth');
const optionalAuth = require('../middleware/optionalAuth');
const csrf = require('../middleware/csrfProtection');
const checkRole = require('../middleware/checkRole');
const { apiLimiter } = require('../middleware/rateLimiter');

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens' });
const publicPerson = {
  profileVisibility: 'public', slug: { [Op.ne]: null },
  claimStatus: { [Op.in]: ['unclaimed', 'pending', 'claimed'] },
};
const publicUser = {
  profileVisibility: 'public', claimStatus: null, username: { [Op.ne]: null },
};
const eligible = { [Op.or]: [publicPerson, publicUser] };
const person = {
  model: User, as: 'person', required: true, where: eligible,
  attributes: ['id', 'slug', 'username', 'claimStatus', 'photo', 'avatar', 'avatarUrl', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname'],
};

function candidate(record) {
  if (!record) return null;
  const { claimStatus, username, ...profile } = record.get ? record.get({ plain: true }) : record;
  return claimStatus === null ? { ...profile, username } : profile;
}

router.use(apiLimiter, (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/search', auth, async (req, res) => {
  const q = req.query.q;
  if (typeof q !== 'string' || q.trim().length < 2 || q.length > 80) return res.sendStatus(400);
  const term = q.trim().replace(/^@/, '').trim();
  if (term.length < 2) return res.sendStatus(400);
  const like = User.sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
  const [people, users] = await Promise.all([
    searchPersons(term, 10, publicPerson),
    User.findAll({
      where: {
        ...publicUser,
        [Op.or]: [
          { username: { [like]: '%' + sanitizeForLike(term) + '%' } },
          { [Op.and]: term.split(/\s+/).map(buildNameSearchWhere) },
        ],
      },
      attributes: person.attributes, order: [['username', 'ASC']], limit: 10,
    }),
  ]);
  res.json({ people: [...people, ...users].map(candidate) });
});

router.use('/:category', (req, res, next) => {
  const length = { day: 10, month: 7, year: 4 }[req.params.category];
  if (typeof length !== 'number') return res.sendStatus(404);
  // ISO keys separate day, month and year without a scheduled deletion job.
  req.round = calendar.format(new Date()).slice(0, length);
  if (req.method !== 'GET' && req.body?.round !== req.round) return res.sendStatus(409);
  next();
});

async function getPick(round) {
  const pick = await PersonPick.findByPk(round, { include: [person] });
  return candidate(pick?.person);
}

router.get('/:category/pick', async (req, res) => {
  res.json({ round: req.round, pick: await getPick(req.round) });
});

router.get('/:category', optionalAuth, async (req, res) => {
  const round = req.round;
  const count = fn('COUNT', col('PersonVote.voterId'));
  const [pick, vote, leaders] = await Promise.all([
    getPick(round),
    req.user && PersonVote.findOne({ where: { round, voterId: req.user.id }, include: [person] }),
    PersonVote.findAll({
      where: { round }, include: [person], attributes: [[count, 'votes']],
      group: ['person.id'], order: [[count, 'DESC'], [col('person.id'), 'ASC']],
      limit: 10, raw: true, nest: true,
    }),
  ]);
  res.json({
    round, pick, vote: candidate(vote?.person),
    leaders: leaders.map(row => ({ ...row, person: candidate(row.person) })),
  });
});

async function validatePerson(req, res, next) {
  const { personId } = req.body;
  if (!Number.isSafeInteger(personId) || personId < 1 ||
      !await User.findOne({ attributes: ['id'], where: { ...eligible, id: personId } })) {
    return res.sendStatus(400);
  }
  next();
}

router.put('/:category/pick', auth, checkRole('admin'), csrf, validatePerson, async (req, res) => {
  await PersonPick.upsert({ round: req.round, personId: req.body.personId });
  res.json({ success: true });
});

router.delete('/:category/pick', auth, checkRole('admin'), csrf, async (req, res) => {
  await PersonPick.destroy({ where: { round: req.round } });
  res.json({ success: true });
});

router.put('/:category/vote', auth, csrf, validatePerson, async (req, res) => {
  await PersonVote.upsert({ round: req.round, voterId: req.user.id, personId: req.body.personId });
  res.json({ success: true });
});

module.exports = router;

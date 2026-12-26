const verifiedEmail = require('../middleware/verifiedEmail');
const router = require('express').Router();
const { Op, fn, col, literal } = require('sequelize');
const { Article, User, PersonPick, PersonVote } = require('../models');
const { PROFESSION_MAP } = require('../utils/professionTaxonomy');
const { searchPersons, buildNameSearchWhere } = require('../services/personService');
const { sanitizeForLike } = require('../utils/greekNormalize');
const { getDiscoverableVisibilities } = require('../utils/profileVisibility');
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
const attributes = ['id', 'slug', 'username', 'claimStatus', 'photo', 'avatar', 'avatarUrl', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'position', 'professions'];
function visibleUsers(viewer) {
  return {
    profileVisibility: { [Op.in]: getDiscoverableVisibilities(Boolean(viewer)) },
    claimStatus: null, username: { [Op.ne]: null },
  };
}
function eligible(viewer) {
  return { [Op.or]: [publicPerson, visibleUsers(viewer)] };
}
function personJoin(viewer) {
  return { model: User, as: 'person', required: true, where: eligible(viewer), attributes };
}

function candidate(record) {
  if (!record) return null;
  const { claimStatus, username, professions, ...profile } = record.get ? record.get({ plain: true }) : record;
  const [job] = typeof professions === 'string' ? User.build({ professions }, { raw: true }).professions || [] : professions || [];
  if (job) profile.profession = PROFESSION_MAP.get(job.domainId + '/' + job.professionId)?.label;
  return claimStatus === null ? { ...profile, username } : profile;
}

router.use(apiLimiter, (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/search', auth, async (req, res) => {
  const { q = '' } = req.query;
  if (typeof q !== 'string' || q.length > 80) return res.sendStatus(400);
  const term = q.trim().replace(/^@/, '').trim();
  if (term.length < 2) return res.sendStatus(400);
  const like = User.sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
  const [people, users] = await Promise.all([
    searchPersons(term, 10, publicPerson),
    User.findAll({
      where: {
        ...visibleUsers(req.user),
        [Op.or]: [
          { username: { [like]: '%' + sanitizeForLike(term) + '%' } },
          { [Op.and]: term.split(/\s+/).map(buildNameSearchWhere) },
        ],
      },
      attributes, order: [['username', 'ASC']], limit: 10,
    }),
  ]);
  res.json({ people: [...users, ...people].map(candidate) });
});

const periods = { day: 10, month: 7, year: 4 };

router.get('/highlights', optionalAuth, async (req, res) => {
  const today = calendar.format(new Date());
  const [pick, entries] = await Promise.all([
    getPick(today, req.user),
    Promise.all(Object.entries(periods).map(async ([category, length]) => {
      const { leaders: [first, second] } = await standings(today.slice(0, length), req.user, 2);
      return [category, first ? { ...first, tied: first.votes === second?.votes } : null];
    })),
  ]);
  res.json({ pick, leaders: Object.fromEntries(entries) });
});

router.use('/:category', (req, res, next) => {
  const length = periods[req.params.category];
  if (typeof length !== 'number') return res.sendStatus(404);
  // ISO keys separate day, month and year without a scheduled deletion job.
  req.round = calendar.format(new Date()).slice(0, length);
  if (req.method !== 'GET' && req.body?.round !== req.round) return res.sendStatus(409);
  next();
});

async function getPick(round, viewer) {
  const pick = await PersonPick.findByPk(round, { include: [personJoin(viewer)] });
  return candidate(pick?.person);
}

async function standings(round, viewer, limit, withTotals = false) {
  const count = fn('COUNT', col('PersonVote.voterId'));
  const fields = [[count, 'votes']];
  // Window totals include every visible group before the top-ten limit.
  if (withTotals) fields.push([literal('SUM(COUNT(*)) OVER ()'), 'totalVotes'], [literal('COUNT(*) OVER ()'), 'totalCandidates']);
  const rows = await PersonVote.findAll({
    where: { round }, include: [personJoin(viewer)], attributes: fields,
    group: ['person.id'], order: [[count, 'DESC'], [col('person.id'), 'ASC']],
    limit, raw: true, nest: true,
  });
  const leaders = rows.map(row => ({ votes: Number(row.votes), person: candidate(row.person) }));
  if (!withTotals) return { leaders };
  return { leaders, totalVotes: Number(rows[0]?.totalVotes || 0), totalCandidates: Number(rows[0]?.totalCandidates || 0) };
}

router.get('/:category/pick', optionalAuth, async (req, res) => {
  res.json({ round: req.round, pick: await getPick(req.round, req.user) });
});

// Athens is UTC+2 or UTC+3. DST switches after local midnight.
const athensHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', hourCycle: 'h23' });
function closingTime(round) {
  const [year, month, day] = round.split('-').map(Number);
  const nextMonth = month || 12;
  const boundary = day ? Date.UTC(year, month - 1, day + 1) : Date.UTC(year, nextMonth, 1);
  return boundary - Number(athensHour.format(boundary)) * 3600000;
}

async function suggestedPeople() {
  const since = new Date(Date.now() - 30 * 86400000);
  const [stories, picks] = await Promise.all([
    Article.findAll({
      attributes: ['id', 'publishedAt'], where: { status: 'published', type: 'news', newsApprovedAt: { [Op.ne]: null },
        publishedAt: { [Op.between]: [since, new Date()] } },
      include: [{ model: User, as: 'linkedPeople', where: publicPerson, attributes, through: { attributes: [] } }],
      order: [['publishedAt', 'DESC']], limit: 6,
    }),
    PersonPick.findAll({
      where: { updatedAt: { [Op.gte]: since } }, include: [personJoin(null)],
      order: [['updatedAt', 'DESC']], limit: 6,
    }),
  ]);
  const people = [...stories.flatMap(article => article.linkedPeople), ...picks.map(row => row.person)];
  return [...new Map(people.map(person => [person.id, candidate(person)])).values()].slice(0, 8);
}

router.get('/:category', optionalAuth, async (req, res) => {
  const round = req.round;
  const person = personJoin(req.user);
  const [pick, vote, ranking, suggestions] = await Promise.all([
    getPick(round, req.user),
    req.user && PersonVote.findOne({ where: { round, voterId: req.user.id }, include: [person] }),
    standings(round, req.user, 10, true),
    req.user ? suggestedPeople() : [],
  ]);
  res.json({
    round, pick, vote: candidate(vote?.person),
    closesAt: closingTime(round), suggestions,
    ...ranking,
  });
});

async function validatePerson(req, res, next) {
  const { personId } = req.body;
  if (!Number.isSafeInteger(personId) || personId < 1 ||
      !await User.findOne({ attributes: ['id'], where: { ...eligible(req.user), id: personId } })) {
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

router.put('/:category/vote', auth, csrf, verifiedEmail, validatePerson, async (req, res) => {
  await PersonVote.upsert({ round: req.round, voterId: req.user.id, personId: req.body.personId });
  res.json({ success: true });
});

module.exports = router;

const router = require('express').Router();
const { fn, col, UniqueConstraintError } = require('sequelize');
const { CurriculumProposal: Proposal, CurriculumVote: Vote } = require('../models/Curriculum');
const { grades, year, timetable, subjectKey } = require('../data/curriculum');
const auth = require('../middleware/auth');
const optionalAuth = require('../middleware/optionalAuth');
const csrf = require('../middleware/csrfProtection');
const verified = require('../middleware/verifiedEmail');
const { apiLimiter, createLimiter, authVoteLimiter } = require('../middleware/rateLimiter');

const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : '';
const normalize = title => title.toUpperCase().normalize('NFD').replace(/\p{M}/gu, '');
const classrooms = new Map(grades.map(grade => {
  const subjects = new Set();
  const names = new Set();
  for (const track of Object.keys(grade.tracks || { '': true })) {
    for (const { rows } of timetable(grade, track).groups) {
      for (const name of Object.keys(rows)) {
        subjects.add(subjectKey(grade, track, name));
        names.add(normalize(name));
      }
    }
  }
  return [grade.id, { classroom: year + '/' + grade.id, subjects, names }];
}));

router.param('grade', (req, res, next, id) => {
  req.curriculum = classrooms.get(id);
  if (!req.curriculum) return res.status(404).json({ message: 'Άγνωστη τάξη.' });
  next();
});

router.get('/:grade', apiLimiter, optionalAuth, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const where = { classroom: req.curriculum.classroom };
  const [proposals, totals, mine] = await Promise.all([
    Proposal.findAll({ where, attributes: ['id', 'title', 'description'], order: [['id', 'DESC']] }),
    Vote.findAll({
      where, attributes: ['subject', 'choice', [fn('COUNT', col('id')), 'count']],
      group: ['subject', 'choice'], raw: true,
    }),
    req.user ? Vote.findAll({ where: { ...where, userId: req.user.id }, attributes: ['subject', 'choice'] }) : [],
  ]);
  const results = {};
  for (const { subject, choice, count } of totals) {
    results[subject] ??= {};
    results[subject][choice] = Number(count);
  }
  res.json({ proposals, results, mine: Object.fromEntries(mine.map(row => [row.subject, row.choice])) });
});

router.put('/:grade/vote', auth, csrf, verified, authVoteLimiter, async (req, res) => {
  const { classroom, subjects } = req.curriculum;
  const { subject, choice } = req.body || {};
  if (!['required', 'optional', 'no', 'unsure', null].includes(choice) || typeof subject !== 'string') {
    return res.status(400).json({ message: 'Μη έγκυρη ψήφος.' });
  }
  if (!subjects.has(subject)) {
    const id = /^proposal:([1-9]\d{0,8})$/.exec(subject)?.[1];
    if (!id || !await Proposal.count({ where: { classroom, id } })) {
      return res.status(400).json({ message: 'Το μάθημα δεν ανήκει στην τάξη.' });
    }
  }
  const key = { classroom, subject, userId: req.user.id };
  if (choice === null) await Vote.destroy({ where: key });
  else await Vote.upsert({ ...key, choice }, { conflictFields: ['classroom', 'subject', 'userId'] });
  res.json({ success: true });
});

router.post('/:grade/proposals', createLimiter, auth, csrf, verified, async (req, res) => {
  const title = clean(req.body?.title);
  const description = clean(req.body?.description);
  const ids = req.body?.grades ?? [req.params.grade];
  if (title.length < 2 || title.length > 100 || description.length < 10 || description.length > 600 ||
      !Array.isArray(ids) || ids.length > grades.length || !ids.includes(req.params.grade) ||
      !ids.every(id => classrooms.has(id)) || /\0/.test(title + description)) {
    return res.status(400).json({ message: 'Ελέγξτε τίτλο, περιγραφή και τάξεις.' });
  }
  const normalized = normalize(title);
  const targets = [...new Set(ids)].map(id => classrooms.get(id));
  const duplicate = () => res.status(409).json({ message: 'Το μάθημα υπάρχει ήδη σε επιλεγμένη τάξη. Δεν προστέθηκε σε καμία τάξη.' });
  if (targets.some(target => target.names.has(normalized))) return duplicate();
  try {
    await Proposal.bulkCreate(targets.map(({ classroom }) => ({
      classroom, title, description, normalized, userId: req.user.id,
    })));
  } catch (error) {
    if (error instanceof UniqueConstraintError) return duplicate();
    throw error;
  }
  res.status(201).json({ success: true });
});

module.exports = router;

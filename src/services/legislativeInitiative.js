const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { InitiativeSupport, Suggestion, sequelize } = require('../models');

const TYPE = 'legislative_initiative';
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

function field(value, min, max) {
  check(typeof value === 'string' && value.trim().length >= min && value.length <= max,
    `Το πεδίο πρέπει να έχει από ${min} έως ${max} χαρακτήρες.`);
  return value.trim();
}

function normalizeLegislation(input) {
  check(Array.isArray(input?.articles) && input.articles.length >= 1 && input.articles.length <= 30,
    'Χρειάζονται 1 έως 30 άρθρα.');
  const laws = input.laws ?? [];
  check(Array.isArray(laws) && laws.length <= 10, 'Επιτρέπονται έως 10 παραπομπές.');
  return {
    impact: field(input.impact, 10, 3000),
    rationale: field(input.rationale, 10, 10000),
    articles: input.articles.map(article => ({
      title: field(article?.title, 1, 150),
      text: field(article?.text, 10, 10000),
    })),
    laws: laws.map(law => ({
      label: field(law?.label, 1, 200),
      law: field(law?.law, 1, 255),
      unit: field(law?.unit ?? '', 0, 255),
    })),
  };
}

function prepareInitiative(values, input, previous) {
  const wasInitiative = previous?.type === TYPE;
  const nextType = values.type ?? previous?.type;
  if (nextType !== TYPE) {
    check(!wasInitiative && input === undefined, 'Δεν επιτρέπεται η αλλαγή τύπου πρωτοβουλίας.');
    return;
  }
  if (previous && !wasInitiative) {
    check(previous.visibility === 'public' && previous.voteRestriction === 'authenticated',
      'Μόνο δημόσιες προτάσεις χωρίς τοπικό περιορισμό μπορούν να μετατραπούν.');
  }
  const next = { ...previous?.get({ plain: true }), ...values };
  check(!next.organizationId && !next.isOfficialPost && next.visibility === 'public' &&
    next.voteRestriction === 'authenticated', 'Η πρωτοβουλία πρέπει να είναι δημόσια και ανοιχτή σε όλους τους συνδεδεμένους χρήστες.');
  if (input !== undefined || !wasInitiative) values.legislation = normalizeLegislation(input);
  if (!wasInitiative || next.title !== previous.title || next.body !== previous.body ||
      !isDeepStrictEqual(values.legislation ?? previous.legislation, previous.legislation)) {
    values.supportRevision = randomUUID();
  }
}

async function supportSummary(post, userId, transaction) {
  const where = { suggestionId: post.id, revision: post.supportRevision };
  const supportCount = await InitiativeSupport.count({ where, transaction });
  const supported = userId && await InitiativeSupport.findOne({ where: { ...where, userId }, transaction });
  return { supportCount, supported: Boolean(supported), score: supportCount };
}

async function setSupport(req, res) {
  try {
    const id = Number(req.params.id);
    const { revision, supported } = req.body;
    check(Number.isSafeInteger(id) && id > 0 && typeof supported === 'boolean', 'Μη έγκυρο αίτημα.');
    const data = await sequelize.transaction(async transaction => {
      const post = await Suggestion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      check(post?.type === TYPE && post.visibility === 'public', 'Δεν βρέθηκε πρωτοβουλία.', 404);
      check(revision && post.supportRevision === revision, 'Το κείμενο άλλαξε. Ανανεώστε τη σελίδα και διαβάστε το ξανά.', 409);
      const where = { suggestionId: id, userId: req.user.id };
      if (supported) {
        check(['open', 'under_review'].includes(post.status), 'Η πρωτοβουλία έχει κλείσει.', 409);
        await InitiativeSupport.upsert({ ...where, revision }, { transaction });
      } else {
        await InitiativeSupport.destroy({ where, transaction });
      }
      return supportSummary(post, req.user.id, transaction);
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false,
      message: error.status ? error.message : 'Η υποστήριξη δεν αποθηκεύτηκε.' });
  }
}

module.exports = { TYPE, prepareInitiative, supportSummary, setSupport };

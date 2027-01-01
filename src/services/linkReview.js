const { LinkReview, User, Suggestion, Solution, sequelize } = require('../models');
const { syncTags } = require('../utils/tagUtils');

const internal = new Set(['appofasi.gr', 'www.appofasi.gr']);
if (process.env.SITE_URL) internal.add(new URL(process.env.SITE_URL).hostname);

function hasExternalLink(value) {
  if (typeof value !== 'string') return false;
  const tokens = value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '')
    .match(/(?:https?:\/\/|\/\/)[^\s<>"']+|(?:[\p{L}\d-]{1,63}\.)+(?:[\p{L}]{2,63}|xn--[\w-]+)(?::\d+)?(?:[/?#][^\s<>"']*)?/giu);
  return tokens?.some(token => {
    try {
      const url = new URL(/^https?:/i.test(token)
        ? token : 'https://' + token.replace(/^\/\//, ''));
      return !internal.has(url.hostname.replace(/\.$/, ''));
    } catch {
      return true;
    }
  }) || false;
}

function hasSubmissionLink(submission) {
  const { values, tags } = submission;
  const text = [values.title, values.body, values.category,
    values.legislation?.impact, values.legislation?.rationale,
    ...(values.legislation?.articles || []).flatMap(article => [article.title, article.text]),
    ...(values.legislation?.laws || []).map(law => law.label),
    ...(values.photos || []).map(photo => photo.caption),
    ...(Array.isArray(tags) ? tags : [])];
  return text.some(hasExternalLink);
}

function isVerifiedAdmin(user) {
  return user?.role === 'admin' && user.emailVerified === true && !user.disabledAt;
}

function logAdminLinkPublication(user, kind, publishedId, reviewId = null) {
  console.info('[audit] admin_link_publication', {
    actorId: user.id, kind, publishedId, reviewId,
    timestamp: new Date().toISOString(),
  });
}

function auditAdminLinkPublication(user, submission, publishedId) {
  if (isVerifiedAdmin(user) && hasSubmissionLink(submission)) {
    logAdminLinkPublication(user, submission.kind, publishedId);
  }
}

async function queueLink(user, submission, res) {
  if (!hasSubmissionLink(submission) || isVerifiedAdmin(user)) return false;
  const authorId = user.id;
  if (await LinkReview.findOne({ where: { authorId, approved: true }, attributes: ['id'] })) return false;

  await LinkReview.create({ authorId, submission });
  res.status(202).json({
    success: true, pendingReview: true,
    message: 'Η υποβολή σας περιέχει εξωτερικό σύνδεσμο και περιμένει έγκριση.',
  });
  return true;
}

async function list(req, res) {
  const data = await LinkReview.findAll({
    where: { approved: false }, order: [['id', 'ASC']], limit: 50,
  });
  res.set('Cache-Control', 'no-store').json({ success: true, data });
}

async function decide(req, res) {
  const { decision } = req.body || {};
  if (!/^[1-9]\d*$/.test(req.params.id)) return res.sendStatus(400);
  if (!['approve', 'reject'].includes(decision)) return res.sendStatus(400);
  const status = await sequelize.transaction(async transaction => {
    const options = { transaction, lock: transaction.LOCK.UPDATE };
    const row = await LinkReview.findOne({ where: { id: req.params.id, approved: false }, ...options });
    if (!row) return 404;
    const selfReview = row.authorId === req.user.id;
    if (selfReview && (decision !== 'approve' || !isVerifiedAdmin(req.user))) return 403;
    if (decision === 'reject') {
      await row.destroy({ transaction });
      return 200;
    }

    const author = await User.findByPk(row.authorId, options);
    if (!author?.emailVerified || author.disabledAt) return 409;
    if (selfReview && !isVerifiedAdmin(author)) return 403;
    const { kind, values, tags, targetId, version } = row.submission;
    let publishedId;
    if (kind === 'solution') {
      const parent = await Suggestion.findByPk(values.suggestionId, options);
      if (!parent || ['implemented', 'rejected'].includes(parent.status)) return 409;
      publishedId = (await Solution.create(values, { transaction })).id;
    } else {
      let post;
      if (kind === 'edit') {
        post = await Suggestion.findByPk(targetId, options);
        if (!post || post.authorId !== row.authorId || post.updatedAt.toISOString() !== version) return 409;
        if (!await require('./pollAudience').canReport(row.authorId, values, post, transaction)) return 403;
        if (await require('./pollAudience').proposalLocked(post, values, transaction)) return 409;
        await post.update(values, { transaction });
      } else {
        if (!await require('./pollAudience').canReport(row.authorId, values, null, transaction)) return 403;
        post = await Suggestion.create(values, { transaction });
      }
      if (tags !== undefined) await syncTags('suggestion', post.id, tags, transaction);
      publishedId = post.id;
    }
    if (selfReview) {
      // The exception follows the admin role, not the account after demotion.
      // Do not create a permanent independent approval marker for self-review.
      await row.destroy({ transaction });
      transaction.afterCommit(() => logAdminLinkPublication(req.user, kind, publishedId, row.id));
    } else {
      // Keep only the account's independent approval marker.
      await row.update({ approved: true, submission: null }, { transaction });
    }
    return 200;
  });
  if (status !== 200) return res.status(status).json({ success: false, message: 'Η απόφαση δεν ήταν δυνατή. Ελέγξτε την υποβολή και τον λογαριασμό.' });
  return res.json({ success: true });
}

module.exports = { queueLink, hasExternalLink, auditAdminLinkPublication, list, decide };

const { logFailure } = require('../utils/logFailure');
const { fn, col } = require('sequelize');
const {
  Report, Message, User, PersonRemovalRequest, TikTokCreator, PlatformFeedback, FoundingInterest,
} = require('../models');
const { listRegistrations } = require('./candidateRegistrationService');

async function summary(model, where = { status: 'pending' }, timestamp = 'createdAt') {
  const row = await model.findOne({
    attributes: [[fn('COUNT', col('*')), 'count'], [fn('MIN', col(timestamp)), 'oldestAt']],
    where, raw: true,
  });
  return { count: Number(row.count), oldestAt: row.oldestAt };
}

async function pendingReports() {
  const { count, rows } = await Report.findAndCountAll({
    where: { status: 'pending' }, attributes: ['id', 'createdAt'],
    order: [['createdAt', 'ASC'], ['id', 'ASC']], limit: 5, raw: true,
  });
  return { count, oldestAt: rows[0]?.createdAt ?? null, reports: rows };
}

async function campaigns(viewer) {
  // Keep the same candidate visibility and source filters as the review page.
  const { registrations, pagination } = await listRegistrations({
    viewer, status: 'submitted', order: 'asc', limit: 1,
  });
  return { count: pagination.totalItems, oldestAt: registrations[0]?.createdAt ?? null };
}

async function signatures() {
  const { count, rows } = await FoundingInterest.findAndCountAll({
    where: { wantsToSign: true, signingStatus: 'requested' },
    include: [{ model: User, as: 'participant', attributes: [], required: true }],
    attributes: ['createdAt'], order: [['createdAt', 'ASC']], limit: 1,
  });
  return { count, oldestAt: rows[0]?.createdAt ?? null };
}

async function getAdminQueues(viewer) {
  const loaders = {
    '/admin/reports': pendingReports,
    '/admin/messages': () => summary(Message),
    '/admin/persons/claims': () => summary(User, { claimStatus: 'pending' }, 'claimRequestedAt'),
    '/admin/removal-requests': () => summary(PersonRemovalRequest),
    '/admin/candidates': () => campaigns(viewer),
    '/admin/creators': () => summary(TikTokCreator),
  };
  if (viewer.role === 'admin') {
    loaders['/admin/feedback'] = () => summary(PlatformFeedback);
    loaders['/admin/founding-initiative'] = signatures;
  }

  return Object.fromEntries(await Promise.all(Object.entries(loaders).map(async ([path, load]) => {
    try {
      return [path, await load()];
    } catch (error) {
      logFailure('Could not summarize queue', error);
      return [path, { count: null, oldestAt: null }];
    }
  })));
}

module.exports = { getAdminQueues };

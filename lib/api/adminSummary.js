import { messageAPI } from './messages.js';
import { personAPI } from './persons.js';
import { personRemovalRequestAPI } from './personRemovalRequests.js';
import { reportAPI } from './reports.js';
import { candidateRegistrationAPI } from './candidateRegistrations.js';
import { feedbackAPI } from './platformFeedback.js';
import { foundingInitiativeAPI } from './foundingInitiative.js';
import { tiktokCreatorAPI } from './tiktokCreators.js';

function queue(count, oldestAt, extra) {
  return { count: Number.isSafeInteger(count) && count >= 0 ? count : null, oldestAt: oldestAt ?? null, ...extra };
}

function fromList(response, items, dateField = 'createdAt', extra) {
  if (response?.success === false) return queue(null);
  const pagination = response?.data?.pagination;
  return queue(pagination?.total ?? pagination?.totalItems, items?.[0]?.[dateField], extra);
}

export const adminSummaryAPI = {
  async getQueues(role) {
    const first = { page: 1, limit: 1, order: 'asc' };
    const pending = { ...first, status: 'pending' };
    const requests = {
      '/admin/reports': async () => {
        const response = await reportAPI.getAll({ ...pending, limit: 5 });
        const reports = response?.data?.reports;
        return fromList(response, reports, 'createdAt', { reports });
      },
      '/admin/messages': async () => {
        const response = await messageAPI.getAll({ status: 'pending', limit: 1, order: 'asc' });
        return fromList(response, response?.data?.messages);
      },
      '/admin/persons/claims': async () => {
        const response = await personAPI.getPendingClaims({ page: 1, limit: 1 });
        return fromList(response, response?.data?.profiles, 'claimRequestedAt');
      },
      '/admin/removal-requests': async () => {
        const response = await personRemovalRequestAPI.getAll(pending);
        return fromList(response, response?.data?.requests);
      },
      '/admin/candidates': async () => {
        const response = await candidateRegistrationAPI.getAll({ ...first, status: 'submitted' });
        return fromList(response, response?.data?.registrations);
      },
      '/admin/creators': async () => {
        const { data } = await tiktokCreatorAPI.getReviewQueue({ status: 'pending', limit: 1 });
        return queue(data?.total, data?.creators?.[0]?.createdAt);
      },
    };
    if (role === 'admin') {
      requests['/admin/feedback'] = async () => {
        const response = await feedbackAPI.list('review', { status: 'pending', summary: true });
        return queue(response.total, response.oldestAt);
      };
      requests['/admin/founding-initiative'] = async () => {
        const response = await foundingInitiativeAPI.listInterests(1, 'requested', { summary: true });
        return queue(response.total, response.oldestAt);
      };
    }

    const entries = await Promise.all(Object.entries(requests).map(async ([path, load]) => {
      try { return [path, await load()]; }
      catch { return [path, queue(null)]; }
    }));
    return Object.fromEntries(entries);
  },
};

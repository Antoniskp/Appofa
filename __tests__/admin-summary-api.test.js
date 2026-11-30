jest.mock('../lib/api/reports.js', () => ({ reportAPI: { getAll: jest.fn() } }));
jest.mock('../lib/api/messages.js', () => ({ messageAPI: { getAll: jest.fn() } }));
jest.mock('../lib/api/persons.js', () => ({ personAPI: { getPendingClaims: jest.fn() } }));
jest.mock('../lib/api/personRemovalRequests.js', () => ({ personRemovalRequestAPI: { getAll: jest.fn() } }));
jest.mock('../lib/api/candidateRegistrations.js', () => ({ candidateRegistrationAPI: { getAll: jest.fn() } }));
jest.mock('../lib/api/platformFeedback.js', () => ({ feedbackAPI: { list: jest.fn() } }));
jest.mock('../lib/api/foundingInitiative.js', () => ({ foundingInitiativeAPI: { listInterests: jest.fn() } }));
jest.mock('../lib/api/tiktokCreators.js', () => ({ tiktokCreatorAPI: { getReviewQueue: jest.fn() } }));

const { reportAPI } = require('../lib/api/reports.js');
const { messageAPI } = require('../lib/api/messages.js');
const { personAPI } = require('../lib/api/persons.js');
const { personRemovalRequestAPI } = require('../lib/api/personRemovalRequests.js');
const { candidateRegistrationAPI } = require('../lib/api/candidateRegistrations.js');
const { feedbackAPI } = require('../lib/api/platformFeedback.js');
const { foundingInitiativeAPI } = require('../lib/api/foundingInitiative.js');
const { tiktokCreatorAPI } = require('../lib/api/tiktokCreators.js');
const { adminSummaryAPI } = require('../lib/api/adminSummary.js');

const oldestAt = '2026-11-15T12:00:00Z';

beforeEach(() => {
  jest.clearAllMocks();
  reportAPI.getAll.mockResolvedValue({ data: { pagination: { total: 4 }, reports: [{ id: 2, createdAt: oldestAt }] } });
  messageAPI.getAll.mockResolvedValue({ data: { pagination: { total: 2 }, messages: [{ createdAt: oldestAt }] } });
  personAPI.getPendingClaims.mockResolvedValue({ data: { pagination: { totalItems: 3 }, profiles: [{ claimRequestedAt: oldestAt }] } });
  personRemovalRequestAPI.getAll.mockResolvedValue({ data: { pagination: { total: 1 }, requests: [{ createdAt: oldestAt }] } });
  candidateRegistrationAPI.getAll.mockResolvedValue({ data: { pagination: { totalItems: 6 }, registrations: [{ createdAt: oldestAt }] } });
  feedbackAPI.list.mockResolvedValue({ total: 7, oldestAt });
  foundingInitiativeAPI.listInterests.mockResolvedValue({ total: 8, oldestAt });
  tiktokCreatorAPI.getReviewQueue.mockResolvedValue({ data: { total: 9, creators: [{ createdAt: oldestAt }] } });
});

test('fetches the count and oldest timestamp for each dashboard queue', async () => {
  const queues = await adminSummaryAPI.getQueues('admin');
  expect(queues).toEqual({
    '/admin/reports': { count: 4, oldestAt, reports: [{ id: 2, createdAt: oldestAt }] },
    '/admin/messages': { count: 2, oldestAt },
    '/admin/persons/claims': { count: 3, oldestAt },
    '/admin/removal-requests': { count: 1, oldestAt },
    '/admin/candidates': { count: 6, oldestAt },
    '/admin/creators': { count: 9, oldestAt },
    '/admin/feedback': { count: 7, oldestAt },
    '/admin/founding-initiative': { count: 8, oldestAt },
  });
  expect(messageAPI.getAll).toHaveBeenCalledWith({ status: 'pending', limit: 1, order: 'asc' });
  expect(tiktokCreatorAPI.getReviewQueue).toHaveBeenCalledWith({ status: 'pending', limit: 1 });
  expect(foundingInitiativeAPI.listInterests).toHaveBeenCalledWith(1, 'requested', { summary: true });
});

test('keeps unavailable queues distinct from empty queues and skips admin-only data for moderators', async () => {
  reportAPI.getAll.mockRejectedValue(new Error('Offline'));
  messageAPI.getAll.mockResolvedValue({ data: { pagination: { total: 0 } } });
  personAPI.getPendingClaims.mockResolvedValue({ data: { pagination: {} } });
  const queues = await adminSummaryAPI.getQueues('moderator');
  expect(queues['/admin/reports'].count).toBeNull();
  expect(queues['/admin/messages'].count).toBe(0);
  expect(queues['/admin/persons/claims'].count).toBeNull();
  expect(queues['/admin/candidates'].count).toBe(6);
  expect(feedbackAPI.list).not.toHaveBeenCalled();
  expect(foundingInitiativeAPI.listInterests).not.toHaveBeenCalled();
});

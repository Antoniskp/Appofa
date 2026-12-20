const express = require('express');
const request = require('supertest');
const { sequelize, User, Report, Message, PlatformFeedback } = require('../src/models');
const { generateToken } = require('../src/services/authService');
const { adminSummaryAPI } = require('../lib/api/adminSummary');
const { apiRequest } = require('../lib/api/client');

jest.mock('../lib/api/client', () => ({ apiRequest: jest.fn() }));

const app = express();
app.use('/api/admin', require('../src/routes/adminRoutes'));
const tokens = {};
const getQueues = role => request(app).get('/api/admin/queues').set('Authorization', 'Bearer ' + tokens[role]);

beforeAll(async () => {
  await sequelize.sync({ force: true });
  for (const role of ['admin', 'moderator', 'viewer']) {
    const user = await User.create({ username: role, email: role + '@example.com', role });
    tokens[role] = generateToken(user);
    if (role === 'admin') {
      await PlatformFeedback.create({ authorId: user.id, requestId: require('node:crypto').randomUUID(), type: 'bug', title: 'Example' });
    }
  }
  await User.create({ username: 'claim', email: 'claim@example.com', claimStatus: 'pending' });
  await Message.create({ subject: 'Contact', message: 'Test' });
  await Report.bulkCreate(Array.from({ length: 7 }, (_, i) => ({
    contentType: 'article', contentId: i + 1, category: 'other', message: 'Test',
    createdAt: new Date(2026, 0, 7 - i), status: i === 6 ? 'reviewed' : 'pending',
  })));
});
afterAll(() => sequelize.close());

test('loads all queues in one request with only the oldest five pending report previews', async () => {
  const response = await getQueues('admin').expect(200);
  expect(response.headers['cache-control']).toContain('no-store');
  apiRequest.mockResolvedValue(response.body);
  const queues = await adminSummaryAPI.getQueues();
  expect(apiRequest).toHaveBeenCalledTimes(1);
  expect(apiRequest).toHaveBeenCalledWith('/api/admin/queues');
  expect(Object.keys(queues)).toHaveLength(8);
  expect(queues['/admin/reports'].count).toBe(6);
  expect(queues['/admin/reports'].reports.map(r => r.id)).toEqual([6, 5, 4, 3, 2]);
  expect(Object.keys(queues['/admin/reports'].reports[0]).sort()).toEqual(['createdAt', 'id']);
  for (const name of ['messages', 'feedback', 'persons/claims']) expect(queues['/admin/' + name].count).toBe(1);
  for (const name of ['candidates', 'founding-initiative', 'creators', 'removal-requests']) {
    expect(queues['/admin/' + name]).toEqual({ count: 0, oldestAt: null });
  }
});

test('limits queues by authenticated role', async () => {
  await getQueues('viewer').expect(403);
  const { body } = await getQueues('moderator').expect(200);
  expect(Object.keys(body.data)).toHaveLength(6);
  expect(body.data['/admin/feedback']).toBeUndefined();
  expect(body.data['/admin/founding-initiative']).toBeUndefined();
});

test('isolates a failed queue and distinguishes it from zero', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const query = jest.spyOn(Message, 'findOne').mockRejectedValueOnce(new Error('Unavailable'));
  try {
    const { body } = await getQueues('admin').expect(200);
    expect(body.data['/admin/messages'].count).toBeNull();
    expect(body.data['/admin/feedback'].count).toBe(1);
  } finally {
    query.mockRestore();
    log.mockRestore();
  }
});

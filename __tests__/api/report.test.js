const request = require('supertest');
const { sequelize, User, Report } = require('../../src/models');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../../src/config/securityHeaders');

const authRoutes = require('../../src/routes/authRoutes');
const reportRoutes = require('../../src/routes/reportRoutes');

const app = express();
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);

describe('Report API', () => {
  let adminToken, adminUserId;
  let viewerToken, viewerUserId;

  const csrfToken = 'test-csrf-token-reports';

  const csrfHeaders = (userId, authToken) => {
    const { storeCsrfToken } = require('../../src/utils/csrf');
    storeCsrfToken(csrfToken, userId);
    return {
      Cookie: [`csrf_token=${csrfToken}`, `auth_token=${authToken}`],
      'x-csrf-token': csrfToken,
    };
  };

  const publicCsrfHeaders = () => ({});

  it('supports oldest-first ordering for the pending review queue', async () => {
    const created = await Report.bulkCreate([
      { contentType: 'article', contentId: 901, category: 'spam', status: 'pending', createdAt: new Date('2020-01-01') },
      { contentType: 'article', contentId: 902, category: 'spam', status: 'pending', createdAt: new Date('2010-01-01') },
    ]);
    try {
      const res = await request(app).get('/api/reports?status=pending&order=asc&limit=100')
        .set('Cookie', [`auth_token=${adminToken}`]);
      expect(res.status).toBe(200);
      const dates = res.body.data.reports.map((report) => new Date(report.createdAt).getTime());
      expect(dates).toEqual([...dates].sort((a, b) => a - b));
      expect(res.body.data.reports[0].contentId).toBe(902);
    } finally {
      await Report.destroy({ where: { id: created.map((report) => report.id) } });
    }
  });

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    const registerAndLogin = async (username, role) => {
      await request(app).post('/api/auth/register').send({ age16Confirmed: true, termsVersion: '2027-01',
        username,
        email: `${username}@test.com`,
        password: 'Test1234!',
      });
      const user = await User.findOne({ where: { username } });
      if (role !== 'viewer') {
        await User.update({ role }, { where: { id: user.id } });
      }
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: `${username}@test.com`, password: 'Test1234!' });
      const authCookie = loginRes.headers['set-cookie'].find((c) => c.startsWith('auth_token='));
      const token = authCookie.split(';')[0].replace('auth_token=', '');
      return { token, id: user.id };
    };

    ({ token: adminToken, id: adminUserId } = await registerAndLogin('report_admin', 'admin'));
    ({ token: viewerToken, id: viewerUserId } = await registerAndLogin('report_viewer', 'viewer'));
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ── POST /api/reports ─────────────────────────────────────────────────────

  describe('POST /api/reports', () => {
    it('queues vote manipulation reports for moderators to review', async () => {
      const body = { contentType: 'poll', contentId: 271, category: 'vote_manipulation', message: 'Suspected duplicate ballots.' };
      const headers = csrfHeaders(viewerUserId, viewerToken);
      expect((await request(app).post('/api/reports').set(headers).send({ ...body, contentType: 'article' })).status).toBe(400);
      const submission = await request(app).post('/api/reports').set(headers).send(body);
      expect(submission.status).toBe(201);
      const reportId = submission.body.data.report.id;
      try {
        const queue = await request(app).get('/api/reports?status=pending&contentType=poll').set(csrfHeaders(adminUserId, adminToken));
        expect(queue.body.data.reports).toContainEqual(expect.objectContaining({ id: reportId, category: 'vote_manipulation', status: 'pending' }));
      } finally {
        await Report.destroy({ where: { id: reportId } });
      }
    });

    it('201 — unauthenticated user can submit a report', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set(publicCsrfHeaders())
        .send({
          contentType: 'article',
          contentId: 1,
          category: 'spam',
          reporterName: 'Anonymous User',
          reporterEmail: 'anon@example.com',
          message: 'This is spam.',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('pending');
    });

    it('201 — authenticated user can submit a report', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set(csrfHeaders(viewerUserId, viewerToken))
        .send({
          contentType: 'person',
          contentId: 2,
          category: 'misinformation',
          message: 'False info.',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('400 — missing required fields (unauthenticated, no name/email)', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set(publicCsrfHeaders())
        .send({
          contentType: 'article',
          contentId: 1,
          category: 'spam',
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('400 — invalid contentType', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set(publicCsrfHeaders())
        .send({
          contentType: 'invalid_type',
          contentId: 1,
          category: 'spam',
          reporterName: 'Test',
          reporterEmail: 'test@example.com',
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('409 — duplicate pending report from same email', async () => {
      // First report
      await request(app)
        .post('/api/reports')
        .set(publicCsrfHeaders())
        .send({
          contentType: 'poll',
          contentId: 5,
          category: 'harassment',
          reporterName: 'Dup User',
          reporterEmail: 'dup@example.com',
        });
      // Duplicate
      const res = await request(app)
        .post('/api/reports')
        .set(publicCsrfHeaders())
        .send({
          contentType: 'poll',
          contentId: 5,
          category: 'harassment',
          reporterName: 'Dup User',
          reporterEmail: 'dup@example.com',
        });
      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });
  });

  // ── GET /api/reports ──────────────────────────────────────────────────────

  describe('GET /api/reports', () => {
    it('200 — admin can get paginated list', async () => {
      const res = await request(app)
        .get('/api/reports')
        .set({ Cookie: `auth_token=${adminToken}` });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.reports)).toBe(true);
      expect(res.body.data.pagination).toBeDefined();
    });

    it('403 — non-admin (viewer) is rejected', async () => {
      const res = await request(app)
        .get('/api/reports')
        .set({ Cookie: `auth_token=${viewerToken}` });
      expect(res.status).toBe(403);
    });

    it('401 — unauthenticated is rejected', async () => {
      const res = await request(app).get('/api/reports');
      expect(res.status).toBe(401);
    });
  });

  // ── POST /api/reports/:id/review ──────────────────────────────────────────

  describe('POST /api/reports/:id/review', () => {
    let reportId;

    beforeAll(async () => {
      const record = await Report.create({
        contentType: 'comment',
        contentId: 10,
        category: 'inappropriate_content',
        reporterName: 'Reviewer Test',
        reporterEmail: 'rev@example.com',
        status: 'pending',
      });
      reportId = record.id;
    });

    it('200 — admin can dismiss a report', async () => {
      const res = await request(app)
        .post(`/api/reports/${reportId}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'dismiss', adminNotes: 'Not a violation.' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('dismissed');
    });

    it('200 — admin can action a report', async () => {
      const record2 = await Report.create({
        contentType: 'article',
        contentId: 20,
        category: 'spam',
        reporterName: 'Action Test',
        reporterEmail: 'action@example.com',
        status: 'pending',
      });
      const res = await request(app)
        .post(`/api/reports/${record2.id}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'action' });
      expect(res.status).toBe(200);
      expect(res.body.data.report.status).toBe('actioned');
    });

    it('200 — admin can mark a report as reviewed', async () => {
      const record = await Report.create({
        contentType: 'article',
        contentId: 30,
        category: 'spam',
        reporterName: 'Reviewed Test',
        reporterEmail: 'reviewed@example.com',
        status: 'pending',
      });
      const res = await request(app)
        .post(`/api/reports/${record.id}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'mark_reviewed', adminNotes: 'Needs further review.' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('reviewed');
    });

    it('200 — admin can reopen a dismissed report', async () => {
      const record = await Report.create({
        contentType: 'comment',
        contentId: 40,
        category: 'harassment',
        reporterName: 'Reopen Test',
        reporterEmail: 'reopen@example.com',
        status: 'dismissed',
        adminNotes: 'Old notes',
        reviewedBy: adminUserId,
        reviewedAt: new Date(),
      });
      const res = await request(app)
        .post(`/api/reports/${record.id}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'reopen' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('pending');
      expect(res.body.data.report.adminNotes).toBeNull();
      expect(res.body.data.report.reviewedBy).toBeNull();
      expect(res.body.data.report.reviewedAt).toBeNull();
    });

    it('200 — admin can update notes without changing status', async () => {
      const record = await Report.create({
        contentType: 'poll',
        contentId: 50,
        category: 'misinformation',
        reporterName: 'Notes Test',
        reporterEmail: 'notes@example.com',
        status: 'actioned',
        reviewedBy: adminUserId,
        reviewedAt: new Date(),
      });
      const res = await request(app)
        .post(`/api/reports/${record.id}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'update_notes', adminNotes: 'Updated admin notes.' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('actioned');
      expect(res.body.data.report.adminNotes).toBe('Updated admin notes.');
    });

    it('400 — invalid action is rejected', async () => {
      const res = await request(app)
        .post(`/api/reports/${reportId}/review`)
        .set(csrfHeaders(adminUserId, adminToken))
        .send({ action: 'invalid_action' });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('403 — non-admin (viewer) is rejected', async () => {
      const res = await request(app)
        .post(`/api/reports/${reportId}/review`)
        .set(csrfHeaders(viewerUserId, viewerToken))
        .send({ action: 'dismiss' });
      expect(res.status).toBe(403);
    });
  });
});

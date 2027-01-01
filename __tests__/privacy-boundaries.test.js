const express = require('express');
const request = require('supertest');
const { sequelize, User } = require('../src/models');
const { guestPollKey } = require('../src/utils/guestPollKey');
const app = express();
app.use(express.json());
app.use('/api/persons', require('../src/routes/personRoutes'));
app.use('/api/users/:id/political-affiliations', require('../src/routes/politicalAffiliationRoutes'));
app.use('/api/auth', require('../src/routes/authRoutes'));

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret-for-privacy-boundaries';
  await sequelize.sync({ force: true });
});
afterAll(() => sequelize.close());

test('password registration requires both the current terms and age declaration', async () => {
  for (const fields of [{ age16Confirmed: true }, { termsVersion: '2027-01' }]) {
    await request(app).post('/api/auth/register').send({
      email: 'privacy@example.org', password: 'TestPass123!', ...fields,
    }).expect(400);
  }
  expect(await User.count()).toBe(0);
});

test('person directory, search and affiliation reads respect visibility and omit account fields', async () => {
  const person = await User.create({
    username: 'privacysample', slug: 'privacy-sample', claimStatus: 'claimed', firstNameEn: 'PrivacySample',
    email: 'private@example.org', password: 'Private1234', profileVisibility: 'hidden',
  });
  const path = '/api/users/' + person.id + '/political-affiliations';
  for (const visibility of ['hidden', 'registered']) {
    await person.update({ profileVisibility: visibility });
    await request(app).get(path).expect(404);
    await request(app).get('/api/persons/privacy-sample').expect(404);
    for (const route of ['', '/search', '/unified-search']) {
      const result = await request(app).get('/api/persons' + route + '?search=PrivacySample').expect(200);
      expect(result.text).not.toContain('privacy-sample');
    }
  }
  await person.update({ profileVisibility: 'public' });
  await request(app).get(path).expect(200);
  for (const route of ['/api/persons', '/api/persons/privacy-sample']) {
    const result = await request(app).get(route).expect(200);
    expect(result.text).toContain('privacy-sample');
    expect(result.text).not.toMatch(/private@example|password|sessionVersion|claimToken|mobileTel|AccessToken/);
  }
});

test('guest references are scoped to a poll and normalize mapped IPv4 addresses', () => {
  expect(guestPollKey(1, '::ffff:192.0.2.1')).toBe(guestPollKey('1', '192.0.2.1'));
  expect(guestPollKey(1, '192.0.2.1')).not.toBe(guestPollKey(2, '192.0.2.1'));
});

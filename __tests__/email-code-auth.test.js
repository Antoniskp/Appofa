const { getSignInStats } = require('../src/services/signInStats');
const request = require('supertest');
const express = require('express');

jest.mock('../src/services/mailService', () => ({ sendMail: jest.fn().mockResolvedValue({ messageId: 'test' }) }));

const { sendMail } = require('../src/services/mailService');
const authRoutes = require('../src/routes/authRoutes');
const pollRoutes = require('../src/routes/pollRoutes');
const { sequelize, User, Poll, PollOption, PollVote, EmailLoginCode } = require('../src/models');

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/polls', pollRoutes);

const lastCode = () => sendMail.mock.calls.at(-1)[0].subject.match(/(\d{6})$/)[1];
const requestCode = (email, extra = {}) => request(app).post('/api/auth/email-code/request').send({ email, locale: 'el', ...extra });
const verifyCode = (email, code, cookies = []) => request(app)
  .post('/api/auth/email-code/verify')
  .set('Cookie', cookies)
  .send({ email, code, locale: 'el', termsVersion: '2027-01', age16Confirmed: true });
const cookieValue = (res, name) => (res.headers['set-cookie'] || [])
  .map((cookie) => cookie.split(';')[0])
  .find((cookie) => cookie.startsWith(`${name}=`) && cookie.length > name.length + 1);
const wrongCodeFor = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

const createPoll = async (voteRestriction = 'anyone') => {
  const creator = await User.create({ username: `creator-${voteRestriction}-${Date.now()}`, email: `creator-${voteRestriction}-${Date.now()}@example.com`, password: 'Password123!', role: 'editor' });
  const poll = await Poll.create({ title: `Poll for ${voteRestriction} voters`, creatorId: creator.id, voteRestriction });
  const options = await PollOption.bulkCreate([
    { pollId: poll.id, text: 'Ναι', order: 0 },
    { pollId: poll.id, text: 'Όχι', order: 1 },
  ]);
  return { poll, options };
};

beforeEach(async () => {
  await sequelize.sync({ force: true });
  sendMail.mockReset().mockResolvedValue({ messageId: 'test' });
});
afterAll(async () => sequelize.close());

describe('email code sign-in', () => {
  test('creates a verified account for a new address and signs in', async () => {
    const sent = await requestCode('New.Person@Example.com');
    expect(sent.status).toBe(200);
    expect((await getSignInStats()).email).toMatchObject({ started: 1, pending: 1, completed: 0 });
    expect(sent.body.data.cooldownSeconds).toBe(60);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe('new.person@example.com');
    expect(sendMail.mock.calls[0][0].subject).toMatch(/^Ο κωδικός σου για το Appofasi: \d{6}$/);

    const stored = await EmailLoginCode.findOne({ where: { email: 'new.person@example.com' } });
    expect(stored.codeHash).not.toContain(lastCode());

    const res = await verifyCode('new.person@example.com', lastCode());
    expect(res.status).toBe(201);
    expect((await getSignInStats()).email).toMatchObject({ started: 1, pending: 0, completed: 1, newAccounts: 1 });
    expect(res.body.data.isNewUser).toBe(true);
    expect(cookieValue(res, 'auth_token')).toBeTruthy();
    expect(cookieValue(res, 'csrf_token')).toBeTruthy();

    const user = await User.findOne({ where: { email: 'new.person@example.com' } });
    expect(user.emailVerified).toBe(true);
    expect(user.password).toBeNull();
    expect(user.username).toMatch(/^citizen-[a-f0-9]{24}$/);
  });

  test.each([
    ['el', 'Ο κωδικός σύνδεσής σου', '10 λεπτά'],
    ['en', 'Your sign-in code', '10 minutes'],
    ['ro', 'Codul tău de conectare', '10 minute'],
    ['unknown', 'Ο κωδικός σύνδεσής σου', '10 λεπτά'],
  ])('delivers the branded, localized email for %s with the same code in all formats', async (locale, heading, expiry) => {
    const sent = await requestCode('brand@example.com', { locale });
    expect(sent.status).toBe(200);
    expect(sent.body.data.expiresInSeconds).toBe(600);
    const message = sendMail.mock.calls[0][0];
    const code = lastCode();
    expect(message.text).toContain(heading);
    expect(message.text).toContain(expiry);
    expect(message.text.split('\n')).toContain(code);
    expect(message.html).toContain(heading);
    expect(message.html).toContain(expiry);
    expect(message.html).toMatch(new RegExp('>' + code + '</span>'));
    expect(message.html).toContain('src="cid:appofasi-logo@appofasi.gr"');
    expect(message.html).toContain('alt="Appofasi"');
    expect(message.html).not.toMatch(/<img[^>]*src=["']https?:/);
    expect(message.attachments).toHaveLength(1);
    expect(message.attachments[0]).toMatchObject({
      filename: 'appofasi-logo.png', contentType: 'image/png',
      contentDisposition: 'inline', cid: 'appofasi-logo@appofasi.gr',
    });
    const officialLogo = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../public/images/branding/appofasi-high-resolution-logo-transparent.png'));
    expect(message.attachments[0].content.equals(officialLogo)).toBe(true);
    // Compose an actual MIME message in memory, not via a live SMTP server.
    const transport = require('nodemailer').createTransport({ streamTransport: true, buffer: true });
    const mime = (await transport.sendMail({ from: 'Appofasi <no-reply@appofasi.gr>', ...message })).message.toString();
    expect(mime).toContain('multipart/related');
    expect(mime).toContain('Content-ID: <appofasi-logo@appofasi.gr>');
    expect(mime).toContain('Content-Disposition: inline');
  });

  test('signs in an existing verified account without creating another or touching its password', async () => {
    const existing = await User.create({ username: 'existing', email: 'existing@example.com', password: 'Password123!', emailVerified: true });
    await requestCode('existing@example.com');
    const res = await verifyCode('EXISTING@example.com', lastCode());
    expect(res.status).toBe(200);
    expect(res.body.data.isNewUser).toBe(false);
    expect(res.body.data.user.id).toBe(existing.id);
    await existing.reload();
    expect(await existing.comparePassword('Password123!')).toBe(true);
    expect(await User.count()).toBe(1);
  });

  test('verifies an unverified signup and removes the password its unproven creator set', async () => {
    const squatted = await User.create({ username: 'squatted', email: 'owner@example.com', password: 'Password123!', emailVerified: false });
    const oldSessionVersion = squatted.sessionVersion;
    await requestCode('owner@example.com');
    const res = await verifyCode('owner@example.com', lastCode());
    expect(res.status).toBe(200);
    await squatted.reload();
    expect(squatted.emailVerified).toBe(true);
    expect(squatted.password).toBeNull();
    expect(squatted.sessionVersion).not.toBe(oldSessionVersion);
    expect(await squatted.comparePassword('Password123!')).toBe(false);
  });

  test('a code works once', async () => {
    await requestCode('once@example.com');
    const code = lastCode();
    expect((await verifyCode('once@example.com', code)).status).toBe(201);
    const second = await verifyCode('once@example.com', code);
    expect(second.status).toBe(400);
    expect(second.body.code).toBe('EMAIL_CODE_INVALID');
  });

  test('locks a code after five wrong attempts', async () => {
    await requestCode('guess@example.com');
    const code = lastCode();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await verifyCode('guess@example.com', wrongCodeFor(code));
      expect(res.body.code).toBe('EMAIL_CODE_INVALID');
    }
    const fifth = await verifyCode('guess@example.com', wrongCodeFor(code));
    expect(fifth.body.code).toBe('EMAIL_CODE_TOO_MANY_ATTEMPTS');
    const correct = await verifyCode('guess@example.com', code);
    expect(correct.status).toBe(400);
    expect(correct.body.code).toBe('EMAIL_CODE_TOO_MANY_ATTEMPTS');
  });

  test('rejects an expired code', async () => {
    await requestCode('late@example.com');
    await EmailLoginCode.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { email: 'late@example.com' } });
    const res = await verifyCode('late@example.com', lastCode());
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('EMAIL_CODE_EXPIRED');
  });

  test('waits a minute between codes and a new code replaces the old one', async () => {
    await requestCode('again@example.com');
    const first = lastCode();
    const tooSoon = await requestCode('again@example.com');
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.code).toBe('EMAIL_CODE_COOLDOWN');
    expect(tooSoon.body.retryAfter).toBeGreaterThan(0);
    expect(sendMail).toHaveBeenCalledTimes(1);

    await EmailLoginCode.update({ createdAt: new Date(Date.now() - 2 * 60 * 1000) }, { where: { email: 'again@example.com' }, silent: true });
    expect((await requestCode('again@example.com')).status).toBe(200);
    const second = lastCode();
    if (second !== first) {
      expect((await verifyCode('again@example.com', first)).status).toBe(400);
    }
    expect((await verifyCode('again@example.com', second)).status).toBe(201);
    expect((await verifyCode('again@example.com', first)).status).toBe(400);
  });

  test('a failed resend leaves the previous code usable', async () => {
    const email = 'offline@example.com';
    expect((await requestCode(email)).status).toBe(200);
    const original = lastCode();
    await EmailLoginCode.update({ createdAt: new Date(Date.now() - 120000) }, { where: { email }, silent: true });
    sendMail.mockRejectedValueOnce(new Error('mail offline'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await requestCode(email)).status).toBe(503);
      expect((await getSignInStats()).email).toMatchObject({ started: 2, failed: 1, pending: 1 });
      expect(await EmailLoginCode.count({ where: { email } })).toBe(1);
      expect((await verifyCode(email, original)).status).toBe(201);
    } finally {
      log.mockRestore();
    }
  });

  test('reports the remaining hourly wait after the final allowed send', async () => {
    const email = 'hourly@example.com';
    const now = Date.now();
    await EmailLoginCode.bulkCreate([55, 45, 35, 15].map((minutes) => {
      const createdAt = new Date(now - minutes * 60 * 1000);
      return { email, codeHash: 'previous-code', createdAt, deliveredAt: createdAt, expiresAt: createdAt };
    }));

    const sent = await requestCode(email);
    expect(sent.status).toBe(200);
    expect(sent.body.data.cooldownSeconds).toBeGreaterThan(60);
    expect(sent.body.data.cooldownSeconds).toBeLessThanOrEqual(300);
    const limited = await requestCode(email);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('EMAIL_CODE_HOURLY_LIMIT');
    expect(limited.body.retryAfter).toBeLessThanOrEqual(sent.body.data.cooldownSeconds);
  });

  test('rejects an invalid address', async () => {
    const res = await requestCode('not-an-email');
    expect(res.status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe('guest votes stay separate from the account at sign-in', () => {
  test('a vote cast before signing in is not linked to the new account', async () => {
    const { poll, options } = await createPoll('anyone');
    const vote = await request(app).post(`/api/polls/${poll.id}/vote`).set('User-Agent', 'jest-guest').send({ voteConsent: 'poll-v1', optionId: options[0].id });
    expect(vote.status).toBe(200);
    expect(vote.body.data.voteCounts).toEqual({ [options[0].id]: 1 });
    expect(vote.body.data.authenticatedVoteCounts).toEqual({});
    const guestCookie = cookieValue(vote, 'guest_voter');
    expect(guestCookie).toBeTruthy();

    await requestCode('voter@example.com');
    const res = await verifyCode('voter@example.com', lastCode(), [guestCookie]);
    expect(res.status).toBe(201);
    expect(res.body.data.claimedVotes).toBe(0);

    const votes = await PollVote.findAll({ where: { pollId: poll.id } });
    expect(votes).toHaveLength(1);
    expect(votes[0]).toMatchObject({ userId: null, isAuthenticated: false, optionId: options[0].id, sessionId: expect.any(String) });

    const detail = await request(app).get(`/api/polls/${poll.id}`);
    const listing = await request(app).get('/api/polls');
    const listedPoll = listing.body.data.find(item => item.id === poll.id);
    for (const result of [detail.body.data, listedPoll]) {
      expect(result.options[0]).toMatchObject({ voteCount: 1, authenticatedVotes: 0 });
    }
  });

  test('the preview breakdown unlocks for the guest who voted', async () => {
    const { poll, options } = await createPoll('anyone');
    await poll.update({ resultsVisibility: 'after_vote' });
    const voterAgent = 'jest-guest-unlocks-results';
    const voter = await User.create({ username: 'other-voter', email: 'other-voter@example.com', password: 'Password123!' });
    await PollVote.create({ pollId: poll.id, optionId: options[0].id, userId: voter.id, isAuthenticated: true });

    const vote = await request(app).post(`/api/polls/${poll.id}/vote`).set('User-Agent', voterAgent).send({ voteConsent: 'poll-v1', optionId: options[0].id });
    expect(vote.status).toBe(200);
    expect(vote.body.data.voteCounts).toEqual({ [options[0].id]: 2 });
    expect(vote.body.data.authenticatedVoteCounts).toEqual({ [options[0].id]: 1 });

    const guest = await request(app).get('/api/polls').set('Cookie', cookieValue(vote, 'guest_voter'));
    expect(guest.body.data.find(item => item.id === poll.id).options[0]).toMatchObject({ voteCount: 2, authenticatedVotes: 1 });
    const observer = await request(app).get('/api/polls').set('User-Agent', 'jest-guest-observer');
    expect(observer.body.data.find(item => item.id === poll.id).options[0]).not.toHaveProperty('authenticatedVotes');
  });

  test('sign-in leaves both existing ballots unchanged', async () => {
    const { poll, options } = await createPoll('anyone');
    const user = await User.create({ username: 'voted-before', email: 'voted@example.com', password: 'Password123!', emailVerified: true });
    await PollVote.create({ pollId: poll.id, optionId: options[1].id, userId: user.id, isAuthenticated: true });
    const vote = await request(app).post(`/api/polls/${poll.id}/vote`).set('User-Agent', 'jest-guest-2').send({ voteConsent: 'poll-v1', optionId: options[0].id });
    const guestCookie = cookieValue(vote, 'guest_voter');

    await requestCode('voted@example.com');
    const res = await verifyCode('voted@example.com', lastCode(), [guestCookie]);
    expect(res.body.data.claimedVotes).toBe(0);
    const votes = await PollVote.findAll({ where: { pollId: poll.id } });
    expect(votes).toHaveLength(2);
    expect(votes.find(v => v.userId === user.id)).toMatchObject({ optionId: options[1].id });
  });

  test('guests still cannot vote on polls that need an account', async () => {
    const { poll, options } = await createPoll('authenticated');
    const vote = await request(app).post(`/api/polls/${poll.id}/vote`).send({ voteConsent: 'poll-v1', optionId: options[0].id });
    expect(vote.status).toBe(401);
    expect(await PollVote.count()).toBe(0);
  });

  test('password sign-in leaves guest votes alone', async () => {
    const { poll, options } = await createPoll('anyone');
    await User.create({ username: 'pw-user', email: 'pw@example.com', password: 'Password123!', emailVerified: true });
    const vote = await request(app).post(`/api/polls/${poll.id}/vote`).set('User-Agent', 'jest-guest-3').send({ voteConsent: 'poll-v1', optionId: options[0].id });
    const guestCookie = cookieValue(vote, 'guest_voter');
    const login = await request(app).post('/api/auth/login').set('Cookie', [guestCookie]).send({ email: 'pw@example.com', password: 'Password123!' });
    expect(login.status).toBe(200);
    const stored = await PollVote.findOne({ where: { pollId: poll.id } });
    expect(stored.isAuthenticated).toBe(false);
  });

  test('password sign-in to an account without a password is refused, not an error', async () => {
    await User.create({ username: 'code-only', email: 'codeonly@example.com', password: null, emailVerified: true });
    const login = await request(app).post('/api/auth/login').send({ email: 'codeonly@example.com', password: 'whatever123' });
    expect(login.status).toBe(401);
  });
});

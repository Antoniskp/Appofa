const { sequelize, GeoVisit, FailedSignIn, SignInAttempt, User, EmailLoginCode, IpAccessRule } = require('../src/models');
const { runSecurityRetention, securityHold, DAY } = require('../src/jobs/securityRetention');
const { errorHandler } = require('../src/middleware/errorHandler');
const { securitySection } = require('../lib/securityVisit');

const now = Date.UTC(2027, 0, 15);
const ago = days => new Date(now - days * DAY);
const hold = process.env.SECURITY_LOG_HOLD_UNTIL;
beforeAll(async () => {
  delete process.env.SECURITY_LOG_HOLD_UNTIL;
  await sequelize.sync({ force: true });
});
afterAll(async () => {
  if (hold === undefined) delete process.env.SECURITY_LOG_HOLD_UNTIL;
  else process.env.SECURITY_LOG_HOLD_UNTIL = hold;
  await sequelize.close();
});

test('legacy cleanup limits paths and user agents, detaches at seven days and deletes at thirty', async () => {
  const account = await User.create({ email: 'example@test.invalid', username: 'example-user' });
  const create = days => GeoVisit.create({
    userId: account.id, isAuthenticated: true, sessionHash: 'secret', ipAddress: '192.0.2.1',
    createdAt: ago(days), path: '/el/polls/12-sensitive?code=secret', userAgent: 'Googlebot/2.1 secret',
  });
  const recent = await create(6);
  const old = await create(7);
  const expired = await create(30);
  await runSecurityRetention(now, { minimize: true });
  await runSecurityRetention(now, { minimize: true });
  expect(await recent.reload()).toMatchObject({
    userId: account.id, ipAddress: '192.0.2.1', sessionHash: null, userAgent: 'crawler:google', path: '/polls',
  });
  expect(await old.reload()).toMatchObject({ userId: null, sessionHash: null, ipAddress: null, path: '/polls' });
  expect(await GeoVisit.findByPk(expired.id)).toBeNull();
  expect(securitySection('/secret-name/abc?password=123')).toBe('/other');
  expect(securitySection('/verify-email/sensitive')).toBe('/verify-email');
});

test('expired credentials are cleared without disrupting active credentials or the hourly code limit', async () => {
  const user = await User.create({
    email: 'a@test.invalid', username: 'expiry-user',
    resetPasswordTokenHash: 'expired', resetPasswordExpires: ago(0),
    emailVerifToken: 'active', emailVerifExpires: ago(-1),
    claimToken: 'obsolete', claimTokenExpiresAt: ago(1),
  });
  const old = await EmailLoginCode.create({ email: user.email, codeHash: 'old', createdAt: ago(1), expiresAt: ago(0.9) });
  const recent = await EmailLoginCode.create({ email: user.email, codeHash: 'recent', createdAt: ago(0.02), expiresAt: ago(0.01) });
  await runSecurityRetention(now);
  expect(await user.reload()).toMatchObject({ emailVerifToken: 'active', resetPasswordTokenHash: null, claimToken: null });
  expect(await EmailLoginCode.findByPk(old.id)).toBeNull();
  expect(await EmailLoginCode.findByPk(recent.id)).toBeTruthy();
});

test('the incident hold expires automatically and never removes a permanent rule', async () => {
  const failed = await FailedSignIn.create({ method: 'email', outcome: 'failed', createdAt: ago(31) });
  const attempt = await SignInAttempt.create({ id: 'expired', method: 'email', outcome: 'failed', expiresAt: ago(32), createdAt: ago(33) });
  const rule = await IpAccessRule.create({ ip: '192.0.2.1', type: 'blacklist', expiresAt: ago(31) });
  const permanent = await IpAccessRule.create({ ip: '192.0.2.2', type: 'whitelist' });
  const visit = await GeoVisit.create({ createdAt: ago(31), path: '/profile/private' });
  process.env.SECURITY_LOG_HOLD_UNTIL = ago(-1).toISOString();
  try {
    await runSecurityRetention(now, { minimize: true });
    expect((await visit.reload()).path).toBe('/profile/private');
    expect(await FailedSignIn.findByPk(failed.id)).toBeTruthy();
    expect(await SignInAttempt.findByPk(attempt.id)).toBeTruthy();
    expect(await IpAccessRule.findByPk(rule.id)).toBeTruthy();
    expect(securityHold(now + DAY)).toBe(false);
    await runSecurityRetention(now + DAY);
    expect(await GeoVisit.findByPk(visit.id)).toBeNull();
    expect(await FailedSignIn.findByPk(failed.id)).toBeNull();
    expect(await SignInAttempt.findByPk(attempt.id)).toBeNull();
    expect(await IpAccessRule.findByPk(rule.id)).toBeNull();
    expect(await IpAccessRule.findByPk(permanent.id)).toBeTruthy();
  } finally {
    delete process.env.SECURITY_LOG_HOLD_UNTIL;
  }
});

test('central errors omit identifiers, request paths and exception details', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    errorHandler(new Error('secret@example.org'), { path: '/reset-password/private-code' }, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify([log.mock.calls, res.json.mock.calls])).not.toMatch(/secret|private-code/);
  } finally {
    log.mockRestore();
  }
});

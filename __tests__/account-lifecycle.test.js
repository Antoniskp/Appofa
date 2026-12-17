jest.mock('../src/services/mailService', () => ({ sendMail: jest.fn().mockResolvedValue({}) }));
const { createHash } = require('node:crypto');
const { Sequelize } = require('sequelize');
const { sequelize, User, Location, LocationLink, UserLocationRole, Article, Poll } = require('../src/models');
const users = require('../src/services/userService');
const auth = require('../src/services/authService');
const { resolveSession } = require('../src/services/sessionService');
const migration = require('../src/migrations/20261217000000-disable-anonymized-accounts');

const pendingReset = token => ({
  resetPasswordTokenHash: createHash('sha256').update(token).digest('hex'),
  resetPasswordExpires: new Date(Date.now() + 60000),
});
const session = token => resolveSession({ headers: { authorization: 'Bearer ' + token } });
let town, region;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  region = await Location.create({ name: 'Region', type: 'prefecture', slug: 'region' });
  town = await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: region.id });
});
afterAll(() => sequelize.close());

test.each([null, 'password123'])('anonymization removes identifying links and revokes sessions with password %p', async password => {
  const username = password ? 'password-owner' : 'code-owner';
  const user = await User.create({
    username, email: username + '@example.test', password, mobileTel: '12345', bio: 'Biography',
    googleAvatar: 'avatar', contactEmail: 'contact@example.test', emailVerified: true, isVerified: true,
    homeLocationId: town.id, role: 'moderator', ...pendingReset(username),
  });
  const token = auth.generateToken(user);
  const link = { entity_type: 'user', entity_id: user.id, location_id: town.id };
  await LocationLink.create(link);
  await UserLocationRole.create({ userId: user.id, locationId: town.id, roleKey: 'moderator' });
  const article = await Article.create({ title: 'Existing article', authorId: user.id });
  const poll = await Poll.create({ title: 'Existing poll', creatorId: user.id });
  await users.deleteUserAccount(user.id, password, 'anonymize');
  expect(await session(token)).toBeNull();
  await user.reload();
  expect(user.disabledAt).toBeTruthy();
  expect(user.sessionVersion).not.toBe('0');
  expect(user).toMatchObject({
    mobileTel: null, bio: null, googleAvatar: null, contactEmail: null, homeLocationId: null,
    resetPasswordTokenHash: null, resetPasswordExpires: null, emailVerified: false, isVerified: false,
  });
  expect(await LocationLink.count({ where: link })).toBe(0);
  expect(await UserLocationRole.count({ where: { userId: user.id } })).toBe(0);
  expect((await article.reload()).hideAuthor).toBe(true);
  expect((await poll.reload()).hideCreator).toBe(true);
  await expect(auth.resetPasswordWithToken(username, 'password456')).rejects.toMatchObject({ status: 400 });
  expect(() => auth.generateToken(user)).toThrow();
});

test('migration adds the disabled marker to an existing schema without disabling active accounts', async () => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  try {
    await db.query('CREATE TABLE "Users" (id INTEGER PRIMARY KEY, username TEXT, email TEXT, password TEXT, role TEXT, "profileVisibility" TEXT)');
    await db.query("INSERT INTO Users (id, username, role) VALUES (1, 'resident', 'viewer')");
    const qi = db.getQueryInterface();
    await migration.up(qi, Sequelize);
    const [rows] = await db.query('SELECT * FROM Users');
    expect(rows[0]).toMatchObject({ username: 'resident', disabledAt: null });
    await migration.down(qi);
    expect((await qi.describeTable('Users')).disabledAt).toBeUndefined();
  } finally { await db.close(); }
});

test('legacy cleanup is repeatable and leaves other hidden accounts alone', async () => {
  const old = await User.create({ username: 'prior-owner', profileVisibility: 'hidden', mobileTel: '123' });
  const name = 'deleted-user-' + old.id;
  await old.update({ username: name, email: name + '@deleted.invalid' });
  const ordinary = await User.create({ username: 'deleted-user-999999', profileVisibility: 'hidden', mobileTel: '456' });
  const qi = sequelize.getQueryInterface();
  await migration.up(qi, Sequelize);
  const version = (await old.reload()).sessionVersion;
  expect(old.disabledAt).toBeTruthy();
  expect(old.mobileTel).toBeNull();
  await migration.up(qi, Sequelize);
  expect((await old.reload()).sessionVersion).toBe(version);
  expect(await ordinary.reload()).toMatchObject({ disabledAt: null, mobileTel: '456' });
});

test('the last admin cannot be demoted, purged or anonymized', async () => {
  const admin = await User.create({ username: 'last-admin', role: 'admin' });
  for (const mode of ['purge', 'anonymize']) {
    await expect(users.deleteUserAccount(admin.id, null, mode)).rejects.toMatchObject({ status: 400 });
  }
  await expect(users.updateUserRole(admin.id, 'admin', admin.id, 'viewer')).rejects.toMatchObject({ status: 400 });
  await User.create({ username: 'other-admin', role: 'admin' });
  await users.deleteUserAccount(admin.id, null, 'purge');
  expect(await User.count({ where: { role: 'admin' } })).toBe(1);
});

test('town moderators cannot change global roles or read account secrets from verification', async () => {
  const mod = await User.create({ username: 'town-mod', role: 'moderator' });
  const target = await User.create({
    username: 'area-mod', role: 'moderator', homeLocationId: town.id, nationality: 'GR',
    emailVerified: true, googleAccessToken: 'encrypted', mobileTel: '123', ...pendingReset('secret'),
  });
  await UserLocationRole.bulkCreate([[mod, town], [target, town], [target, region]].map(([u, l]) =>
    ({ userId: u.id, locationId: l.id, roleKey: 'moderator' })));
  for (const role of ['viewer', 'editor']) {
    await expect(users.updateUserRole(mod.id, 'moderator', target.id, role)).rejects.toMatchObject({ status: 403 });
  }
  expect(await UserLocationRole.count({ where: { userId: target.id } })).toBe(2);
  for (const verified of [true, false]) {
    const result = await users.verifyUser(mod.id, 'moderator', town.id, target.id, verified);
    expect(Object.keys(result).sort()).toEqual(['id', 'isVerified', 'verifiedAt', 'verifiedByUserId', 'verifiedScopeLocationId']);
    expect(result.isVerified).toBe(verified);
  }
  const profile = await users.getUserProfile(target.id);
  const updated = await users.updateUserProfile(target.id, { bio: 'Updated' });
  for (const data of [profile, updated.toJSON()]) {
    expect(JSON.stringify(data)).not.toMatch(/sessionVersion|resetPassword|AccessToken|emailVerifToken|claimToken/);
  }
});

test('password and signup address changes invalidate earlier recovery links', async () => {
  const user = await User.create({ username: 'changing', email: 'before@example.test', password: 'password123', ...pendingReset('before') });
  await auth.changePassword(user.id, 'password123', 'password456');
  await expect(auth.resetPasswordWithToken('before', 'password789')).rejects.toMatchObject({ code: 'RESET_TOKEN_INVALID' });
  await user.update(pendingReset('correcting'));
  await auth.resendVerificationEmail(user.id, 'after@example.test');
  await expect(auth.resetPasswordWithToken('correcting', 'password789')).rejects.toMatchObject({ code: 'RESET_TOKEN_INVALID' });
  expect(await (await user.reload()).comparePassword('password456')).toBe(true);
});

test('exactly one pending password reset can commit', async () => {
  const user = await User.create({ username: 'single-use', ...pendingReset('one-time') });
  const passwords = ['password123', 'password456'];
  const results = await Promise.allSettled(passwords.map(password => auth.resetPasswordWithToken('one-time', password)));
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find(result => result.status === 'rejected').reason.code).toBe('RESET_TOKEN_INVALID');
  await user.reload();
  expect(await user.comparePassword(passwords[results.findIndex(result => result.status === 'fulfilled')])).toBe(true);
});

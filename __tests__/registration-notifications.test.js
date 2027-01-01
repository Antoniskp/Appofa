jest.mock('../src/services/mailService', () => ({ sendMail: jest.fn().mockResolvedValue({ messageId: 'test' }) }));
jest.mock('../src/services/pushService', () => ({
  getUnreadCount: jest.fn().mockResolvedValue(1),
  sendPushToUser: jest.fn().mockResolvedValue({}),
}));

const axios = require('axios');
const { Location, Notification, User, UserLocationRole, sequelize } = require('../src/models');
const { registerUser } = require('../src/services/authService');
const { requestEmailCode, verifyEmailCode } = require('../src/services/emailCodeAuthService');
const { sendMail } = require('../src/services/mailService');
const { handleGithubCallback, handleGoogleCallback } = require('../src/services/oauthService');
const { sendPushToUser } = require('../src/services/pushService');
const { updateUserProfile, getAdminUsers } = require('../src/services/userService');
const { generateState } = require('../src/utils/oauthHelpers');

const createUser = (username, role) => User.create({ username, email: `${username}@example.com`, role });
const register = (values = {}) => registerUser({ email: 'new@example.com', password: 'Password123!', ...values });
const notices = (entityId) => Notification.findAll({ where: { type: 'user_registered', entityId }, order: [['userId', 'ASC']] });

async function createAreas() {
  const region = await Location.create({ name: 'Region', type: 'prefecture', slug: 'region' });
  const town = await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: region.id });
  const otherTown = await Location.create({ name: 'Other Town', type: 'municipality', slug: 'other-town' });
  const manager = await createUser('area-manager', 'moderator');
  const otherManager = await createUser('outside-manager', 'moderator');
  const formerManager = await createUser('former-manager', 'viewer');
  await UserLocationRole.bulkCreate([
    { userId: manager.id, locationId: region.id, roleKey: 'moderator' },
    { userId: manager.id, locationId: town.id, roleKey: 'moderator' },
    { userId: otherManager.id, locationId: otherTown.id, roleKey: 'moderator' },
    { userId: formerManager.id, locationId: town.id, roleKey: 'moderator' },
  ]);
  return { town, otherTown, manager, otherManager };
}

beforeEach(async () => {
  await sequelize.sync({ force: true });
  jest.clearAllMocks();
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => sequelize.close());

test('alerts admins and the assigned area manager for a signup with a home location', async () => {
  const admin = await createUser('staff-admin', 'admin');
  const { town, manager, otherManager } = await createAreas();
  const { user } = await register({ homeLocationId: town.id });
  const actionUrl = `/admin/users?userId=${user.id}`;

  expect(await notices(user.id)).toMatchObject([
    { userId: admin.id, actorId: user.id, actionUrl, title: 'New user registered' },
    { userId: manager.id, actorId: user.id, actionUrl, title: 'New user in your area' },
  ]);
  await new Promise(resolve => setImmediate(resolve));
  expect(sendPushToUser).toHaveBeenCalledTimes(2);
  expect(sendPushToUser).toHaveBeenCalledWith(admin.id, { title: 'New user registered', body: '', unreadCount: 1, url: actionUrl });

  const filter = { userId: String(user.id) };
  expect((await getAdminUsers(admin.id, admin.role, filter)).users).toMatchObject([{ id: user.id }]);
  expect((await getAdminUsers(manager.id, manager.role, filter)).users).toMatchObject([{ id: user.id }]);
  expect((await getAdminUsers(otherManager.id, otherManager.role, filter)).users).toEqual([]);
});

test('alerts an area manager once when a passwordless signup adds a home location', async () => {
  const admin = await createUser('staff-admin', 'admin');
  const { town, otherTown, manager } = await createAreas();
  const email = 'code@example.com';
  const signIn = async () => {
    await requestEmailCode({ email, locale: 'en' });
    const code = sendMail.mock.lastCall[0].subject.match(/\d{6}$/)[0];
    return verifyEmailCode({ email, code });
  };
  const { user, isNewUser } = await signIn();
  expect(isNewUser).toBe(true);
  expect(await notices(user.id)).toMatchObject([{ userId: admin.id }]);

  await updateUserProfile(user.id, { homeLocationId: town.id });
  await updateUserProfile(user.id, { homeLocationId: otherTown.id });
  expect(await notices(user.id)).toMatchObject([{ userId: admin.id }, { userId: manager.id }]);
});

test('creates a registration alert for Google and GitHub signup and skips repeat sign-ins', async () => {
  const admin = await createUser('staff-admin', 'admin');
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'test-access-token' } });
  const userInfo = jest.spyOn(axios, 'get');

  userInfo.mockResolvedValue({ data: { id: 'google-1', email: 'google@example.com', verified_email: true } });
  const google = await handleGoogleCallback('code', generateState('google', 'login', 'browser', null, true), 'browser');
  await handleGoogleCallback('code', generateState('google', 'login', 'browser', null, true), 'browser');
  expect(await notices(google.user.id)).toMatchObject([{ userId: admin.id }]);

  userInfo.mockResolvedValue({ data: { id: 12345, login: 'github-user' } })
    .mockResolvedValueOnce({ data: { id: 12345, login: 'github-user' } })
    .mockResolvedValueOnce({ data: [{ email: 'github@example.com', primary: true, verified: true }] });
  const github = await handleGithubCallback('code', generateState('github', 'login', 'browser', null, true), 'browser');
  await handleGithubCallback('code', generateState('github', 'login', 'browser', null, true), 'browser');
  expect(await notices(github.user.id)).toMatchObject([{ userId: admin.id }]);
});

test('keeps signup successful if the admin notification write fails', async () => {
  await createUser('staff-admin', 'admin');
  jest.spyOn(Notification, 'bulkCreate').mockRejectedValueOnce(new Error('notification write failed'));
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});

  const { user } = await register();
  expect(await User.findByPk(user.id)).toBeTruthy();
  expect(await notices(user.id)).toEqual([]);
  expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('Could not notify admins'), user.id, 'Error');
});

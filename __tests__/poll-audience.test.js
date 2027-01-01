const { sequelize, Poll, PollOption, PollVote, User, Location, MunicipalDeclaration } = require('../src/models');
const { createPoll, updatePoll, getAllPolls, getPollById, getResults, votePoll } = require('../src/services/pollService');
const declarations = require('../src/services/municipalDeclarations');

let owner, member, town, other, region;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  region = await Location.create({ name: 'Region', type: 'prefecture', slug: 'region' });
  town = await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: region.id });
  other = await Location.create({ name: 'Other', type: 'municipality', slug: 'other' });
  owner = await User.create({ email: 'creator@example.org', username: 'owner', role: 'admin' });
  member = await User.create({ email: 'member@example.org', username: 'member', role: 'viewer', homeLocationId: town.id, isVerified: true });
});
beforeEach(() => MunicipalDeclaration.destroy({ where: {} }));
afterAll(() => sequelize.close());

const create = overrides => createPoll(owner.id, {
  title: 'Local audience test', type: 'binary', voteRestriction: 'locals_only',
  locationId: town.id, visibility: 'public', resultsVisibility: 'always', ...overrides,
});
async function ballot(localAudience, requireModeratorVerification = false, overrides) {
  const result = await create({ localAudience, requireModeratorVerification, ...overrides });
  expect(result.success).toBe(true);
  return result.data;
}
const vote = (poll, user = member, index = 0) => votePoll(poll.id, poll.options[index].id, user.id, user.role);
async function declare(kind, location, status = 'declared', slot = 'current') {
  return MunicipalDeclaration.create({ kind, locationId: location.id, userId: member.id, slot, status, declaredAt: new Date() });
}

test.each([
  ['resident', false, true], ['resident', true, false],
  ['voter', false, false], ['voter', true, false],
  ['both', false, true], ['both', true, false],
])('%s verification=%s checks the role in the right place for list, details and voting', async (kind, verified, allowed) => {
  await declare('resident', town, 'pending');
  await declare('voter', other, 'confirmed');
  await declare('voter', town, 'pending', 'change');
  const poll = await ballot(kind, verified);
  const detail = await getPollById(poll.id, member);
  expect(detail.data.localEligible).toBe(allowed);
  expect(detail.data).not.toHaveProperty('declarations');
  const list = await getAllPolls({ personal: 'unanswered', limit: 100 }, member);
  expect(list.data.polls.some(item => item.id === poll.id)).toBe(allowed);
  expect((await vote(poll)).success).toBe(allowed);
});

test('both accepts either confirmed role in the region and still counts one ballot', async () => {
  await declare('voter', town, 'confirmed');
  const poll = await ballot('both', true, { locationId: region.id, visibility: 'locals_only' });
  await member.update({ homeLocationId: other.id });
  try {
    expect((await getPollById(poll.id, member)).data.localEligible).toBe(true);
    expect((await getResults(poll.id, member)).success).toBe(true);
    expect((await getAllPolls({ visibility: 'locals_only', personal: 'unanswered' }, member)).data.polls.map(row => row.id)).toContain(poll.id);
    expect((await vote(poll)).success).toBe(true);
    await declare('resident', town, 'confirmed');
    expect((await vote(poll, member, 1)).success).toBe(true);
    expect(await PollVote.count({ where: { pollId: poll.id } })).toBe(1);
    expect((await vote(poll, owner)).status).toBe(403);
  } finally {
    await member.update({ homeLocationId: town.id });
  }
});

test('editing before voting, moderator confirmation, revocation and audience lock', async () => {
  const poll = await ballot('resident');
  const edit = changes => updatePoll(poll.id, owner.id, owner.role, changes);
  expect((await edit({ localAudience: 'voter', requireModeratorVerification: true })).success).toBe(true);
  const [initial] = await declarations.submit(member.id, { kind: 'voter', id: null, action: 'declare', locationId: town.id, accepted: true });
  const [pending] = await declarations.submit(member.id, { kind: 'voter', id: initial.id, action: 'request' });
  expect((await vote(poll)).status).toBe(403);
  await declarations.review(owner.id, pending.id, { action: 'approve', method: 'evidence' });
  expect((await vote(poll)).success).toBe(true);
  for (const changes of [{ localAudience: 'both' }, { requireModeratorVerification: false }, { locationId: other.id }, { voteRestriction: 'anyone' }]) {
    expect((await edit(changes)).status).toBe(409);
  }
  expect((await edit({ title: 'Updated poll title' })).success).toBe(true);
  await declarations.review(owner.id, pending.id, { action: 'revoke' });
  expect((await vote(poll, member, 1)).status).toBe(403);
  expect((await PollVote.findOne({ where: { pollId: poll.id } })).optionId).toBe(poll.options[0].id);
});

test('invalid participation rules are rejected and older polls retain the home-location check', async () => {
  for (const invalid of [{ localAudience: 'invalid' }, { localAudience: null }, { requireModeratorVerification: 'false' },
    { localAudience: 'both', voteRestriction: 'anyone' }, { locationId: null }]) {
    expect((await create(invalid)).status).toBe(400);
  }
  const poll = await Poll.create({ title: 'Original poll', creatorId: owner.id, voteRestriction: 'locals_only', locationId: town.id });
  const option = await PollOption.create({ pollId: poll.id, order: 0, text: 'Yes' });
  expect((await votePoll(poll.id, option.id, member.id, member.role)).success).toBe(true);
});

test('participation counts overlap without double-counting confirmation and preserve the voting-time snapshot', async () => {
  await declare('resident', town, 'confirmed');
  await declare('voter', town, 'confirmed');
  const poll = await ballot('both');
  expect((await vote(poll)).success).toBe(true);
  await MunicipalDeclaration.destroy({ where: {} });
  const counts = { residents: 1, voters: 1, confirmed: 1, recorded: 1, unknown: 0 };
  const detail = (await getPollById(poll.id, owner)).data;
  expect(detail.participation).toEqual(counts);
  expect(JSON.stringify(detail)).not.toContain('localRoles');
  expect((await getResults(poll.id, owner)).data.results.participation).toEqual(counts);
  await PollVote.update({ localRoles: null }, { where: { pollId: poll.id } });
  expect((await getPollById(poll.id, owner)).data.participation).toMatchObject({ unknown: 1, recorded: 0, residents: 0 });
});

test('role counts respect result visibility and separate confirmation in a different area', async () => {
  await declare('resident', town);
  await declare('voter', other, 'confirmed');
  const poll = await ballot('resident', false, { resultsVisibility: 'after_vote' });
  expect((await getPollById(poll.id, member)).data.participation).toBeUndefined();
  expect((await vote(poll)).success).toBe(true);
  expect((await getPollById(poll.id, member)).data.participation).toMatchObject({ residents: 1, voters: 0, confirmed: 0 });
});

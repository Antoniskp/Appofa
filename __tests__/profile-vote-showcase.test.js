const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const authRoutes = require('../src/routes/authRoutes');
const { storeCsrfToken } = require('../src/utils/csrf');
const {
  sequelize, User, Poll, PollOption, PollVote, DreamTeamVote, GovernmentPosition, Organization,
} = require('../src/models');

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
const editorPath = '/api/auth/profile/vote-showcase';
const publicPath = '/api/auth/users/username/showcase-owner/public';

function authorize(user) {
  return { Authorization: `Bearer ${jwt.sign({ id: user.id }, process.env.JWT_SECRET)}` };
}

describe('Profile voting highlights', () => {
  let owner, other, candidate, party, namedVote, poll, choices, ownerHeaders;

  async function makeVote(title, { voter = owner, visibility = 'public', identityVisibility = 'public', purpose = null } = {}) {
    const source = await Poll.create({ title, creatorId: owner.id, visibility, purpose });
    const options = await PollOption.bulkCreate([
      { pollId: source.id, text: 'More trees', order: 0 },
      { pollId: source.id, text: 'More benches', order: 1 },
    ]);
    const vote = await PollVote.create({
      pollId: source.id, optionId: options[0].id, userId: voter.id, isAuthenticated: true, identityVisibility,
    });
    return { vote, source, options };
  }

  async function browse(kind, headers = ownerHeaders, page = 1) {
    const response = await request(app).get(editorPath).query({ kind, page }).set(headers).expect(200);
    return response.body.data;
  }

  function save(keys, revision = null, headers = ownerHeaders) {
    return request(app).put(editorPath).set(headers).send({ keys, revision });
  }

  async function publicEntries(headers = {}, path = publicPath) {
    const response = await request(app).get(path).set(headers).expect('Cache-Control', 'private, no-store').expect(200);
    return response.body.data.user.featuredVotes;
  }

  beforeEach(async () => {
    await sequelize.sync({ force: true });
    owner = await User.create({ username: 'showcase-owner', profileVisibility: 'public' });
    other = await User.create({ username: 'showcase-other' });
    candidate = await User.create({ username: 'public-pick', firstNameNative: 'Alex', lastNameNative: 'Smith', profileVisibility: 'public' });
    const csrf = 'profile-showcase-csrf-token';
    storeCsrfToken(csrf, owner.id);
    ownerHeaders = { ...authorize(owner), Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
    const named = await makeVote('A better local park');
    namedVote = named.vote;
    poll = named.source;
    choices = named.options;
    await makeVote('Anonymous public poll', { identityVisibility: 'anonymous' });
    await makeVote('Private members poll', { visibility: 'private' });
    await makeVote('Local members poll', { visibility: 'locals_only' });
    await makeVote('Private voting intention', { purpose: 'voting_intention' });
    await makeVote('Vote by another member', { voter: other });
    const position = await GovernmentPosition.create({ slug: 'environment-minister', title: 'Environment Minister', positionTypeKey: 'minister' });
    await DreamTeamVote.create({ userId: owner.id, positionId: position.id, candidateUserId: candidate.id });
    party = await Organization.create({ name: 'Public Party', slug: 'public-party', type: 'party', createdByUserId: owner.id });
    await Organization.create({ name: 'Private Party', slug: 'private-party', type: 'party', isPublic: false, createdByUserId: owner.id });
  });

  afterAll(async () => sequelize.close());

  test('requires an authenticated owner and CSRF and starts empty even with eligible votes', async () => {
    await request(app).get(editorPath).expect(401);
    await save([], null, authorize(owner)).expect(403);
    const editor = await request(app).get(editorPath).set(ownerHeaders).expect(200);
    expect(editor.body.data).toMatchObject({ entries: [], visibility: 'public', revision: null });
    expect(await publicEntries()).toEqual([]);
  });

  test('publishes the selected items in order and rejects foreign or duplicate selections', async () => {
    const pollChoices = (await browse('poll')).entries;
    expect(pollChoices.map((entry) => entry.title)).toEqual(['A better local park']);
    const [pollEntry] = pollChoices;
    const [otherVote] = (await browse('poll', authorize(other))).entries;
    const [person] = (await browse('dreamTeam')).entries;
    const parties = (await browse('party')).entries;
    expect(parties.map((entry) => entry.choice)).toEqual(['Public Party']);
    const [partyEntry] = parties;
    await save([otherVote.key]).expect(409);
    await save([pollEntry.key, pollEntry.key]).expect(400);
    await save([partyEntry.key, person.key, pollEntry.key]).expect(200);

    for (const path of [publicPath, `/api/auth/users/${owner.id}/public`]) {
      expect(await publicEntries({}, path)).toEqual([
        { kind: 'party', choice: 'Public Party', href: '/organizations/public-party' },
        { kind: 'dreamTeam', choice: 'Alex Smith', title: 'Environment Minister', href: '/dream-team/gr' },
        { kind: 'poll', choice: 'More trees', title: 'A better local park', optionNumber: 1, href: `/polls/${poll.id}` },
      ]);
    }
  });

  test('honors profile visibility and withdraws a changed or ineligible source', async () => {
    const [pollEntry] = (await browse('poll')).entries;
    const [person] = (await browse('dreamTeam')).entries;
    const [partyEntry] = (await browse('party')).entries;
    const { body } = await save([partyEntry.key, person.key, pollEntry.key]).expect(200);
    await owner.update({ profileVisibility: 'registered' });
    await request(app).get(publicPath).expect(404);
    expect(await publicEntries(authorize(other))).toHaveLength(3);
    await owner.update({ profileVisibility: 'hidden' });
    await request(app).get(publicPath).set(authorize(other)).expect(404);
    expect(await publicEntries(ownerHeaders)).toHaveLength(3);
    await owner.update({ profileVisibility: 'public' });

    await namedVote.update({ optionId: choices[1].id });
    await candidate.update({ profileVisibility: 'registered' });
    expect((await publicEntries()).map((entry) => entry.kind)).toEqual(['party']);
    await save([pollEntry.key], body.data.revision).expect(409);
    await party.update({ isPublic: false });
    expect(await publicEntries()).toEqual([]);
  });

  test('supports clearing the list and rejects stale edits after removal', async () => {
    const [pollEntry] = (await browse('poll')).entries;
    const published = await save([pollEntry.key]).expect(200);
    const cleared = await save([], published.body.data.revision).expect(200);
    expect(cleared.body.data.entries).toEqual([]);
    await save([pollEntry.key], published.body.data.revision).expect(409);
    expect(await publicEntries()).toEqual([]);
  });

  test('paginates eligible choices and rejects invalid category and page inputs', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, index) => makeVote(`Another public poll ${index}`)));
    expect(await browse('poll')).toMatchObject({ entries: expect.any(Array), hasNextPage: true });
    expect((await browse('poll', ownerHeaders)).entries).toHaveLength(8);
    const pageTwo = await browse('poll', ownerHeaders, 2);
    expect(pageTwo.entries).toHaveLength(3);
    expect(pageTwo.hasNextPage).toBe(false);
    await request(app).get(editorPath).query({ kind: 'prototype', page: 1 }).set(ownerHeaders).expect(400);
    await request(app).get(editorPath).query({ kind: 'poll', page: 0 }).set(ownerHeaders).expect(400);
  });
});

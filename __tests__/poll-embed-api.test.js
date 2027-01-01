const express = require('express');
const request = require('supertest');
const { sequelize, User, Poll, PollOption, PollVote, Location } = require('../src/models');
const { getPollEmbed } = require('../src/services/pollEmbedService');
const app = express();
app.use(express.json());
app.use('/api/polls', require('../src/routes/pollRoutes'));

let creatorId;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const user = await User.create({
    username: 'editor', email: 'editor@example.org', password: 'testing123',
    firstNameNative: 'Test', lastNameNative: 'Editor',
  });
  creatorId = user.id;
});
afterAll(() => sequelize.close());

async function createPoll(fields = {}) {
  const poll = await Poll.create({
    creatorId, title: 'Test question', visibility: 'public', voteRestriction: 'anyone',
    createdAt: new Date('2024-01-01'), ...fields,
  });
  await PollOption.bulkCreate(['Yes', 'No'].map(text => ({ pollId: poll.id, text })));
  return poll.id;
}

test('expired guest credentials are detached only on closed polls', async () => {
  const { detachExpiredGuestVotes } = require('../src/jobs/guestVoteCleanup');
  const pollId = await createPoll();
  const option = await PollOption.findOne({ where: { pollId } });
  const vote = await PollVote.create({ pollId, optionId: option.id, isAuthenticated: false, sessionId: 'old', voterKey: 'key' });
  const later = Date.now() + 366 * 86400000;
  await detachExpiredGuestVotes(later);
  expect((await vote.reload()).sessionId).toBe('old');
  await Poll.update({ status: 'closed' }, { where: { id: pollId } });
  await detachExpiredGuestVotes(later);
  expect(await vote.reload()).toMatchObject({ voterKey: null, sessionId: null, optionId: option.id });
});

test('embedded guest can withdraw with the private receipt without cookies', async () => {
  const pollId = await createPoll();
  const option = await PollOption.findOne({ where: { pollId } });
  const path = '/api/polls/' + pollId + '/vote';
  const result = await request(app).post(path).send({ optionId: option.id, voteConsent: 'poll-v1', embedded: true }).expect(200);
  const { withdrawalCode } = result.body.data;
  expect(withdrawalCode).toMatch(/^[a-f0-9]{48}$/);
  await request(app).delete(path).send({ withdrawalCode: 'a'.repeat(48) }).expect(404);
  await request(app).delete(path).send({ withdrawalCode }).expect(200);
  expect(await PollVote.count({ where: { pollId } })).toBe(0);
  await Poll.destroy({ where: { id: pollId } });
});

test('daily skips ineligible polls and rotates at midnight in Athens', async () => {
  const hidden = await createPoll({ visibility: 'private' });
  await createPoll({ voteRestriction: 'authenticated' });
  await createPoll({ status: 'closed' });
  await createPoll({ purpose: 'voting_intention' });
  await createPoll({ deadline: new Date('2024-01-02') });
  await request(app).get('/api/polls/embed/daily').expect(404);
  await request(app).get('/api/polls/embed/' + hidden).expect(404);
  const ids = [await createPoll(), await createPoll()];
  const before = await getPollEmbed('daily', new Date('2026-07-12T20:59:59Z'));
  const after = await getPollEmbed('daily', new Date('2026-07-12T21:00:00Z'));
  expect([before.id, after.id].sort()).toEqual(ids.sort());
  const response = await request(app).get('/api/polls/embed/daily').expect(200);
  expect(ids).toContain(response.body.data.id);
  await Poll.update({ status: 'closed' }, { where: { id: ids } });
  const firstToday = await createPoll({ createdAt: new Date('2026-07-12T21:05:00Z') });
  await createPoll({ createdAt: new Date('2026-07-12T21:15:00Z') });
  expect((await getPollEmbed('daily', new Date('2026-07-12T22:00:00Z'))).id).toBe(firstToday);
});

test.each([
  { visibility: 'private' },
  { purpose: 'voting_intention' },
])('rejects direct guest votes on restricted polls %j', async fields => {
  const pollId = await createPoll(fields);
  const option = await PollOption.findOne({ where: { pollId } });
  await request(app).post(`/api/polls/${pollId}/vote`).send({ voteConsent: 'poll-v1', optionId: option.id }).expect(403);
  expect(await PollVote.count({ where: { pollId } })).toBe(0);
});

test('guest votes update one record and public embed totals without exposing voters', async () => {
  const id = await createPoll();
  const { options } = await getPollEmbed(id);
  const path = '/api/polls/' + id + '/vote';
  await request(app).post(path).send({ optionId: options[0].id }).expect(400);
  const browser = request.agent(app);
  for (const option of options) {
    await browser.post('/api/polls/' + id + '/vote').send({ voteConsent: 'poll-v1', optionId: option.id }).expect(200);
  }
  expect(await PollVote.count({ where: { pollId: id } })).toBe(1);
  const poll = await getPollEmbed(id);
  expect(poll.options.map(o => o.voteCount)).toEqual([0, 1]);
  expect(poll.options[1]).not.toHaveProperty('votes');
  const stranger = request.agent(app);
  await stranger.post(path).set('User-Agent', 'Other browser').send({ voteConsent: 'poll-v1', optionId: options[0].id }).expect(409);
  expect((await stranger.get('/api/polls/' + id)).body.data.userVote).toBeFalsy();
  expect((await browser.get('/api/polls/' + id)).body.data.userVote.optionId).toBe(options[1].id);
  await stranger.delete(path);
  expect(await PollVote.count({ where: { pollId: id } })).toBe(1);
  await browser.delete(path).expect(200);
  expect(await PollVote.count({ where: { pollId: id } })).toBe(0);
  expect(poll).not.toHaveProperty('userVote');
});

test('open polls count only declared local accounts, including descendants, across result views', async () => {
  const region = await Location.create({ name: 'Rhodes', type: 'municipality', slug: 'rhodes' });
  const child = await Location.create({ name: 'Village', type: 'municipality', slug: 'village', parent_id: region.id });
  const outside = await Location.create({ name: 'Other', type: 'municipality', slug: 'other' });
  const id = await createPoll({ locationId: region.id, resultsVisibility: 'always' });
  const [yes, no] = (await getPollEmbed(id)).options;
  for (const [index, homeLocationId] of [region.id, child.id, outside.id, null].entries()) {
    const account = await User.create({
      username: 'resident' + index, email: 'resident' + index + '@example.org', password: 'testing123',
      firstNameNative: 'Test', lastNameNative: 'Voter', homeLocationId
    });
    await PollVote.create({ pollId: id, optionId: yes.id, userId: account.id, isAuthenticated: true });
  }
  const receipt = await request(app).post('/api/polls/' + id + '/vote').send({ voteConsent: 'poll-v1', optionId: no.id }).expect(200);
  expect(receipt.body.data.localVoteCounts).toEqual({ [yes.id]: 2 });
  const detail = await request(app).get('/api/polls/' + id).expect(200);
  const list = await request(app).get('/api/polls').expect(200);
  const results = await request(app).get('/api/polls/' + id + '/results').expect(200);
  expect(results.body.data.results.totalLocalVotes).toBe(2);
  for (const view of [await getPollEmbed(id), detail.body.data, list.body.data.find(p => p.id === id), results.body.data.results]) {
    expect(view.options.find(o => o.id === yes.id)).toMatchObject({ voteCount: 4, authenticatedVotes: 4, localVotes: 2 });
    expect(view.options.find(o => o.id === no.id)).toMatchObject({ voteCount: 1, authenticatedVotes: 0, localVotes: 0 });
    expect(JSON.stringify(view.options)).not.toContain('homeLocationId');
  }
  await Poll.update({ resultsVisibility: 'after_deadline' }, { where: { id } });
  expect((await getPollEmbed(id)).options[0]).not.toHaveProperty('localVotes');
  expect((await request(app).get('/api/polls/' + id)).body.data.options[0]).not.toHaveProperty('localVotes');
});

test.each(['after_vote', 'after_deadline'])('embed withholds %s results', async resultsVisibility => {
  const id = await createPoll({ resultsVisibility });
  const optionId = (await getPollEmbed(id)).options[0].id;
  const response = await request(app).post('/api/polls/' + id + '/vote').send({ voteConsent: 'poll-v1', optionId }).expect(200);
  expect(response.body.data.voteCounts).toEqual(resultsVisibility === 'after_vote' ? { [optionId]: 1 } : {});
  expect((await getPollEmbed(id)).options[0]).not.toHaveProperty('voteCount');
});

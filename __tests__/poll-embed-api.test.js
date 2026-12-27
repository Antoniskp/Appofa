const express = require('express');
const request = require('supertest');
const { sequelize, User, Poll, PollOption, PollVote } = require('../src/models');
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
  await request(app).post(`/api/polls/${pollId}/vote`).send({ optionId: option.id }).expect(403);
  expect(await PollVote.count({ where: { pollId } })).toBe(0);
});

test('guest votes update one record and public embed totals without exposing voters', async () => {
  const id = await createPoll();
  const { options } = await getPollEmbed(id);
  for (const option of options) {
    await request(app).post('/api/polls/' + id + '/vote').send({ optionId: option.id }).expect(200);
  }
  expect(await PollVote.count({ where: { pollId: id } })).toBe(1);
  const poll = await getPollEmbed(id);
  expect(poll.options.map(o => o.voteCount)).toEqual([0, 1]);
  expect(poll.options[1]).not.toHaveProperty('votes');
  expect(poll).not.toHaveProperty('userVote');
});

test.each(['after_vote', 'after_deadline'])('embed withholds %s results', async resultsVisibility => {
  const id = await createPoll({ resultsVisibility });
  const optionId = (await getPollEmbed(id)).options[0].id;
  const response = await request(app).post('/api/polls/' + id + '/vote').send({ optionId }).expect(200);
  expect(response.body.data.voteCounts).toEqual(resultsVisibility === 'after_vote' ? { [optionId]: 1 } : {});
  expect((await getPollEmbed(id)).options[0]).not.toHaveProperty('voteCount');
});

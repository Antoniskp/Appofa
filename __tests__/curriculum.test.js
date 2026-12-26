const express = require('express');
const request = require('supertest');
const Sequelize = require('sequelize');
const db = require('../src/config/database');
const migration = require('../src/migrations/20261226000002-curriculum');
const { grades, timetable, subjectKey } = require('../src/data/curriculum');
const { storeCsrfToken } = require('../src/utils/csrf');

jest.mock('../src/services/sessionService', () => ({
  resolveSession: req => req.headers.account && {
    id: Number(req.headers.account), emailVerified: req.headers.account !== '3',
  },
}));

const app = express();
app.use(express.json());
app.use('/api/curriculum', require('../src/routes/curriculumRoutes'));
const query = db.getQueryInterface();
const endpoint = '/api/curriculum/';
const headers = id => ({ account: String(id), Cookie: 'csrf_token=test' + id, 'x-csrf-token': 'test' + id });
const vote = (grade, subject, choice, id = 1) => request(app).put(endpoint + grade + '/vote')
  .set(headers(id)).send({ subject, choice });

beforeAll(async () => {
  await query.createTable('Users', { id: { type: Sequelize.INTEGER, primaryKey: true } });
  await query.bulkInsert('Users', [{ id: 1 }, { id: 2 }, { id: 3 }]);
  await migration.up(query, Sequelize);
  for (const id of [1, 2, 3]) storeCsrfToken('test' + id, id);
});
afterAll(async () => {
  await migration.down(query);
  await db.close();
});

test('each daytime pathway matches its weekly total without double-counting electives', () => {
  expect(grades).toHaveLength(17);
  expect(Object.keys(grades.find(g => g.id === 'e2').tracks)).toHaveLength(9);
  expect(Object.keys(grades.find(g => g.id === 'e3').tracks)).toHaveLength(35);
  const totals = [25,25,30,30,30,30,30,30,33,33,35,35,35,32,35,35,35];
  grades.forEach((grade, i) => {
    for (const track of Object.keys(grade.tracks || { '': true })) {
      const { hours, groups } = timetable(grade, track);
      expect(hours).toBe(totals[i]);
      const keys = groups.flatMap(group => Object.keys(group.rows).map(name => subjectKey(grade, track, name)));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  expect(grades.find(g => g.id === 'd4').common).toMatchObject({ 'Γλώσσα': 8, 'Μαθηματικά': 4, 'Αγγλικά': 3 });
});

test('verified votes can be changed and withdrawn, and public results omit personal choices', async () => {
  const subject = 'subject::Γλώσσα';
  await request(app).put(endpoint + 'd1/vote').send({ subject, choice: 'no' }).expect(401);
  await vote('d1', subject, 'no', 3).expect(403);
  await vote('d1', subject, 'invalid').expect(400);
  await vote('g2', subject, 'no').expect(400);
  await vote('d1', subject, 'required').expect(200);
  await vote('d1', subject, 'optional').expect(200);
  await vote('d1', subject, 'no', 2).expect(200);
  const { body } = await request(app).get(endpoint + 'd1').expect(200);
  expect(body.results[subject]).toEqual({ optional: 1, no: 1 });
  expect(body.mine).toEqual({});
  expect((await request(app).get(endpoint + 'd1').set(headers(1))).body.mine[subject]).toBe('optional');
  await vote('d1', subject, null).expect(200);
  expect((await request(app).get(endpoint + 'd1')).body.results[subject]).toEqual({ no: 1 });
});

test('multi-class proposals are atomic and votes stay in the selected class', async () => {
  const propose = (title, ids) => request(app).post(endpoint + 'd2/proposals').set(headers(1))
    .send({ title, grades: ids, description: 'Πρακτικά παραδείγματα για παιδιά.' });
  await propose('ΓΛΩΣΣΑ', ['d2']).expect(409);
  await propose('Κηπουρική', ['d2', 'd3']).expect(201);
  await propose('κηπουρικη', ['d4', 'd2']).expect(409);
  expect((await request(app).get(endpoint + 'd4')).body.proposals).toHaveLength(0);
  const [item] = (await request(app).get(endpoint + 'd2')).body.proposals;
  expect(item.userId).toBeUndefined();
  await vote('d2', 'proposal:' + item.id, 'required').expect(200);
  await vote('d3', 'proposal:' + item.id, 'required').expect(400);
});

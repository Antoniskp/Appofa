const express = require('express');
const request = require('supertest');
const { Sequelize } = require('sequelize');
const { Article, Organization, User, sequelize } = require('../src/models');
const { createArticle, updateArticle } = require('../src/services/articleService');
const migration = require('../src/migrations/20261205000000-create-article-profile-links');

const app = express();
app.use('/api/articles', require('../src/routes/articleRoutes'));
app.use('/api/persons', require('../src/routes/personRoutes'));
app.use('/api/organizations', require('../src/routes/organizationRoutes'));

const credentials = { password: 'password123' };
const news = {
  type: 'news',
  status: 'published',
  newsApproved: true,
  title: 'Changes to the island ferry routes',
  content: 'Public reporting about new summer ferry routes.',
};

let author;
let person;
let company;
let privateOrganization;

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const queryInterface = sequelize.getQueryInterface();
  await migration.down(queryInterface);
  await migration.up(queryInterface, Sequelize);
  author = await User.create({ ...credentials, username: 'news-editor', email: 'news-editor@example.com', role: 'admin' });
  person = await User.create({
    ...credentials, username: 'ferry-director', email: 'director@example.com', slug: 'maria-riga', profileVisibility: 'public',
    claimStatus: 'unclaimed', firstNameNative: 'Maria', lastNameNative: 'Riga',
  });
  company = await Organization.create({
    name: 'Island Ferries', slug: 'island-ferries', type: 'company', createdByUserId: author.id,
  });
  privateOrganization = await Organization.create({
    name: 'Island Ferries Staff', slug: 'island-ferries-staff', type: 'organization', isPublic: false,
    createdByUserId: author.id,
  });
});

afterAll(() => sequelize.close());

test('finds public people by full name and restricts organization search to public profiles', async () => {
  const people = await request(app).get('/api/persons/search').query({ search: 'Maria Riga' }).expect(200);
  expect(people.body.data.users.map(({ id }) => id)).toEqual([person.id]);

  const organizations = await request(app).get('/api/organizations')
    .query({ search: 'Island Ferries', publicOnly: true }).expect(200);
  expect(organizations.body.data.organizations.map(({ id }) => id)).toEqual([company.id]);
});

test('returns linked profiles on a story and only approved, published news in profile feeds', async () => {
  const links = { personIds: [person.id, person.id], organizationIds: [company.id] };
  const published = await createArticle(author.id, author.role, { ...news, ...links });
  expect(published.success).toBe(true);
  const { id } = published.data.article;

  const hidden = await createArticle(author.id, author.role, { ...news, ...links, newsApproved: false });
  const draft = await createArticle(author.id, author.role, { ...news, ...links, status: 'draft' });
  expect(hidden.success && draft.success).toBe(true);

  const detail = await request(app).get(`/api/articles/${id}`).expect(200);
  expect(detail.body.data.article.linkedPeople).toEqual([
    expect.objectContaining({ id: person.id, slug: person.slug }),
  ]);
  expect(detail.body.data.article.linkedPeople[0]).not.toHaveProperty('email');
  expect(detail.body.data.article.linkedOrganizations).toEqual([{ id: company.id, slug: company.slug, name: company.name }]);

  for (const profile of [{ personId: person.id }, { organizationId: company.id }, { personId: person.id, organizationId: company.id }]) {
    const response = await request(app).get('/api/articles').query({ ...profile, limit: 1, orderBy: 'publishedAt' }).expect(200);
    expect(response.body.data.articles.map((article) => article.id)).toEqual([id]);
    expect(response.body.data.pagination.total).toBe(1);
  }
});

test('preserves omitted links, supports replacing links, and rejects private profiles without saving the edit', async () => {
  const created = await createArticle(author.id, author.role, {
    ...news, personIds: [person.id], organizationIds: [company.id],
  });
  const { id } = created.data.article;

  const failed = await updateArticle(id, author, { title: 'An invalid edit', organizationIds: [privateOrganization.id] });
  expect(failed.status).toBe(400);
  expect((await Article.findByPk(id)).title).toBe(news.title);

  const removed = await updateArticle(id, author, { personIds: [] });
  expect(removed.data.article.linkedPeople).toEqual([]);
  expect(removed.data.article.linkedOrganizations.map((organization) => organization.id)).toEqual([company.id]);

  expect((await updateArticle(id, author, { type: 'analysis' })).success).toBe(true);
  const restored = await updateArticle(id, author, { type: 'news' });
  expect(restored.data.article.linkedOrganizations).toEqual([]);
});

test('videos link to people and parties independently of news approval and exclude drafts', async () => {
  const party = await Organization.create({
    name: 'Island Party', slug: 'island-party', type: 'party', createdByUserId: author.id,
  });
  const video = {
    type: 'video', title: 'Ferry policy debate', status: 'published',
    sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceProvider: 'youtube',
    sourceMeta: { videoKind: 'educational' },
    personIds: [person.id, person.id], organizationIds: [company.id, party.id],
  };
  const created = await createArticle(author.id, author.role, video);
  expect(created.success).toBe(true);
  const { id } = created.data.article;
  const draft = await createArticle(author.id, author.role, { ...video, status: 'draft' });
  expect(draft.success).toBe(true);

  const detail = await request(app).get(`/api/articles/${id}`).expect(200);
  expect(detail.body.data.article.linkedPeople.map(p => p.id)).toEqual([person.id]);
  expect(detail.body.data.article.linkedOrganizations.map(({ id, type }) => [id, type]))
    .toEqual([[company.id, 'company'], [party.id, 'party']]);

  const feed = async (filters) => {
    const response = await request(app).get('/api/articles').query(filters).expect(200);
    return response.body.data.articles.map(article => article.id);
  };
  const filters = { type: 'video', organizationId: party.id };
  const filtered = await request(app).get('/api/articles').query({ ...filters, personId: person.id }).expect(200);
  expect(filtered.body.data.articles[0].linkedOrganizations).toEqual([{ id: party.id, slug: party.slug, name: party.name }]);
  expect(filtered.body.data.articles[0].linkedPeople[0]).not.toHaveProperty('email');
  expect(await feed(filters)).toEqual([id]);
  expect(await feed({ ...filters, personId: person.id, videoKind: 'educational', search: 'debate' })).toEqual([id]);
  expect(await feed({ ...filters, videoKind: 'news' })).toEqual([]);
  expect(await feed({ organizationId: party.id })).toEqual([]);
  expect((await updateArticle(id, author, { organizationIds: [privateOrganization.id] })).status).toBe(400);
  expect((await updateArticle(id, author, { personIds: [] })).success).toBe(true);
  expect(await feed({ ...filters, personId: person.id })).toEqual([]);
  expect(await feed(filters)).toEqual([id]);
  expect((await updateArticle(id, author, { type: 'analysis' })).success).toBe(true);
  const restored = await updateArticle(id, author, { type: 'video' });
  expect(restored.data.article.linkedOrganizations).toEqual([]);
});

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/index');
const { sequelize, User, Location, LocationRole } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');

describe('Location Elections API', () => {
  let municipality;
  let prefecture;
  let country;
  let residentA;
  let residentB;
  let outsider;
  let residentAToken;
  let outsiderToken;

  const csrfHeaders = (token, userId) => {
    const csrfToken = `test-location-election-csrf-${userId}`;
    storeCsrfToken(csrfToken, userId);
    return {
      Authorization: `Bearer ${token}`,
      Cookie: [`csrf_token=${csrfToken}`],
      'x-csrf-token': csrfToken,
    };
  };

  beforeAll(async () => {
    await sequelize.sync({ force: true });

    country = await Location.create({
      name: 'Election Country',
      type: 'country',
      slug: 'country-election-country',
      code: 'EL',
    });

    prefecture = await Location.create({
      name: 'Election Prefecture',
      type: 'prefecture',
      slug: 'prefecture-election-prefecture',
      parent_id: country.id,
    });

    municipality = await Location.create({
      name: 'Election Municipality',
      type: 'municipality',
      slug: 'municipality-election-municipality',
      parent_id: prefecture.id,
    });

    residentA = await User.create({
      emailVerified: true,
      username: 'residentA',
      email: 'residentA@test.com',
      password: 'password123',
      homeLocationId: municipality.id,
    });

    residentB = await User.create({
      emailVerified: true,
      username: 'residentB',
      email: 'residentB@test.com',
      password: 'password123',
      homeLocationId: municipality.id,
    });

    outsider = await User.create({
      emailVerified: true,
      username: 'outsider',
      email: 'outsider@test.com',
      password: 'password123',
      homeLocationId: country.id,
    });

    await require('../src/models').MunicipalDeclaration.create({
      userId: residentA.id, candidateOptIn: true, kind: 'voter', locationId: municipality.id, status: 'confirmed', slot: 'current', declaredAt: new Date(),
    });
    await require('../src/models').MunicipalDeclaration.create({
        userId: residentB.id, candidateOptIn: true, locationId: municipality.id, kind: 'voter', status: 'confirmed', slot: 'current', declaredAt: new Date(),
      });
    await LocationRole.create({
      locationId: municipality.id,
      roleKey: 'moderator',
      userId: residentB.id,
      sortOrder: 0,
    });

    residentAToken = jwt.sign(
      { id: residentA.id, role: residentA.role, email: residentA.email, username: residentA.username },
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production'
    );

    outsiderToken = jwt.sign(
      { id: outsider.id, role: outsider.role, email: outsider.email, username: outsider.username },
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production'
    );
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('returns moderator + configured role elections for municipality', async () => {
    const response = await request(app)
      .get(`/api/locations/${municipality.id}/elections`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.locationType).toBe('municipality');
    expect(response.body.elections.map((election) => election.roleKey)).toEqual([
      'moderator',
      'mayor',
      'deputy_mayor',
      'council_president',
    ]);
    expect(response.body.elections[0].currentHolder.username).toBe('residentB');
  });

  it('returns only moderator election for country locations', async () => {
    const response = await request(app)
      .get(`/api/locations/${country.id}/elections`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.locationType).toBe('country');
    expect(response.body.elections.map((election) => election.roleKey)).toEqual(['moderator']);
  });

  it('includes confirmed voters from descendant municipalities as candidates and canVote for parent elections', async () => {
    const response = await request(app)
      .get(`/api/locations/${prefecture.id}/elections`)
      .set('Authorization', `Bearer ${residentAToken}`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.canVote).toBe(true);

    const moderatorElection = response.body.elections.find((election) => election.roleKey === 'moderator');
    const candidateIds = moderatorElection.results.map((candidate) => candidate.userId);
    expect(candidateIds).toContain(residentA.id);
    expect(candidateIds).toContain(residentB.id);

    await request(app)
      .post(`/api/locations/${prefecture.id}/elections/moderator/vote`)
      .set(csrfHeaders(residentAToken, residentA.id))
      .send({ candidateUserId: residentB.id })
      .expect(200);

    await request(app)
      .delete(`/api/locations/${prefecture.id}/elections/moderator/vote`)
      .set(csrfHeaders(residentAToken, residentA.id))
      .expect(200);
  });

  it('allows a location member to cast, change and remove vote', async () => {
    await request(app)
      .post(`/api/locations/${municipality.id}/elections/moderator/vote`)
      .set(csrfHeaders(residentAToken, residentA.id))
      .send({ candidateUserId: residentB.id })
      .expect(200);

    await request(app)
      .post(`/api/locations/${municipality.id}/elections/moderator/vote`)
      .set(csrfHeaders(residentAToken, residentA.id))
      .send({ candidateUserId: residentA.id })
      .expect(200);

    const afterUpdate = await request(app)
      .get(`/api/locations/${municipality.id}/elections`)
      .set('Authorization', `Bearer ${residentAToken}`)
      .expect(200);

    const moderatorElection = afterUpdate.body.elections.find((election) => election.roleKey === 'moderator');
    expect(moderatorElection.myVote).toEqual({ candidateUserId: residentA.id });
    expect(moderatorElection.totalVotes).toBe(1);

    await request(app)
      .delete(`/api/locations/${municipality.id}/elections/moderator/vote`)
      .set(csrfHeaders(residentAToken, residentA.id))
      .expect(200);

    const afterDelete = await request(app)
      .get(`/api/locations/${municipality.id}/elections`)
      .set('Authorization', `Bearer ${residentAToken}`)
      .expect(200);

    const moderatorAfterDelete = afterDelete.body.elections.find((election) => election.roleKey === 'moderator');
    expect(moderatorAfterDelete.myVote).toBeNull();
    expect(moderatorAfterDelete.totalVotes).toBe(0);
  });

  it('rejects votes from users outside the location', async () => {
    const response = await request(app)
      .post(`/api/locations/${municipality.id}/elections/moderator/vote`)
      .set(csrfHeaders(outsiderToken, outsider.id))
      .send({ candidateUserId: residentA.id })
      .expect(403);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Απαιτείται επιβεβαίωση ψηφοφόρου για αυτή την περιοχή.');
  });

  it('uses the confirmed voting municipality independently of residence and permits withdrawal after revocation', async () => {
    const declaration = await require('../src/models').MunicipalDeclaration.create({
      userId: outsider.id, kind: 'voter', locationId: municipality.id, status: 'pending', slot: 'current', declaredAt: new Date(),
    });
    const url = '/api/locations/' + municipality.id + '/elections/moderator/vote';
    const cast = candidateUserId => request(app).post(url).set(csrfHeaders(outsiderToken, outsider.id)).send({ candidateUserId });
    await cast(residentA.id).expect(403);
    await declaration.update({ status: 'confirmed' });
    const list = await request(app).get('/api/locations/' + municipality.id + '/elections')
      .set('Authorization', 'Bearer ' + outsiderToken).expect(200);
    expect(list.body.elections[0].results.map(row => row.userId)).not.toContain(outsider.id);
    await cast(outsider.id).expect(400);
    await cast(residentA.id).expect(200);
    const guest = await request(app).get('/api/locations/' + municipality.id + '/elections').expect(200);
    expect(guest.body.elections[0]).toMatchObject({ totalVotes: 1, restrictedVotes: 1, results: [] });
    await declaration.update({ status: 'revoked' });
    await cast(residentB.id).expect(403);
    await request(app).delete(url).set(csrfHeaders(outsiderToken, outsider.id)).expect(200);
  });
});

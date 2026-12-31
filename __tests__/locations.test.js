const request = require('supertest');
const app = require('../src/index');
const { sequelize, User, Location, LocationLink, Article, UserLocationRole, LocationRole, CandidateRegistration,
  Comment, LocationImprovement, GovernmentPosition, GovernmentCurrentHolder } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');

describe('Location API Tests', () => {
  let adminToken;
  let editorToken;
  let viewerToken;
  let viewerCsrfToken;
  let testLocation;

  beforeAll(async () => {
    await sequelize.sync({ force: true });

    // Create test users
    const admin = await User.create({
      username: 'admin',
      email: 'admin@test.com',
      password: 'password123',
      role: 'admin'
    });

    const editor = await User.create({
      username: 'editor',
      email: 'editor@test.com',
      password: 'password123',
      role: 'editor'
    });

    const viewer = await User.create({
      username: 'viewer',
      email: 'viewer@test.com',
      password: 'password123',
      role: 'viewer'
    });

    // Login users
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'password123' });
    adminToken = adminLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');

    const editorLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'editor@test.com', password: 'password123' });
    editorToken = editorLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');

    const viewerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'viewer@test.com', password: 'password123' });
    viewerToken = viewerLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');
    viewerCsrfToken = viewerLogin.headers['set-cookie'].find(c => c.startsWith('csrf_token=')).split(';')[0].replace('csrf_token=', '');
  });

  afterAll(async () => {
    await sequelize.close();
  });

  describe('GET /api/locations', () => {
    it('serves searchable places without coordinates, boundaries or moderator profiles in picker mode', async () => {
      const town = await Location.create({ name: 'Picker Town', name_local: 'Πόλη', slug: 'picker-town', type: 'municipality' });
      const { body } = await request(app).get('/api/locations')
        .query({ type: 'municipality', view: 'picker', search: 'Picker', limit: 1 }).expect(200);
      expect(body.locations).toEqual([{
        id: town.id, name: town.name, name_local: 'Πόλη', slug: town.slug, type: 'municipality', parent: null,
      }]);
      expect(body.pagination).toEqual({ total: 1, limit: 1, offset: 0 });
    });

    it('returns only selectable municipality centers without heavy location details', async () => {
      const country = await Location.create({ name: 'Center Country', slug: 'center-country', type: 'country' });
      const region = await Location.create({ name: 'Center Region', slug: 'center-region', type: 'prefecture', parent_id: country.id });
      const town = await Location.create({ name: 'Center Town', slug: 'center-town', type: 'municipality', parent_id: region.id, lat: 38, lng: 23 });
      await Location.create({ name: 'Missing point', slug: 'missing-point', type: 'municipality', parent_id: region.id });
      await Location.create({ name: 'Orphan', slug: 'orphan', type: 'municipality', lat: 38, lng: 23 });
      const { body } = await request(app).get('/api/locations/municipality-centers').expect(200);
      expect(body.locations).toEqual([{
        id: town.id, name: town.name, name_local: null, lat: 38, lng: 23,
        parent: { name: region.name, name_local: null },
      }]);
    });

    it('should list locations without authentication', async () => {
      const response = await request(app)
        .get('/api/locations')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.locations)).toBe(true);
    });

    it('should sort locations by most users with name as tie-breaker', async () => {
      const [alpha, beta, gamma] = await Promise.all([
        Location.create({ name: 'Alpha Users', slug: 'alpha-users', type: 'prefecture' }),
        Location.create({ name: 'Beta Users', slug: 'beta-users', type: 'prefecture' }),
        Location.create({ name: 'Gamma Users', slug: 'gamma-users', type: 'prefecture' })
      ]);

      const [u1, u2, u3, u4, u5] = await Promise.all([
        User.create({ username: 'locsortuser1', email: 'locsortuser1@test.com', password: 'password123', role: 'viewer' }),
        User.create({ username: 'locsortuser2', email: 'locsortuser2@test.com', password: 'password123', role: 'viewer' }),
        User.create({ username: 'locsortuser3', email: 'locsortuser3@test.com', password: 'password123', role: 'viewer' }),
        User.create({ username: 'locsortuser4', email: 'locsortuser4@test.com', password: 'password123', role: 'viewer' }),
        User.create({ username: 'locsortuser5', email: 'locsortuser5@test.com', password: 'password123', role: 'viewer' })
      ]);

      await Promise.all([
        LocationLink.create({ location_id: alpha.id, entity_type: 'user', entity_id: u1.id }),
        LocationLink.create({ location_id: beta.id, entity_type: 'user', entity_id: u2.id }),
        LocationLink.create({ location_id: beta.id, entity_type: 'user', entity_id: u3.id }),
        LocationLink.create({ location_id: gamma.id, entity_type: 'user', entity_id: u4.id }),
        LocationLink.create({ location_id: gamma.id, entity_type: 'user', entity_id: u5.id })
      ]);

      const response = await request(app)
        .get('/api/locations')
        .query({ sort: 'mostUsers', limit: 3 })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.locations).toHaveLength(3);
      expect(response.body.locations.map((location) => location.name)).toEqual([
        'Beta Users',
        'Gamma Users',
        'Alpha Users'
      ]);
      expect(response.body.locations.map((location) => location.userCount)).toEqual([2, 2, 1]);
      expect(response.body.locations[0].userCount).toEqual(expect.any(Number));
    });

    it('should include searchable home-location users once in most users count', async () => {
      const [alpha, beta] = await Promise.all([
        Location.create({ name: 'MostUsersUnion Alpha', slug: 'mostusersunion-alpha', type: 'international' }),
        Location.create({ name: 'MostUsersUnion Beta', slug: 'mostusersunion-beta', type: 'international' })
      ]);

      const [linkedAndHome, homeOnlySearchable, homeOnlyNotSearchable, betaLinked] = await Promise.all([
        User.create({
          username: 'mostusersunion_linked_home',
          email: 'mostusersunion_linked_home@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: alpha.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'mostusersunion_home_only',
          email: 'mostusersunion_home_only@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: alpha.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'mostusersunion_hidden_home',
          email: 'mostusersunion_hidden_home@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: alpha.id,
          profileVisibility: 'hidden'
        }),
        User.create({
          username: 'mostusersunion_beta_linked',
          email: 'mostusersunion_beta_linked@test.com',
          password: 'password123',
          role: 'viewer',
          profileVisibility: 'registered'
        })
      ]);

      await Promise.all([
        LocationLink.create({ location_id: alpha.id, entity_type: 'user', entity_id: linkedAndHome.id }),
        LocationLink.create({ location_id: beta.id, entity_type: 'user', entity_id: betaLinked.id })
      ]);

      const response = await request(app)
        .get('/api/locations')
        .query({ sort: 'mostUsers', type: 'international', limit: 2 })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.locations).toHaveLength(2);
      expect(response.body.locations.map((location) => location.name)).toEqual([
        'MostUsersUnion Alpha',
        'MostUsersUnion Beta'
      ]);
      expect(response.body.locations.map((location) => location.userCount)).toEqual([2, 1]);
    });

    it('should aggregate descendant real users for parents and exclude unclaimed profiles', async () => {
      const country = await Location.create({ name: 'MostUsers Tree Country', slug: 'mostusers-tree-country', type: 'country' });
      const prefecture = await Location.create({ name: 'MostUsers Tree Prefecture', slug: 'mostusers-tree-prefecture', type: 'prefecture', parent_id: country.id });
      const municipality = await Location.create({ name: 'MostUsers Tree Municipality', slug: 'mostusers-tree-municipality', type: 'municipality', parent_id: prefecture.id });

      const [linkedRealUser, linkedUnclaimedUser, homeRealUser, homeUnclaimedUser] = await Promise.all([
        User.create({
          username: 'mostusers_tree_linked_real',
          email: 'mostusers_tree_linked_real@test.com',
          password: 'password123',
          role: 'viewer'
        }),
        User.create({
          username: 'mostusers_tree_linked_unclaimed',
          email: 'mostusers_tree_linked_unclaimed@placeholder.appofasi.gr',
          password: 'password123',
          role: 'viewer',
          claimStatus: 'unclaimed'
        }),
        User.create({
          username: 'mostusers_tree_home_real',
          email: 'mostusers_tree_home_real@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: municipality.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'mostusers_tree_home_unclaimed',
          email: 'mostusers_tree_home_unclaimed@placeholder.appofasi.gr',
          password: 'password123',
          role: 'viewer',
          homeLocationId: municipality.id,
          profileVisibility: 'registered',
          claimStatus: 'unclaimed'
        })
      ]);

      await Promise.all([
        LocationLink.create({ location_id: municipality.id, entity_type: 'user', entity_id: linkedRealUser.id }),
        LocationLink.create({ location_id: municipality.id, entity_type: 'user', entity_id: linkedUnclaimedUser.id })
      ]);

      const response = await request(app)
        .get('/api/locations')
        .query({ sort: 'mostUsers', limit: 200 })
        .expect(200);

      expect(response.body.success).toBe(true);
      const treeLocations = response.body.locations.filter((location) =>
        [country.id, prefecture.id, municipality.id].includes(location.id)
      );
      expect(treeLocations).toHaveLength(3);

      const countsById = Object.fromEntries(treeLocations.map((location) => [location.id, location.userCount]));
      expect(countsById[country.id]).toBe(2);
      expect(countsById[prefecture.id]).toBe(2);
      expect(countsById[municipality.id]).toBe(2);
      expect(treeLocations.find((location) => location.id === municipality.id)?.parent?.id).toBe(prefecture.id);
    });

    it('should include aggregate user counts without changing default name ordering', async () => {
      const country = await Location.create({ name: 'User Count Homepage Country', slug: 'user-count-homepage-country', type: 'country' });
      const alpha = await Location.create({ name: 'A Homepage Prefecture', slug: 'a-homepage-prefecture', type: 'prefecture', parent_id: country.id });
      const beta = await Location.create({ name: 'B Homepage Prefecture', slug: 'b-homepage-prefecture', type: 'prefecture', parent_id: country.id });
      const alphaMunicipality = await Location.create({ name: 'A Homepage Municipality', slug: 'a-homepage-municipality', type: 'municipality', parent_id: alpha.id });

      const [alphaUser, betaUserOne, betaUserTwo] = await Promise.all([
        User.create({
          username: 'homepage_count_alpha',
          email: 'homepage_count_alpha@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: alphaMunicipality.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'homepage_count_beta_one',
          email: 'homepage_count_beta_one@test.com',
          password: 'password123',
          role: 'viewer',
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'homepage_count_beta_two',
          email: 'homepage_count_beta_two@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: beta.id,
          profileVisibility: 'registered'
        })
      ]);

      await Promise.all([
        LocationLink.create({ location_id: alphaMunicipality.id, entity_type: 'user', entity_id: alphaUser.id }),
        LocationLink.create({ location_id: beta.id, entity_type: 'user', entity_id: betaUserOne.id })
      ]);

      const response = await request(app)
        .get('/api/locations')
        .query({
          type: 'prefecture',
          parent_id: country.id,
          includeUserCounts: true,
          limit: 10
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.locations.map((location) => location.name)).toEqual([
        'A Homepage Prefecture',
        'B Homepage Prefecture'
      ]);
      expect(response.body.locations.map((location) => location.userCount)).toEqual([1, 2]);
    });

    it('should include approved public candidate previews for homepage prefectures', async () => {
      const country = await Location.create({ name: 'Candidate Preview Country', slug: 'candidate-preview-country', type: 'country' });
      const prefecture = await Location.create({ name: 'Candidate Preview Prefecture', slug: 'candidate-preview-prefecture', type: 'prefecture', parent_id: country.id });
      const municipality = await Location.create({ name: 'Candidate Preview Municipality', slug: 'candidate-preview-municipality', type: 'municipality', parent_id: prefecture.id });

      const [visibleCandidate, hiddenCandidate, pendingCandidate] = await Promise.all([
        User.create({
          username: 'homepage_visible_candidate',
          email: 'homepage_visible_candidate@test.com',
          password: 'password123',
          role: 'candidate',
          firstNameEn: 'Visible',
          lastNameEn: 'Candidate',
          profileVisibility: 'public',
        }),
        User.create({
          username: 'homepage_hidden_candidate',
          email: 'homepage_hidden_candidate@test.com',
          password: 'password123',
          role: 'candidate',
          firstNameEn: 'Hidden',
          lastNameEn: 'Candidate',
          profileVisibility: 'hidden',
        }),
        User.create({
          username: 'homepage_pending_candidate',
          email: 'homepage_pending_candidate@test.com',
          password: 'password123',
          role: 'candidate',
          firstNameEn: 'Pending',
          lastNameEn: 'Candidate',
          profileVisibility: 'public',
        }),
      ]);

      await Promise.all([
        CandidateRegistration.create({
          userId: visibleCandidate.id,
          locationId: municipality.id,
          positionType: 'parliamentary',
          electionCycle: 'current',
          partyName: 'Preview Party',
          status: 'approved',
        }),
        CandidateRegistration.create({
          userId: hiddenCandidate.id,
          locationId: prefecture.id,
          positionType: 'parliamentary',
          electionCycle: 'current',
          status: 'approved',
        }),
        CandidateRegistration.create({
          userId: pendingCandidate.id,
          locationId: prefecture.id,
          positionType: 'parliamentary',
          electionCycle: 'current',
          status: 'submitted',
        }),
      ]);

      const response = await request(app)
        .get('/api/locations')
        .query({
          type: 'prefecture',
          parent_id: country.id,
          includeCandidatePreview: true,
          limit: 10,
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.locations).toHaveLength(1);
      expect(response.body.locations[0].candidateCount).toBe(1);
      expect(response.body.locations[0].candidatePreview).toHaveLength(1);
      expect(response.body.locations[0].candidatePreview[0].candidate.displayName).toBe('Visible Candidate');
      expect(response.body.locations[0].candidatePreview[0].partyName).toBe('Preview Party');
    });
  });

  describe('POST /api/locations', () => {
    it('should create location as admin', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Greece',
          type: 'country',
          code: 'GR',
          lat: 39.0742,
          lng: 21.8243
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Greece');
      testLocation = response.body.location;
    });

    it('should create location with boundary GeoJSON', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Boundary Test Prefecture',
          type: 'prefecture',
          boundary_geojson: {
            type: 'Feature',
            properties: { source: 'test' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [23.72, 37.98],
                  [23.73, 37.98],
                  [23.73, 37.99],
                  [23.72, 37.99],
                  [23.72, 37.98]
                ]
              ]
            }
          }
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.location.boundary_geojson).toBeTruthy();
      expect(response.body.location.boundary_geojson.type).toBe('Feature');
    });

    it('should create location with boundary color and map defaults', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Colored Prefecture',
          type: 'prefecture',
          parent_id: testLocation.id,
          boundary_color: '#12abef',
          map_default_center_lat: 38.05,
          map_default_center_lng: 23.85,
          map_default_zoom: 7,
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.location.boundary_color).toBe('#12abef');
      expect(Number(response.body.location.map_default_center_lat)).toBeCloseTo(38.05);
      expect(Number(response.body.location.map_default_center_lng)).toBeCloseTo(23.85);
      expect(response.body.location.map_default_zoom).toBe(7);
    });

    it('should reject invalid boundary color', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Invalid Color Prefecture',
          type: 'prefecture',
          parent_id: testLocation.id,
          boundary_color: 'blue',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid boundary color');
    });

    it('should not create location as viewer', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${viewerToken}`)
        .send({
          name: 'Italy',
          type: 'country',
          code: 'IT'
        })
        .expect(403);

      expect(response.body.success).toBe(false);
    });

    it('should prevent duplicate locations', async () => {
      await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'France',
          type: 'country',
          code: 'FR'
        })
        .expect(201);

      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'France',
          type: 'country',
          code: 'FR'
        })
        .expect(409);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });

    it('should create location with Wikipedia URL', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Japan',
          type: 'country',
          code: 'JP',
          wikipedia_url: 'https://en.wikipedia.org/wiki/Japan'
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Japan');
      expect(response.body.location.wikipedia_url).toBe('https://en.wikipedia.org/wiki/Japan');
    });

    it('should reject invalid Wikipedia URL', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'TestCountry',
          type: 'country',
          wikipedia_url: 'https://example.com/fake-wiki'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid Wikipedia URL');
    });

    it('should accept empty Wikipedia URL', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Germany',
          type: 'country',
          code: 'DE',
          wikipedia_url: ''
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Germany');
    });

    it('should reject unsupported boundary geometry type', async () => {
      const response = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Invalid Boundary Country',
          type: 'country',
          boundary_geojson: {
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: [23.72, 37.98]
            }
          }
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid boundary GeoJSON');
    });
  });

  describe('GET /api/locations/:id', () => {
    it('only attributes a reviewed population source to its matching current figure', async () => {
      const place = await Location.create({ name: 'Test Town', type: 'municipality', slug: 'reviewed-population', population_override: 1200 });
      await LocationImprovement.create({ locationId: place.id, field: 'population_override', kind: 'source',
        originalValue: '1000', proposedValue: '1200', status: 'accepted', reviewedAt: new Date(), sourceUrl: 'https://example.org/census' });
      const read = () => request(app).get(`/api/locations/${place.id}`).expect(200);
      expect((await read()).body.location.populationReview.sourceUrl).toBe('https://example.org/census');
      await place.update({ population_override: 1300 });
      expect((await read()).body.location.populationReview).toBeNull();
    });

    it('uses the term start for the same national office and holder', async () => {
      const place = await Location.create({ name: 'Country fixture', type: 'country', slug: 'term-date-fixture', code: 'GR' });
      const user = await User.findOne({ where: { username: 'admin' } });
      await LocationRole.create({ locationId: place.id, roleKey: 'president', userId: user.id });
      const position = await GovernmentPosition.create({ slug: 'term-date-head-of-state', title: 'Head of State', positionTypeKey: 'head_of_state', scope: 'national', countryCode: 'GR' });
      const holder = await GovernmentCurrentHolder.create({ userId: user.id, positionId: position.id, since: '2025-03-13' });
      const assignment = async () => {
        const res = await request(app).get(`/api/locations/${place.id}/roles`).expect(200);
        return res.body.roles.find(role => role.key === 'president').assignment;
      };
      expect((await assignment()).termStart).toBe('2025-03-13');
      await holder.update({ isActive: false });
      expect((await assignment()).termStart).toBeUndefined();
    });

    it('should get location by id', async () => {
      const response = await request(app)
        .get(`/api/locations/${testLocation.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Greece');
    });

    it('should aggregate subtree real users in stats and exclude unclaimed profiles', async () => {
      const parent = await Location.create({ name: 'Location Stats Parent', slug: 'location-stats-parent', type: 'country' });
      const child = await Location.create({ name: 'Location Stats Child', slug: 'location-stats-child', type: 'municipality', parent_id: parent.id });

      const [linkedHomeRealUser, linkedOnlyRealUser, homeOnlyRealUser, linkedUnclaimedUser, homeUnclaimedUser] = await Promise.all([
        User.create({
          username: 'locstats_linked_home_real',
          email: 'locstats_linked_home_real@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: child.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'locstats_linked_only_real',
          email: 'locstats_linked_only_real@test.com',
          password: 'password123',
          role: 'viewer'
        }),
        User.create({
          username: 'locstats_home_only_real',
          email: 'locstats_home_only_real@test.com',
          password: 'password123',
          role: 'viewer',
          homeLocationId: child.id,
          profileVisibility: 'registered'
        }),
        User.create({
          username: 'locstats_linked_unclaimed',
          email: 'locstats_linked_unclaimed@placeholder.appofasi.gr',
          password: 'password123',
          role: 'viewer',
          claimStatus: 'unclaimed'
        }),
        User.create({
          username: 'locstats_home_unclaimed',
          email: 'locstats_home_unclaimed@placeholder.appofasi.gr',
          password: 'password123',
          role: 'viewer',
          homeLocationId: child.id,
          profileVisibility: 'registered',
          claimStatus: 'unclaimed'
        })
      ]);

      await Promise.all([
        LocationLink.create({ location_id: child.id, entity_type: 'user', entity_id: linkedHomeRealUser.id }),
        LocationLink.create({ location_id: child.id, entity_type: 'user', entity_id: linkedOnlyRealUser.id }),
        LocationLink.create({ location_id: child.id, entity_type: 'user', entity_id: linkedUnclaimedUser.id })
      ]);

      const response = await request(app)
        .get(`/api/locations/${parent.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.stats.userCount).toBe(3);
    });

    it('should NOT show parent-assigned moderator on child location', async () => {
      const country = await Location.create({ name: 'Exact Mod Country', slug: 'exact-mod-country', type: 'country' });
      const child = await Location.create({ name: 'Exact Mod Child', slug: 'exact-mod-child', type: 'prefecture', parent_id: country.id });
      const parentMod = await User.create({
        username: 'parent_mod',
        email: 'parent_mod@test.com',
        password: 'password123',
        role: 'moderator',
        homeLocationId: country.id
      });
      // Assign moderator only to the parent (country), NOT to the child
      await UserLocationRole.create({ userId: parentMod.id, locationId: country.id, roleKey: 'moderator' });

      const response = await request(app)
        .get(`/api/locations/${child.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.hasModerator).toBe(false);
      expect(response.body.location.moderatorPreview).toBeNull();
    });

    it('should show moderator assigned to exact location on detail page', async () => {
      const country = await Location.create({ name: 'Direct Mod Country', slug: 'direct-mod-country', type: 'country' });
      const child = await Location.create({ name: 'Direct Mod Child', slug: 'direct-mod-child', type: 'prefecture', parent_id: country.id });
      const moderator = await User.create({
        username: 'direct_mod',
        email: 'direct_mod@test.com',
        password: 'password123',
        role: 'moderator',
        homeLocationId: child.id
      });
      // Assign moderator directly to the child location
      await UserLocationRole.create({ userId: moderator.id, locationId: child.id, roleKey: 'moderator' });

      const response = await request(app)
        .get(`/api/locations/${child.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.hasModerator).toBe(true);
      expect(response.body.location.moderatorPreview.id).toBe(moderator.id);
    });

    it('should be consistent between list and detail for moderator presence', async () => {
      const country = await Location.create({ name: 'Consistent Mod Country', slug: 'consistent-mod-country', type: 'country' });
      const child = await Location.create({ name: 'Consistent Mod Child', slug: 'consistent-mod-child', type: 'prefecture', parent_id: country.id });
      // Moderator assigned to parent only (no UserLocationRole for child)
      const consistencyMod = await User.create({
        username: 'consistency_mod',
        email: 'consistency_mod@test.com',
        password: 'password123',
        role: 'moderator',
        homeLocationId: country.id
      });
      await UserLocationRole.create({ userId: consistencyMod.id, locationId: country.id, roleKey: 'moderator' });

      const listResponse = await request(app)
        .get(`/api/locations?type=prefecture`)
        .expect(200);

      const detailResponse = await request(app)
        .get(`/api/locations/${child.id}`)
        .expect(200);

      const childInList = listResponse.body.locations?.find(l => l.id === child.id);
      const childInDetail = detailResponse.body.location;

      // Both list and detail should agree: child has no moderator since parent mod does not inherit
      expect(childInList?.hasModerator).toBe(childInDetail.hasModerator);
    });
  });

  describe('PUT /api/locations/:id', () => {
    it('should update location as admin', async () => {
      const response = await request(app)
        .put(`/api/locations/${testLocation.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Hellenic Republic',
          name_local: 'Ελλάδα'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Hellenic Republic');
    });

    it('should update location Wikipedia URL as admin', async () => {
      const response = await request(app)
        .put(`/api/locations/${testLocation.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          wikipedia_url: 'https://en.wikipedia.org/wiki/Greece'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.wikipedia_url).toBe('https://en.wikipedia.org/wiki/Greece');
    });

    it('should reject invalid Wikipedia URL on update', async () => {
      const response = await request(app)
        .put(`/api/locations/${testLocation.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          wikipedia_url: 'https://notawiki.com/page'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid Wikipedia URL');
    });

    it('should update location boundary GeoJSON as admin', async () => {
      const response = await request(app)
        .put(`/api/locations/${testLocation.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          boundary_geojson: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [23.72, 37.98],
                  [23.74, 37.98],
                  [23.74, 38.0],
                  [23.72, 38.0],
                  [23.72, 37.98]
                ]
              ]
            ]
          }
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.boundary_geojson).toBeTruthy();
      expect(response.body.location.boundary_geojson.type).toBe('MultiPolygon');
    });

    it('should update map defaults and boundary color as admin', async () => {
      const response = await request(app)
        .put(`/api/locations/${testLocation.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          boundary_color: '#ff7700',
          map_default_center_lat: 37.9,
          map_default_center_lng: 23.6,
          map_default_zoom: 6,
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.boundary_color).toBe('#ff7700');
      expect(Number(response.body.location.map_default_center_lat)).toBeCloseTo(37.9);
      expect(Number(response.body.location.map_default_center_lng)).toBeCloseTo(23.6);
      expect(response.body.location.map_default_zoom).toBe(6);
    });
  });

  describe('Hierarchical locations', () => {
    let countryId;
    let prefectureId;

    it('should create hierarchical locations', async () => {
      const country = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Hierarchy Test Country',
          type: 'country',
          code: 'HTC'
        })
        .expect(201);

      countryId = country.body.location.id;

      const prefecture = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Tokyo',
          type: 'prefecture',
          parent_id: countryId
        })
        .expect(201);

      prefectureId = prefecture.body.location.id;
      expect(prefecture.body.location.parent_id).toBe(countryId);
    });

    it('should get location with children', async () => {
      const response = await request(app)
        .get(`/api/locations/${countryId}`)
        .expect(200);

      expect(response.body.location.children).toBeDefined();
      expect(response.body.location.children.length).toBeGreaterThan(0);
    });
  });

  describe('Location linking', () => {
    let articleId;
    let userId;

    beforeAll(async () => {
      // Create test article
      const article = await Article.create({
        title: 'Test Article',
        content: 'Test content for location linking',
        authorId: 1,
        status: 'published'
      });
      articleId = article.id;
      userId = 1; // admin user
    });

    it('should link location to article', async () => {
      const response = await request(app)
        .post('/api/locations/link')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          location_id: testLocation.id,
          entity_type: 'article',
          entity_id: articleId
        })
        .expect(201);

      expect(response.body.success).toBe(true);
    });

    it('should prevent duplicate links', async () => {
      const response = await request(app)
        .post('/api/locations/link')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          location_id: testLocation.id,
          entity_type: 'article',
          entity_id: articleId
        })
        .expect(409);

      expect(response.body.message).toContain('already exists');
    });

    it('should get entity locations', async () => {
      const response = await request(app)
        .get(`/api/locations/article/${articleId}/locations`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.locations.length).toBeGreaterThan(0);
    });

    it('should get location entities', async () => {
      const response = await request(app)
        .get(`/api/locations/${testLocation.id}/entities`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.articles.length).toBeGreaterThan(0);
    });

    it('limits previews, ranks visible discussion and pages direct location updates', async () => {
      const location = await Location.create({ name: 'Preview', slug: 'preview', type: 'country' });
      const ids = [];
      for (let i = 0; i < 14; i++) {
        const article = await Article.create({
          title: 'Update ' + i, authorId: userId, status: 'published', type: i === 13 ? 'news' : 'articles',
        });
        ids.push(article.id);
        await LocationLink.create({ location_id: location.id, entity_type: 'article', entity_id: article.id });
      }
      for (const status of ['visible', 'hidden']) {
        await Comment.create({ entityType: 'article', entityId: ids[0], authorId: userId, body: 'Discussion', status });
      }
      const url = '/api/locations/' + location.id + '/entities';
      const { body } = await request(app).get(url + '?updates=preview').expect(200);
      expect(body.updateCounts).toEqual({ all: 13, articles: 13, news: 0 });
      expect(body.articles).toHaveLength(7);
      expect(body.articles.find(item => item.id === ids[0]).recentComments).toBe(1);
      const archive = await request(app).get(url + '?updates=archive&entity_type=article&filter=articles&page=2').expect(200);
      expect(archive.body.articles.map(item => item.id)).toEqual([ids[0]]);
    });

    it('keeps news, articles and videos on their directly linked location', async () => {
      const parent = await Location.create({ name: 'Editorial parent', slug: 'editorial-parent', type: 'country' });
      const child = await Location.create({ name: 'Editorial child', slug: 'editorial-child', type: 'municipality', parent_id: parent.id });
      for (const [location, type] of [[parent, 'news'], [child, 'articles'], [child, 'video']]) {
        const article = await Article.create({
          title: 'Local ' + type, content: 'Location coverage', authorId: userId, status: 'published',
          type, newsApprovedAt: type === 'news' ? new Date() : null,
        });
        await LocationLink.create({ location_id: location.id, entity_type: 'article', entity_id: article.id });
      }
      const types = async location => {
        const { body } = await request(app).get('/api/locations/' + location.id + '/entities').expect(200);
        return body.articles.map(article => article.type).sort();
      };
      expect(await types(parent)).toEqual(['news']);
      expect(await types(child)).toEqual(['articles', 'video']);
    });

    it('should unlink location', async () => {
      const response = await request(app)
        .post('/api/locations/unlink')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          location_id: testLocation.id,
          entity_type: 'article',
          entity_id: articleId
        })
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  describe('DELETE /api/locations/:id', () => {
    it('should not delete location with children', async () => {
      // Create parent location
      const parent = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Spain',
          type: 'country',
          code: 'ES'
        })
        .expect(201);

      // Create child location
      await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Madrid',
          type: 'prefecture',
          parent_id: parent.body.location.id
        })
        .expect(201);

      // Try to delete parent
      const response = await request(app)
        .delete(`/api/locations/${parent.body.location.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(400);

      expect(response.body.message).toContain('child');
    });

    it('should delete location as admin', async () => {
      const loc = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Portugal',
          type: 'country',
          code: 'PT'
        })
        .expect(201);

      const response = await request(app)
        .delete(`/api/locations/${loc.body.location.id}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  describe('Moderator hierarchy scope protections', () => {
    let moderatorToken;
    let moderatorUserId;
    let inScopeCountry;
    let inScopeChild;
    let outOfScopeSibling;

    const moderatorCsrfHeaders = () => {
      const csrf = `csrf-location-scope-${Date.now()}-${Math.random()}`;
      storeCsrfToken(csrf, moderatorUserId);
      return {
        Cookie: [`auth_token=${moderatorToken}`, `csrf_token=${csrf}`],
        'x-csrf-token': csrf
      };
    };

    beforeAll(async () => {
      inScopeCountry = await Location.create({ name: 'Scope Country', slug: 'scope-country', type: 'country' });
      inScopeChild = await Location.create({ name: 'Scope Child', slug: 'scope-child', type: 'prefecture', parent_id: inScopeCountry.id });
      outOfScopeSibling = await Location.create({ name: 'Outside Scope Sibling', slug: 'outside-scope-sibling', type: 'prefecture', parent_id: inScopeCountry.id });

      const moderator = await User.create({
        username: 'scoped_moderator',
        email: 'scoped_moderator@test.com',
        password: 'password123',
        role: 'moderator',
        homeLocationId: inScopeChild.id
      });
      moderatorUserId = moderator.id;
      // Assign moderator scope to inScopeChild (NOT to the whole country)
      await UserLocationRole.create({ userId: moderator.id, locationId: inScopeChild.id, roleKey: 'moderator' });

      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: 'scoped_moderator@test.com', password: 'password123' });
      moderatorToken = login.headers['set-cookie']
        .find((c) => c.startsWith('auth_token='))
        .split(';')[0]
        .replace('auth_token=', '');
    });

    it('allows moderator to update in-scope location', async () => {
      const response = await request(app)
        .put(`/api/locations/${inScopeChild.id}`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .send({ name: 'Scope Child Updated' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.location.name).toBe('Scope Child Updated');
    });

    it('forbids moderator from updating out-of-scope location', async () => {
      const response = await request(app)
        .put(`/api/locations/${outOfScopeSibling.id}`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .send({ name: 'Blocked Update' })
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Forbidden: location outside your scope.');
    });

    it('forbids moderator from deleting out-of-scope location', async () => {
      const response = await request(app)
        .delete(`/api/locations/${outOfScopeSibling.id}`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Forbidden: location outside your scope.');
    });

    it('allows moderator to upsert roles in-scope and forbids out-of-scope', async () => {
      await request(app)
        .put(`/api/locations/${inScopeChild.id}/roles`)
        .set(moderatorCsrfHeaders())
        .send({ roles: [{ roleKey: 'regional_governor', userId: null }] })
        .expect(200);

      const response = await request(app)
        .put(`/api/locations/${outOfScopeSibling.id}/roles`)
        .set(moderatorCsrfHeaders())
        .send({ roles: [{ roleKey: 'regional_governor', userId: null }] })
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Forbidden: location outside your scope.');
    });
  });

  it('saves and lists the three EU presidencies only on Europe', async () => {
    const europe = await Location.create({ name: 'Europe', slug: 'europe', type: 'international' });
    const earth = await Location.create({ name: 'Earth', slug: 'earth', type: 'international' });
    const admin = await User.findOne({ where: { username: 'admin' } });
    const keys = ['eu_parliament_president', 'european_council_president', 'eu_commission_president'];
    const roles = keys.map(roleKey => ({ roleKey, userId: admin.id }));
    const save = location => {
      const csrf = `csrf-eu-roles-${location.id}-${Date.now()}`;
      storeCsrfToken(csrf, admin.id);
      return request(app).put(`/api/locations/${location.id}/roles`)
        .set('Cookie', [`auth_token=${adminToken}`, `csrf_token=${csrf}`])
        .set('x-csrf-token', csrf)
        .send({ roles });
    };
    const list = async location => {
      const { body } = await request(app).get(`/api/locations/${location.id}/roles`).expect(200);
      return body.roles;
    };

    expect((await list(europe)).map(r => r.key)).toEqual(['secretary_general', 'coordinator', ...keys]);
    await save(europe).expect(200);
    expect((await list(europe)).slice(2)).toMatchObject(
      keys.map(key => ({ key, assignment: { userId: admin.id } }))
    );
    expect((await list(earth)).map(r => r.key)).toEqual(['secretary_general', 'coordinator']);
    await save(earth).expect(400);
  });

  describe('Prefecture parliamentarian location roles', () => {
    let prefecture;
    let parliamentarianA;
    let parliamentarianB;
    let adminUserId;

    const adminCsrfHeaders = () => {
      const csrf = `csrf-location-roles-${Date.now()}-${Math.random()}`;
      storeCsrfToken(csrf, adminUserId);
      return {
        Cookie: [`auth_token=${adminToken}`, `csrf_token=${csrf}`],
        'x-csrf-token': csrf,
      };
    };

    beforeAll(async () => {
      const admin = await User.findOne({ where: { email: 'admin@test.com' } });
      adminUserId = admin.id;

      prefecture = await Location.create({
        name: 'Parliamentarians Prefecture',
        slug: 'parliamentarians-prefecture',
        type: 'prefecture',
      });

      parliamentarianA = await User.create({
        username: 'pref-parliamentarian-a',
        email: 'pref-parliamentarian-a@test.com',
        password: 'password123',
      });

      parliamentarianB = await User.create({
        username: 'pref-parliamentarian-b',
        email: 'pref-parliamentarian-b@test.com',
        password: 'password123',
      });
    });

    it('returns repeatable parliamentarian role in prefecture roles', async () => {
      const response = await request(app)
        .get(`/api/locations/${prefecture.id}/roles`)
        .expect(200);

      expect(response.body.success).toBe(true);
      const parliamentarianRole = response.body.roles.find((role) => role.key === 'parliamentarian');
      expect(parliamentarianRole).toBeDefined();
      expect(parliamentarianRole.repeatable).toBe(true);
      expect(Array.isArray(parliamentarianRole.assignments)).toBe(true);
      expect(parliamentarianRole.assignments).toHaveLength(0);
    });

    it('stores multiple linked parliamentarians for a prefecture', async () => {
      const response = await request(app)
        .put(`/api/locations/${prefecture.id}/roles`)
        .set(adminCsrfHeaders())
        .send({
          roles: [
            { roleKey: 'parliamentarian', userIds: [parliamentarianA.id, parliamentarianB.id] },
            { roleKey: 'regional_governor', userId: null },
          ],
        })
        .expect(200);

      expect(response.body.success).toBe(true);

      const parliamentarianRole = response.body.roles.find((role) => role.key === 'parliamentarian');
      expect(parliamentarianRole).toBeDefined();
      expect(parliamentarianRole.assignments.map((a) => a.userId).sort((a, b) => a - b)).toEqual(
        [parliamentarianA.id, parliamentarianB.id].sort((a, b) => a - b)
      );

      const dbRows = await LocationRole.findAll({
        where: { locationId: prefecture.id, roleKey: 'parliamentarian' },
        order: [['id', 'ASC']],
      });
      expect(dbRows).toHaveLength(2);
    });

    it('accepts single userId payload for parliamentarian role for backward compatibility', async () => {
      const response = await request(app)
        .put(`/api/locations/${prefecture.id}/roles`)
        .set(adminCsrfHeaders())
        .send({
          roles: [{ roleKey: 'parliamentarian', userId: parliamentarianA.id }],
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      const parliamentarianRole = response.body.roles.find((role) => role.key === 'parliamentarian');
      expect(parliamentarianRole.assignments).toHaveLength(1);
      expect(parliamentarianRole.assignments[0].userId).toBe(parliamentarianA.id);
    });
  });

  describe('Moderator appears in location users tab', () => {
    let moderatorLocation;
    let moderatorUser;
    let unclaimedProfile;
    let moderatorToken;

    beforeAll(async () => {
      // Create a location for the moderator
      const locRes = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({ name: 'ModeratorCity', type: 'municipality', code: 'MC' })
        .expect(201);
      moderatorLocation = locRes.body.location;

      // Create a moderator user with homeLocationId pointing to the location
      moderatorUser = await User.create({
        username: 'testmoderator',
        email: 'testmoderator@test.com',
        password: 'password123',
        role: 'moderator',
        homeLocationId: moderatorLocation.id,
        profileVisibility: 'registered'
      });

      unclaimedProfile = await User.create({
        username: 'person-moderator-city',
        email: 'person-moderator-city@placeholder.appofasi.gr',
        password: 'password123',
        firstNameNative: 'Αδιεκδίκητο',
        lastNameNative: 'Πρόσωπο',
        claimStatus: 'unclaimed',
        slug: 'adiekdikito-prosopo',
        profileVisibility: 'registered'
      });

      await LocationLink.create({
        location_id: moderatorLocation.id,
        entity_type: 'user',
        entity_id: unclaimedProfile.id
      });

      const modLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'testmoderator@test.com', password: 'password123' });
      moderatorToken = modLogin.headers['set-cookie']
        .find(c => c.startsWith('auth_token='))
        .split(';')[0]
        .replace('auth_token=', '');
    });

    it('should show moderator in location users tab via homeLocationId', async () => {
      const response = await request(app)
        .get(`/api/locations/${moderatorLocation.id}/entities`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.users).toBeDefined();
      const mod = response.body.users.find(u => u.id === moderatorUser.id);
      expect(mod).toBeDefined();
      expect(mod.username).toBe('testmoderator');
    });

    it('should count moderator in usersCount stat for the location', async () => {
      const response = await request(app)
        .get(`/api/locations/${moderatorLocation.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.stats.userCount).toBeGreaterThanOrEqual(1);
    });

    it('should not duplicate moderator if also linked via LocationLink', async () => {
      // Also link the moderator via LocationLink
      await LocationLink.findOrCreate({
        where: {
          location_id: moderatorLocation.id,
          entity_type: 'user',
          entity_id: moderatorUser.id
        }
      });

      const response = await request(app)
        .get(`/api/locations/${moderatorLocation.id}/entities`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      const modUsers = response.body.users.filter(u => u.id === moderatorUser.id);
      expect(modUsers.length).toBe(1);

      // Clean up
      await LocationLink.destroy({
        where: { location_id: moderatorLocation.id, entity_type: 'user', entity_id: moderatorUser.id }
      });
    });

    it('should not show moderator with searchable=false in users tab', async () => {
      await moderatorUser.update({ profileVisibility: 'hidden' });

      const response = await request(app)
        .get(`/api/locations/${moderatorLocation.id}/entities`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      const mod = response.body.users.find(u => u.id === moderatorUser.id);
      expect(mod).toBeUndefined();

      // Restore
      await moderatorUser.update({ profileVisibility: 'registered' });
    });

    it('should split regular users and unclaimed person profiles in entities payload', async () => {
      const response = await request(app)
        .get(`/api/locations/${moderatorLocation.id}/entities`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.users.find(u => u.id === moderatorUser.id)).toBeDefined();
      expect(response.body.users.find(u => u.id === unclaimedProfile.id)).toBeUndefined();
      const foundUnclaimed = response.body.unclaimed.find(u => u.id === unclaimedProfile.id);
      expect(foundUnclaimed).toBeDefined();
      expect(response.body.unclaimedCount).toBeGreaterThanOrEqual(1);
      expect(foundUnclaimed).toHaveProperty('photo');
      expect(foundUnclaimed).toHaveProperty('slug');
    });

    it('should include unclaimed profiles in parent location when linked by constituencyId only', async () => {
      const countryRes = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({ name: 'Constituency Country', type: 'country', code: 'COU' })
        .expect(201);

      const prefectureRes = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'Constituency Prefecture',
          type: 'prefecture',
          parent_id: countryRes.body.location.id
        })
        .expect(201);

      const constituencyProfile = await User.create({
        username: 'constituency-only-unclaimed',
        email: 'constituency-only-unclaimed@placeholder.appofasi.gr',
        password: 'password123',
        firstNameNative: 'Κοινοβουλευτικό',
        lastNameNative: 'Πρόσωπο',
        claimStatus: 'unclaimed',
        slug: 'koinovouleftiko-prosopo',
        profileVisibility: 'registered',
        constituencyId: prefectureRes.body.location.id
      });

      const response = await request(app)
        .get(`/api/locations/${countryRes.body.location.id}/entities`)
        .set('Cookie', `auth_token=${moderatorToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      const foundUnclaimed = response.body.unclaimed.find((u) => u.id === constituencyProfile.id);
      expect(foundUnclaimed).toBeDefined();
    });
  });

  describe('User homeLocationId syncing with LocationLinks', () => {
    let testLocationForSync;
    let anotherTestLocation;
    let testUserId;

    beforeAll(async () => {
      // Create test locations for syncing
      const loc1 = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'TestCity1',
          type: 'municipality',
          code: 'TC1'
        })
        .expect(201);
      testLocationForSync = loc1.body.location;

      const loc2 = await request(app)
        .post('/api/locations')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          name: 'TestCity2',
          type: 'municipality',
          code: 'TC2'
        })
        .expect(201);
      anotherTestLocation = loc2.body.location;

      // Use the viewer user for testing
      const viewer = await User.findOne({ where: { email: 'viewer@test.com' } });
      testUserId = viewer.id;
    });

    it('should create LocationLink when setting homeLocationId', async () => {
      // Update user profile with homeLocationId
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: testLocationForSync.id,
          profileVisibility: 'registered'
        })
        .expect(200);

      // Verify LocationLink was created
      const link = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId,
          location_id: testLocationForSync.id
        }
      });

      expect(link).not.toBeNull();
      expect(link.location_id).toBe(testLocationForSync.id);
      expect(link.entity_type).toBe('user');
      expect(link.entity_id).toBe(testUserId);
    });

    it('should show user on location page after setting homeLocationId', async () => {
      // Get location entities
      const response = await request(app)
        .get(`/api/locations/${testLocationForSync.id}/entities`)
        .set('Cookie', `auth_token=${viewerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.users).toBeDefined();
      expect(response.body.users.length).toBeGreaterThan(0);
      
      const user = response.body.users.find(u => u.id === testUserId);
      expect(user).toBeDefined();
      expect(user.username).toBe('viewer');
    });

    it('should update LocationLink when changing homeLocationId', async () => {
      // Change homeLocationId to a different location
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: anotherTestLocation.id
        })
        .expect(200);

      // Verify old link is gone or updated
      const oldLink = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId,
          location_id: testLocationForSync.id
        }
      });
      expect(oldLink).toBeNull();

      // Verify new link exists
      const newLink = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId,
          location_id: anotherTestLocation.id
        }
      });

      expect(newLink).not.toBeNull();
      expect(newLink.location_id).toBe(anotherTestLocation.id);
    });

    it('should show user on new location page and not on old location page', async () => {
      // User should appear on new location
      const newLocationResponse = await request(app)
        .get(`/api/locations/${anotherTestLocation.id}/entities`)
        .set('Cookie', `auth_token=${viewerToken}`)
        .expect(200);

      expect(newLocationResponse.body.success).toBe(true);
      const userOnNewLocation = newLocationResponse.body.users.find(u => u.id === testUserId);
      expect(userOnNewLocation).toBeDefined();

      // User should NOT appear on old location
      const oldLocationResponse = await request(app)
        .get(`/api/locations/${testLocationForSync.id}/entities`)
        .set('Cookie', `auth_token=${viewerToken}`)
        .expect(200);

      expect(oldLocationResponse.body.success).toBe(true);
      const userOnOldLocation = oldLocationResponse.body.users.find(u => u.id === testUserId);
      expect(userOnOldLocation).toBeUndefined();
    });

    it('should remove LocationLink when clearing homeLocationId', async () => {
      // Clear homeLocationId (set to null)
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: null
        })
        .expect(200);

      // Verify link is removed
      const link = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });

      expect(link).toBeNull();
    });

    it('should not show user on location page after clearing homeLocationId', async () => {
      // User should NOT appear on the location anymore
      const response = await request(app)
        .get(`/api/locations/${anotherTestLocation.id}/entities`)
        .set('Cookie', `auth_token=${viewerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      const user = response.body.users.find(u => u.id === testUserId);
      expect(user).toBeUndefined();
    });

    it('should not create duplicate LocationLinks', async () => {
      // Set homeLocationId
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: testLocationForSync.id,
          profileVisibility: 'registered'
        })
        .expect(200);

      // Set the same homeLocationId again
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: testLocationForSync.id,
          profileVisibility: 'registered'
        })
        .expect(200);

      // Verify only one link exists
      const links = await LocationLink.findAll({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });

      expect(links.length).toBe(1);
      expect(links[0].location_id).toBe(testLocationForSync.id);
    });

    it('should update manually created LocationLink when setting homeLocationId', async () => {
      // First, clear any existing homeLocationId
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: null
        })
        .expect(200);

      // Manually create a LocationLink via the API (simulating manual linking)
      await request(app)
        .post('/api/locations/link')
        .set('Cookie', `auth_token=${viewerToken}`)
        .send({
          location_id: anotherTestLocation.id,
          entity_type: 'user',
          entity_id: testUserId
        })
        .expect(201);

      // Verify the manual link was created
      const manualLink = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId,
          location_id: anotherTestLocation.id
        }
      });
      expect(manualLink).not.toBeNull();

      // Now set homeLocationId to a different location
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: testLocationForSync.id,
          profileVisibility: 'registered'
        })
        .expect(200);

      // Verify the link was updated (not duplicated)
      const updatedLink = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });

      expect(updatedLink).not.toBeNull();
      expect(updatedLink.location_id).toBe(testLocationForSync.id);

      // Verify only one link exists
      const allLinks = await LocationLink.findAll({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });
      expect(allLinks.length).toBe(1);
    });

    it('should not delete manual LocationLink when clearing null homeLocationId', async () => {
      // First, ensure homeLocationId is null using the API
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: null
        })
        .expect(200);

      // Delete any existing LocationLinks to start fresh
      await LocationLink.destroy({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });

      // Manually create a LocationLink via the API (without setting homeLocationId)
      await request(app)
        .post('/api/locations/link')
        .set('Cookie', `auth_token=${viewerToken}`)
        .send({
          location_id: testLocationForSync.id,
          entity_type: 'user',
          entity_id: testUserId
        })
        .expect(201);

      // Verify the manual link exists
      const manualLink = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });
      expect(manualLink).not.toBeNull();

      // Try to clear homeLocationId (which is already null)
      await request(app)
        .put('/api/auth/profile')
        .set('Cookie', [`auth_token=${viewerToken}`, `csrf_token=${viewerCsrfToken}`])
        .set('x-csrf-token', viewerCsrfToken)
        .send({
          homeLocationId: null
        })
        .expect(200);

      // Verify the manual link still exists (wasn't deleted)
      const linkAfterClear = await LocationLink.findOne({
        where: {
          entity_type: 'user',
          entity_id: testUserId
        }
      });
      expect(linkAfterClear).not.toBeNull();
      expect(linkAfterClear.location_id).toBe(testLocationForSync.id);
    });
  });
});

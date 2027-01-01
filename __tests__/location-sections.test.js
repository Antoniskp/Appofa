const request = require('supertest');
const app = require('../src/index');
const { sequelize, User, Location, LocationSection } = require('../src/models');
const { validateContent, isValidHttpsUrl } = require('../src/controllers/locationSectionController');

describe('Location Sections', () => {
  let adminToken;
  let moderatorToken;
  let editorToken;
  let parentLocation;
  let testLocation;
  let outOfScopeLocation;

  const moderatorAuthHeader = () => ({
    Authorization: `Bearer ${moderatorToken}`
  });

  beforeAll(async () => {
    await sequelize.sync({ force: true });

    // Create test users
    await User.create({ username: 'admin', email: 'admin@test.com', password: 'password123', role: 'admin' });
    await User.create({ username: 'editor', email: 'editor@test.com', password: 'password123', role: 'editor' });

    // Create test locations
    parentLocation = await Location.create({
      name: 'Parent Country',
      type: 'country',
      slug: 'country-parent-country'
    });

    testLocation = await Location.create({
      name: 'Test Municipality',
      type: 'municipality',
      slug: 'municipality-test-municipality',
      parent_id: parentLocation.id,
      lat: 39.362,
      lng: 22.945
    });

    outOfScopeLocation = parentLocation;

    const moderator = await User.create({
      username: 'moderator',
      email: 'mod@test.com',
      password: 'password123',
      role: 'moderator',
      homeLocationId: parentLocation.id
    });
    await require('../src/models').UserLocationRole.create({
      userId: moderator.id, roleKey: 'moderator', locationId: testLocation.id,
    });

    const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@test.com', password: 'password123' });
    adminToken = adminLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');

    const modLogin = await request(app).post('/api/auth/login').send({ email: 'mod@test.com', password: 'password123' });
    moderatorToken = modLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');

    const editorLogin = await request(app).post('/api/auth/login').send({ email: 'editor@test.com', password: 'password123' });
    editorToken = editorLogin.headers['set-cookie'].find(c => c.startsWith('auth_token=')).split(';')[0].replace('auth_token=', '');

  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ---------------------------------------------------------------------------
  // Unit: validateContent
  // ---------------------------------------------------------------------------
  describe('validateContent()', () => {
    describe('official_links', () => {
      it('accepts valid content', () => {
        expect(validateContent('official_links', { links: [{ label: 'Site', url: 'https://example.com' }] })).toBeNull();
      });
      it('rejects missing links array', () => {
        expect(validateContent('official_links', {})).not.toBeNull();
      });
      it('rejects non-https URL', () => {
        expect(validateContent('official_links', { links: [{ label: 'Site', url: 'http://example.com' }] })).not.toBeNull();
      });
      it('rejects missing label', () => {
        expect(validateContent('official_links', { links: [{ url: 'https://example.com' }] })).not.toBeNull();
      });
    });

    describe('contacts', () => {
      it('accepts valid content with phones and emails', () => {
        expect(validateContent('contacts', {
          phones: [{ label: 'Town hall', value: '+30210000000' }],
          emails: [{ label: 'Info', value: 'info@example.com' }]
        })).toBeNull();
      });
      it('accepts empty phones and emails', () => {
        expect(validateContent('contacts', { phones: [], emails: [] })).toBeNull();
      });
      it('rejects phones that are not arrays', () => {
        expect(validateContent('contacts', { phones: 'not-array', emails: [] })).not.toBeNull();
      });
    });

    describe('webcams', () => {
      it('accepts valid webcam with explicit embedType', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Main cam', url: 'https://cam.example.com', embedType: 'image' }]
        })).toBeNull();
      });
      it('accepts webcam without embedType (auto-detected)', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Main cam', url: 'https://cam.example.com/stream' }]
        })).toBeNull();
      });
      it('accepts webcam exact coordinates and normalizes string values', () => {
        const content = {
          webcams: [{ label: 'Square cam', url: 'https://cam.example.com/stream', lat: '37.9838', lng: '23.7275' }]
        };
        expect(validateContent('webcams', content)).toBeNull();
        expect(content.webcams[0].lat).toBe(37.9838);
        expect(content.webcams[0].lng).toBe(23.7275);
      });
      it('accepts and defaults webcam working status', () => {
        const explicitContent = {
          webcams: [{ label: 'Offline cam', url: 'https://cam.example.com/stream', isWorking: false }]
        };
        const defaultContent = {
          webcams: [{ label: 'Default cam', url: 'https://cam.example.com/stream' }]
        };

        expect(validateContent('webcams', explicitContent)).toBeNull();
        expect(validateContent('webcams', defaultContent)).toBeNull();
        expect(explicitContent.webcams[0].isWorking).toBe(false);
        expect(defaultContent.webcams[0].isWorking).toBe(true);
      });
      it('auto-detects image embedType for .jpg URL', () => {
        const content = { webcams: [{ label: 'Still', url: 'https://cam.example.com/still.jpg' }] };
        validateContent('webcams', content);
        expect(content.webcams[0].embedType).toBe('image');
      });
      it('auto-detects image embedType for .png URL with query string', () => {
        const content = { webcams: [{ label: 'Still', url: 'https://cam.example.com/still.png?t=1234' }] };
        validateContent('webcams', content);
        expect(content.webcams[0].embedType).toBe('image');
      });
      it('defaults embedType to link for non-image URLs', () => {
        const content = { webcams: [{ label: 'Stream', url: 'https://cam.example.com/stream' }] };
        validateContent('webcams', content);
        expect(content.webcams[0].embedType).toBe('link');
      });
      it('preserves explicit iframe embedType', () => {
        const content = { webcams: [{ label: 'Embed', url: 'https://cam.example.com/stream', embedType: 'iframe' }] };
        validateContent('webcams', content);
        expect(content.webcams[0].embedType).toBe('iframe');
      });
      it('rejects invalid embedType', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Cam', url: 'https://cam.example.com', embedType: 'invalid' }]
        })).not.toBeNull();
      });
      it('rejects non-boolean working status', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Cam', url: 'https://cam.example.com', isWorking: 'no' }]
        })).toBe('Each webcam isWorking must be a boolean');
      });
      it('rejects http URL', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Cam', url: 'http://cam.example.com' }]
        })).not.toBeNull();
      });
      it('rejects webcam exact pins when only one coordinate is provided', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Cam', url: 'https://cam.example.com', lat: '37.9' }]
        })).toBe('Each webcam exact pin must include both lat and lng');
      });
      it('rejects out-of-range webcam exact coordinates', () => {
        expect(validateContent('webcams', {
          webcams: [{ label: 'Cam', url: 'https://cam.example.com', lat: '120', lng: '23.7' }]
        })).toBe('Each webcam lat must be a number between -90 and 90');
      });
    });

    describe('announcements', () => {
      it('accepts valid announcement', () => {
        expect(validateContent('announcements', {
          items: [{ title: 'Road closure', body: 'Until further notice', startsAt: '2025-01-01', endsAt: '2025-12-31', priority: 3 }]
        })).toBeNull();
      });
      it('rejects missing title', () => {
        expect(validateContent('announcements', { items: [{ body: 'no title' }] })).not.toBeNull();
      });
      it('rejects invalid startsAt date', () => {
        expect(validateContent('announcements', { items: [{ title: 'Test', startsAt: 'not-a-date' }] })).not.toBeNull();
      });
      it('rejects non-https linkUrl', () => {
        expect(validateContent('announcements', { items: [{ title: 'Test', linkUrl: 'http://bad.com' }] })).not.toBeNull();
      });
    });

    describe('news_sources', () => {
      it('accepts valid sources', () => {
        expect(validateContent('news_sources', {
          sources: [{ name: 'Εφημερίδα Θεσσαλίας', url: 'https://e-thessalia.gr' }]
        })).toBeNull();
      });
      it('rejects missing sources array', () => {
        expect(validateContent('news_sources', {})).not.toBeNull();
      });
      it('rejects empty sources array', () => {
        expect(validateContent('news_sources', { sources: [] })).not.toBeNull();
      });
      it('rejects missing name', () => {
        expect(validateContent('news_sources', { sources: [{ url: 'https://example.com' }] })).not.toBeNull();
      });
      it('rejects missing url', () => {
        expect(validateContent('news_sources', { sources: [{ name: 'Test' }] })).not.toBeNull();
      });
      it('rejects non-https URL', () => {
        expect(validateContent('news_sources', { sources: [{ name: 'Test', url: 'http://example.com' }] })).not.toBeNull();
      });
    });

    it('rejects unknown section type', () => {
      expect(validateContent('unknown_type', {})).not.toBeNull();
    });

    it('rejects non-object content', () => {
      expect(validateContent('official_links', 'string')).not.toBeNull();
      expect(validateContent('official_links', null)).not.toBeNull();
      expect(validateContent('official_links', [])).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Unit: isValidHttpsUrl
  // ---------------------------------------------------------------------------
  describe('isValidHttpsUrl()', () => {
    it('returns true for https URL', () => expect(isValidHttpsUrl('https://example.com')).toBe(true));
    it('returns false for http URL', () => expect(isValidHttpsUrl('http://example.com')).toBe(false));
    it('returns false for non-URL string', () => expect(isValidHttpsUrl('not-a-url')).toBe(false));
    it('returns true for empty/null', () => {
      expect(isValidHttpsUrl('')).toBe(true);
      expect(isValidHttpsUrl(null)).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // API: Authorization
  // ---------------------------------------------------------------------------
  describe('Authorization', () => {
    it('GET sections - public access (no auth)', async () => {
      const res = await request(app)
        .get(`/api/locations/${testLocation.id}/sections`)
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.sections)).toBe(true);
    });

    it('POST sections - rejected for unauthenticated', async () => {
      await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .send({ type: 'official_links', content: { links: [] } })
        .expect(401);
    });

    it('POST sections - rejected for editor role', async () => {
      await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${editorToken}`)
        .send({ type: 'official_links', content: { links: [] } })
        .expect(403);
    });

    it('POST sections - allowed for admin', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({ type: 'official_links', content: { links: [{ label: 'Gov', url: 'https://gov.example.com' }] }, isPublished: true })
        .expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.section.type).toBe('official_links');
    });

    it('POST sections - allowed for moderator', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set(moderatorAuthHeader())
        .send({ type: 'contacts', content: { phones: [{ label: 'City hall', value: '+30210000' }], emails: [] }, isPublished: false })
        .expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.section.type).toBe('contacts');
    });

    it('POST sections - forbidden for moderator outside scope', async () => {
      await request(app)
        .post(`/api/locations/${outOfScopeLocation.id}/sections`)
        .set(moderatorAuthHeader())
        .send({ type: 'official_links', content: { links: [{ label: 'Gov', url: 'https://gov.example.com' }] }, isPublished: true })
        .expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  // API: CRUD
  // ---------------------------------------------------------------------------
  describe('CRUD operations', () => {
    let sectionId;

    it('creates a webcams section', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          type: 'webcams',
          content: { webcams: [{ label: 'Town square', url: 'https://cam.example.com/stream' }] },
          isPublished: true
        })
        .expect(201);
      sectionId = res.body.section.id;
      expect(res.body.section.type).toBe('webcams');
      expect(res.body.section.content.webcams[0].label).toBe('Town square');
    });

    it('creates a webcam with an exact map pin and normalizes string coordinates', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          type: 'webcams',
          content: {
            webcams: [{
              label: 'Cliff lookout',
              url: 'https://cam.example.com/cliff',
              lat: '37.991111',
              lng: '23.744444'
            }]
          },
          isPublished: true
        })
        .expect(201);

      expect(res.body.section.content.webcams[0].lat).toBe(37.991111);
      expect(res.body.section.content.webcams[0].lng).toBe(23.744444);
    });

    it('creates a news_sources section', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          type: 'news_sources',
          content: { sources: [{ name: 'Εφημερίδα Θεσσαλίας', url: 'https://e-thessalia.gr' }] },
          isPublished: true
        })
        .expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.section.type).toBe('news_sources');
      expect(res.body.section.content.sources[0].name).toBe('Εφημερίδα Θεσσαλίας');
    });

    it('merges into existing news_sources section instead of creating a duplicate', async () => {
      // A news_sources section already exists from the previous test; posting again should merge
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          type: 'news_sources',
          content: { sources: [{ name: 'Ταχυδρόμος', url: 'https://taxydromos.gr' }] },
          isPublished: true
        })
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.section.type).toBe('news_sources');
      // Both sources should be present in the merged section
      const names = res.body.section.content.sources.map(s => s.name);
      expect(names).toContain('Εφημερίδα Θεσσαλίας');
      expect(names).toContain('Ταχυδρόμος');
      // Only one news_sources section should exist for this location
      const listRes = await request(app)
        .get(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(200);
      const newsSections = listRes.body.sections.filter(s => s.type === 'news_sources');
      expect(newsSections.length).toBe(1);
    });

    it('rejects invalid content', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          type: 'official_links',
          content: { links: [{ label: 'Site', url: 'http://not-https.com' }] }
        })
        .expect(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects invalid section type', async () => {
      const res = await request(app)
        .post(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({ type: 'invalid_type', content: {} })
        .expect(400);
      expect(res.body.success).toBe(false);
    });

    it('updates a section', async () => {
      const res = await request(app)
        .put(`/api/locations/${testLocation.id}/sections/${sectionId}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .send({ title: 'Key People', isPublished: true })
        .expect(200);
      expect(res.body.section.title).toBe('Key People');
    });

    it('GET sections - public sees only published', async () => {
      const res = await request(app)
        .get(`/api/locations/${testLocation.id}/sections`)
        .expect(200);
      expect(res.body.success).toBe(true);
      // All returned sections should be published (public access)
      res.body.sections.forEach(s => expect(s.isPublished).toBe(true));
    });

    it('GET sections - moderator sees all (including drafts)', async () => {
      // The contacts section was created as draft
      const res = await request(app)
        .get(`/api/locations/${testLocation.id}/sections`)
        .set(moderatorAuthHeader())
        .expect(200);
      expect(res.body.success).toBe(true);
      // Should include draft sections
      const hasDraft = res.body.sections.some(s => !s.isPublished);
      expect(hasDraft).toBe(true);
    });

    it('GET /api/locations/cameras returns flattened published cameras with map locations', async () => {
      await LocationSection.create({
        locationId: testLocation.id,
        type: 'webcams',
        content: { webcams: [{ label: 'Temporarily offline', url: 'https://cam.example.com/offline', isWorking: false }] },
        isPublished: true,
        sortOrder: 99,
        createdByUserId: 1,
        updatedByUserId: 1
      });

      const res = await request(app)
        .get('/api/locations/cameras')
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.cameras)).toBe(true);

      const inheritedLocationCamera = res.body.cameras.find((camera) => camera.label === 'Town square');
      expect(inheritedLocationCamera).toBeTruthy();
      expect(inheritedLocationCamera.sourceLocation.id).toBe(testLocation.id);
      expect(inheritedLocationCamera.mapLocation.id).toBe(testLocation.id);
      expect(inheritedLocationCamera.mapLocation.lat).toBe(testLocation.lat);
      expect(inheritedLocationCamera.mapLocation.lng).toBe(testLocation.lng);
      expect(inheritedLocationCamera.mapLocationSource).toBe('sourceLocation');

      const exactPinCamera = res.body.cameras.find((camera) => camera.label === 'Cliff lookout');
      expect(exactPinCamera).toBeTruthy();
      expect(exactPinCamera.exactCoordinates).toEqual({ lat: 37.991111, lng: 23.744444 });
      expect(exactPinCamera.mapLocationSource).toBe('camera');
      expect(exactPinCamera.mapLocation.id).toBe(testLocation.id);
      expect(exactPinCamera.mapLocation.lat).toBe(37.991111);
      expect(exactPinCamera.mapLocation.lng).toBe(23.744444);
      expect(exactPinCamera.sourceLocation.id).toBe(testLocation.id);

      const offlineCamera = res.body.cameras.find((camera) => camera.label === 'Temporarily offline');
      expect(offlineCamera).toBeTruthy();
      expect(offlineCamera.isWorking).toBe(false);
    });

    it('allows an authenticated registered user to update a camera working status', async () => {
      const cameraList = await request(app)
        .get('/api/locations/cameras')
        .expect(200);
      const camera = cameraList.body.cameras.find((item) => item.label === 'Town square');
      expect(camera).toBeTruthy();

      const res = await request(app)
        .put(`/api/locations/cameras/${camera.sectionId}/${camera.index}/status`)
        .set('Cookie', `auth_token=${editorToken}`)
        .send({ isWorking: false })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.camera).toMatchObject({
        id: camera.id,
        sectionId: camera.sectionId,
        index: camera.index,
        isWorking: false,
      });

      const updatedList = await request(app)
        .get('/api/locations/cameras')
        .expect(200);
      const updatedCamera = updatedList.body.cameras.find((item) => item.id === camera.id);
      expect(updatedCamera.isWorking).toBe(false);
    });

    it('rejects camera status updates from unauthenticated visitors', async () => {
      const cameraList = await request(app)
        .get('/api/locations/cameras')
        .expect(200);
      const camera = cameraList.body.cameras.find((item) => item.label === 'Town square');
      expect(camera).toBeTruthy();

      await request(app)
        .put(`/api/locations/cameras/${camera.sectionId}/${camera.index}/status`)
        .send({ isWorking: true })
        .expect(401);
    });

    it('reorders sections', async () => {
      // Get current sections
      const listRes = await request(app)
        .get(`/api/locations/${testLocation.id}/sections`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(200);
      const ids = listRes.body.sections.map(s => s.id);

      if (ids.length >= 2) {
        const order = ids.map((id, i) => ({ id, sortOrder: ids.length - 1 - i })); // Reverse
        const res = await request(app)
          .put(`/api/locations/${testLocation.id}/sections/reorder`)
          .set('Cookie', `auth_token=${adminToken}`)
          .send({ order })
          .expect(200);
        expect(res.body.success).toBe(true);
      }
    });

    it('deletes a section', async () => {
      const res = await request(app)
        .delete(`/api/locations/${testLocation.id}/sections/${sectionId}`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(200);
      expect(res.body.success).toBe(true);
    });

    it('forbids moderator update for out-of-scope location', async () => {
      const section = await LocationSection.create({
        locationId: outOfScopeLocation.id,
        type: 'official_links',
        content: { links: [{ label: 'Out Scope', url: 'https://example.com' }] },
        isPublished: true,
        sortOrder: 1,
        createdByUserId: 1,
        updatedByUserId: 1
      });

      await request(app)
        .put(`/api/locations/${outOfScopeLocation.id}/sections/${section.id}`)
        .set(moderatorAuthHeader())
        .send({ title: 'Blocked update' })
        .expect(403);
    });

    it('forbids moderator delete for out-of-scope location', async () => {
      const section = await LocationSection.create({
        locationId: outOfScopeLocation.id,
        type: 'contacts',
        content: { phones: [{ label: 'Desk', value: '+30210001' }], emails: [] },
        isPublished: true,
        sortOrder: 2,
        createdByUserId: 1,
        updatedByUserId: 1
      });

      await request(app)
        .delete(`/api/locations/${outOfScopeLocation.id}/sections/${section.id}`)
        .set(moderatorAuthHeader())
        .expect(403);
    });

    it('returns 404 for non-existent location', async () => {
      await request(app)
        .get(`/api/locations/99999/sections`)
        .expect(404);
    });

    it('returns 404 when deleting non-existent section', async () => {
      await request(app)
        .delete(`/api/locations/${testLocation.id}/sections/99999`)
        .set('Cookie', `auth_token=${adminToken}`)
        .expect(404);
    });
  });
});

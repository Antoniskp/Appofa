const request = require('supertest');
const app = require('../src/index');
const {
  sequelize,
  User,
  Location,
  Organization,
  OrganizationMember,
  OrganizationClaimRequest,
  OrganizationAnalytics,
  OrganizationRole,
  GovernmentPosition,
  PollOption,
  Notification,
} = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');

describe('Organizations API', () => {
  let adminUser;
  let adminToken;
  let viewerUser;
  let viewerToken;
  let secondViewerUser;
  let secondViewerToken;
  let testLocation;

  const withCsrf = (userId, authToken, csrfToken) => {
    storeCsrfToken(csrfToken, userId);
    return {
      Cookie: [`auth_token=${authToken}`, `csrf_token=${csrfToken}`],
      'x-csrf-token': csrfToken,
    };
  };

  const waitForNotification = async (where, attempts = 40, delayMs = 50) => {
    for (let i = 0; i < attempts; i += 1) {
      const notification = await Notification.findOne({ where });
      if (notification) {
        return notification;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return null;
  };

  const registerAndLogin = async (username, role = 'viewer') => {
    await request(app)
      .post('/api/auth/register')
      .send({ age16Confirmed: true, termsVersion: '2027-01',
        username,
        email: `${username}@test.com`,
        password: 'Test1234!',
      });

    const user = await User.findOne({ where: { username } });
    await user.update({ emailVerified: true });
    if (role !== 'viewer') {
      await user.update({ role });
    }

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: `${username}@test.com`, password: 'Test1234!' });

    const authCookie = loginRes.headers['set-cookie']
      .find((cookie) => cookie.startsWith('auth_token='));

    return {
      user: await User.findByPk(user.id),
      token: authCookie.split(';')[0].replace('auth_token=', ''),
    };
  };

  beforeAll(async () => {
    await sequelize.sync({ force: true });

    ({ user: adminUser, token: adminToken } = await registerAndLogin('organizations_admin', 'admin'));
    ({ user: viewerUser, token: viewerToken } = await registerAndLogin('organizations_viewer', 'viewer'));
    ({ user: secondViewerUser, token: secondViewerToken } = await registerAndLogin('organizations_viewer_second', 'viewer'));

    testLocation = await Location.create({
      name: 'Organizations Test Location',
      slug: 'organizations-test-location',
      type: 'municipality',
    });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('keeps financial entries private by default and scopes changes to their organization and version', async () => {
    const org = await Organization.create({
      name: 'Project', slug: 'finance-project', type: 'organization', createdByUserId: viewerUser.id,
    });
    await OrganizationMember.create({ organizationId: org.id, userId: viewerUser.id, role: 'owner' });
    await OrganizationMember.create({ organizationId: org.id, userId: secondViewerUser.id, role: 'member' });
    const other = await Organization.create({
      name: 'Other project', slug: 'other-project', type: 'company', createdByUserId: adminUser.id,
    });
    const base = '/api/organizations/' + org.id + '/finances';
    const owner = withCsrf(viewerUser.id, viewerToken, 'csrf-finance-owner');
    const member = withCsrf(secondViewerUser.id, secondViewerToken, 'csrf-finance-member');
    const admin = withCsrf(adminUser.id, adminToken, 'csrf-finance-admin');
    const income = { date: '2026-03-01', kind: 'income', amountCents: 0, description: 'No revenue yet' };
    await request(app).post(base).send(income).expect(401);
    await request(app).post(base).set(member).send(income).expect(403);
    await request(app).post(base).set('Cookie', owner.Cookie).send(income).expect(403);
    const created = await request(app).post(base).set(owner).send(income).expect(201);
    const entry = created.body.data.entry;
    expect(entry).toMatchObject({ ...income, published: false, version: 0 });
    const url = base + '/' + entry.id;
    const expense = { ...income, kind: 'expense', description: 'Hosting', amountCents: 1099, published: true };
    await request(app).post(base).set(owner).send(expense).expect(201);
    for (const headers of [{}, member]) {
      const { body } = await request(app).get(base).set(headers).expect(200).expect('Cache-Control', /no-store/);
      expect(body.data.canManage).toBe(false);
      expect(body.data.entries).toEqual([expect.objectContaining(expense)]);
      expect(body.data.entries[0].authorId).toBeUndefined();
    }
    expect((await request(app).get(base).set(owner)).body.data.entries).toHaveLength(2);
    await request(app).put(url).set(member).send(entry).expect(403);
    const wrongOrg = '/api/organizations/' + other.id + '/finances/' + entry.id;
    await request(app).put(wrongOrg).set(admin).send(entry).expect(404);
    await request(app).delete(wrongOrg).set(admin).send(entry).expect(404);
    const changed = await request(app).put(url).set(owner).send({ ...entry, published: true }).expect(200);
    expect(changed.body.data.entry.version).toBe(1);
    expect((await request(app).get(base)).body.data.entries).toHaveLength(2);
    await request(app).put(url).set(owner).send(entry).expect(409);
    await request(app).delete(url).set(owner).send({ version: 0 }).expect(409);
    await org.update({ isPublic: false });
    await request(app).get(base).expect(403);
    await request(app).get(base).set(member).expect(403);
    await request(app).post(base).set(owner).send(expense).expect(400);
    await request(app).delete(url).set(owner).send({ version: 1 }).expect(200);
    expect((await request(app).get(base).set(owner)).body.data.entries).toHaveLength(1);
  });

  it('allows staff to document party finances and enforces a single total debt per date', async () => {
    const party = await Organization.create({
      name: 'Finance Party', slug: 'finance-party', type: 'party', createdByUserId: viewerUser.id,
    });
    await OrganizationMember.create({ organizationId: party.id, userId: viewerUser.id, role: 'owner' });
    const base = '/api/organizations/' + party.id + '/finances';
    const admin = withCsrf(adminUser.id, adminToken, 'csrf-finance-staff');
    const debt = { kind: 'debt', date: '2025-12-31', amountCents: 40000000001, description: 'Outstanding loans',
      sourceUrl: 'https://example.org/report', published: true };
    await request(app).post(base).set(withCsrf(viewerUser.id, viewerToken, 'csrf-finance-party')).send(debt).expect(403);
    for (const invalid of [{ amountCents: -1 }, { amountCents: 0.1 }, { amountCents: null }, { date: '2025-02-29' },
      { kind: 'unknown' }, { description: '  ' }, { sourceUrl: 'javascript:alert(1)' }, { published: 'true' }]) {
      await request(app).post(base).set(admin).send({ ...debt, ...invalid }).expect(400);
    }
    await request(app).post(base).set(admin).send(debt).expect(201);
    const duplicate = await request(app).post(base).set(admin).send(debt).expect(409);
    expect(duplicate.body.code).toBe('DUPLICATE_DEBT');
    const funding = { ...debt, kind: 'stateFunding', amountCents: 234567, description: 'State grant' };
    await request(app).post(base).set(admin).send(funding).expect(201);
    const { body } = await request(app).get(base).expect(200);
    expect(body.data.entries).toEqual([expect.objectContaining(funding), expect.objectContaining(debt)]);
  });

  it('creates organizations with unique slugs and owner membership', async () => {
    const createOne = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-1'))
      .send({
        name: 'Open Civic Lab',
        type: 'organization',
        description: 'First organization',
        locationId: testLocation.id,
      });

    expect(createOne.status).toBe(201);
    expect(createOne.body.success).toBe(true);
    expect(createOne.body.data.organization.slug).toBe('open-civic-lab');

    const members = await OrganizationMember.findAll({
      where: { organizationId: createOne.body.data.organization.id },
    });
    expect(members).toHaveLength(1);
    expect(members[0].userId).toBe(adminUser.id);
    expect(members[0].role).toBe('owner');

    const createTwo = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-2'))
      .send({
        name: 'Open Civic Lab',
        type: 'organization',
      });

    expect(createTwo.status).toBe(201);
    expect(createTwo.body.data.organization.slug).toBe('open-civic-lab-2');
  });

  it('allows regular users to create blocks with an optional address and map pin', async () => {
    const createBlock = await request(app)
      .post('/api/organizations')
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-create-viewer-block'))
      .send({
        name: 'Solonos 12 Block',
        type: 'block',
        description: 'Residents coordinating building matters.',
        address: 'Solonos 12, Athens',
        latitude: 37.98381,
        longitude: 23.72754,
        isPublic: false,
      });

    expect(createBlock.status).toBe(201);
    expect(createBlock.body.data.organization.type).toBe('block');
    expect(createBlock.body.data.organization.address).toBe('Solonos 12, Athens');
    expect(Number(createBlock.body.data.organization.latitude)).toBeCloseTo(37.98381);
    expect(Number(createBlock.body.data.organization.longitude)).toBeCloseTo(23.72754);

    const membership = await OrganizationMember.findOne({
      where: { organizationId: createBlock.body.data.organization.id, userId: viewerUser.id },
    });
    expect(membership.role).toBe('owner');
    expect(membership.status).toBe('active');

  });

  it.each(require('../config/organizationTypes.json').types)(
    'allows regular users to create and manage an unverified %s',
    async (type) => {
      const created = await request(app)
        .post('/api/organizations')
        .set(withCsrf(viewerUser.id, viewerToken, `csrf-create-${type}`))
        .send({ name: `Viewer entity ${type}`, type, isPublic: false });
      expect(created.status).toBe(201);
      const organization = created.body.data.organization;
      expect(organization.type).toBe(type);
      expect(organization.isVerified).toBe(false);
      const membership = await OrganizationMember.findOne({
        where: { organizationId: organization.id, userId: viewerUser.id },
      });
      expect(membership.role).toBe('owner');
      expect(membership.status).toBe('active');

      const updated = await request(app)
        .put(`/api/organizations/${organization.id}`)
        .set(withCsrf(viewerUser.id, viewerToken, `csrf-update-${type}`))
        .send({ type, description: 'Updated by owner' });
      expect(updated.status).toBe(200);
      expect(updated.body.data.organization.description).toBe('Updated by owner');

      const forbidden = await request(app)
        .put(`/api/organizations/${organization.id}`)
        .set(withCsrf(secondViewerUser.id, secondViewerToken, `csrf-other-${type}`))
        .send({ description: 'Not the owner' });
      expect(forbidden.status).toBe(403);
    }
  );

  it('rejects invalid types and self-verification during creation', async () => {
    for (const [body, status] of [
      [{ name: 'Invalid entity', type: 'invalid' }, 400],
      [{ name: 'Self verified entity', type: 'company', isVerified: true }, 403],
    ]) {
      const response = await request(app)
        .post('/api/organizations')
        .set(withCsrf(viewerUser.id, viewerToken, `csrf-invalid-${status}`))
        .send(body);
      expect(response.status).toBe(status);
    }
  });

  it('lists and fetches organizations by slug', async () => {
    const listRes = await request(app)
      .get('/api/organizations')
      .query({ search: 'Civic', type: 'organization' });

    expect(listRes.status).toBe(200);
    expect(listRes.body.success).toBe(true);
    expect(Array.isArray(listRes.body.data.organizations)).toBe(true);
    expect(listRes.body.data.organizations.length).toBeGreaterThan(0);

    const first = listRes.body.data.organizations[0];
    const singleRes = await request(app).get(`/api/organizations/${first.slug}`);

    expect(singleRes.status).toBe(200);
    expect(singleRes.body.success).toBe(true);
    expect(singleRes.body.data.organization.createdBy).toBeDefined();
  });

  it('creates distinct, stable profile URLs from Greek organization names', async () => {
    const create = (name, token) => request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, token))
      .send({ name, type: 'organization' });

    const first = await create('Σύλλογος Αθηνών', 'csrf-greek-org-first');
    const second = await create('Σύλλογος Κρήτης', 'csrf-greek-org-second');
    const duplicate = await create('Συλλογος Αθηνων', 'csrf-greek-org-duplicate');
    expect([first.status, second.status, duplicate.status]).toEqual([201, 201, 201]);
    const organizations = [first, second, duplicate].map(({ body }) => body.data.organization);
    expect(organizations.map(({ slug }) => slug)).toEqual([
      'syllogos-athinon', 'syllogos-kritis', 'syllogos-athinon-2',
    ]);

    const [organization] = organizations;
    const renamed = await request(app)
      .put(`/api/organizations/${organization.id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-greek-org-rename'))
      .send({ name: 'Νέος Σύλλογος Αθηνών' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.organization.slug).toBe(organization.slug);

    for (const { id, slug } of organizations) {
      const profile = await request(app).get(`/api/organizations/${slug}`);
      expect(profile.status).toBe(200);
      expect(profile.body.data.organization.id).toBe(id);
    }
  });

  it('resolves a legacy profile URL and reserves it when creating another organization', async () => {
    const original = await Organization.create({
      name: 'Παλιός Σύλλογος',
      slug: 'palios-syllogos',
      legacySlug: 'organization',
      type: 'organization',
      createdByUserId: adminUser.id,
    });

    const created = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-legacy-slug-reserved'))
      .send({ name: 'Organization', type: 'organization' });
    expect(created.status).toBe(201);
    expect(created.body.data.organization.slug).toBe('organization-2');

    const oldProfile = await request(app).get('/api/organizations/organization');
    expect(oldProfile.status).toBe(200);
    expect(oldProfile.body.data.organization).toMatchObject({ id: original.id, slug: original.slug });
  });

  it('filters organization discovery by verification, local link, and official posts', async () => {
    const createParty = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-filtered-party'))
      .send({
        name: 'Filtered Discovery Party',
        type: 'party',
        locationId: testLocation.id,
        isVerified: true,
      });

    expect(createParty.status).toBe(201);
    const partyId = createParty.body.data.organization.id;

    const officialPost = await request(app)
      .post(`/api/organizations/${partyId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-filtered-party-post'))
      .send({
        contentType: 'suggestion',
        title: 'Filtered official proposal',
        body: 'This official proposal makes the party discoverable through the official-post filter.',
        officialPostScope: 'platform',
        visibility: 'public',
      });

    expect(officialPost.status).toBe(201);

    const filteredList = await request(app)
      .get('/api/organizations')
      .query({
        type: 'party',
        isVerified: 'true',
        hasLocation: 'true',
        hasOfficialPosts: 'true',
      });

    expect(filteredList.status).toBe(200);
    const ids = filteredList.body.data.organizations.map((organization) => organization.id);
    expect(ids).toContain(partyId);
  });

  it('separates party authority from membership, protects drafts and revokes publishing on demotion', async () => {
    const party = await Organization.create({
      name: 'Cabinet party', slug: 'cabinet-party', type: 'party', createdByUserId: adminUser.id, isVerified: true,
    });
    const base = '/api/organizations/' + party.id;
    const cabinet = base + '/cabinet';
    const manager = withCsrf(viewerUser.id, viewerToken, 'csrf-party-rep');
    const reviewer = withCsrf(adminUser.id, adminToken, 'csrf-party-reviewer');
    const other = withCsrf(secondViewerUser.id, secondViewerToken, 'csrf-party-other');
    await OrganizationMember.create({ organizationId: party.id, userId: viewerUser.id, role: 'admin' });
    const details = { description: 'Our policies', website: 'https://example.org/programme' };
    await request(app).put(base).set(manager).send(details).expect(403);
    await request(app).get(cabinet + '?edit=true').set(manager).expect(403);
    const proof = { supportingStatement: 'I am mandated by the party leadership to represent this party.' };
    await request(app).post(base + '/claim').set(manager).send(proof).expect(400);
    const claim = await request(app).post(base + '/claim').set(manager)
      .send({ ...proof, roleTitle: 'Secretary', contactEmail: 'info@example.org' }).expect(201);
    const approve = '/api/organizations/claims/' + claim.body.data.claim.id + '/approve';
    await request(app).post(approve).set(reviewer).send({}).expect(403);
    await request(app).post(approve).set(reviewer).send({ authorityConfirmed: true }).expect(200);
    const profile = await request(app).get('/api/organizations/' + party.slug).set(manager).expect(200);
    expect(profile.body.data.organization.partyAccess).toEqual({ representative: true, claimStatus: 'approved' });
    expect((await request(app).get(base + '/finances').set(manager)).body.data.canManage).toBe(true);
    await request(app).put(base).set(manager).send({ name: 'Another party' }).expect(403);
    await request(app).put(base).set(manager).send({ website: 'javascript:bad()' }).expect(400);
    await request(app).put(base).set(manager).send(details).expect(200);
    await request(app).post(base + '/roles').set(manager).send({ title: 'Party secretary', userId: viewerUser.id }).expect(201);
    await GovernmentPosition.create({ slug: 'test-ministry', title: 'Test ministry', positionTypeKey: 'minister', countryCode: 'GR' });
    const pick = { slug: 'test-ministry', name: 'Proposed minister' };
    const draft = { picks: [pick], baseId: null, publish: false };
    await request(app).put(cabinet).set(other).send(draft).expect(403);
    await request(app).put(cabinet).set(reviewer).send(draft).expect(403);
    await request(app).put(cabinet).set(manager).send({ ...draft, picks: [{ ...pick, slug: 'unknown' }] }).expect(400);
    const saved = await request(app).put(cabinet).set(manager).send(draft).expect(200);
    expect((await request(app).get(cabinet)).body.data.published).toBeNull();
    await request(app).get(cabinet + '?edit=true').set(other).expect(403);
    await request(app).put(cabinet).set(manager).send(draft).expect(409);
    const published = await request(app).put(cabinet).set(manager)
      .send({ ...draft, publish: true, baseId: saved.body.data.id }).expect(200);
    await request(app).put(cabinet).set(manager).send({
      baseId: published.body.data.id, picks: [{ ...pick, name: 'Private replacement' }], publish: false,
    }).expect(200);
    const visible = await request(app).get(cabinet).expect(200);
    expect(visible.body.data.published.picks).toEqual([pick]);
    expect(visible.body.data.current).toBeUndefined();
    expect(visible.body.data.published.authorId).toBeUndefined();
    const privateView = await request(app).get(cabinet + '?edit=true').set(manager).expect(200);
    expect(privateView.body.data.current.picks[0].name).toBe('Private replacement');
    for (const role of ['member', 'admin']) {
      await request(app).patch(base + '/members/' + viewerUser.id + '/role').set(reviewer).send({ role }).expect(200);
      expect((await request(app).get(base + '/finances').set(manager)).body.data.canManage).toBe(false);
      await request(app).get(cabinet + '?edit=true').set(manager).expect(403);
    }
    await party.update({ isPublic: false });
    await request(app).get(cabinet).expect(404);
  });

  it('requires an independent reviewer and lets staff revoke an owner mandate without deleting the membership', async () => {
    const party = await Organization.create({
      name: 'Owner party', slug: 'owner-party', type: 'party', createdByUserId: viewerUser.id,
    });
    const base = '/api/organizations/' + party.id;
    const owner = withCsrf(viewerUser.id, viewerToken, 'csrf-party-owner');
    const reviewer = withCsrf(adminUser.id, adminToken, 'csrf-party-admin');
    await OrganizationMember.create({ organizationId: party.id, userId: viewerUser.id, role: 'owner' });
    const proof = { roleTitle: 'President', contactEmail: 'info@example.org', supportingStatement: 'I am mandated to represent this party.' };
    const self = await request(app).post(base + '/claim').set(reviewer).send(proof).expect(201);
    await request(app).post('/api/organizations/claims/' + self.body.data.claim.id + '/approve')
      .set(reviewer).send({ authorityConfirmed: true }).expect(403);
    const claim = await request(app).post(base + '/claim').set(owner).send(proof).expect(201);
    await request(app).post('/api/organizations/claims/' + claim.body.data.claim.id + '/approve')
      .set(reviewer).send({ authorityConfirmed: true }).expect(200);
    await request(app).get(base + '/cabinet?edit=true').set(owner).expect(200);
    const staffList = await request(app).get(base + '/members').set(reviewer).expect(200);
    expect(staffList.body.data.members[0].partyRepresentative).toBe(true);
    const publicList = await request(app).get(base + '/members').expect(200);
    expect(publicList.body.data.members[0].partyClaimId).toBeUndefined();
    const revoke = base + '/representatives/' + viewerUser.id;
    await request(app).delete(revoke).set(owner).expect(403);
    await request(app).delete(revoke).set(reviewer).expect(200);
    await request(app).get(base + '/cabinet?edit=true').set(owner).expect(403);
    expect(await OrganizationMember.findOne({ where: { organizationId: party.id, userId: viewerUser.id } }))
      .toMatchObject({ role: 'owner', status: 'active', partyClaimId: null });
  });

  it('supports organization claim submission, approval, and rejection', async () => {
    const createSchool = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-claim-school'))
      .send({
        name: 'Claimable Test School',
        type: 'school',
        isVerified: false,
      });

    expect(createSchool.status).toBe(201);
    const schoolId = createSchool.body.data.organization.id;

    const submitClaim = await request(app)
      .post(`/api/organizations/${schoolId}/claim`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-submit-claim-school'))
      .send({
        roleTitle: 'Principal',
        contactEmail: 'principal@example.edu',
        website: 'https://example.edu/claim',
        supportingStatement: 'I am the principal and can verify this request through the official school website.',
      });

    expect(submitClaim.status).toBe(201);
    expect(submitClaim.body.data.claim.status).toBe('pending');

    const duplicateClaim = await request(app)
      .post(`/api/organizations/${schoolId}/claim`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-submit-claim-school-duplicate'))
      .send({
        supportingStatement: 'Submitting the same organization claim again should be blocked.',
      });
    expect(duplicateClaim.status).toBe(409);

    const pendingClaims = await request(app)
      .get('/api/organizations/claims')
      .set('Cookie', `auth_token=${adminToken}`);
    expect(pendingClaims.status).toBe(200);
    expect(pendingClaims.body.data.claims.some((claim) => claim.id === submitClaim.body.data.claim.id)).toBe(true);

    const approveClaim = await request(app)
      .post(`/api/organizations/claims/${submitClaim.body.data.claim.id}/approve`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-approve-claim-school'));
    expect(approveClaim.status).toBe(200);
    expect(approveClaim.body.data.claim.status).toBe('approved');

    const verifiedSchool = await Organization.findByPk(schoolId);
    expect(verifiedSchool.isVerified).toBe(true);

    const membership = await OrganizationMember.findOne({
      where: { organizationId: schoolId, userId: viewerUser.id },
    });
    expect(membership.status).toBe('active');
    expect(membership.role).toBe('admin');

    const createInstitution = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-claim-institution'))
      .send({
        name: 'Rejectable Test Institution',
        type: 'institution',
      });

    const institutionId = createInstitution.body.data.organization.id;
    const rejectedClaim = await request(app)
      .post(`/api/organizations/${institutionId}/claim`)
      .set(withCsrf(secondViewerUser.id, secondViewerToken, 'csrf-org-submit-claim-rejectable'))
      .send({
        supportingStatement: 'I represent this institution, but this test claim will be rejected by an admin.',
      });
    expect(rejectedClaim.status).toBe(201);

    const rejectClaim = await request(app)
      .post(`/api/organizations/claims/${rejectedClaim.body.data.claim.id}/reject`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-reject-claim-institution'))
      .send({ reviewNotes: 'Insufficient proof.' });
    expect(rejectClaim.status).toBe(200);
    expect(rejectClaim.body.data.claim.status).toBe('rejected');

    const storedRejectedClaim = await OrganizationClaimRequest.findByPk(rejectedClaim.body.data.claim.id);
    expect(storedRejectedClaim.reviewNotes).toBe('Insufficient proof.');
  });

  it('enforces private members endpoint visibility', async () => {
    const privateCreate = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-private'))
      .send({
        name: 'Private Member Club',
        type: 'organization',
        isPublic: false,
      });

    expect(privateCreate.status).toBe(201);
    const privateOrgId = privateCreate.body.data.organization.id;

    const guestMembers = await request(app).get(`/api/organizations/${privateOrgId}/members`);
    expect(guestMembers.status).toBe(403);
    expect(guestMembers.body.success).toBe(false);

    const viewerMembersDenied = await request(app)
      .get(`/api/organizations/${privateOrgId}/members`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(viewerMembersDenied.status).toBe(403);

    await OrganizationMember.create({
      organizationId: privateOrgId,
      userId: viewerUser.id,
      role: 'member',
      status: 'active',
    });

    const viewerMembersAllowed = await request(app)
      .get(`/api/organizations/${privateOrgId}/members`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(viewerMembersAllowed.status).toBe(200);
    expect(viewerMembersAllowed.body.success).toBe(true);
    expect(Array.isArray(viewerMembersAllowed.body.data.members)).toBe(true);
  });

  it('allows admin delete', async () => {
    const createRes = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-delete'))
      .send({
        name: 'Delete Me Organization',
        type: 'organization',
      });

    const deleteRes = await request(app)
      .delete(`/api/organizations/${createRes.body.data.organization.id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-delete'));

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);
  });

  it('handles join and leave flows with proper restrictions', async () => {
    const publicOrgCreate = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-public-join'))
      .send({
        name: 'Public Membership Organization',
        type: 'organization',
        isPublic: true,
      });

    expect(publicOrgCreate.status).toBe(201);
    const publicOrgId = publicOrgCreate.body.data.organization.id;

    const joinPublic = await request(app)
      .post(`/api/organizations/${publicOrgId}/join`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-join-public'));

    expect(joinPublic.status).toBe(201);
    expect(joinPublic.body.data.membership.status).toBe('active');

    const duplicateJoin = await request(app)
      .post(`/api/organizations/${publicOrgId}/join`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-join-public-duplicate'));
    expect(duplicateJoin.status).toBe(409);

    const leaveRes = await request(app)
      .delete(`/api/organizations/${publicOrgId}/leave`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-leave-public'));
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.success).toBe(true);

    const ownerLeaveRes = await request(app)
      .delete(`/api/organizations/${publicOrgId}/leave`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-owner-leave-public'));
    expect(ownerLeaveRes.status).toBe(403);

    const privateOrgCreate = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-private-join'))
      .send({
        name: 'Private Membership Organization',
        type: 'organization',
        isPublic: false,
      });

    expect(privateOrgCreate.status).toBe(201);
    const privateOrgId = privateOrgCreate.body.data.organization.id;

    const joinPrivate = await request(app)
      .post(`/api/organizations/${privateOrgId}/join`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-join-private'));
    expect(joinPrivate.status).toBe(201);
    expect(joinPrivate.body.data.membership.status).toBe('pending');
  });

  it('supports member management endpoints for org owner/admin', async () => {
    const createRes = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-manage'))
      .send({
        name: 'Managed Organization',
        type: 'organization',
        isPublic: false,
      });

    expect(createRes.status).toBe(201);
    const organizationId = createRes.body.data.organization.id;

    const viewerJoinPending = await request(app)
      .post(`/api/organizations/${organizationId}/join`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-manage-join-pending'));
    expect(viewerJoinPending.status).toBe(201);
    expect(viewerJoinPending.body.data.membership.status).toBe('pending');

    const pendingByOwner = await request(app)
      .get(`/api/organizations/${organizationId}/members/pending`)
      .set('Cookie', `auth_token=${adminToken}`);
    expect(pendingByOwner.status).toBe(200);
    expect(pendingByOwner.body.success).toBe(true);
    expect(pendingByOwner.body.data.members.some((member) => member.userId === viewerUser.id)).toBe(true);

    const pendingDeniedForViewer = await request(app)
      .get(`/api/organizations/${organizationId}/members/pending`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(pendingDeniedForViewer.status).toBe(403);

    const approvePending = await request(app)
      .patch(`/api/organizations/${organizationId}/members/${viewerUser.id}/approve`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-approve-pending'));
    expect(approvePending.status).toBe(200);
    expect(approvePending.body.data.membership.status).toBe('active');
    const approvedNotification = await waitForNotification({
      userId: viewerUser.id,
      type: 'org_join_approved',
      entityId: organizationId,
    });
    expect(approvedNotification).toBeTruthy();

    const inviteRes = await request(app)
      .post(`/api/organizations/${organizationId}/members/invite`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-invite-member'))
      .send({ userId: secondViewerUser.id });
    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.data.membership.status).toBe('invited');
    expect(inviteRes.body.data.membership.invitedByUserId).toBe(adminUser.id);
    expect(inviteRes.body.data.membership.inviteToken).toBeTruthy();
    const inviteNotification = await waitForNotification({
      userId: secondViewerUser.id,
      type: 'org_invite_received',
      entityId: organizationId,
    });
    expect(inviteNotification).toBeTruthy();

    const roleUpdate = await request(app)
      .patch(`/api/organizations/${organizationId}/members/${viewerUser.id}/role`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-update-role'))
      .send({ role: 'admin' });
    expect(roleUpdate.status).toBe(200);
    expect(roleUpdate.body.data.membership.role).toBe('admin');

    const removeInvited = await request(app)
      .delete(`/api/organizations/${organizationId}/members/${secondViewerUser.id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-remove-member'));
    expect(removeInvited.status).toBe(200);
    expect(removeInvited.body.data.removed).toBe(true);
    const removedNotification = await waitForNotification({
      userId: secondViewerUser.id,
      type: 'org_member_removed',
      entityId: organizationId,
    });
    expect(removedNotification).toBeTruthy();

    const removeOwnerDenied = await request(app)
      .delete(`/api/organizations/${organizationId}/members/${adminUser.id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-remove-owner'));
    expect(removeOwnerDenied.status).toBe(403);

    const inviteDeniedForNonManager = await request(app)
      .post(`/api/organizations/${organizationId}/members/invite`)
      .set(withCsrf(secondViewerUser.id, secondViewerToken, 'csrf-org-invite-denied'))
      .send({ userId: secondViewerUser.id });
    expect(inviteDeniedForNonManager.status).toBe(403);
  });

  it('supports organization polls and suggestions with membership visibility rules', async () => {
    const createOrg = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase3'))
      .send({
        name: 'Phase Three Organization',
        type: 'organization',
        isPublic: true,
      });

    expect(createOrg.status).toBe(201);
    const organizationId = createOrg.body.data.organization.id;

    const nonMemberCreatePoll = await request(app)
      .post(`/api/organizations/${organizationId}/polls`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-create-poll-denied'))
      .send({
        title: 'Internal Poll',
      });
    expect(nonMemberCreatePoll.status).toBe(403);

    const ownerCreatePoll = await request(app)
      .post(`/api/organizations/${organizationId}/polls`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-poll-ok'))
      .send({
        title: 'Internal Poll',
        description: 'Members-only poll body',
      });
    expect(ownerCreatePoll.status).toBe(201);
    expect(ownerCreatePoll.body.data.poll.visibility).toBe('members_only');
    const membersOnlyPollId = ownerCreatePoll.body.data.poll.id;

    const option = await PollOption.create({
      pollId: membersOnlyPollId,
      text: 'Option A',
      order: 0,
    });

    const directGuestPollDenied = await request(app).get(`/api/polls/${membersOnlyPollId}`);
    expect(directGuestPollDenied.status).toBe(401);

    const directNonMemberPollDenied = await request(app)
      .get(`/api/polls/${membersOnlyPollId}`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(directNonMemberPollDenied.status).toBe(403);

    const ownerCreatePublicPoll = await request(app)
      .post(`/api/organizations/${organizationId}/polls`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-public-poll-ok'))
      .send({
        title: 'Public Poll',
        visibility: 'public',
        options: [{ text: 'Fuel supplier A' }, { text: 'Fuel supplier B' }],
      });
    expect(ownerCreatePublicPoll.status).toBe(201);
    expect(ownerCreatePublicPoll.body.data.poll.visibility).toBe('public');
    expect(ownerCreatePublicPoll.body.data.poll.options.map((pollOption) => pollOption.text)).toEqual([
      'Fuel supplier A',
      'Fuel supplier B',
    ]);

    const guestPolls = await request(app).get(`/api/organizations/${organizationId}/polls`);
    expect(guestPolls.status).toBe(200);
    expect(guestPolls.body.success).toBe(true);
    expect(guestPolls.body.data.polls).toHaveLength(1);
    expect(guestPolls.body.data.polls[0].visibility).toBe('public');
    expect(guestPolls.body.data.polls[0].options).toHaveLength(2);

    const memberPolls = await request(app)
      .get(`/api/organizations/${organizationId}/polls`)
      .set('Cookie', `auth_token=${adminToken}`);
    expect(memberPolls.status).toBe(200);
    expect(memberPolls.body.data.polls.length).toBeGreaterThanOrEqual(2);

    const voteDeniedForGuest = await request(app)
      .post(`/api/polls/${membersOnlyPollId}/vote`)
      .send({ voteConsent: 'poll-v1', optionId: option.id });
    expect(voteDeniedForGuest.status).toBe(401);

    const voteDeniedForNonMember = await request(app)
      .post(`/api/polls/${membersOnlyPollId}/vote`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-vote-non-member-denied'))
      .send({ voteConsent: 'poll-v1', optionId: option.id });
    expect(voteDeniedForNonMember.status).toBe(403);

    const voteAllowedForMember = await request(app)
      .post(`/api/polls/${membersOnlyPollId}/vote`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-vote-member-ok'))
      .send({ voteConsent: 'poll-v1', optionId: option.id });
    expect(voteAllowedForMember.status).toBe(200);

    const resultsDeniedForGuest = await request(app).get(`/api/polls/${membersOnlyPollId}/results`);
    expect(resultsDeniedForGuest.status).toBe(401);

    const resultsDeniedForNonMember = await request(app)
      .get(`/api/polls/${membersOnlyPollId}/results`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(resultsDeniedForNonMember.status).toBe(403);

    const scoped = await request(app)
      .post(`/api/organizations/${organizationId}/polls`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-scoped'))
      .send({ title: 'Local members only', options: ['Yes', 'No'], locationId: testLocation.id,
        localAudience: 'both', requireModeratorVerification: true })
      .expect(201);
    expect(scoped.body.data.poll).toMatchObject({
      voteRestriction: 'locals_only', localAudience: 'both', requireModeratorVerification: true, location: { id: testLocation.id },
    });
    await request(app).post(`/api/polls/${scoped.body.data.poll.id}/vote`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-scoped-denied'))
      .send({ voteConsent: 'poll-v1', optionId: scoped.body.data.poll.options[0].id }).expect(403);

    const nonMemberCreateSuggestion = await request(app)
      .post(`/api/organizations/${organizationId}/suggestions`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-create-suggestion-denied'))
      .send({
        title: 'Proposal',
        body: 'This proposal body is long enough.',
      });
    expect(nonMemberCreateSuggestion.status).toBe(403);

    const ownerCreateSuggestion = await request(app)
      .post(`/api/organizations/${organizationId}/suggestions`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-suggestion-ok'))
      .send({
        title: 'Members proposal',
        body: 'This proposal body is definitely long enough.',
      });
    expect(ownerCreateSuggestion.status).toBe(201);
    expect(ownerCreateSuggestion.body.data.suggestion.visibility).toBe('members_only');

    const ownerCreatePublicSuggestion = await request(app)
      .post(`/api/organizations/${organizationId}/suggestions`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-public-suggestion-ok'))
      .send({
        title: 'Public proposal',
        body: 'This public proposal body is long enough.',
        visibility: 'public',
      });
    expect(ownerCreatePublicSuggestion.status).toBe(201);
    expect(ownerCreatePublicSuggestion.body.data.suggestion.visibility).toBe('public');

    const guestSuggestions = await request(app).get(`/api/organizations/${organizationId}/suggestions`);
    expect(guestSuggestions.status).toBe(200);
    expect(guestSuggestions.body.success).toBe(true);
    expect(guestSuggestions.body.data.suggestions).toHaveLength(1);
    expect(guestSuggestions.body.data.suggestions[0].visibility).toBe('public');

    const privateOrg = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase3-private'))
      .send({
        name: 'Phase Three Private Organization',
        type: 'organization',
        isPublic: false,
      });
    expect(privateOrg.status).toBe(201);

    const privateOrgId = privateOrg.body.data.organization.id;
    const privatePollsDenied = await request(app).get(`/api/organizations/${privateOrgId}/polls`);
    expect(privatePollsDenied.status).toBe(403);

    const privateSuggestionsDenied = await request(app).get(`/api/organizations/${privateOrgId}/suggestions`);
    expect(privateSuggestionsDenied.status).toBe(403);
  });

  it('supports official posts, verification endpoints, and public official feed', async () => {
    const createParty = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase4-party'))
      .send({
        name: 'Phase Four Party',
        type: 'party',
        isPublic: true,
      });
    expect(createParty.status).toBe(201);
    const partyOrganizationId = createParty.body.data.organization.id;

    const nonManagerOfficialCreateDenied = await request(app)
      .post(`/api/organizations/${partyOrganizationId}/official-posts`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-create-official-denied'))
      .send({
        contentType: 'suggestion',
        title: 'Official proposal',
        body: 'This official proposal body is long enough.',
      });
    expect(nonManagerOfficialCreateDenied.status).toBe(403);

    const ownerCreatesOfficialSuggestion = await request(app)
      .post(`/api/organizations/${partyOrganizationId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-official-suggestion'))
      .send({
        contentType: 'suggestion',
        title: 'Official party proposal',
        body: 'This official proposal body is definitely long enough.',
      });
    expect(ownerCreatesOfficialSuggestion.status).toBe(201);
    expect(ownerCreatesOfficialSuggestion.body.success).toBe(true);
    expect(ownerCreatesOfficialSuggestion.body.data.officialPost.isOfficialPost).toBe(true);
    expect(ownerCreatesOfficialSuggestion.body.data.officialPost.contentType).toBe('suggestion');

    const ownerCreatesOfficialPoll = await request(app)
      .post(`/api/organizations/${partyOrganizationId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-official-poll'))
      .send({
        contentType: 'poll',
        title: 'Official party poll',
        body: 'Official poll description.',
      });
    expect(ownerCreatesOfficialPoll.status).toBe(201);
    expect(ownerCreatesOfficialPoll.body.data.officialPost.contentType).toBe('poll');

    const partyOfficialPosts = await request(app).get(`/api/organizations/${partyOrganizationId}/official-posts`);
    expect(partyOfficialPosts.status).toBe(200);
    expect(Array.isArray(partyOfficialPosts.body.data.officialPosts)).toBe(true);
    expect(partyOfficialPosts.body.data.officialPosts.length).toBe(2);

    const publicOfficialFeed = await request(app).get('/api/official-posts');
    expect(publicOfficialFeed.status).toBe(200);
    expect(publicOfficialFeed.body.success).toBe(true);
    expect(
      publicOfficialFeed.body.data.officialPosts.some((post) => post.organizationId === partyOrganizationId)
    ).toBe(true);

    const verificationStatus = await request(app).get(`/api/organizations/${partyOrganizationId}/verification`);
    expect(verificationStatus.status).toBe(200);
    expect(verificationStatus.body.data.isVerified).toBe(false);

    const viewerSetVerifiedDenied = await request(app)
      .patch(`/api/organizations/${partyOrganizationId}/verify`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-org-verify-denied'))
      .send({ isVerified: true });
    expect(viewerSetVerifiedDenied.status).toBe(403);

    const adminSetVerified = await request(app)
      .patch(`/api/organizations/${partyOrganizationId}/verify`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-verify-ok'))
      .send({ isVerified: true });
    expect(adminSetVerified.status).toBe(200);
    expect(adminSetVerified.body.data.organization.isVerified).toBe(true);

    const createRegularOrg = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase4-regular'))
      .send({
        name: 'Regular Civic Group',
        type: 'organization',
      });
    expect(createRegularOrg.status).toBe(201);

    const regularOrgOfficialPostDenied = await request(app)
      .post(`/api/organizations/${createRegularOrg.body.data.organization.id}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-official-regular-denied'))
      .send({
        contentType: 'suggestion',
        title: 'Should fail',
        body: 'This should fail because organization type is unsupported.',
      });
    expect(regularOrgOfficialPostDenied.status).toBe(400);
  });

  it('supports hierarchy endpoints and analytics access rules', async () => {
    const parentCreate = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase5-parent'))
      .send({
        name: 'Phase Five Parent',
        type: 'organization',
        isPublic: true,
      });
    expect(parentCreate.status).toBe(201);
    const parentId = parentCreate.body.data.organization.id;

    const childCreate = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-create-phase5-child'))
      .send({
        name: 'Phase Five Child',
        type: 'organization',
        isPublic: true,
      });
    expect(childCreate.status).toBe(201);
    const childId = childCreate.body.data.organization.id;

    const setParentRes = await request(app)
      .patch(`/api/organizations/${childId}/parent`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-set-parent'))
      .send({ parentId });
    expect(setParentRes.status).toBe(200);
    expect(setParentRes.body.data.organization.parentId).toBe(parentId);

    const getChildrenRes = await request(app).get(`/api/organizations/${parentId}/children`);
    expect(getChildrenRes.status).toBe(200);
    expect(getChildrenRes.body.success).toBe(true);
    expect(getChildrenRes.body.data.organizations.some((org) => org.id === childId)).toBe(true);

    const cycleDenied = await request(app)
      .patch(`/api/organizations/${parentId}/parent`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-set-parent-cycle'))
      .send({ parentId: childId });
    expect(cycleDenied.status).toBe(400);

    const clearParentRes = await request(app)
      .patch(`/api/organizations/${childId}/parent`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-clear-parent'))
      .send({ parentId: null });
    expect(clearParentRes.status).toBe(200);
    expect(clearParentRes.body.data.organization.parentId).toBeNull();

    await OrganizationMember.create({
      organizationId: parentId,
      userId: viewerUser.id,
      role: 'admin',
      status: 'active',
    });

    const createPollRes = await request(app)
      .post(`/api/organizations/${parentId}/polls`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase5-poll'))
      .send({
        title: 'Phase Five Poll',
        visibility: 'public',
      });
    expect(createPollRes.status).toBe(201);

    const createOfficialRes = await request(app)
      .post(`/api/organizations/${parentId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase5-official'))
      .send({
        contentType: 'suggestion',
        title: 'Phase Five Official',
        body: 'This official proposal body is long enough for analytics.',
      });
    expect(createOfficialRes.status).toBe(400);

    const createSuggestionRes = await request(app)
      .post(`/api/organizations/${parentId}/suggestions`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase5-suggestion'))
      .send({
        title: 'Phase Five Suggestion',
        body: 'This suggestion body is long enough for analytics counters.',
        visibility: 'public',
      });
    expect(createSuggestionRes.status).toBe(201);

    const analyticsDeniedForViewer = await request(app)
      .get(`/api/organizations/${parentId}/analytics`)
      .set('Cookie', `auth_token=${secondViewerToken}`);
    expect(analyticsDeniedForViewer.status).toBe(403);

    const analyticsAllowedForOrgAdmin = await request(app)
      .get(`/api/organizations/${parentId}/analytics`)
      .set('Cookie', `auth_token=${viewerToken}`);
    expect(analyticsAllowedForOrgAdmin.status).toBe(200);
    expect(Array.isArray(analyticsAllowedForOrgAdmin.body.data.analytics)).toBe(true);
    expect(analyticsAllowedForOrgAdmin.body.data.analytics.length).toBeGreaterThan(0);
    expect(analyticsAllowedForOrgAdmin.body.data.analytics[0].organizationId).toBe(parentId);

    const analyticsRow = await OrganizationAnalytics.findOne({
      where: { organizationId: parentId },
      order: [['date', 'DESC']],
    });
    expect(analyticsRow).toBeTruthy();
    expect(analyticsRow.pollCount).toBeGreaterThanOrEqual(1);
    expect(analyticsRow.suggestionCount).toBeGreaterThanOrEqual(1);
  });

  it('supports members-only visibility on official posts and blocks voting on official suggestions', async () => {
    const createParty = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase6-party'))
      .send({
        name: 'Phase Six Party',
        type: 'party',
        isPublic: true,
      });
    expect(createParty.status).toBe(201);
    const partyId = createParty.body.data.organization.id;

    // Create a members-only official suggestion
    const createMembersOnly = await request(app)
      .post(`/api/organizations/${partyId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase6-members-only'))
      .send({
        contentType: 'suggestion',
        title: 'Members-only party proposal',
        body: 'This internal proposal body is definitely long enough.',
        visibility: 'members_only',
      });
    expect(createMembersOnly.status).toBe(201);
    expect(createMembersOnly.body.data.officialPost.isOfficialPost).toBe(true);
    expect(createMembersOnly.body.data.officialPost.visibility).toBe('members_only');

    const officialSuggestionId = createMembersOnly.body.data.officialPost.id;

    // Guest cannot see members-only official post in org feed
    const guestOrgFeed = await request(app).get(`/api/organizations/${partyId}/official-posts`);
    expect(guestOrgFeed.status).toBe(200);
    expect(guestOrgFeed.body.data.officialPosts.some((p) => p.id === officialSuggestionId)).toBe(false);

    // Admin (org member) can see it in org feed
    const memberOrgFeed = await request(app)
      .get(`/api/organizations/${partyId}/official-posts`)
      .set('Cookie', `auth_token=${adminToken}`);
    expect(memberOrgFeed.status).toBe(200);
    expect(memberOrgFeed.body.data.officialPosts.some((p) => p.id === officialSuggestionId)).toBe(true);

    // Members-only official post must not appear in the public official-posts feed
    const publicFeed = await request(app).get('/api/official-posts');
    expect(publicFeed.status).toBe(200);
    expect(publicFeed.body.data.officialPosts.some((p) => p.id === officialSuggestionId)).toBe(false);

    // Voting on an official suggestion must be blocked with 403
    const voteAttempt = await request(app)
      .post(`/api/suggestions/${officialSuggestionId}/vote`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase6-vote'))
      .send({ value: 1 });
    expect(voteAttempt.status).toBe(403);

    // Create a public official post and verify visibility in response
    const createPublic = await request(app)
      .post(`/api/organizations/${partyId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-phase6-public'))
      .send({
        contentType: 'suggestion',
        title: 'Public party proposal',
        body: 'This public proposal body is definitely long enough.',
        visibility: 'public',
      });
    expect(createPublic.status).toBe(201);
    expect(createPublic.body.data.officialPost.visibility).toBe('public');
  });

  it('org suggestions response includes organization, location, and category metadata', async () => {
    const createOrg = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-meta-create'))
      .send({
        name: 'Meta Test Organization',
        type: 'organization',
        isPublic: true,
      });
    expect(createOrg.status).toBe(201);
    const orgId = createOrg.body.data.organization.id;

    // Create a suggestion with category and location
    const createSuggestion = await request(app)
      .post(`/api/organizations/${orgId}/suggestions`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-meta-suggestion'))
      .send({
        title: 'Proposal with metadata',
        body: 'This proposal includes category and location metadata.',
        type: 'idea',
        category: 'Περιβάλλον',
        visibility: 'public',
        locationId: testLocation.id,
      });
    expect(createSuggestion.status).toBe(201);

    // Fetch org suggestions and verify metadata fields are present
    const getSuggestions = await request(app).get(`/api/organizations/${orgId}/suggestions`);
    expect(getSuggestions.status).toBe(200);
    expect(getSuggestions.body.success).toBe(true);
    expect(getSuggestions.body.data.suggestions).toHaveLength(1);

    const s = getSuggestions.body.data.suggestions[0];
    // category must be included
    expect(s.category).toBe('Περιβάλλον');
    // organization relation must be included with essential fields
    expect(s.organization).toBeTruthy();
    expect(s.organization.id).toBe(orgId);
    expect(s.organization.name).toBe('Meta Test Organization');
    expect(typeof s.organization.slug).toBe('string');
    // location relation must be included
    expect(s.location).toBeTruthy();
    expect(s.location.id).toBe(testLocation.id);
    expect(s.location.name).toBe('Organizations Test Location');
    // author should be present for non-official member suggestions
    expect(s.author).toBeTruthy();
    expect(s.author.username).toBe('organizations_admin');
  });

  it('official org suggestions expose organization identity in the org suggestions feed', async () => {
    const createParty = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-official-identity-party'))
      .send({
        name: 'Identity Test Party',
        type: 'party',
        isPublic: true,
      });
    expect(createParty.status).toBe(201);
    const partyId = createParty.body.data.organization.id;

    // Create an official post (isOfficialPost=true) for the party
    const createOfficial = await request(app)
      .post(`/api/organizations/${partyId}/official-posts`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-org-official-identity-post'))
      .send({
        contentType: 'suggestion',
        title: 'Official identity proposal',
        body: 'This official proposal body is long enough to pass validation.',
        visibility: 'public',
      });
    expect(createOfficial.status).toBe(201);
    expect(createOfficial.body.data.officialPost.isOfficialPost).toBe(true);

    // Fetch the org suggestions feed — official posts are isOfficialPost suggestions
    const getSuggestions = await request(app).get(`/api/organizations/${partyId}/suggestions`);
    expect(getSuggestions.status).toBe(200);
    const officialSuggestion = getSuggestions.body.data.suggestions.find(
      (s) => s.isOfficialPost === true
    );
    expect(officialSuggestion).toBeTruthy();
    // organization relation must be present so the UI can render org identity
    expect(officialSuggestion.organization).toBeTruthy();
    expect(officialSuggestion.organization.id).toBe(partyId);
    expect(officialSuggestion.organization.name).toBe('Identity Test Party');
  });

  it('organization roles: CRUD and public read with permission checks', async () => {
    // ── Setup: create an org owned by admin and a separate viewer ────────────
    const csrfCreate = 'csrf-roles-org-create';
    const createRes = await request(app)
      .post('/api/organizations')
      .set(withCsrf(adminUser.id, adminToken, csrfCreate))
      .send({ name: 'Roles Test Org', type: 'school', description: 'School for role tests' });
    expect(createRes.status).toBe(201);
    const orgId = createRes.body.data.organization.id;

    // ── Public can list roles (empty) ────────────────────────────────────────
    const listEmpty = await request(app).get(`/api/organizations/${orgId}/roles`);
    expect(listEmpty.status).toBe(200);
    expect(listEmpty.body.data.roles).toHaveLength(0);

    // ── Unauthenticated user cannot create a role ────────────────────────────
    const unauth = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .send({ title: 'Hacker' });
    expect(unauth.status).toBe(401);

    // ── Viewer (non-member) cannot create a role ─────────────────────────────
    const viewerCreate = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-roles-viewer-create'))
      .send({ title: 'Unauthorized Role' });
    expect(viewerCreate.status).toBe(403);

    // ── Admin creates a vacant role ──────────────────────────────────────────
    const vacantRes = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-create-1'))
      .send({ title: 'Διευθυντής', category: 'governance', sortOrder: 1, isCurrent: true });
    expect(vacantRes.status).toBe(201);
    expect(vacantRes.body.data.role.title).toBe('Διευθυντής');
    expect(vacantRes.body.data.role.category).toBe('governance');
    expect(vacantRes.body.data.role.userId).toBeNull();
    expect(vacantRes.body.data.role.personId).toBeNull();
    const vacantRoleId = vacantRes.body.data.role.id;

    // ── Admin creates a second repeatable role (teacher) ─────────────────────
    const teacher1 = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-create-2'))
      .send({ title: 'Καθηγητής', category: 'staff', sortOrder: 2 });
    expect(teacher1.status).toBe(201);

    const teacher2 = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-create-3'))
      .send({ title: 'Καθηγητής', category: 'staff', sortOrder: 3 });
    expect(teacher2.status).toBe(201);

    // ── Listing now returns 3 current roles ─────────────────────────────────
    const listCurrent = await request(app).get(`/api/organizations/${orgId}/roles`);
    expect(listCurrent.status).toBe(200);
    expect(listCurrent.body.data.roles).toHaveLength(3);

    // ── Admin assigns a claimed user to the vacant role ──────────────────────
    const updateRes = await request(app)
      .put(`/api/organizations/${orgId}/roles/${vacantRoleId}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-update-1'))
      .send({ userId: adminUser.id });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.role.userId).toBe(adminUser.id);
    expect(updateRes.body.data.role.user).toBeTruthy();
    expect(updateRes.body.data.role.user.username).toBe('organizations_admin');

    // ── Cannot assign both userId and personId simultaneously ────────────────
    const bothAssign = await request(app)
      .put(`/api/organizations/${orgId}/roles/${vacantRoleId}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-update-2'))
      .send({ userId: adminUser.id, personId: viewerUser.id });
    expect(bothAssign.status).toBe(400);

    // ── Cannot assign a person profile as userId ─────────────────────────────
    // First make viewerUser look like a person profile (claimStatus not null)
    await viewerUser.update({ claimStatus: 'unclaimed' });
    const badUserAssign = await request(app)
      .put(`/api/organizations/${orgId}/roles/${vacantRoleId}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-update-3'))
      .send({ userId: viewerUser.id });
    expect(badUserAssign.status).toBe(400);

    // ── Assign person profile using personId ─────────────────────────────────
    const personAssign = await request(app)
      .put(`/api/organizations/${orgId}/roles/${vacantRoleId}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-update-4'))
      .send({ userId: null, personId: viewerUser.id });
    expect(personAssign.status).toBe(200);
    expect(personAssign.body.data.role.personId).toBe(viewerUser.id);
    expect(personAssign.body.data.role.userId).toBeNull();
    await viewerUser.update({ claimStatus: null }); // restore

    // ── Mark a role as historical (isCurrent=false) ──────────────────────────
    const historicalRes = await request(app)
      .put(`/api/organizations/${orgId}/roles/${vacantRoleId}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-update-5'))
      .send({ isCurrent: false });
    expect(historicalRes.status).toBe(200);
    expect(historicalRes.body.data.role.isCurrent).toBe(false);

    // ── Default listing excludes historical roles ─────────────────────────────
    const listCurrentOnly = await request(app).get(`/api/organizations/${orgId}/roles`);
    expect(listCurrentOnly.status).toBe(200);
    expect(listCurrentOnly.body.data.roles).toHaveLength(2);

    // ── all=true includes historical roles ───────────────────────────────────
    const listAll = await request(app).get(`/api/organizations/${orgId}/roles?all=true`);
    expect(listAll.status).toBe(200);
    expect(listAll.body.data.roles).toHaveLength(3);

    // ── Title is required for creation ──────────────────────────────────────
    const noTitle = await request(app)
      .post(`/api/organizations/${orgId}/roles`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-create-notitle'))
      .send({ category: 'staff' });
    expect(noTitle.status).toBe(400);

    // ── Viewer cannot delete a role ──────────────────────────────────────────
    const teacher1Id = teacher1.body.data.role.id;
    const viewerDelete = await request(app)
      .delete(`/api/organizations/${orgId}/roles/${teacher1Id}`)
      .set(withCsrf(viewerUser.id, viewerToken, 'csrf-roles-viewer-delete'));
    expect(viewerDelete.status).toBe(403);

    // ── Admin can delete a role ──────────────────────────────────────────────
    const deleteRes = await request(app)
      .delete(`/api/organizations/${orgId}/roles/${teacher1Id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-delete-1'));
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted).toBe(true);

    // ── Deleting non-existent role returns 404 ───────────────────────────────
    const deleteAgain = await request(app)
      .delete(`/api/organizations/${orgId}/roles/${teacher1Id}`)
      .set(withCsrf(adminUser.id, adminToken, 'csrf-roles-delete-2'));
    expect(deleteAgain.status).toBe(404);

    // ── Cleanup ───────────────────────────────────────────────────────────────
    await OrganizationRole.destroy({ where: { organizationId: orgId } });
  });
});

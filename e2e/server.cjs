// A disposable backend using the real routes/services and a process-local database.
// These assignments must precede every application import, regardless of .env.
process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = ':memory:';
process.env.JWT_SECRET = 'e2e-only-local-secret-not-for-production';
process.env.FRONTEND_URL = `http://127.0.0.1:${process.env.E2E_FRONTEND_PORT || 3101}`;
process.env.GITHUB_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.SMTP_HOST = '';
process.env.SMTP_PASS = '';

const express = require('express');
const sharp = require('sharp');

// Stub email delivery while using the real application for account and session flows.
const verificationLinks = new Map();
require('../src/services/mailService').sendMail = async ({ to, text }) => {
  const link = text?.split('\n').find(line => line.startsWith(process.env.FRONTEND_URL + '/verify-email?token='));
  if (link) verificationLinks.set(to, link);
  return { messageId: 'local-e2e' };
};
const app = require('../src/index');
const {
  sequelize, User, Location, LocationRole, LocationSection, LocationLink, MunicipalDeclaration, MunicipalityDistrictMap, Poll, PollOption, CandidateRegistration,
  Organization, OrganizationMember, PolicyCategory, Topic, Tag, Suggestion, Solution, SuggestionVote, CivicQuestion, Article, MediaAsset,
} = require('../src/models');

async function start() {
  if (sequelize.getDialect() !== 'sqlite' || sequelize.options.storage !== ':memory:') throw new Error('E2E requires an in-memory database');
  await sequelize.sync({ force: true });
  const author = await User.create({ username: 'e2e-author', email: 'author@example.test', password: 'TestPassword123!', role: 'admin', emailVerified: true });
  const photoUrl = '/uploads/media/article-viewer-test.webp';
  const articlePhoto = await sharp({ create: { width: 512, height: 320, channels: 3, background: '#246c9f' } }).webp().toBuffer();
  const articleCover = await MediaAsset.create({
    storageKey: 'media/article-viewer-test.webp',
    url: photoUrl,
    mimeType: 'image/webp',
    size: articlePhoto.length,
    altText: 'Article cover',
    usageType: 'article_cover',
    entityType: 'article',
    uploadedByUserId: author.id,
  });
  await Article.create({
    id: 900,
    title: 'Article with photos',
    type: 'analysis',
    status: 'published',
    authorId: author.id,
    coverImageId: articleCover.id,
    bannerImageUrl: photoUrl,
    content: `![Street scene](${photoUrl})\n\n[![Linked street scene](${photoUrl})](/locations/test-municipality)`,
  });
  const contributor = await User.create({ username: 'e2e-contributor', email: 'contributor@example.test', password: 'TestPassword123!', role: 'viewer', emailVerified: true });
  const policyOrg = await Organization.create({ name: 'Civic Policy Lab', slug: 'civic-policy-lab', type: 'party', countryCode: 'GR', createdByUserId: author.id });
  await Organization.create({ name: 'Community Forum', slug: 'community-forum', type: 'party', createdByUserId: author.id });
  await OrganizationMember.create({ organizationId: policyOrg.id, userId: author.id, role: 'owner' });
  await PolicyCategory.create({ name: 'Housing', slug: 'housing' });
  const housingTag = await Tag.create({ name: 'housing policy' });
  await Topic.create({ name: 'Public housing', slug: 'public-housing', tagId: housingTag.id });
  const country = await Location.create({ id: 1, name: 'Greece', slug: 'greece', code: 'GR', type: 'country' });
  const region = await Location.create({ id: 2, name: 'Attica', slug: 'attica', type: 'prefecture', parent_id: country.id });
  const town = await Location.create({ id: 3, name: 'Test Municipality', slug: 'test-municipality', type: 'municipality', parent_id: region.id,
    lat: 37.98, lng: 23.73, boundary_geojson: { type: 'Polygon', coordinates: [[[23.70, 37.96], [23.76, 37.96], [23.76, 38.00], [23.70, 38.00], [23.70, 37.96]]] } });
  const mayor = await User.create({ username: 'e2e-mayor', email: 'mayor@example.test', password: 'TestPassword123!', role: 'viewer', emailVerified: true });
  await MunicipalDeclaration.create({
    userId: contributor.id, locationId: town.id, kind: 'resident', status: 'declared', slot: 'current', declaredAt: new Date(),
  });
  await LocationRole.create({ locationId: town.id, userId: mayor.id, roleKey: 'mayor' });
  const member = await User.create({ username: 'test-councillor', email: 'council@example.test', password: 'TestPassword123!', profileVisibility: 'public' });
  await LocationRole.create({ locationId: town.id, userId: member.id, roleKey: 'municipal_council' });
  await LocationRole.create({ locationId: town.id, userId: author.id, roleKey: 'municipal_council', isActive: false });
  await CandidateRegistration.create({ locationId: town.id, userId: member.id, positionType: 'mayor', status: 'approved', electionCycle: '2030' });
  await LocationSection.bulkCreate([
    { type: 'contacts', content: { phones: [{ label: 'Town Hall', value: '+302100000000' }], emails: [] } },
    { type: 'announcements', content: { items: [{ title: 'Town hall hours this week', body: 'Town hall opens at 9 am.', priority: 2 }] } },
  ].map(section => ({ ...section, locationId: town.id, isPublished: true })));
  // Link the district through the mapping table so it stays outside the geographic tree used by other tests.
  await Location.create({ name: 'Test International', slug: 'test-international', type: 'international' });
  const homeDistrict = await Location.create({ name: 'Α΄ Αθηνών', slug: 'gr-electoral-athens-a', type: 'electoral_district' });
  await MunicipalityDistrictMap.create({ municipalityId: town.id, electoralDistrictId: homeDistrict.id });
  for (const project of ['desktop', 'mobile']) {
    await User.create({
      username: `e2e-district-${project}`, email: `district-${project}@example.test`, password: 'TestPassword123!',
      role: 'viewer', emailVerified: true, homeLocationId: town.id,
    });
  }
  await LocationSection.create({ locationId: town.id, type: 'webcams', isPublished: true, content: { webcams: [
    { label: 'Harbour camera', url: 'https://camera.example/harbour', lat: 37.991, lng: 23.751 },
    { label: 'Town square camera', url: 'https://camera.example/square', isWorking: false },
  ] } });
  const ionian = await Location.create({ name: 'Ionian Islands', slug: 'ionian-islands', type: 'prefecture', parent_id: country.id });
  const northCorfu = await Location.create({ name: 'North Corfu', name_local: 'Βόρεια Κέρκυρα', slug: 'north-corfu', type: 'municipality', parent_id: ionian.id });
  await LocationSection.create({ locationId: northCorfu.id, type: 'webcams', isPublished: true, content: { webcams: [
    { label: 'Nisaki Corfu', url: 'https://camera.example/nisaki', lat: 39.72, lng: 19.90 },
    { label: 'Sidari Corfu', url: 'https://camera.example/sidari', lat: 39.79, lng: 19.71 },
    { label: 'Acharavi Corfu', url: 'https://camera.example/acharavi', lat: 39.81, lng: 19.83 },
  ] } });
  const [light] = await Suggestion.bulkCreate([
    { title: 'Broken light on Oak Street', body: 'The street light near the park is not working after sunset.', mapLat: 37.985, mapLng: 23.724, mapIssueType: 'broken_lighting', status: 'open' },
    { title: 'Rubbish beside the square', body: 'Waste has accumulated beside the neighbourhood square.', mapLat: 37.976, mapLng: 23.740, mapIssueType: 'trash', status: 'under_review' },
    { title: 'Pothole repaired on Pine Street', body: 'The road surface has been repaired and inspected.', mapLat: 37.982, mapLng: 23.746, mapIssueType: 'pothole', status: 'implemented', progress: { stage: 'completed' } },
  ].map(issue => ({ ...issue, authorId: author.id, locationId: town.id, type: 'problem', visibility: 'public' })));
  await Suggestion.create({
    title: 'New town garden', body: 'Plant a community garden near the library.',
    authorId: author.id, locationId: town.id, type: 'idea', visibility: 'public', status: 'open',
    mapLat: 37.981, mapLng: 23.728, category: 'Περιβάλλον & Ενέργεια',
  });
  await Solution.create({ authorId: author.id, suggestionId: light.id, body: 'Replace the faulty lamp' });
  await SuggestionVote.create({ userId: author.id, targetType: 'suggestion', targetId: light.id, value: 1 });
  await policyOrg.update({ locationId: town.id });
  const poll = await Poll.create({ id: 1, title: 'Improve our local park', creatorId: author.id, locationId: town.id,
    deadline: new Date(Date.now() + 86400000), voteRestriction: 'anyone', visibility: 'public', status: 'active' });
  await PollOption.bulkCreate([{ id: 1, pollId: poll.id, text: 'More trees', order: 0 }, { id: 2, pollId: poll.id, text: 'More benches', order: 1 }]);
  await LocationLink.create({ location_id: town.id, entity_type: 'poll', entity_id: poll.id });
  const ithaca = await Location.create({ name: 'Ithaca', name_local: 'Ιθάκη', slug: 'ithaca', type: 'municipality', parent_id: ionian.id });
  await CivicQuestion.bulkCreate([
    { title: 'Ithaca council example', status: 'closed', sourceType: 'municipal_council', locationId: ithaca.id },
    { title: 'Corfu council example', status: 'closed', sourceType: 'municipal_council', locationId: northCorfu.id },
    { title: 'Συμφωνείτε με τις αλλαγές στην αγορά ηλεκτρικής ενέργειας και την προστασία των καταναλωτών;', category: 'Ενέργεια / Καταναλωτές', sourceStatus: 'Ψηφίστηκε — στοιχεία επίσημης πηγής', simplified: 'Αλλαγές στις συμβάσεις ηλεκτρικής ενέργειας και στην προστασία των καταναλωτών.', deadline: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    { title: 'Συμφωνείτε με τις φορολογικές και κοινωνικές ρυθμίσεις για εισόδημα, αποταμίευση και επενδύσεις;', category: 'Οικονομία / Φορολογία', sourceStatus: 'Κατατέθηκε — στοιχεία επίσημης πηγής', simplified: 'Πρόταση αλλαγών στη φορολογία εισοδήματος, την αποταμίευση και τις επενδύσεις.' },
    { title: 'Συμφωνείτε με το προηγούμενο προσχέδιο προϋπολογισμού;', category: 'Οικονομία', status: 'closed', simplified: 'Προηγούμενο προσχέδιο προϋπολογισμού.' },
  ].map((topic) => ({ sourceType: 'parliament', visibility: 'public', creatorId: author.id, ...topic })));
  await User.create({
    slug: 'public-person', firstNameNative: 'Public', lastNameNative: 'Person', countryCode: 'GR',
    claimStatus: 'unclaimed', profileVisibility: 'public', photo: '/uploads/profiles/photo-viewer-test.webp',
    bio: 'A public profile with a portrait.',
  });
  const testApp = express();
  testApp.get('/test/verification-link', (req, res) => {
    const link = verificationLinks.get(req.query.email);
    if (!link) return res.sendStatus(404);
    verificationLinks.delete(req.query.email);
    res.set('Cache-Control', 'no-store').json({ link });
  });
  testApp.get(photoUrl, (_req, res) => res.type('image/webp').send(articlePhoto));
  testApp.use(app);
  const server = testApp.listen(Number(process.env.E2E_API_PORT || 3100), '127.0.0.1', () => console.log('Disposable E2E API ready'));
  const close = () => server.close(() => sequelize.close().finally(() => process.exit(0)));
  process.on('SIGTERM', close);
  process.on('SIGINT', close);
}
start().catch(error => { console.error(error); process.exit(1); });

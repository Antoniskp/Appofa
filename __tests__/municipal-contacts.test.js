const { splitMunicipalContacts, municipalMembers } = require('../lib/utils/municipalContacts');

test('separates council profiles from contacts, documents and unrelated external links', () => {
  const contacts = { type: 'contacts', content: { phones: ['123'] } };
  const pdf = { label: 'Απόφαση', url: 'https://ithaki.gr/decision.pdf' };
  const external = { label: 'Directory', url: 'https://example.org/persons/team' };
  const sections = [contacts, { type: 'official_links', content: { links: [
    { label: 'Ιωάννης Τρέλλης · Αντιδήμαρχος Ύδρευσης και Παιδείας', url: 'https://appofasi.gr/persons/trellis' },
    { label: 'Αθηνά Αρσένη', url: '/persons/arseni/' }, pdf, external,
  ] } }];
  const result = splitMunicipalContacts(sections);
  expect(result.contacts).toEqual([contacts]);
  expect(result.documents[0].content.links).toEqual([pdf, external]);
  const user = { slug: 'trellis', photo: 'portrait.jpg', firstNameNative: 'Ιωάννης', lastNameNative: 'Τρέλλης' };
  const members = municipalMembers([
    { key: 'deputy_mayor', assignment: { user } },
    { key: 'municipal_council', repeatable: true, assignments: [{ user }] },
  ], result.people);
  expect(members).toHaveLength(2);
  expect(members[0]).toMatchObject({ leadership: true, user, title: 'Αντιδήμαρχος Ύδρευσης και Παιδείας' });
  expect(members[1]).toMatchObject({ leadership: false, key: 'municipal_council', name: 'Αθηνά Αρσένη' });
});

test('keeps the council president in the council and skips inactive assignments', () => {
  const user = { slug: 'president' };
  expect(municipalMembers([
    { key: 'mayor', assignment: { user, isActive: false } },
    { key: 'council_president', assignment: { user } },
  ], [])).toEqual([expect.objectContaining({ leadership: false, key: 'council_president' })]);
});

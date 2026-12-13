jest.mock('@/lib/api', () => ({ locationAPI: {} }));
const { findPlaces } = require('../components/locations/LocationFinder');

test('search understands both Athens names and keeps other cities distinct', () => {
  const town = { id: 3, slug: 'greece-attica-athens', name_local: 'Αθήνα', name: 'Athens' };
  const places = [town, { id: 4, name_local: 'Δήμος Αθηναίων', slug: 'greece-attica-official-dimos-athinaion' },
    { id: 5, name_local: 'Α΄ Αθηνών', type: 'electoral_district' }, { id: 6, name: 'Athens', slug: 'another-athens' }];
  expect(findPlaces(places, 'ΑΘΗΝΑ')).toEqual([town]);
  expect(findPlaces(places, 'δημος αθηναιων')).toEqual([town]);
  expect(findPlaces(places, 'athens', places[3])).toEqual([places[3], town]);
  expect(findPlaces(places, '')).toHaveLength(2);
});

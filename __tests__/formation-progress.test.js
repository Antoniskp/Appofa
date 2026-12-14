const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const FormationCard = require('@/components/dream-team/FormationCard').default;
const FormationView = require('@/components/dream-team/FormationView').default;
const { positions } = require('@/config/governmentPositions.json');
const { getFormationProgress } = require('@/lib/utils/formationProgress');

const picks = positions.map(({ slug }, i) => ({
  positionSlug: slug,
  personName: `Person ${i}`,
}));

it.each([
  ['FormationCard', FormationCard],
  ['FormationView', FormationView],
])('%s shows the full editor roster at exactly 100%%', (_, Component) => {
  const formation = { name: 'Team', picks };
  const html = renderToStaticMarkup(React.createElement(Component, { formation }));
  expect(html).toContain(`${positions.length}/${positions.length} θέσεις`);
  expect(html).toContain('>100%<');
  expect(html).toContain('width:100%');
});

it('links portraits to profiles and distinguishes missing photos from empty positions', () => {
  const formation = {
    name: 'Team',
    picks: [
      { ...picks[0], profileSlug: 'public-member', photo: 'https://example.org/member.jpg' },
      { ...picks[1], profileUsername: 'member', avatar: '/uploads/member.jpg' },
      { ...picks[2], personName: 'Μαρία Πέτρου' },
    ],
  };
  const html = renderToStaticMarkup(React.createElement(FormationView, { formation }));
  expect(html).toContain('href="/persons/public-member"');
  expect(html).toContain('src="https://example.org/member.jpg"');
  expect(html).toContain('href="/users/member"');
  expect(html).toContain('src="/uploads/member.jpg"');
  expect(html).toContain('>ΜΠ<');
  expect(html).toContain('Κενή θέση');
});

it('counts only distinct configured positions with a candidate or name', () => {
  const progress = getFormationProgress([
    ...picks.slice(2),
    { slug: positions[0].slug, candidateUserId: 1 },
    { positionSlug: positions[1].slug },
    picks[2],
    { positionSlug: 'retired-position', personName: 'Former pick' },
  ]);
  expect(progress.filledCount).toBe(positions.length - 1);
  expect(progress.isComplete).toBe(false);
  expect(progress.percentage).toBeLessThan(100);
});

it('starts an empty formation at zero', () => {
  expect(getFormationProgress([])).toMatchObject({ filledCount: 0, percentage: 0, isComplete: false });
});

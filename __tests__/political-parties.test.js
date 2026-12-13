const { partySourceLinks } = require('@/lib/utils/politicalParties');

describe('partySourceLinks', () => {
  it.each(['antarsya.gr', 'democrats-pc.gr'])('shows %s once and keeps the official website', host => {
    const website = `https://${host}/`;
    expect(partySourceLinks({
      website,
      description: `Πηγές: https://${host}/about, https://www.${host}/program.`,
    })).toEqual([website]);
  });

  it('keeps the first valid link per site and preserves distinct sources in order', () => {
    expect(partySourceLinks({
      website: 'invalid',
      description: 'https://user@example.gr/ https://example.gr/a (https://example.gr/b) https://news.example.gr/c.',
    })).toEqual(['https://example.gr/a', 'https://news.example.gr/c']);
  });
});

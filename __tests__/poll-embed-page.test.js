jest.mock('next-intl/server', () => ({ getTranslations: async () => key => key }));
jest.mock('../components/embed/EntityEmbedView', () => () => null);
const page = require('../app/embed/[entityType]/[id]/page').default;
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

test.each([['daily', 'daily'], ['42-question', '42']])('loads the public embed for %s', async (id, key) => {
  const data = { id: 42, title: 'Question' };
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, data }) });
  const result = await page({ params: Promise.resolve({ entityType: 'polls', id }) });
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/polls/embed/' + key),
    expect.objectContaining({ cache: 'no-store' }));
  expect(result.props).toMatchObject({ entity: data, daily: id === 'daily' });
});

test('empty rotation provides a link to browse polls', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 });
  const result = await page({ params: Promise.resolve({ entityType: 'polls', id: 'daily' }) });
  expect(result.props.href).toBe('/polls');
});

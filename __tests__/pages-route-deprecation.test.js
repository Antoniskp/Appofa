jest.mock('next/navigation', () => ({
  permanentRedirect: jest.fn(),
}));

const { permanentRedirect } = require('next/navigation');
const PagesRoute = require('../app/(statics)/pages/page').default;

describe('/pages route deprecation', () => {
  beforeEach(() => {
    permanentRedirect.mockClear();
  });

  test('permanently redirects legacy /pages visits to /platform', () => {
    PagesRoute();
    expect(permanentRedirect).toHaveBeenCalledWith('/platform');
  });
});

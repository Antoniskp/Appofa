/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let mockPathname = '/news';
const mockSecurity = jest.fn().mockResolvedValue({ success: true });
const mockProduct = jest.fn().mockResolvedValue({ success: true });
const mockRevoke = jest.fn().mockResolvedValue({ success: true });
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
jest.mock('@/lib/api/geoAdmin', () => ({
  geoAdminAPI: {
    trackVisit: (...args) => mockSecurity(...args),
    trackProductVisit: (...args) => mockProduct(...args),
    revokeProductAnalytics: (...args) => mockRevoke(...args),
  },
}));
jest.mock('next-intl', () => ({ useTranslations: () => () => '' }));
const GeoTracker = require('../components/layout/GeoTracker').default;

test('only explicit, updated opt-in generates random product identity; withdrawal revokes it without stopping security telemetry', async () => {
  localStorage.clear();
  mockSecurity.mockClear(); mockProduct.mockClear(); mockRevoke.mockClear();
  mockPathname = '/news';
  const root = createRoot(document.createElement('div'));
  const consent = (value) => {
    localStorage.setItem('gdpr_consent', JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('gdpr-consent-updated', { detail: value }));
  };
  try {
    localStorage.setItem('gdpr_consent', JSON.stringify({ analytics: true })); // legacy GA-only
    await act(async () => { root.render(React.createElement(GeoTracker)); });
    expect(mockSecurity).toHaveBeenCalledTimes(1);
    expect(mockProduct).not.toHaveBeenCalled();
    expect(localStorage.getItem('appofasi_product_visitor_v2')).toBeNull();

    await act(async () => { consent({ version: 2, analytics: true }); });
    expect(mockProduct).toHaveBeenCalledTimes(1);
    const id = mockProduct.mock.calls[0][0];
    expect(id).toMatch(/^[a-f0-9-]{36}$/i);
    mockPathname = '/polls';
    await act(async () => { root.render(React.createElement(GeoTracker)); });
    expect(mockProduct.mock.calls[1][0]).toBe(id);
    expect(mockSecurity).toHaveBeenCalledTimes(2);

    await act(async () => { consent({ version: 2, analytics: false }); });
    expect(localStorage.getItem('appofasi_product_visitor_v2')).toBeNull();
    expect(mockRevoke).toHaveBeenCalledWith(id);
    mockPathname = '/suggestions';
    await act(async () => { root.render(React.createElement(GeoTracker)); });
    expect(mockSecurity).toHaveBeenCalledTimes(3);
    expect(mockProduct).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => { root.unmount(); });
    localStorage.clear();
  }
});

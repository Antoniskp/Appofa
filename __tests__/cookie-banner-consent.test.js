/** @jest-environment <rootDir>/jest-jsdom-env.js */

jest.mock('next-intl', () => ({
  useTranslations: () => () => '',
}));

const { getGdprConsent } = require('../components/layout/CookieBanner');

describe('CookieBanner consent parsing', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('returns null for malformed legacy consent payloads', () => {
    localStorage.setItem('gdpr_consent', JSON.stringify(true));
    expect(getGdprConsent()).toBeNull();
  });

  test('normalizes partial legacy payloads with analytics off unless explicitly granted', () => {
    localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true }));
    expect(getGdprConsent()).toEqual(
      expect.objectContaining({
        necessary: true,
        analytics: false,
        functional: false,
      })
    );
  });

  test('normalizes valid consent payloads while preserving explicit choices', () => {
    localStorage.setItem('gdpr_consent', JSON.stringify({ analytics: true }));
    expect(getGdprConsent()).toEqual(
      expect.objectContaining({
        necessary: true,
        analytics: true,
        functional: false,
      })
    );

    localStorage.setItem('gdpr_consent', JSON.stringify({ analytics: false, functional: true }));
    expect(getGdprConsent()).toEqual(
      expect.objectContaining({
        necessary: true,
        analytics: false,
        functional: true,
      })
    );
  });
});

test('legacy GA opt-in does not silently authorize newly added first-party analytics', () => {
  localStorage.setItem('gdpr_consent', JSON.stringify({ analytics: true }));
  expect(getGdprConsent()).toMatchObject({ analytics: true, productAnalytics: false });
  localStorage.setItem('gdpr_consent', JSON.stringify({ version: 2, analytics: true }));
  expect(getGdprConsent()).toMatchObject({ analytics: true, productAnalytics: true });
  localStorage.setItem('gdpr_consent', JSON.stringify({ version: 2, analytics: false }));
  expect(getGdprConsent()).toMatchObject({ analytics: false, productAnalytics: false });
});

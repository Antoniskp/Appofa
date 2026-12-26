const mockNext = jest.fn();
const mockRedirect = jest.fn();
const mockFetch = jest.fn();

jest.mock('next/server', () => ({
  NextResponse: {
    next: (...args) => mockNext(...args),
    redirect: (...args) => mockRedirect(...args),
  }
}));

const { proxy: middleware, resetAccessRulesCacheForTests } = require('../proxy');

const makeRequest = ({
  pathname = '/',
  countryHeader = null,
  cookies = {},
  forwardedFor = null,
  realIp = null,
} = {}) => {
  const headers = new Headers();
  if (countryHeader !== null) {
    headers.set('CF-IPCountry', countryHeader);
  }
  if (forwardedFor !== null) {
    headers.set('x-forwarded-for', forwardedFor);
  }
  if (realIp !== null) {
    headers.set('x-real-ip', realIp);
  }

  return {
    nextUrl: { pathname },
    headers,
    cookies: {
      get: (name) => (cookies[name] !== undefined ? { value: cookies[name] } : undefined),
    },
    url: 'https://appofasi.gr/',
  };
};

describe('country redirect middleware', () => {
  test.each([
    '/api/polls/attachments/abc/file',
    'https://appofasi.gr/api/polls/attachments/abc/file',
    '/%61pi/polls/attachments/abc/file?thumbnail=true',
    'https://appofasi.gr/API/POLLS/ATTACHMENTS/abc/file',
  ])('prevents public image optimizer caching of protected files: %s', async source => {
    const response = await middleware({
      nextUrl: { pathname: '/_next/image', searchParams: new URLSearchParams({ url: source }) },
      url: 'https://appofasi.gr/_next/image',
    });
    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  const originalApiUrl = process.env.API_URL;
  const originalPublicApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const createNextResponse = () => ({
    type: 'next',
    cookies: { set: jest.fn() },
  });

  beforeEach(() => {
    // next/jest loads the developer's .env; these assertions use a fixed test API.
    process.env.API_URL = 'http://localhost:3000';
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000';
    mockNext.mockReset();
    mockRedirect.mockReset();
    mockFetch.mockClear();
    global.fetch = mockFetch;
    mockFetch.mockImplementation((url) => {
      if (String(url).endsWith('/api/geo/access-rules')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              blockedCountries: [],
              unknownCountryAction: 'allow',
              unknownCountryRedirectPath: '/unknown-country',
              noIpAction: 'allow',
              noIpRedirectPath: '/unknown-country',
            },
          }),
        });
      }
      if (String(url).endsWith('/api/geo/detect')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              countryCode: null,
              countryName: null,
            },
          }),
        });
      }
      return Promise.resolve({ ok: true });
    });
    mockNext.mockImplementation(() => createNextResponse());
    mockRedirect.mockImplementation((url) => ({
      type: 'redirect',
      url: url.toString(),
      cookies: { set: jest.fn() },
    }));
    resetAccessRulesCacheForTests();
  });

  afterEach(() => {
    if (originalApiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = originalApiUrl;
    if (originalPublicApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = originalPublicApiUrl;
  });

  test.each([403, 429])('enforces a network rule on frontend page requests (%i)', async (status) => {
    mockFetch.mockImplementationOnce(async (url, options) => {
      expect(url).toBe('http://localhost:3000/api/internal/ip-access/check');
      expect(options.redirect).toBe('error');
      expect(JSON.parse(options.body)).toEqual({ ip: '222.141.5.73' });
      const { verifyInternalIpAccess } = require('../src/utils/internalIpAccessToken');
      expect(verifyInternalIpAccess('222.141.5.73', options.headers['X-Appofa-IP-Access-Token'])).toBe(true);
      expect(options.headers.Cookie).toBeUndefined();
      return { status, headers: new Headers({ 'Retry-After': '45' }) };
    });
    const response = await middleware(makeRequest({ pathname: '/locations/ithaca', realIp: '222.141.5.73' }));
    expect(response.status).toBe(status);
    if (status === 429) expect(response.headers.get('Retry-After')).toBe('45');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('private frontend check fails open on unavailable backend and does not recurse into API', async () => {
    mockFetch.mockImplementationOnce(async () => { throw new Error('Backend restarting'); });
    const response = await middleware(makeRequest({ pathname: '/login', realIp: '222.141.5.73' }));
    expect(response.type).toBe('next');
    mockFetch.mockClear();
    expect((await middleware(makeRequest({ pathname: '/api/articles', realIp: '222.141.5.73' }))).type).toBe('next');
    expect(mockFetch).not.toHaveBeenCalled();
  });


  test('skips configured paths', async () => {
    const response = await middleware(makeRequest({ pathname: '/api/geo/detect', countryHeader: 'GR' }));
    expect(response.type).toBe('next');
    expect(mockNext).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          headers: expect.any(Headers),
        }),
      })
    );
    expect(mockNext.mock.calls[0][0].request.headers.get('x-detected-country')).toBe('GR');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(response.cookies.set).toHaveBeenCalledWith('appofa_detected_country', 'GR', {
      path: '/',
      maxAge: 86400,
      sameSite: 'Lax',
    });
  });

  test('skips redirect checks for admin paths', async () => {
    const response = await middleware(makeRequest({
      pathname: '/admin/geo',
      countryHeader: 'GR',
      cookies: { token: 'sample-token' },
    }));

    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test.each(['/login', '/forgot-password', '/reset-password', '/country/GR'])('skips redirect checks for %s', async (pathname) => {
    const response = await middleware(makeRequest({ pathname, countryHeader: 'GR' }));

    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test('skips when visited cookie exists', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'GR',
      cookies: { appofa_country_visited: '1' }
    }));
    expect(response.type).toBe('next');
    expect(mockNext).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          headers: expect.any(Headers),
        }),
      })
    );
    expect(mockNext.mock.calls[0][0].request.headers.get('x-detected-country')).toBe('GR');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/geo/access-rules'
    );
    expect(response.cookies.set).toHaveBeenCalledWith('appofa_detected_country', 'GR', {
      path: '/',
      maxAge: 86400,
      sameSite: 'Lax',
    });
  });

  test('does not auto-redirect from Cloudflare country header', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'gr',
      forwardedFor: '::ffff:185.230.31.201, 10.0.0.1',
      cookies: { NEXT_LOCALE: 'el' }
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/geo/access-rules'
    );
    expect(response.cookies.set).toHaveBeenCalledWith('appofa_detected_country', 'GR', {
      path: '/',
      maxAge: 86400,
      sameSite: 'Lax',
    });
  });

  test('falls back to detected country cookie for x-detected-country header but does not redirect to non-GR country', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'XX',
      cookies: { appofa_detected_country: 'cy' }
    }));
    // CY from cookie is informational only — should NOT cause a redirect
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/geo/access-rules'
    );
  });

  test('does not redirect when appofa_user_country cookie is set (explicit user choice)', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'GR',
      cookies: { appofa_user_country: 'GR' },
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    // x-detected-country should reflect the resolved country
    expect(mockNext.mock.calls[0][0].request.headers.get('x-detected-country')).toBe('GR');
  });

  test('appofa_user_country takes priority and prevents redirect even when CF header differs', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'GB',
      cookies: { appofa_user_country: 'GR' },
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    // userCountry (GR) wins over headerCountry (GB)
    expect(mockNext.mock.calls[0][0].request.headers.get('x-detected-country')).toBe('GR');
  });

  test('does not redirect to non-GR country page when CF-IPCountry says GB (never force to UK)', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'GB',
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  test('does not redirect to non-GR country page when CF-IPCountry says US', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'US',
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  test('does not redirect when appofa_detected_country cookie is a non-GR country', async () => {
    const response = await middleware(makeRequest({
      pathname: '/',
      countryHeader: 'XX',
      cookies: { appofa_detected_country: 'cy' },
    }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  test('does not redirect to non-GR country pages from backend fallback geo detection', async () => {
    mockFetch.mockImplementation((url, options) => {
      if (String(url).endsWith('/api/geo/detect')) {
        expect(options.headers.get('x-forwarded-for')).toBe('8.8.8.8');
        expect(options.headers.get('x-real-ip')).toBe('8.8.8.8');
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              countryCode: 'de',
              countryName: 'Germany',
            },
          }),
        });
      }

      if (String(url).endsWith('/api/geo/access-rules')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              blockedCountries: [],
              unknownCountryAction: 'allow',
              unknownCountryRedirectPath: '/unknown-country',
              noIpAction: 'allow',
              noIpRedirectPath: '/unknown-country',
            },
          }),
        });
      }

      return Promise.resolve({ ok: true });
    });

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: '8.8.8.8' }));

    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(response.cookies.set).not.toHaveBeenCalledWith('appofa_detected_country', 'DE', {
      path: '/',
      maxAge: 86400,
      sameSite: 'Lax',
    });
  });

  test('does not auto-redirect when backend fallback detects GR', async () => {
    mockFetch.mockImplementation((url, options) => {
      if (String(url).endsWith('/api/geo/detect')) {
        expect(options.headers.get('x-forwarded-for')).toBe('8.8.8.8');
        expect(options.headers.get('x-real-ip')).toBe('8.8.8.8');
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              countryCode: 'gr',
              countryName: 'Greece',
            },
          }),
        });
      }

      if (String(url).endsWith('/api/geo/access-rules')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              blockedCountries: [],
              unknownCountryAction: 'allow',
              unknownCountryRedirectPath: '/unknown-country',
              noIpAction: 'allow',
              noIpRedirectPath: '/unknown-country',
            },
          }),
        });
      }

      return Promise.resolve({ ok: true });
    });

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: '8.8.8.8' }));

    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(response.cookies.set).toHaveBeenCalledWith('appofa_detected_country', 'GR', {
      path: '/',
      maxAge: 86400,
      sameSite: 'Lax',
    });
  });

  test('forwards cookie-based country via x-detected-country when header is unavailable', async () => {
    const response = await middleware(makeRequest({
      pathname: '/api/geo/detect',
      countryHeader: null,
      cookies: { appofa_detected_country: 'cy' },
    }));

    expect(response.type).toBe('next');
    expect(mockNext).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          headers: expect.any(Headers),
        }),
      })
    );
    expect(mockNext.mock.calls[0][0].request.headers.get('x-detected-country')).toBe('CY');
    expect(response.cookies.set).not.toHaveBeenCalledWith(
      'appofa_detected_country',
      expect.anything(),
      expect.anything()
    );
  });

  test('falls through safely when geo detection fallback returns no country', async () => {
    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: '8.8.8.8' }));
    expect(response.type).toBe('next');
    expect(mockNext).toHaveBeenCalledWith();
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3000/api/geo/detect', expect.any(Object));
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3000/api/geo/access-rules');
  });

  test('redirects blocked countries to /blocked', async () => {
    mockFetch.mockImplementationOnce(async url => { expect(url).toContain('/api/internal/ip-access/check'); return { status: 204 }; });
    mockFetch.mockImplementationOnce(async (url, options) => {
      expect(url).toContain('/geo/detect');
      expect(options.headers.get('x-forwarded-for')).toBe('203.0.113.8');
      return { ok: true, json: async () => ({ data: { countryCode: 'GR' } }) };
    });
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          blockedCountries: ['GR'],
          unknownCountryAction: 'allow',
          unknownCountryRedirectPath: '/unknown-country',
          noIpAction: 'allow',
          noIpRedirectPath: '/unknown-country',
        },
      }),
    }));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: 'US',
      forwardedFor: '192.0.2.1, 203.0.113.8',
      cookies: { appofa_user_country: 'US', appofa_detected_country: 'US' } }));
    expect(response.type).toBe('redirect');
    expect(response.url).toBe('https://appofasi.gr/blocked');
  });

  test('redirects blocked countries to custom redirect path when configured', async () => {
    mockFetch.mockImplementationOnce(async url => { expect(url).toContain('/api/internal/ip-access/check'); return { status: 204 }; });
    mockFetch.mockImplementationOnce(async (url, options) => {
      expect(url).toContain('/geo/detect');
      expect(options.headers.get('x-forwarded-for')).toBe('203.0.113.8');
      return { ok: true, json: async () => ({ data: { countryCode: 'RU' } }) };
    });
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          blockedCountries: [{ countryCode: 'RU', redirectPath: '/donate/russia' }],
          unknownCountryAction: 'allow',
          unknownCountryRedirectPath: '/unknown-country',
          noIpAction: 'allow',
          noIpRedirectPath: '/unknown-country',
        },
      }),
    }));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: 'US',
      forwardedFor: '192.0.2.1, 203.0.113.8',
      cookies: { appofa_user_country: 'US', appofa_detected_country: 'US' } }));
    expect(response.type).toBe('redirect');
    expect(response.url).toBe('https://appofasi.gr/donate/russia');
  });

  test('redirects unknown country to /blocked when noIpAction is block', async () => {
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          blockedCountries: [],
          unknownCountryAction: 'allow',
          unknownCountryRedirectPath: '/unknown-country',
          noIpAction: 'block',
          noIpRedirectPath: '/unknown-country',
        },
      }),
    }));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: null }));
    expect(response.type).toBe('redirect');
    expect(response.url).toBe('https://appofasi.gr/blocked');
  });

  test('redirects unknown country when noIpAction is redirect', async () => {
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          blockedCountries: [],
          unknownCountryAction: 'allow',
          unknownCountryRedirectPath: '/unknown-country',
          noIpAction: 'redirect',
          noIpRedirectPath: '/unknown-country',
        },
      }),
    }));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: null }));
    expect(response.type).toBe('redirect');
    expect(response.url).toBe('https://appofasi.gr/unknown-country');
  });

  test('falls through when unknown country and noIpAction is allow', async () => {
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          blockedCountries: [],
          unknownCountryAction: 'allow',
          unknownCountryRedirectPath: '/unknown-country',
          noIpAction: 'allow',
          noIpRedirectPath: '/unknown-country',
        },
      }),
    }));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: null }));
    expect(response.type).toBe('next');
  });

  test('falls back to allow-all defaults when access-rules fetch fails', async () => {
    mockFetch.mockImplementationOnce(() => Promise.reject(new Error('network error')));

    const response = await middleware(makeRequest({ pathname: '/', countryHeader: null, realIp: null }));
    expect(response.type).toBe('next');
    expect(mockRedirect).not.toHaveBeenCalledWith(expect.objectContaining({
      pathname: '/blocked',
    }));
  });
});

import { NextResponse } from 'next/server';
import { signInternalIpAccess } from './src/utils/internalIpAccessToken';
import { lookupCountryCodeByIp } from './lib/geo/proxyCountryDetection';

const SKIP_REDIRECT_PREFIXES = ['/_next/', '/api/', '/favicon', '/country', '/login', '/register', '/forgot-password', '/reset-password', '/static', '/blocked', '/unknown-country', '/admin'];
const ASSET_EXTENSION_REGEX = /\.(ico|png|jpg|svg|js|css|woff2?)$/i;
const RULES_CACHE_TTL = 60 * 1000;

const DEFAULT_ACCESS_RULES = {
  blockedCountries: [],
  blockedCountriesRedirects: new Map(),
  unknownCountryAction: 'allow',
  unknownCountryRedirectPath: '/unknown-country',
  noIpAction: 'allow',
  noIpRedirectPath: '/unknown-country',
};

let _rulesCache = null;
let _rulesCacheExpiry = 0;

const isSkippableForRedirect = (pathname) => (
  SKIP_REDIRECT_PREFIXES.some((prefix) => pathname.startsWith(prefix)) || ASSET_EXTENSION_REGEX.test(pathname)
);

const normalizeCountryCode = (value) => {
  if (!value) return null;
  const code = String(value).toUpperCase().trim();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') return null;
  return code;
};

const normalizeAction = (value) => (value === 'block' || value === 'redirect' || value === 'allow' ? value : 'allow');

const normalizeRedirectPath = (value, fallback = '/unknown-country') => {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim();
  if (!/^\/(?![\\/])/.test(normalized)) return fallback;
  return normalized || fallback;
};

const normalizeBlockedCountryRedirectPath = (value) => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  if (!/^\/(?![\\/])/.test(normalized)) return null;
  return normalized || null;
};

const getClientIp = (request) => {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',').at(-1).trim();
  return request.headers.get('x-real-ip') || null;
};

const normalizeAccessRules = (payload) => {
  const blockedEntries = Array.isArray(payload?.blockedCountries)
    ? payload.blockedCountries
      .map((entry) => {
        if (typeof entry === 'string') {
          const countryCode = normalizeCountryCode(entry);
          if (!countryCode) return null;
          return { countryCode, redirectPath: null };
        }
        const countryCode = normalizeCountryCode(entry?.countryCode);
        if (!countryCode) return null;
        return {
          countryCode,
          redirectPath: normalizeBlockedCountryRedirectPath(entry?.redirectPath),
        };
      })
      .filter(Boolean)
    : [];

  const blockedCountries = blockedEntries.map((entry) => entry.countryCode);
  const blockedCountriesRedirects = new Map(
    blockedEntries
      .filter((entry) => entry.redirectPath)
      .map((entry) => [entry.countryCode, entry.redirectPath])
  );

  return {
    blockedCountries,
    blockedCountriesRedirects,
    unknownCountryAction: normalizeAction(payload?.unknownCountryAction),
    unknownCountryRedirectPath: normalizeRedirectPath(payload?.unknownCountryRedirectPath),
    noIpAction: normalizeAction(payload?.noIpAction),
    noIpRedirectPath: normalizeRedirectPath(payload?.noIpRedirectPath),
  };
};

const getAccessRules = async (apiBase) => {
  if (_rulesCache && Date.now() < _rulesCacheExpiry) {
    return _rulesCache;
  }
  try {
    const response = await fetch(`${apiBase}/api/geo/access-rules`);
    if (!response.ok) throw new Error('Failed to fetch access rules');
    const body = await response.json();
    _rulesCache = normalizeAccessRules(body?.data || {});
  } catch {
    _rulesCache = { ...DEFAULT_ACCESS_RULES, blockedCountries: [], blockedCountriesRedirects: new Map() };
  }
  _rulesCacheExpiry = Date.now() + RULES_CACHE_TTL;
  return _rulesCache;
};

export const resetAccessRulesCacheForTests = () => {
  _rulesCache = null;
  _rulesCacheExpiry = 0;
};

// Access enforcement is shared with the Express API, including its subnet
// budget. The production reverse proxy overwrites forwarded addresses and the
// application ports are private (VPS_SETUP.md). Do not send cookies or other
// credentials; require a direct local endpoint and do not follow redirects.
const checkFrontendIpAccess = async (apiBase, ipAddress) => {
  if (!ipAddress) return null;
  try {
    const base = new URL(apiBase);
    if (!['http:', 'https:'].includes(base.protocol) ||
        !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.username || base.password) return null;
    const token = signInternalIpAccess(ipAddress);
    if (!token) return null;
    const response = await fetch(new URL('/api/internal/ip-access/check', base).toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Appofa-IP-Access-Token': token },
      body: JSON.stringify({ ip: ipAddress }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    });
    if (response.status === 403 || response.status === 429) {
      const headers = { 'Cache-Control': 'no-store' };
      const retryAfter = response.headers?.get('Retry-After');
      if (response.status === 429 && /^\d+$/.test(retryAfter || '')) headers['Retry-After'] = retryAfter;
      return new Response(response.status === 403 ? 'Access denied.' : 'Temporary network request limit reached. Please try again later.', {
        status: response.status, headers,
      });
    }
  } catch {
    // When the API is briefly unavailable during deployment, retain existing
    // frontend behavior instead of causing a new site-wide outage.
  }
  return null;
};

export async function proxy(request) {
  const { pathname } = request.nextUrl;
  // The optimizer maintains a public cache. Poll attachment access must be
  // checked on every request, even after a formerly public poll is restricted.
  if (pathname === '/_next/image') {
    const source = request.nextUrl.searchParams.get('url');
    try {
      const sourcePath = decodeURIComponent(new URL(source, request.url).pathname).toLowerCase();
      if (sourcePath.startsWith('/api/polls/attachments/')) {
        return new Response('Poll attachments must be requested directly.', { status: 400, headers: { 'Cache-Control': 'no-store' } });
      }
    } catch { /* The image optimizer validates other malformed URLs. */ }
    return NextResponse.next();
  }
  const headerCountry = normalizeCountryCode(request.headers.get('CF-IPCountry'));
  const cookieCountry = normalizeCountryCode(request.cookies.get('appofa_detected_country')?.value);
  // Highest-priority: explicit country saved by the user (1-year cookie set when the user
  // clicks "Continue" on the country onboarding page or "Switch" in the mismatch banner)
  const userCountry = normalizeCountryCode(request.cookies.get('appofa_user_country')?.value);
  const shouldSkipRedirect = isSkippableForRedirect(pathname);
  const apiBase = process.env.API_URL || 'http://localhost:3000';
  const ipAddress = getClientIp(request);
  // API requests are already enforced at Express. Check actual frontend pages
  // (including login/admin) once before rendering/SSR and avoid double-charging
  // a forwarded API request.
  if (!pathname.startsWith('/api/') && !pathname.startsWith('/_next/') && !ASSET_EXTENSION_REGEX.test(pathname)) {
    const ipAccess = await checkFrontendIpAccess(apiBase, ipAddress);
    if (ipAccess) return ipAccess;
  }
  // Preferences are for display only. Always decide access from the IP
  // supplied by the reverse proxy, even if a country cookie is present.
  const fallbackCountry = !shouldSkipRedirect && ipAddress
    ? await lookupCountryCodeByIp({ apiBase, ipAddress }) : null;
  const countryCode = userCountry || headerCountry || cookieCountry || (fallbackCountry === 'GR' ? 'GR' : null);

  const withDetectedCountryCookie = (response) => {
    const detectedCountry = headerCountry || (fallbackCountry === 'GR' ? fallbackCountry : null);
    if (detectedCountry) {
      response.cookies.set('appofa_detected_country', detectedCountry, { path: '/', maxAge: 86400, sameSite: 'Lax' });
    }
    return response;
  };

  const nextResponse = () => {
    if (countryCode) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-detected-country', countryCode);
      return withDetectedCountryCookie(NextResponse.next({ request: { headers: requestHeaders } }));
    }
    return withDetectedCountryCookie(NextResponse.next());
  };

  if (shouldSkipRedirect) {
    return nextResponse();
  }

  const rules = await getAccessRules(apiBase);
  const blockedCountries = new Set(rules.blockedCountries || []);

  if (fallbackCountry && blockedCountries.has(fallbackCountry)) {
    const redirectPath = rules.blockedCountriesRedirects?.get(fallbackCountry) || '/blocked';
    return withDetectedCountryCookie(NextResponse.redirect(new URL(redirectPath, request.url)));
  }

  if (!fallbackCountry) {
    const action = ipAddress ? rules.unknownCountryAction : rules.noIpAction;
    const redirectPath = ipAddress ? rules.unknownCountryRedirectPath : rules.noIpRedirectPath;
    if (action === 'block') {
      return withDetectedCountryCookie(NextResponse.redirect(new URL('/blocked', request.url)));
    }
    if (action === 'redirect') {
      return withDetectedCountryCookie(NextResponse.redirect(new URL(normalizeRedirectPath(redirectPath), request.url)));
    }
  }

  return nextResponse();
}

export const config = {
  matcher: ['/_next/image', '/((?!_next/static|_next/image|favicon.ico).*)'],
};

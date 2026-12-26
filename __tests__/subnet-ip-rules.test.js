jest.mock('../src/models', () => ({
  IpAccessRule: { findAll: jest.fn(), create: jest.fn(), destroy: jest.fn() },
  User: { findByPk: jest.fn() },
}));

const { IpAccessRule } = require('../src/models');
const { parseIpRule, normalizeIpRule } = require('../src/utils/ipRule');
const { signInternalIpAccess, verifyInternalIpAccess } = require('../src/utils/internalIpAccessToken');
const service = require('../src/services/ipAccessService');
const { ipBlockMiddleware, internalIpAccessCheck } = require('../src/middleware/rateLimiter');

const originalEnv = process.env.NODE_ENV;
const NOW = 1798300000000;
const expiry = new Date(NOW + 3600000);
const buildRes = () => {
  const res = {};
  for (const method of ['status', 'json', 'set', 'end']) res[method] = jest.fn().mockReturnValue(res);
  return res;
};
const createRequest = (ip) => ({ ip, path: '/api/articles', method: 'GET', headers: {} });
const internalRequest = (ip) => ({
  socket: { remoteAddress: '::ffff:127.0.0.1' },
  headers: { 'x-appofa-ip-access-token': signInternalIpAccess(ip) },
  body: { ip },
});
const call = async (handler, req) => {
  const res = buildRes(), next = jest.fn();
  await handler(req, res, next);
  return { res, next };
};

describe('bounded subnet IP rules', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    process.env.NODE_ENV = 'production';
    service.invalidateCache();
    IpAccessRule.findAll.mockResolvedValue([]);
    IpAccessRule.create.mockImplementation(async (values) => values);
  });
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    jest.restoreAllMocks();
    service.invalidateCache();
  });

  test('normalizes the network and matches every IPv4 address, but not neighboring networks', () => {
    const rule = parseIpRule('222.141.5.73/24');
    expect(rule.canonical).toBe('222.141.5.0/24');
    expect(rule.matches('222.141.5.0')).toBe(true);
    expect(rule.matches('::ffff:222.141.5.255')).toBe(true);
    expect(rule.matches('222.141.4.255')).toBe(false);
    expect(rule.matches('222.141.6.1')).toBe(false);
    expect(rule.matches('2001:db8::1')).toBe(false);
    expect(normalizeIpRule('203.0.113.11/30')).toBe('203.0.113.8/30');
    expect(normalizeIpRule('::1')).toBe('::1');
  });
  test.each(['0.0.0.0/0', '222.141.5.0/23', '222.141.5.0/33', '222.141.999.0/24', '::1/128', '1.2.3.4/24/24'])('rejects invalid or overbroad CIDRs: %s', rule => {
    expect(normalizeIpRule(rule)).toBeNull();
  });
  test('defaults new range throttles to seven days and persists canonical range', async () => {
    await service.addRule('222.141.5.73/24', 'blacklist', 'crawler', 7, { rateLimitPerMinute: 20 });
    expect(IpAccessRule.create).toHaveBeenCalledWith({
      ip: '222.141.5.0/24', type: 'blacklist', reason: 'crawler', createdByUserId: 7,
      expiresAt: new Date(NOW + 168 * 3600000), rateLimitPerMinute: 20,
    });
    await service.removeRule('222.141.5.99/24');
    expect(IpAccessRule.destroy).toHaveBeenCalledWith({ where: { ip: '222.141.5.0/24' } });
  });
  test('keeps individual scanner blocks permanent and rejects unsafe options', async () => {
    await service.addRule('203.0.113.22', 'blacklist', 'scanner');
    expect(IpAccessRule.create).toHaveBeenCalledWith(expect.objectContaining({ expiresAt: null, rateLimitPerMinute: null }));
    await expect(service.addRule('222.141.5.0/24', 'whitelist', 'unsafe')).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.addRule('222.141.5.0/24', 'blacklist', 'unsafe', 1, { durationHours: 721 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.addRule('222.141.5.0/24', 'blacklist', 'unsafe', 1, { rateLimitPerMinute: 1 })).rejects.toMatchObject({ statusCode: 400 });
  });
  test('expiry is evaluated at match time without waiting for cache refresh', async () => {
    IpAccessRule.findAll.mockResolvedValue([{ ip: '198.51.100.0/24', type: 'blacklist', expiresAt: new Date(NOW + 1000) }]);
    const rules = await service.getIpRulesCache();
    expect(rules.blacklist.has('198.51.100.20')).toBe(true);
    Date.now.mockReturnValue(NOW + 1500);
    expect((await service.getIpRulesCache()).blacklist.has('198.51.100.20')).toBe(false);
    expect(IpAccessRule.findAll).toHaveBeenCalledTimes(1);
  });
  test('honors an exact whitelist, blocks whole configured subnet, ignores spoofed raw headers', async () => {
    IpAccessRule.findAll.mockResolvedValue([
      { ip: '222.141.5.0/24', type: 'blacklist', expiresAt: expiry },
      { ip: '222.141.5.13', type: 'whitelist' },
    ]);
    expect((await call(ipBlockMiddleware, createRequest('222.141.5.13'))).next).toHaveBeenCalledWith();
    const blocked = await call(ipBlockMiddleware, { ...createRequest('222.141.5.14'), headers: { 'x-forwarded-for': '192.0.2.1', 'user-agent': 'Googlebot' } });
    expect(blocked.res.status).toHaveBeenCalledWith(403);
    expect(blocked.next).not.toHaveBeenCalled();
    const allowed = await call(ipBlockMiddleware, { ...createRequest('203.0.113.5'), headers: { 'cf-connecting-ip': '222.141.5.14' } });
    expect(allowed.next).toHaveBeenCalledWith();
  });
  test('shares one throttle budget across rotating addresses and frontend/API traffic', async () => {
    IpAccessRule.findAll.mockResolvedValue([{ ip: '198.18.11.0/24', type: 'blacklist', expiresAt: expiry, rateLimitPerMinute: 10 }]);
    for (let i = 1; i <= 5; i++) {
      expect((await call(ipBlockMiddleware, createRequest('198.18.11.' + i))).next).toHaveBeenCalledWith();
      expect((await call(internalIpAccessCheck, internalRequest('198.18.11.' + (10 + i)))).res.status).toHaveBeenCalledWith(204);
    }
    const blocked = await call(internalIpAccessCheck, internalRequest('198.18.11.99'));
    expect(blocked.res.status).toHaveBeenCalledWith(429);
    expect(blocked.res.set).toHaveBeenCalledWith('Retry-After', '60');
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NETWORK_RATE_LIMITED' }));
    expect((await call(ipBlockMiddleware, createRequest('198.18.12.3'))).next).toHaveBeenCalledWith();
    Date.now.mockReturnValue(NOW + 60001);
    expect((await call(ipBlockMiddleware, createRequest('198.18.11.100'))).next).toHaveBeenCalledWith();
  });
  test('rejects unsigned, stale, altered, forwarded, and non-loopback private checks', async () => {
    const good = internalRequest('203.0.113.1');
    const invalid = [
      { ...good, headers: {} },
      { ...good, body: { ip: '203.0.113.2' } },
      { ...good, headers: { 'x-appofa-ip-access-token': signInternalIpAccess('203.0.113.1', NOW - 31000) } },
      { ...good, headers: { ...good.headers, 'x-forwarded-for': '203.0.113.1' } },
      { ...good, socket: { remoteAddress: '203.0.113.3' } },
    ];
    for (const req of invalid) expect((await call(internalIpAccessCheck, req)).res.status).toHaveBeenCalledWith(404);
    expect(IpAccessRule.findAll).not.toHaveBeenCalled();
    expect(verifyInternalIpAccess('203.0.113.1', good.headers['x-appofa-ip-access-token'])).toBe(true);
    expect((await call(internalIpAccessCheck, good)).res.status).toHaveBeenCalledWith(204);
  });

  test('signed geo fallback does not charge a second request but public fallback still counts', async () => {
    IpAccessRule.findAll.mockResolvedValue([{ ip: '198.18.12.0/24', type: 'blacklist', expiresAt: expiry, rateLimitPerMinute: 10 }]);
    for (let i = 1; i <= 10; i++) {
      const ip = '198.18.12.' + i;
      expect((await call(internalIpAccessCheck, internalRequest(ip))).res.status).toHaveBeenCalledWith(204);
      const lookup = {
        ...createRequest(ip), path: '/api/geo/detect', socket: { remoteAddress: '127.0.0.1' },
        headers: { 'x-appofa-ip-access-token': signInternalIpAccess(ip, NOW, 'geo-detect') },
      };
      expect((await call(ipBlockMiddleware, lookup)).next).toHaveBeenCalledWith();
    }
    const publicLookup = {...createRequest('198.18.12.123'), path: '/api/geo/detect', socket: { remoteAddress: '127.0.0.1' } };
    expect((await call(ipBlockMiddleware, publicLookup)).res.status).toHaveBeenCalledWith(429);
  });
  test('ignores malformed persisted range and throttle rules', async () => {
    IpAccessRule.findAll.mockResolvedValue([
      { ip: '222.141.5.0/24', type: 'blacklist', expiresAt: null },
      { ip: '198.51.100.0/24', type: 'blacklist', expiresAt: expiry, rateLimitPerMinute: -99 },
      { ip: '192.0.2.0/24', type: 'whitelist', expiresAt: expiry },
    ]);
    const rules = await service.getIpRulesCache();
    expect(rules.blacklist.has('222.141.5.2')).toBe(false);
    expect(rules.throttle.has('198.51.100.2')).toBe(false);
    expect(rules.whitelist.has('192.0.2.2')).toBe(false);
  });

});

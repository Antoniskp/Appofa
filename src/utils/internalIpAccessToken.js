const { createHmac, timingSafeEqual } = require('node:crypto');

const secret = () => process.env.IP_ACCESS_INTERNAL_SECRET || process.env.JWT_SECRET;
const signature = (key, timestamp, ip, purpose) => createHmac('sha256', key)
  .update('appofa:internal-ip-access:v1\n' + purpose + '\n' + timestamp + '\n' + ip)
  .digest('hex');

function signInternalIpAccess(ip, now = Date.now(), purpose = 'check') {
  const key = secret();
  if (!key || typeof ip !== 'string') return null;
  return String(now) + '.' + signature(key, now, ip, purpose);
}

function verifyInternalIpAccess(ip, token, now = Date.now(), purpose = 'check') {
  const key = secret();
  if (!key || typeof ip !== 'string' || typeof token !== 'string') return false;
  const match = token.match(/^(\d{10,15})\.([a-f0-9]{64})$/);
  if (!match || Math.abs(now - Number(match[1])) > 30000) return false;
  return timingSafeEqual(Buffer.from(match[2], 'hex'), Buffer.from(signature(key, match[1], ip, purpose), 'hex'));
}

module.exports = { signInternalIpAccess, verifyInternalIpAccess };

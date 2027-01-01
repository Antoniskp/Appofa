'use strict';

const { createHmac } = require('node:crypto');
const { isIP, SocketAddress } = require('node:net');

// Use Express's trusted-proxy resolution. Never use a forwarding header directly.
function guestPollKey(pollId, ip) {
  const family = isIP(ip);
  if (!family) throw new Error('Missing client address');
  const address = family === 6
    ? new SocketAddress({ address: ip, family: 'ipv6' }).address.replace(/^::ffff:/, '')
    : ip;
  const secret = process.env.GUEST_POLL_SECRET || process.env.JWT_SECRET;
  if (!secret) throw new Error('Guest poll secret is not configured');
  return createHmac('sha256', secret).update(`appofa:guest:v1:${Number(pollId)}:${address}`).digest('hex');
}

module.exports = { guestPollKey };

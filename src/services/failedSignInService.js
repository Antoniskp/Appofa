const { createHmac } = require('node:crypto');
const { Op, col, fn, where } = require('sequelize');
const FailedSignIn = require('../models/FailedSignIn');
const { normalizeIp } = require('../utils/normalizeIp');
const { normalizeEmail } = require('../utils/validators');

const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_MINUTES = 15;
const BURST_THRESHOLD = 5;
const PAGE_SIZE = 50;

function describeEmail(input) {
  if (typeof input !== 'string' || input.length > 254) return {};
  const { value: email } = normalizeEmail(input);
  if (!email) return {};

  const [local, domain] = email.split('@');
  const initial = (value) => value.match(/^[a-z0-9]/)?.[0] ?? '';
  const secret = process.env.JWT_SECRET;
  return {
    maskedEmail: `${initial(local)}***@${initial(domain)}***`,
    emailFingerprint: secret
      ? createHmac('sha256', secret).update('failed-sign-in:').update(email).digest('hex')
      : null,
  };
}

async function recordFailedSignIn({ email, ip, method, outcome }) {
  await FailedSignIn.create({ ...describeEmail(email), ip: normalizeIp(ip), method, outcome });
}

function retentionCutoff(now) {
  return new Date(now - RETENTION_DAYS * DAY_MS);
}

async function listFailedSignIns(before) {
  const now = Date.now();
  const recent = { createdAt: { [Op.gte]: new Date(now - WINDOW_MINUTES * 60 * 1000) } };
  const attemptCount = fn('COUNT', col('id'));
  const distinctEmails = fn('COUNT', fn('DISTINCT', col('emailFingerprint')));
  const [rows, byEmail, byIp] = await Promise.all([
    FailedSignIn.findAll({
      attributes: ['id', 'maskedEmail', 'emailFingerprint', 'ip', 'method', 'outcome', 'createdAt'],
      where: { createdAt: { [Op.gte]: retentionCutoff(now) }, ...(before && { id: { [Op.lt]: before } }) },
      order: [['id', 'DESC']],
      limit: PAGE_SIZE + 1,
      raw: true,
    }),
    FailedSignIn.findAll({
      attributes: ['maskedEmail', 'emailFingerprint', [attemptCount, 'attempts']],
      where: { ...recent, emailFingerprint: { [Op.ne]: null } },
      group: ['emailFingerprint', 'maskedEmail'],
      having: where(attemptCount, { [Op.gte]: BURST_THRESHOLD }),
      order: [[attemptCount, 'DESC']],
      limit: 10,
      raw: true,
    }),
    FailedSignIn.findAll({
      attributes: ['ip', [attemptCount, 'attempts'], [distinctEmails, 'addresses']],
      where: { ...recent, ip: { [Op.ne]: null }, emailFingerprint: { [Op.ne]: null } },
      group: ['ip'],
      having: where(distinctEmails, { [Op.gte]: BURST_THRESHOLD }),
      order: [[distinctEmails, 'DESC']],
      limit: 10,
      raw: true,
    }),
  ]);

  const entries = rows.slice(0, PAGE_SIZE);
  return {
    entries: entries.map(({ emailFingerprint, ...entry }) => ({
      ...entry,
      emailReference: emailFingerprint?.slice(0, 8) ?? null,
    })),
    nextBefore: rows.length > PAGE_SIZE ? entries.at(-1).id : null,
    retentionDays: RETENTION_DAYS,
    signals: {
      minutes: WINDOW_MINUTES,
      threshold: BURST_THRESHOLD,
      byEmail: byEmail.map(({ maskedEmail, emailFingerprint, attempts }) => ({
        maskedEmail,
        emailReference: emailFingerprint.slice(0, 8),
        attempts: Number(attempts),
      })),
      byIp: byIp.map(({ ip, attempts, addresses }) => ({ ip, attempts: Number(attempts), addresses: Number(addresses) })),
    },
  };
}

function startFailedSignInCleanup() {
  const purge = () => FailedSignIn.destroy({ where: { createdAt: { [Op.lt]: retentionCutoff(Date.now()) } } })
    .catch(() => console.error('Failed to remove expired failed sign-in records.'));
  void purge();
  setInterval(purge, DAY_MS).unref();
}

module.exports = { recordFailedSignIn, listFailedSignIns, startFailedSignInCleanup };

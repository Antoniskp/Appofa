'use strict';

const { Op } = require('sequelize');
const { GeoVisit, FailedSignIn, SignInAttempt, EmailLoginCode, User, IpAccessRule } = require('../models');
const { securitySection } = require('../../lib/securityVisit');
const { crawlerCategory } = require('../services/geoTrafficClassification');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const VISIT_DAYS = 30;
const IDENTITY_DAYS = 7;

function securityHold(now = Date.now()) {
  const until = process.env.SECURITY_LOG_HOLD_UNTIL;
  if (!until) return false;
  const deadline = Date.parse(until);
  if (!Number.isFinite(deadline)) {
    console.error('Invalid SECURITY_LOG_HOLD_UNTIL. Security log cleanup paused.');
    return true;
  }
  return deadline > now;
}

// Upgrade existing records in bounded batches. Never log the old values or
// write account links back if the account was deleted during the scan.
async function minimizeLegacyVisits() {
  let cursor = 0;
  for (;;) {
    const rows = await GeoVisit.findAll({
      attributes: ['id', 'path', 'userAgent', 'locale', 'sessionHash'],
      where: { id: { [Op.gt]: cursor } },
      raw: true, order: [['id', 'ASC']], limit: 500,
    });
    if (!rows.length) break;
    for (const row of rows) {
      cursor = row.id;
      const path = securitySection(row.path);
      const userAgent = crawlerCategory(row.userAgent);
      const locale = ['el', 'en', 'ro'].includes(row.locale) ? row.locale : null;
      if (row.sessionHash === null && row.path === path && row.userAgent === userAgent && row.locale === locale) continue;
      await GeoVisit.update({ sessionHash: null, path, userAgent, locale }, {
        where: { id: row.id }, silent: true,
      });
    }
    if (rows.length < 500) break;
  }
}

async function cleanVisits(now) {
  const createdAt = { [Op.lte]: new Date(now - VISIT_DAYS * DAY) };
  await GeoVisit.destroy({ where: { createdAt } });
  await GeoVisit.update({ userId: null, ipAddress: null, sessionHash: null }, {
    silent: true,
    where: {
      createdAt: { [Op.lte]: new Date(now - IDENTITY_DAYS * DAY) },
      [Op.or]: ['userId', 'ipAddress', 'sessionHash'].map(field => ({ [field]: { [Op.ne]: null } })),
    },
  });
}

async function runSecurityRetention(now = Date.now(), { minimize = false } = {}) {
  const expired = { [Op.lte]: new Date(now) };
  const old = { [Op.lte]: new Date(now - VISIT_DAYS * DAY) };
  const tasks = {
    // The rolling delivery limit needs even consumed codes for one hour.
    emailCodes: () => EmailLoginCode.destroy({ where: {
      createdAt: { [Op.lte]: new Date(now - HOUR) }, expiresAt: expired,
    } }),
  };
  for (const [token, expiry] of [
    ['resetPasswordTokenHash', 'resetPasswordExpires'],
    ['emailVerifToken', 'emailVerifExpires'],
    ['claimToken', 'claimTokenExpiresAt'],
  ]) {
    tasks[token] = () => User.update({ [token]: null, [expiry]: null }, {
      where: { [expiry]: expired }, silent: true,
    });
  }
  if (!securityHold(now)) {
    tasks.visits = () => cleanVisits(now);
    tasks.failedSignIns = () => FailedSignIn.destroy({ where: { createdAt: old } });
    tasks.signIns = () => SignInAttempt.destroy({ where: { createdAt: old, expiresAt: expired } });
    tasks.ipRules = () => IpAccessRule.destroy({ where: { expiresAt: old } });
    if (minimize) tasks.legacy = minimizeLegacyVisits;
  }
  const failures = [];
  for (const [name, run] of Object.entries(tasks)) {
    try {
      await run();
    } catch {
      failures.push(name);
    }
  }
  if (failures.length) throw new Error('Retention tasks failed: ' + failures.join(', '));
}

function startSecurityRetention() {
  let running = false;
  let minimized = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const now = Date.now();
      await runSecurityRetention(now, { minimize: !minimized });
      if (!securityHold(now)) minimized = true;
    } catch (error) {
      console.error('[securityRetention]', error.message);
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(tick, HOUR).unref();
}

module.exports = { startSecurityRetention, runSecurityRetention, securityHold, DAY, VISIT_DAYS, IDENTITY_DAYS };

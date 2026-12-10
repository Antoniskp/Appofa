'use strict';

const { stripAccents, transliterateGreek } = require('./greekNormalize');

const RESERVED_ORGANIZATION_SLUGS = new Set(['new', 'claims']);
const MAX_SLUG_LENGTH = 255;

function organizationSlugBase(name) {
  const base = transliterateGreek(stripAccents(name).toLowerCase())
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return base || 'organization';
}

async function findAvailableOrganizationSlug(base, isTaken) {
  for (let counter = 1; counter <= 1000; counter += 1) {
    const suffix = counter === 1 ? '' : `-${counter}`;
    const stem = base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-$/, '');
    const candidate = `${stem}${suffix}`;
    if (!RESERVED_ORGANIZATION_SLUGS.has(candidate) && !(await isTaken(candidate))) {
      return candidate;
    }
  }

  throw new Error('Failed to generate unique organization slug.');
}

module.exports = { RESERVED_ORGANIZATION_SLUGS, organizationSlugBase, findAvailableOrganizationSlug };

'use strict';

const { Op } = require('sequelize');
const { getDiscoverableVisibilities } = require('../utils/profileVisibility');
const { getDescendantLocationIds } = require('../utils/locationUtils');
const { filterDirectory } = require('../utils/directoryFilters');
const {
  User, Location, LocationRole, UserPoliticalAffiliation, OrganizationRole,
  Organization, GovernmentCurrentHolder, GovernmentPosition,
} = require('../models');
const groups = require('../data/personRoles.json');
const { domains } = require('../data/professions.json');
const { expertiseTags } = require('../data/expertiseTags.json');
const roster = require('../data/currentParliamentaryAssignments');
const districtIds = require('../../config/map-data/electoral-district-location-slugs.json');
const { electoralDistricts } = require('../../config/map-data/electoral-districts.metadata.json');

const bySlug = new Map(roster.flatMap(row => [row.profileSlug, row.previousProfileSlug].filter(Boolean).map(slug => [slug, row])));
const districts = new Map(electoralDistricts.map(d => [d.id, d.name]));
districts.set('district-state', 'Επικρατείας');
const roles = new Map();
const rolesByLabel = new Map();
const normalizeTitle = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const professions = new Map();
const expertise = new Map(expertiseTags.map(tag => [tag.id, tag.label]));
for (const [group, { roles: titles }] of Object.entries(groups)) {
  for (const [key, label] of Object.entries(titles)) {
    const role = { key, group, label };
    roles.set(key, role);
    rolesByLabel.set(normalizeTitle(label), role);
  }
}
for (const domain of domains) {
  const group = Object.keys(groups).find(key => groups[key].domains?.includes(domain.id)) || 'other';
  for (const p of domain.professions) {
    const key = p.id === 'academic-researcher' ? 'researcher' : p.id;
    professions.set(domain.id + '/' + p.id, roles.get(key) || { group, key, label: p.label });
  }
}

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function validateHistory(input) {
  if (input == null) return null;
  if (!Array.isArray(input) || input.length > 100) invalid('Invalid history length.');
  const today = new Date().toISOString().slice(0, 10);
  return input.map(entry => {
    if (!entry || !['role', 'education', 'activity', 'statement'].includes(entry.kind)) invalid('Invalid entry type.');
    const field = (name, max = 180) => {
      const value = entry[name] ?? '';
      if (typeof value !== 'string' || value.length > max) invalid('Invalid ' + name);
      return value.trim();
    };
    const date = name => {
      const value = field(name, 10);
      if (!value) return '';
      const parsed = new Date(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) ||
          parsed.toISOString().slice(0, 10) !== value || value > today) invalid('Invalid ' + name);
      return value;
    };
    const start = date('start');
    const end = entry.kind === 'role' ? date('end') : '';
    if (!start || (end && end < start)) invalid('Invalid date range.');
    const key = entry.kind === 'role' ? field('key') : '';
    if (entry.kind === 'role' && !roles.has(key)) invalid('Invalid role.');
    const title = field('title', 400);
    if (!key && !title) invalid('A title is required.');
    const source = field('source', 2048);
    if (!/^https?:\/\//i.test(source) || !URL.canParse(source)) invalid('Invalid source URL.');
    return {
      kind: entry.kind, key, title, start, end, source, checked: date('checked'),
      organization: field('organization'), area: field('area'), subject: field('subject'),
    };
  });
}

// Read only public institutional assignments. Platform membership and moderation
// permissions do not imply a public office.
async function institutionalRoles(ids) {
  const result = new Map(ids.map(id => [id, []]));
  const [local, government, organizations] = await Promise.all([
    LocationRole.findAll({
      where: { userId: ids, isActive: true }, attributes: ['userId', 'roleKey'],
      include: [{ model: Location, as: 'location', attributes: ['name', 'name_local'] }],
    }),
    GovernmentCurrentHolder.findAll({
      where: { userId: ids, isActive: true }, attributes: ['userId', 'since'],
      include: [{
        model: GovernmentPosition, as: 'position', where: { isActive: true },
        attributes: ['title', 'positionTypeKey'],
        include: [{ model: Location, as: 'jurisdiction', attributes: ['name', 'name_local'] }],
      }],
    }),
    OrganizationRole.findAll({
      where: { [Op.or]: [{ personId: ids }, { userId: ids }], isCurrent: true },
      attributes: ['personId', 'userId', 'title', 'category'],
      include: [{ model: Organization, as: 'organization', where: { isPublic: true }, attributes: ['name', 'type'] }],
    }),
  ]);
  for (const { userId, roleKey, location } of local) {
    const key = roleKey === 'parliamentarian' ? 'parliamentary' : roleKey === 'president' ? 'head_of_state' : roleKey;
    if (roles.has(key)) result.get(userId).push({ ...roles.get(key), area: place(location), status: 'current' });
  }
  for (const { userId, position, since } of government) {
    const role = roles.get(position.positionTypeKey);
    if (role) result.get(userId).push({
      ...role, title: position.title, area: place(position.jurisdiction), start: since, status: 'current',
    });
  }
  for (const { personId, userId, title, category, organization } of organizations) {
    const isParty = organization.type === 'party';
    const normalized = normalizeTitle(title);
    // Only directory roles can group assignments. Broad categories like leadership stay descriptive.
    let role = rolesByLabel.get(normalizeTitle(category || '')) || rolesByLabel.get(normalized);
    if (!role && isParty && /^(προεδρος|αρχηγος|ηγετης|leader|president|party leader)( κομματος)?$/.test(normalized)) role = roles.get('party_leader');
    if (!role && organization.type === 'university' && /^(καθηγητης|καθηγητρια|professor)$/.test(normalized)) role = roles.get('professor');
    const titleKey = 'org-' + normalized;
    result.get(personId || userId)?.push({
      ...(role || { group: isParty ? 'politics' : 'other', label: title, key: titleKey }),
      ...(role && { titleKey }),
      title, organization: organization.name, status: 'current',
    });
  }
  return result;
}

function place(location) {
  return location?.name_local || location?.name || '';
}

function publicRoles(profile, assignments) {
  const result = (profile.personHistory || []).filter(e => e.kind === 'role').map(e => ({
    ...e, ...roles.get(e.key), status: e.end ? 'former' : 'current',
  }));
  const rosterEntry = bySlug.get(profile.slug);
  const district = districts.get(districtIds[rosterEntry?.electoralDistrictSlug]) || place(profile.constituency);
  for (const assignment of assignments) {
    if (!result.some(r => r.key === assignment.key && r.status === 'current' &&
      (!assignment.organization || assignment.organization === r.organization) &&
      (!assignment.area || assignment.area === r.area) && (!assignment.title || assignment.title === r.title))) {
      result.push(assignment);
    }
  }
  function fallback(role, area) {
    if (role && !result.some(r => r.key === role.key)) result.push({ ...role, area, status: 'unknown' });
  }
  // An old title or profession alone does not establish a current term.
  if (rosterEntry || /^(βουλευτ[ηή]ς|member of parliament|parliamentary|mp)$/iu.test(profile.politicalPositions?.title?.trim?.())) {
    fallback(roles.get('parliamentary'), district);
  }
  const position = profile.position === 'prefect' ? 'regional_governor' : profile.position;
  fallback(roles.get(position), position === 'parliamentary' ? district : '');
  for (const entry of profile.professions || []) {
    if (entry) fallback(professions.get(entry.domainId + '/' + entry.professionId), '');
  }
  return result.map(r => ({
    ...r, area: r.area || (r.key === 'parliamentary' && !r.source ? district : ''),
  }));
}

async function getDirectory(query = {}, viewer = null) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => typeof value === 'string'));
  const limit = 18;
  const visible = getDiscoverableVisibilities(Boolean(viewer));
  const location = Number(params.get('location'));
  const rows = await User.findAll({
    where: {
      ...(Number.isSafeInteger(location) && location > 0 && location <= 2147483647 ?
        { homeLocationId: await getDescendantLocationIds(location, true) } : {}),
      [Op.or]: [
        { claimStatus: null, username: { [Op.ne]: null }, profileVisibility: visible },
        { claimStatus: { [Op.ne]: null }, slug: { [Op.ne]: null }, profileVisibility: visible },
        // Legacy public placeholders inherited the registered-account default.
        { slug: { [Op.ne]: null }, profileVisibility: 'registered', username: null, claimStatus: ['unclaimed', 'pending'] },
      ],
    },
    attributes: [
      'username', 'claimStatus', 'claimedByUserId', 'isVerified', 'avatarColor', 'displayBadgeSlug', 'displayBadgeTier',
      'id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname',
      'photo', 'avatar', 'avatarUrl', 'bio', 'position', 'politicalPositions', 'professions', 'expertiseArea', 'personHistory',
    ],
    include: [
      ...['homeLocation', 'constituency'].map(as => ({ model: Location, as, attributes: ['name', 'name_local'] })),
      {
        model: UserPoliticalAffiliation, as: 'politicalAffiliations', separate: true, attributes: ['userId'],
        include: [{ model: Organization, as: 'organization', attributes: ['name'], where: { type: 'party', isPublic: true } }],
      },
    ],
  });
  const slugs = new Set(rows.map(row => row.slug).filter(Boolean));
  const accounts = new Map(rows.filter(row => !row.claimStatus).map(row => [row.id, row]));
  const linked = new Set(rows.filter(row => row.claimStatus === 'claimed').map(row => row.claimedByUserId));
  const unique = rows.filter(row => {
    if (!row.claimStatus) return !linked.has(row.id);
    const canonical = bySlug.get(row.slug)?.profileSlug;
    return !canonical || canonical === row.slug || !slugs.has(canonical);
  });
  const assignments = unique.length ? await institutionalRoles(unique.map(row => row.id)) : new Map();
  const profiles = unique.map(row => {
    const p = row.toJSON();
    const name = [p.firstNameNative, p.lastNameNative].filter(Boolean).join(' ');
    const english = [p.firstNameEn, p.lastNameEn].filter(Boolean).join(' ');
    const account = p.claimStatus === 'claimed' ? accounts.get(p.claimedByUserId) : null;
    const username = p.claimStatus ? account?.username : p.username;
    return {
      id: p.id, username, name: name || english || p.nickname || username || p.slug, english, nickname: p.nickname,
      href: p.claimStatus ? '/persons/' + encodeURIComponent(p.slug) : '/users/' + encodeURIComponent(username),
      isVerified: p.isVerified, avatarColor: p.avatarColor, displayBadgeSlug: p.displayBadgeSlug, displayBadgeTier: p.displayBadgeTier,
      photo: p.photo || p.avatar || p.avatarUrl, bio: p.bio?.slice(0, 320), location: place(p.homeLocation),
      parties: p.politicalAffiliations.map(a => a.organization.name),
      expertise: (p.expertiseArea || []).map(id => expertise.get(id) || id),
      roles: publicRoles(p, assignments.get(p.id)),
    };
  });
  const { results, filters, selectedRole } = filterDirectory(profiles, params);
  const totalPages = Math.ceil(results.length / limit);
  const page = Math.max(1, Math.min(Number.parseInt(params.get('page'), 10) || 1, totalPages));
  return {
    profiles: results.slice((page - 1) * limit, page * limit).map(({ person, matching }) => {
      return { ...person, first: matching.find(r => r.status === 'current') || matching[0] };
    }),
    filters, selectedRole, total: results.length, totalPages, page,
  };
}

module.exports = { validateHistory, getDirectory, institutionalRoles, publicRoles };

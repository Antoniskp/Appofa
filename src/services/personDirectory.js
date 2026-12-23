'use strict';

const { countryCondition } = require('../utils/directoryCountry');
const { Op } = require('sequelize');
const { getDiscoverableVisibilities } = require('../utils/profileVisibility');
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
    if ((!start && entry.kind !== 'role') || (start && end && end < start)) invalid('Invalid date range.');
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
      include: [{ model: Location, as: 'location', attributes: ['id', 'name', 'name_local'] }],
    }),
    GovernmentCurrentHolder.findAll({
      where: { userId: ids, isActive: true }, attributes: ['userId', 'since'],
      include: [{
        model: GovernmentPosition, as: 'position', where: { isActive: true },
        attributes: ['title', 'positionTypeKey'],
        include: [{ model: Location, as: 'jurisdiction', attributes: ['id', 'name', 'name_local'] }],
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
    if (roles.has(key)) result.get(userId).push({ ...roles.get(key), area: place(location), areaId: location?.id, status: 'current' });
  }
  for (const { userId, position, since } of government) {
    const role = roles.get(position.positionTypeKey);
    if (role) result.get(userId).push({
      ...role, title: position.title, area: place(position.jurisdiction), areaId: position.jurisdiction?.id,
      start: since, status: 'current',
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
    const existing = result.find(r => r.key === assignment.key && r.status === 'current' &&
      (!assignment.organization || assignment.organization === r.organization) &&
      (!assignment.area || assignment.area === r.area) && (!assignment.title || assignment.title === r.title) &&
      (!r.areaId || !assignment.areaId || assignment.areaId === r.areaId));
    if (!existing) result.push(assignment);
    else if (assignment.areaId) existing.areaId = assignment.areaId;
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

// Only fetch branches represented in the visible directory, in batches by depth.
async function directoryLocations(profiles) {
  const locations = new Map();
  let ids = new Set(profiles.flatMap(p => [p.homeId, ...p.roles.map(r => r.areaId)]).filter(Boolean));
  const slugs = [...new Set(profiles.map(p => p.districtSlug).filter(Boolean))];
  if (slugs.length) {
    const districts = await Location.findAll({ where: { slug: slugs }, attributes: ['id', 'slug'], raw: true });
    const byDistrict = new Map(districts.map(d => [d.slug, d.id]));
    for (const p of profiles) {
      for (const r of p.roles) {
        if (r.key === 'parliamentary' && !r.source && !r.areaId && byDistrict.has(p.districtSlug)) {
          r.areaId = byDistrict.get(p.districtSlug);
          ids.add(r.areaId);
        }
      }
    }
  }
  while (ids.size) {
    const rows = await Location.findAll({
      where: { id: [...ids] }, attributes: ['id', 'name', 'name_local', 'parent_id', 'type'], raw: true,
    });
    for (const row of rows) locations.set(row.id, {
      id: row.id, label: place(row), parent: row.parent_id, type: row.type,
    });
    ids = new Set(rows.map(row => row.parent_id).filter(id => id && !locations.has(id)));
  }
  return locations;
}

async function getDirectory(query = {}, viewer = null) {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(query)) {
    for (const value of [].concat(values)) {
      if (typeof value === 'string' && value) params.append(key, value);
    }
  }
  const limit = Math.min(18, Math.max(1, Number.parseInt(query.limit, 10) || 18));
  const country = await countryCondition(query.countryCode);
  const visible = getDiscoverableVisibilities(Boolean(viewer));
  const rows = await User.findAll({
    where: {
      ...(country && { [Op.and]: [country] }),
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
      ...['homeLocation', 'constituency'].map(as => ({ model: Location, as, attributes: ['id', 'name', 'name_local'] })),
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
    const districtSlug = bySlug.get(p.slug)?.electoralDistrictSlug;
    const roles = publicRoles(p, assignments.get(p.id));
    for (const role of roles) {
      if (!districtSlug && role.key === 'parliamentary' && !role.source && !role.areaId) {
        role.areaId = p.constituency?.id;
      }
    }
    return {
      id: p.id, username, name: name || english || p.nickname || username || p.slug, english, nickname: p.nickname,
      href: p.claimStatus ? '/persons/' + encodeURIComponent(p.slug) : '/users/' + encodeURIComponent(username),
      isVerified: p.isVerified, avatarColor: p.avatarColor, displayBadgeSlug: p.displayBadgeSlug, displayBadgeTier: p.displayBadgeTier,
      photo: p.photo || p.avatar || p.avatarUrl, bio: p.bio?.slice(0, 320), location: place(p.homeLocation),
      parties: p.politicalAffiliations.map(a => a.organization.name),
      expertise: (p.expertiseArea || []).map(id => expertise.get(id) || id),
      roles, homeId: p.homeLocation?.id, districtSlug,
    };
  });
  const locations = await directoryLocations(profiles);
  const { results, ...facets } = filterDirectory(profiles, params, locations);
  const totalPages = Math.ceil(results.length / limit);
  const page = Math.max(1, Math.min(Number.parseInt(params.get('page'), 10) || 1, totalPages));
  return {
    profiles: results.slice((page - 1) * limit, page * limit).map(({ person, matching }) => {
      const summary = { ...person, first: matching.find(r => r.status === 'current') || matching[0] };
      delete summary.homeId;
      delete summary.districtSlug;
      return summary;
    }),
    ...facets, locations: [...locations.values()], total: results.length, totalPages, page,
  };
}

module.exports = { validateHistory, getDirectory, institutionalRoles, publicRoles };

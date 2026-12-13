'use strict';

const groups = require('../data/personRoles.json');

const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');
const unique = list => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'el'));

function searchText(p) {
  return normalize([
    p.name, p.username, p.english, p.nickname, p.location, p.bio, ...p.parties, ...p.expertise,
    ...p.roles.flatMap(r => [r.label, r.title, r.area, r.organization, r.subject, groups[r.group]?.label]),
  ].join(' '));
}

// Government records identify ministries by the title of the office.
const organization = r => r.organization || (r.key === 'minister' ? r.title : '');

function filterDirectory(profiles, params) {
  const get = key => params.get(key) || '';
  const group = get('category');
  const requestedRole = get('role');
  const status = get('status');
  const year = get('year');
  const area = get('area');
  const org = get('org');
  const subject = get('subject');
  const terms = normalize(get('search') || get('q')).trim().split(/\s+/).filter(Boolean);
  const matchesGroup = r => !group || group === r.group;
  const roles = profiles.flatMap(p => p.roles.filter(matchesGroup));
  // Resolve links created before an organization title joined a directory role.
  const aliases = new Set(roles.filter(r => requestedRole && r.titleKey === requestedRole).map(r => r.key));
  const role = aliases.size === 1 && !roles.some(r => r.key === requestedRole) ? [...aliases][0] : requestedRole;
  const matchesRole = r => matchesGroup(r) && (!role || r.key === role);
  const relevant = roles.filter(matchesRole);
  const scope = profiles.filter(p => (!role && !group) || p.roles.some(matchesRole));
  const areas = unique([...relevant.map(r => r.area), ...(!group && !role ? profiles.map(p => p.location) : [])]);
  const options = new Map(roles.map(r => [r.key, r.label]));
  const years = new Set();
  const currentYear = new Date().getFullYear();
  for (const r of relevant) {
    if (!r.start) continue;
    const last = Number(r.end?.slice(0, 4)) || currentYear;
    for (let y = Number(r.start.slice(0, 4)); y <= last; y++) years.add(y);
  }
  const filters = {
    role: [...options].sort((a, b) => a[1].localeCompare(b[1], 'el')),
    org: unique(relevant.map(organization)),
    party: unique(scope.flatMap(p => p.parties)),
    area: areas,
    subject: unique(relevant.map(r => r.subject)),
    expertise: unique(scope.flatMap(p => p.expertise)),
    year: [...years].sort((a, b) => b - a).map(String),
  };
  const results = [];
  for (const p of scope) {
    if (get('party') && !p.parties.includes(get('party'))) continue;
    if (get('expertise') && !p.expertise.includes(get('expertise'))) continue;
    if (terms.length) {
      const text = searchText(p);
      if (!terms.every(term => text.includes(term))) continue;
    }
    // Keep filters on one tenure: a former mayor who is now an MP is not a current mayor.
    const homeMatch = !group && !role && !org && !subject && !status && !year && area && p.location === area;
    const matching = p.roles.filter(r => matchesRole(r) &&
      (!status || r.status === status) && (!org || organization(r) === org) &&
      (!subject || r.subject === subject) && (!area || r.area === area || homeMatch) &&
      (!year || (r.start && r.start.slice(0, 4) <= year && (!r.end || r.end.slice(0, 4) >= year))));
    if (!matching.length && !homeMatch && (group || role || area || org || subject || year || status)) continue;
    results.push({ person: p, matching });
  }
  results.sort((a, b) => a.person.name.localeCompare(b.person.name, 'el') || a.person.id - b.person.id);
  return { results, filters, selectedRole: role };
}

module.exports = { filterDirectory };

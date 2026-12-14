'use strict';

const groups = require('../data/personRoles.json');

const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');

function searchText(p) {
  return normalize([
    p.name, p.username, p.english, p.nickname, p.location, p.bio, ...p.parties, ...p.expertise,
    ...p.roles.flatMap(r => [r.label, r.title, r.area, r.organization, r.subject, groups[r.group]?.label]),
  ].join(' '));
}

// Government records identify ministries by the title of the office.
const organization = r => r.organization || (r.key === 'minister' ? r.title : '');

function yearsOfService(role) {
  if (!role.start) return [];
  const years = [];
  const last = Number(role.end?.slice(0, 4)) || new Date().getFullYear();
  for (let y = Number(role.start.slice(0, 4)); y <= last; y++) years.push(String(y));
  return years;
}

function locationPath(id, locations, prefix = '') {
  const values = new Set();
  while (id && locations.has(id) && !values.has(prefix + id)) {
    values.add(prefix + id);
    id = locations.get(id).parent;
  }
  return [...values];
}

function resolveRoles(roles, requested) {
  // Keep old links to individual organization titles working after regrouping.
  return [...new Set(requested.map(key => {
    if (roles.some(r => r.key === key)) return key;
    const aliases = new Set(roles.filter(r => r.titleKey === key).map(r => r.key));
    return aliases.size === 1 ? [...aliases][0] : key;
  }))];
}

function filterDirectory(profiles, params, locations = new Map()) {
  const terms = normalize(params.get('search') || params.get('q') || '').trim().split(/\s+/).filter(Boolean);
  const keys = ['category', 'role', 'org', 'area', 'party', 'subject', 'expertise', 'year', 'location'];
  const selected = Object.fromEntries(keys.map(key => [key, new Set(params.getAll(key))]));
  const roles = profiles.flatMap(p => p.roles).filter(r => !selected.category.size || selected.category.has(r.group));
  const selectedRoles = resolveRoles(roles, [...selected.role]);
  selected.role = new Set(selectedRoles);
  const active = keys.filter(key => selected[key].size);
  const counts = Object.fromEntries(keys.map(key => [key, new Map()]));
  const status = params.get('status');
  const results = [];

  for (const person of profiles) {
    if (terms.length) {
      const text = searchText(person);
      if (!terms.every(term => text.includes(term))) continue;
    }
    const personal = {
      party: person.parties, expertise: person.expertise, location: locationPath(person.homeId, locations),
    };
    const seen = new Map();
    const matching = [];
    let found = false;
    // A profile without appointments can still match name, residence and expertise.
    for (const r of person.roles.length ? person.roles : [null]) {
      if (status && r?.status !== status) continue;
      const path = locationPath(r?.areaId, locations, 'loc:');
      const values = {
        ...personal,
        category: [r?.group], role: [r?.key], org: [r && organization(r)], subject: [r?.subject],
        area: path.length ? path : [r?.area], year: r ? yearsOfService(r) : [],
      };
      // Alternatives within one field, intersections across fields on the SAME appointment.
      const misses = active.filter(key => !values[key].some(value => selected[key].has(value))
        && !(key === 'area' && r?.area && selected.area.has(r.area)));
      if (misses.length > 1) continue;
      if (!misses.length) {
        found = true;
        if (r) matching.push(r);
      }
      // Each option counts people satisfying every other field, once per person.
      for (const key of misses.length ? misses : keys) {
        if (!seen.has(key)) seen.set(key, new Set());
        for (const value of values[key]) {
          if (!value || seen.get(key).has(value)) continue;
          seen.get(key).add(value);
          counts[key].set(value, (counts[key].get(value) || 0) + 1);
        }
      }
    }
    if (found) results.push({ person, matching });
  }

  const filters = Object.fromEntries(keys.map(key => [
    key, [...counts[key].keys()].sort((a, b) => a.localeCompare(b, 'el')),
  ]));
  const labels = new Map(roles.map(r => [r.key, r.label]));
  filters.role = [...labels].sort((a, b) => a[1].localeCompare(b[1], 'el'));
  filters.year.reverse();
  results.sort((a, b) => a.person.name.localeCompare(b.person.name, 'el') || a.person.id - b.person.id);
  return {
    results, filters, selectedRole: selectedRoles[0] || '', selectedRoles,
    counts: Object.fromEntries(keys.map(key => [key, Object.fromEntries(counts[key])])),
  };
}

module.exports = { filterDirectory };

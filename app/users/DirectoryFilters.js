'use client';

import { useState } from 'react';
import {
  AdjustmentsHorizontalIcon, ChevronDownIcon, ChevronRightIcon, MapPinIcon,
  Squares2X2Icon, UserCircleIcon, XMarkIcon,
} from '@heroicons/react/24/outline';
import { normalizeGreek } from '@/lib/normalizeGreek';
import { categories } from '@/lib/personDirectory';

const labels = {
  category: 'Κατηγορία', role: 'Ιδιότητα', area: 'Περιοχή αρμοδιότητας', org: 'Φορέας',
  party: 'Κόμμα', subject: 'Θέμα', expertise: 'Εξειδίκευση', year: 'Έτος θητείας', location: 'Τόπος κατοικίας',
};
const specific = {
  politics: { area: 'Περιφέρεια / περιοχή', org: 'Υπουργείο ή φορέας' },
  local: { area: 'Δήμος ή περιφέρεια' },
  science: { org: 'Ίδρυμα', subject: 'Κλάδος' },
  media: { org: 'Μέσο', subject: 'Ρεπορτάζ' },
  sports: { org: 'Ομάδα', subject: 'Άθλημα' },
  business: { org: 'Επιχείρηση', subject: 'Κλάδος' },
  health: { org: 'Φορέας υγείας', subject: 'Ειδικότητα' },
};
const icons = { category: Squares2X2Icon, role: UserCircleIcon, area: MapPinIcon };
const main = Object.keys(icons);
const quickRoles = [
  ['', 'Όλες οι ιδιότητες'], ['minister', 'Υπουργοί'], ['mayor', 'Δήμαρχοι'],
  ['parliamentary', 'Βουλευτές'], ['mep', 'Ευρωβουλευτές'],
  ['actor', 'Ηθοποιοί'], ['journalist', 'Δημοσιογράφοι'],
];
const roleNames = new Map(quickRoles);
const extra = Object.keys(labels).filter(key => !main.includes(key));
const placeTypes = {
  country: 'Χώρα', prefecture: 'Περιφέρεια', electoral_district: 'Εκλογική περιφέρεια', municipality: 'Δήμος',
};
const categoryNames = new Map(categories.map(([id, group]) => [id, group.label]));
categoryNames.set('other', 'Άλλες κατηγορίες');

function placePath(key, value, places) {
  const path = [];
  if (key !== 'location' && (key !== 'area' || !value.startsWith('loc:'))) return path;
  let place = places.get(Number(value.replace(/^loc:/, '')));
  while (place && !path.includes(place)) {
    path.unshift(place);
    place = places.get(place.parent);
  }
  return path;
}

function Choices({ field, label, options, selected, onSelect, onClose, loading }) {
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState([]);
  const term = normalizeGreek(query.trim());
  const parent = branch.at(-1);
  const visible = options.filter(option => term
    ? normalizeGreek(option.label).includes(term)
    : (option.path.at(-2)?.id === parent?.id));
  const geographic = field === 'area' || field === 'location';
  const parents = new Set(options.map(option => option.path.at(-2)?.id));

  return (
    <div className="mt-3 rounded-xl border border-brand-border bg-ivory/50 p-3" id="directory-options"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{label}</h2>
        <button type="button" onClick={onClose} className="min-h-9 px-2 text-sm font-semibold text-blue-700 hover:underline">Κλείσιμο</button>
      </div>
      {geographic && <p className="mb-2 text-xs leading-relaxed text-gray-600">
        {field === 'area' ? 'Πού ασκεί ή άσκησε το αξίωμα. Οι περιοχές χωρίς γεωγραφική σύνδεση εμφανίζονται χωριστά.' :
          'Η δηλωμένη κατοικία είναι ανεξάρτητη από την περιοχή αρμοδιότητας.'}
      </p>}
      {(geographic || options.length > 8 || query) && (
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          aria-label={`Αναζήτηση στο φίλτρο «${label}»`} placeholder="Αναζήτηση επιλογών…"
          className="mb-2 min-h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm" />
      )}
      {parent && !term && <nav aria-label="Γεωγραφική διαδρομή" className="mb-2 flex flex-wrap items-center gap-1 text-sm text-blue-700">
        <button type="button" className="min-h-10 hover:underline" onClick={() => setBranch([])}>Όλες οι περιοχές</button>
        {branch.map((place, index) => (
          <button type="button" key={place.id} className="min-h-10 hover:underline" onClick={() => setBranch(branch.slice(0, index + 1))}>
            / {place.label}
          </button>
        ))}
      </nav>}
      <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3" aria-busy={loading}>
        {visible.map(({ value, label: title, count, path }) => {
          const checked = selected.includes(value);
          const drill = path.length > 0 && parents.has(path.at(-1).id);
          return (
            <div key={value} className={`flex items-center rounded-lg border ${checked ? 'border-copper bg-sand' : 'border-transparent bg-white hover:border-brand-border'}`}>
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 px-3 py-1 text-sm">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-blue-600" checked={checked}
                  disabled={!count && !checked} onChange={() => onSelect(value)} />
                <span className="flex-1 [overflow-wrap:anywhere]">
                  {title}
                  {geographic && <small className="block text-gray-600">
                    {term && path.length > 1 ? path.slice(0, -1).map(p => p.label).join(' / ')
                      : path.length ? placeTypes[path.at(-1).type] : 'Χωρίς γεωγραφική σύνδεση'}
                  </small>}
                </span>
                <span className="text-xs tabular-nums text-gray-600">{count}</span>
              </label>
              {drill && <button type="button" aria-label={`Υποπεριοχές · ${title}`}
                onClick={() => { setBranch(path); setQuery(''); }}
                className="grid h-11 w-11 shrink-0 place-items-center border-l border-brand-border text-blue-700 hover:bg-sand">
                <ChevronRightIcon className="h-4 w-4" />
              </button>}
            </div>
          );
        })}
        {!visible.length && <p className="col-span-full px-2 py-3 text-sm text-gray-600">{loading ? 'Φόρτωση…' : 'Δεν υπάρχουν διαθέσιμες επιλογές.'}</p>}
      </div>
    </div>
  );
}

export default function DirectoryFilters({ params, data, change, loading, home, children }) {
  const [open, setOpen] = useState('');
  const [expanded, setExpanded] = useState(false);
  const { counts = {}, filters = {}, locations = [] } = data || {};
  const selected = Object.fromEntries(Object.keys(labels).map(key => [key, params.getAll(key)]));
  if (data?.requestedRoles === JSON.stringify(selected.role) && data.selectedRoles) selected.role = data.selectedRoles;
  const titles = { ...labels, ...(selected.category.length === 1 && specific[selected.category[0]]) };
  const places = new Map(locations.map(place => [place.id, place]));
  const roles = new Map(filters.role || []);
  const available = key => Object.keys(counts[key] || {}).length > 0 || selected[key].length > 0;
  const advanced = extra.filter(key => available(key) || key === open);
  const chips = Object.keys(selected).flatMap(key => selected[key].map(value => ({ key, value })));

  function title(key, value) {
    if (key === 'category') return categoryNames.get(value) || value;
    if (key === 'role') return roles.get(value) || roleNames.get(value) || value;
    return placePath(key, value, places).at(-1)?.label || value;
  }

  function toggle(key, value) {
    const current = selected[key];
    if (current.includes(value)) return change(key, current.filter(item => item !== value));
    // Selecting a child refines its parent. Retain independent branches.
    const path = placePath(key, value, places);
    const keep = current.filter(item => {
      const other = placePath(key, item, places);
      return !path.includes(other.at(-1)) && !other.includes(path.at(-1));
    });
    change(key, [...keep, value]);
  }

  function trigger(key) {
    const Icon = icons[key];
    return (
      <button key={key} type="button" aria-expanded={open === key} aria-controls={open === key ? 'directory-options' : undefined}
        disabled={!available(key) && open !== key} onClick={() => setOpen(open === key ? '' : key)}
        className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-brand-border bg-white px-3 py-2 text-left text-sm font-medium hover:border-copper disabled:opacity-50 aria-expanded:border-copper aria-expanded:bg-ivory">
        {Icon && <Icon aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-copper sm:block" />}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {key === 'area' ? <><span className="sm:hidden">Περιοχή</span><span className="hidden sm:inline">{titles[key]}</span></> : titles[key]}
        </span>
        {selected[key].length > 0 && <span className="font-semibold text-blue-600">{selected[key].length}</span>}
        <ChevronDownIcon aria-hidden="true" className={`h-4 w-4 shrink-0 ${open === key ? 'rotate-180' : ''}`} />
      </button>
    );
  }

  const options = open ? [...new Set([...(filters[open] || []).map(item => Array.isArray(item) ? item[0] : item), ...selected[open]])]
    .map(value => ({
      value, label: title(open, value), count: counts[open]?.[value] || 0, path: placePath(open, value, places),
    }))
    .filter(option => option.count || selected[open].includes(option.value))
    .sort((a, b) => open === 'year' ? Number(b.value) - Number(a.value)
      : Number(!a.path.length) - Number(!b.path.length) || a.label.localeCompare(b.label, 'el')) : [];

  return (
    <section aria-label="Αναζήτηση και φίλτρα" className="rounded-2xl border border-brand-border bg-white p-3 shadow-sm sm:p-4">
      <div role="group" aria-label="Επιλογή ιδιότητας" className="mb-3 flex flex-wrap gap-2">
        {quickRoles.map(([key, label]) => (
          <button key={key} type="button"
            aria-pressed={key ? selected.role.length === 1 && selected.role[0] === key : !selected.role.length}
            onClick={() => { setOpen(''); change('role', key); }}
            className="min-h-10 rounded-full border border-brand-border px-3 text-sm font-medium text-blue-700 hover:border-copper aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white">
            {label}
          </button>
        ))}
      </div>
      {children}
      <div id="people-filters" className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {main.map(trigger)}
        <button type="button" aria-expanded={expanded} disabled={!advanced.length && !home}
          onClick={() => { setExpanded(!expanded); setOpen(''); }}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ivory px-2 text-sm font-semibold text-blue-700 hover:bg-sand disabled:opacity-50">
          <AdjustmentsHorizontalIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="sm:hidden">{expanded ? 'Λιγότερα' : 'Άλλα φίλτρα'}</span>
          <span className="hidden sm:inline">{expanded ? 'Λιγότερα φίλτρα' : 'Περισσότερα φίλτρα'}</span>
        </button>
        {expanded && advanced.map(trigger)}
        {expanded && home && <button type="button" className="min-h-11 text-sm font-semibold text-blue-700 hover:underline"
          onClick={() => change('location', [String(home.id)])}>Κατοικία στην περιοχή μου</button>}
      </div>
      {chips.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
        {chips.map(({ key, value }) => (
          <button type="button" key={key + ':' + value} onClick={() => toggle(key, value)}
            aria-label={`Αφαίρεση · ${titles[key]} · ${title(key, value)}`}
            className="inline-flex min-h-9 items-center gap-2 rounded-full bg-sand px-3 text-left text-sm text-blue-800 hover:bg-blue-200">
            {key === 'location' && 'Κατοικία · '}{title(key, value)}<XMarkIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        ))}
      </div>}
      {open && <Choices key={open} field={open} label={titles[open]} selected={selected[open]} options={options}
        onSelect={value => toggle(open, value)} onClose={() => setOpen('')} loading={loading} />}
    </section>
  );
}

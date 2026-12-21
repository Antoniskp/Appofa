'use client';

import { useState } from 'react';
import Link from 'next/link';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { period } from '@/lib/personDirectory';
import RolePersonPhoto from '@/components/organization/RolePersonPhoto';

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ς', 'σ').trim();
}

async function loadMembers() {
  const members = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const { data } = await authAPI.getDirectory({ role: 'mep', page });
    for (const person of data.profiles) {
      // The area belongs to the mandate, independently of the person's residence.
      const mandate = person.roles.find(role => role.key === 'mep' && role.status === 'current'
        && ['ελλαδα', 'greece'].includes(normalize(role.area || '')));
      if (mandate) members.push({ person, mandate });
    }
    totalPages = data.totalPages;
  }
  return members;
}

export default function GreekMepDirectory() {
  const { data, loading, error, refetch } = useAsyncData(loadMembers, []);
  const [query, setQuery] = useState('');
  const term = normalize(query);
  const results = (data || []).filter(({ person }) =>
    normalize([person.name, person.english, person.nickname].join(' ')).includes(term));

  return (
    <section aria-labelledby="meps">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="meps" className="text-xl font-semibold">Εν ενεργεία ευρωβουλευτές</h2>
        <input type="search" aria-label="Αναζήτηση με όνομα" placeholder="Αναζήτηση με όνομα"
          className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm sm:w-72"
          value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {loading ? <p role="status">Φόρτωση καταλόγου…</p> : error ? (
        <p role="alert">Δεν ήταν δυνατή η φόρτωση του καταλόγου.{' '}
          <button type="button" className="text-blue-700 underline" onClick={() => refetch()}>Δοκιμάστε ξανά</button>
        </p>
      ) : !results.length ? (
        <p role="status">{term ? 'Δεν βρέθηκε όνομα με αυτά τα στοιχεία.' : 'Δεν υπάρχουν διαθέσιμες καταχωρίσεις.'}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {results.map(({ person, mandate }) => (
            <li key={person.id}>
              <Link href={person.href} className="flex h-full items-center gap-3 rounded-xl border border-brand-border bg-white p-4 hover:border-copper hover:shadow-sm">
                <RolePersonPhoto person={person} name={person.name} compact />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-semibold text-blue-800">{person.name}</span>
                  <span className="text-sm text-slate-600">{period(mandate)}</span>
                </span>
                <span aria-hidden="true" className="ml-auto text-copper">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <a href="https://www.europarl.europa.eu/meps/el/full-list/all" className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:underline">
        Επίσημος κατάλογος όλων των ευρωβουλευτών ↗
      </a>
    </section>
  );
}

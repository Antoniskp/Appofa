'use client';

import UserAvatar from '@/components/user/UserAvatar';
import Link from 'next/link';
import { useState } from 'react';
import { locationElectionAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useToast } from '@/components/ToastProvider';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import AlertMessage from '@/components/ui/AlertMessage';

function displayName(user) {
  const fullName = [user?.firstNameNative, user?.lastNameNative].filter(Boolean).join(' ').trim();
  return fullName || user?.username || 'Χρήστης';
}

function voteCount(n) {
  return n === 1 ? '1 ψήφος' : `${n} ψήφοι`;
}

function Person({ user, label }) {
  const name = displayName(user);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <UserAvatar user={user} size="h-9 w-9" />
      <div className="min-w-0 break-words">
        {label && <p className="text-xs font-medium">{label}</p>}
        <strong className="text-charcoal">{name}</strong>{' '}
        {user.username && name !== user.username && <span className="text-gray-600">@{user.username}</span>}
      </div>
    </div>
  );
}

function CandidatePicker({ election, busy, onVote }) {
  const [query, setQuery] = useState('');
  const term = query.trim().replace(/^@/, '').toLowerCase();
  const matches = term && election.results.filter(user =>
    [displayName(user), user.username].some(value => value?.toLowerCase().includes(term))
  );

  return (
    <div>
      <input
        autoFocus
        type="search"
        aria-label={`Αναζήτηση υποψηφίου για τη θέση «${election.roleTitle}»`}
        placeholder="Όνομα ή @username"
        value={query}
        onChange={event => setQuery(event.target.value)}
        className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-base focus:ring-2 focus:ring-copper"
      />
      {matches && (
        <div className="max-h-60 divide-y divide-gray-100 overflow-y-auto">
          {!matches.length && <p role="status" className="py-2">Δεν βρέθηκαν αποτελέσματα.</p>}
          {matches.map(user => {
            const selected = election.myVote?.candidateUserId === user.userId;
            return (
              <div key={user.userId} className="flex items-center justify-between gap-2 py-2">
                <Person user={user} label={voteCount(user.votes)} />
                <button
                  type="button"
                  disabled={busy || selected}
                  onClick={() => onVote(election.roleKey, user.userId)}
                  className="shrink-0 rounded-lg bg-charcoal px-3 py-2 font-semibold text-white disabled:opacity-60"
                >
                  {selected ? '✓ Η ψήφος σας' : 'Ψηφίστε'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Results({ election }) {
  if (!election.totalVotes) return <p className="text-gray-500">0 ψήφοι</p>;

  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-gray-600 hover:text-charcoal">
        <span className="font-medium">
          <span className="group-open:hidden">Προβολή αποτελεσμάτων</span>
          <span className="hidden group-open:inline">Απόκρυψη αποτελεσμάτων</span>
          <span aria-hidden="true" className="ml-1 inline-block group-open:rotate-180">⌄</span>
        </span>
        <span className="shrink-0">{voteCount(election.totalVotes)}</span>
      </summary>
      <ol className="mt-3 max-h-72 space-y-4 overflow-y-auto">
        {election.results.filter(user => user.votes > 0).map(user => (
          <li key={user.userId}>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <Person user={user} />
              <span className="tabular-nums">{voteCount(user.votes)} · <strong>{user.percentage.toLocaleString('el-GR')}%</strong></span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-copper" style={{ width: `${user.percentage}%` }} />
            </div>
          </li>
        ))}
        {election.restrictedVotes > 0 && <li className="text-sm text-gray-600">
          Συνδεθείτε για να δείτε τα υπόλοιπα προφίλ ({voteCount(election.restrictedVotes)}).
        </li>}
      </ol>
    </details>
  );
}

export default function LocationElectionsTab({
  locationId,
  locationType,
  isAuthenticated,
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [votingFor, setVotingFor] = useState(null);
  const [openRole, setOpenRole] = useState(null);

  const {
    data,
    loading,
    error,
    refetch,
  } = useAsyncData(
    async () => {
      const response = await locationElectionAPI.getElections(locationId);
      if (!response?.success) {
        throw new Error(response?.message || 'Αποτυχία φόρτωσης εκλογών.');
      }
      return response;
    },
    [locationId, isAuthenticated],
    { initialData: { elections: [], locationType, canVote: false } }
  );
  const canVote = data?.canVote ?? false;

  const handleCastVote = async (roleKey, candidateUserId) => {
    try {
      setVotingFor(roleKey);
      const response = await locationElectionAPI.castVote(locationId, roleKey, candidateUserId);
      if (!response?.success) {
        throw new Error(response?.message || 'Αποτυχία καταχώρησης ψήφου.');
      }
      toastSuccess(response.message || 'Η ψήφος σας καταχωρήθηκε.');
      setOpenRole(null);
      await refetch();
    } catch (err) {
      toastError(err.message || 'Αποτυχία καταχώρησης ψήφου.');
    } finally {
      setVotingFor(null);
    }
  };

  const handleRemoveVote = async (roleKey) => {
    try {
      setVotingFor(roleKey);
      const response = await locationElectionAPI.removeVote(locationId, roleKey);
      if (!response?.success) {
        throw new Error(response?.message || 'Αποτυχία αφαίρεσης ψήφου.');
      }
      toastSuccess(response.message || 'Η ψήφος σας αφαιρέθηκε.');
      setOpenRole(null);
      await refetch();
    } catch (err) {
      toastError(err.message || 'Αποτυχία αφαίρεσης ψήφου.');
    } finally {
      setVotingFor(null);
    }
  };

  if (loading && !votingFor) {
    return <SkeletonLoader type="list" count={2} />;
  }

  if (error) {
    return <AlertMessage tone="error" message={error} />;
  }

  const isCountry = (data?.locationType || locationType) === 'country';

  const elections = data?.elections || [];
  const completed = elections.filter(role => role.myVote).length;
  const remaining = elections.length - completed;

  return (
    <div className="space-y-4">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-charcoal">Εκλογές</h2>
          {canVote && (
            <span className="text-sm font-semibold text-emerald-800" role="status">
              Ψηφίσατε για {completed} από {elections.length} {elections.length === 1 ? 'θέση' : 'θέσεις'}
            </span>
          )}
        </div>
        {canVote ? (
          <>
            <Link href="/profile#location-politics" className="text-sm font-semibold underline">
              Διαχείριση υποψηφιότητας στις εκλογές της πλατφόρμας
            </Link>
            <div className="flex gap-1" aria-hidden="true">
              {elections.map((role, index) => (
                <div key={role.roleKey} className={`h-1.5 flex-1 rounded-full ${index < completed ? 'bg-emerald-600' : 'bg-gray-200'}`} />
              ))}
            </div>
            <p className="text-sm text-gray-600">
              {!remaining ? 'Έχετε ψηφίσει για όλες τις θέσεις.' : remaining === 1 ? 'Απομένει 1 θέση.' : `Απομένουν ${remaining} θέσεις.`}
            </p>
          </>
        ) : (
          <p className="text-sm text-gray-600">
            {isAuthenticated ? <>Για να ψηφίσετε χρειάζεστε επιβεβαίωση ψηφοφόρου από συντονιστή για αυτή την περιοχή.{' '}
              <Link href="/profile#location-politics" className="font-semibold underline">Δείτε τις δηλώσεις σας</Link>
            </> : 'Συνδεθείτε για να ψηφίσετε.'}
          </p>
        )}
      </header>

      {elections.map(election => {
        const { roleKey, roleTitle, currentHolder, myVote } = election;
        const chosen = canVote && myVote && election.results.find(user => user.userId === myVote.candidateUserId);
        const expanded = openRole === roleKey;
        return (
          <article key={roleKey} className="space-y-3 rounded-2xl border border-brand-border bg-white p-4 text-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-charcoal">{roleTitle}</h3>
              {!currentHolder && <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900">Κενή θέση</span>}
            </div>
            {currentHolder && <Person user={currentHolder} label="Στη θέση σήμερα" />}
            {isAuthenticated && !canVote && myVote && <button type="button" className="py-2 text-red-700 underline" disabled={!!votingFor}
              onClick={() => handleRemoveVote(roleKey)}>Αφαίρεση ψήφου</button>}
            {canVote && (
              <>
                <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 ${myVote ? 'bg-emerald-50 text-emerald-800' : 'bg-orange-50 text-orange-900'}`}>
                  {chosen ? <Person user={chosen} label="✓ Η ψήφος σας" /> : (
                    <span>{myVote ? 'Ο υποψήφιος δεν είναι πλέον διαθέσιμος.' : 'Δεν έχετε ψηφίσει ακόμη.'}</span>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      disabled={!!votingFor}
                      onClick={() => setOpenRole(expanded ? null : roleKey)}
                      className={`rounded-lg px-3 py-2 font-semibold disabled:opacity-60 ${myVote || expanded ? 'bg-white shadow-sm hover:underline' : 'bg-orange-700 text-white hover:bg-orange-800'}`}
                    >
                      {expanded ? 'Ακύρωση' : myVote ? 'Αλλαγή ψήφου' : '+ Επιλογή υποψηφίου'}
                    </button>
                    {myVote && (
                      <button
                        type="button"
                        onClick={() => handleRemoveVote(roleKey)}
                        disabled={!!votingFor}
                        className="py-2 text-gray-600 hover:text-red-700 hover:underline disabled:opacity-60"
                      >
                        Αφαίρεση ψήφου
                      </button>
                    )}
                  </div>
                </div>
                {expanded && <CandidatePicker election={election} busy={!!votingFor} onVote={handleCastVote} />}
              </>
            )}
            <Results election={election} />
            {isCountry && election.roleKey === 'moderator' && (
              <div className="mt-4 border border-blue-200 bg-blue-50 rounded-lg p-4">
                <p className="text-sm font-semibold text-gray-900">🏛️ Εθνικές Θέσεις — Dream Team</p>
                <p className="mt-1 text-sm text-gray-700">
                  Ψηφίστε για Πρόεδρο, Πρωθυπουργό και Πρόεδρο Βουλής στο Dream Team της χώρας.
                </p>
                <div className="mt-3">
                  <Link
                    href="/dream-team"
                    className="inline-flex items-center px-3 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                  >
                    Πήγαινε στο Dream Team →
                  </Link>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

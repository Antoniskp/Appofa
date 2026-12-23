import Link from 'next/link';
import { useTranslations } from 'next-intl';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import Image from 'next/image';
import { UserCircleIcon } from '@heroicons/react/24/outline';
import UserRow from '@/components/user/UserRow';
import LoginLink from '@/components/ui/LoginLink';

export const PEOPLE_TABS = ['users', 'unclaimed'];

const CLAIM_STATUS_BADGES = {
  unclaimed: { label: 'Αδιεκδίκητο', cls: 'bg-amber-100 text-amber-700' },
  pending: { label: 'Σε Αναμονή', cls: 'bg-blue-100 text-blue-700' },
  claimed: { label: 'Επαληθευμένο', cls: 'bg-green-100 text-green-700' },
};

function UnclaimedRow({ person }) {
  const fullName = [person.firstNameNative, person.lastNameNative]
    .filter(v => v?.trim())
    .join(' ')
    .trim() || person.username?.trim() || 'Άγνωστο';
  const claimBadge = CLAIM_STATUS_BADGES[person.claimStatus] || CLAIM_STATUS_BADGES.claimed;
  return (
    <div className="relative flex items-center gap-4 rounded-lg px-4 py-3 hover:bg-gray-50">
      {person.photo
        ? <ExpandablePhoto src={person.photo} name={fullName} className="z-10 rounded-full">
            <Image src={person.photo} alt="" width={80} height={80} unoptimized={person.photo.startsWith('/uploads/')} className="h-10 w-10 rounded-full object-cover" />
          </ExpandablePhoto>
        : <UserCircleIcon className="h-10 w-10 text-gray-300 flex-shrink-0" />
      }
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {person.slug ? (
            <Link href={`/persons/${person.slug}`} className="truncate font-medium text-gray-900 after:absolute after:inset-0 focus-visible:underline">{fullName}</Link>
          ) : <span className="truncate font-medium text-gray-900">{fullName}</span>}
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${claimBadge.cls}`}>{claimBadge.label}</span>
        </div>
        {person.username && <p className="text-xs text-gray-500">@{person.username}</p>}
      </div>
    </div>
  );
}

export function PeopleList({ tab, entities, isAuthenticated }) {
  const members = tab === 'users';
  const count = members ? entities.usersCount : entities.unclaimedCount;
  const rows = entities[tab];
  if (!count) {
    return <p className="text-center text-gray-500 py-8">{members
      ? 'Δεν έχουν συνδεθεί ακόμη μέλη με την περιοχή.'
      : 'Δεν υπάρχουν αδιεκδίκητα πρόσωπα σε αυτή την τοποθεσία.'}</p>;
  }
  if (!isAuthenticated) {
    return (
      <div className="py-4">
        <p className="text-sm text-gray-600 mb-4">
          {members
            ? `Συνδέσου για να δεις ${count} μέλη από αυτή την περιοχή.`
            : `Συνδέσου για να δεις ${count} αδιεκδίκητα προφίλ από αυτή την περιοχή.`}
        </p>
        <div className="flex gap-3">
          <LoginLink className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
            Σύνδεση
          </LoginLink>
          <Link href="/register" className="inline-flex items-center px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors">
            Εγγραφή
          </Link>
        </div>
      </div>
    );
  }
  if (!rows.length) {
    return <p className="text-sm text-gray-600">{members ? 'Δεν υπάρχουν ορατά μέλη.' : 'Δεν υπάρχουν ορατά πρόσωπα.'}</p>;
  }
  return (
    <div className="space-y-1 border border-gray-200 rounded-md divide-y divide-gray-100">
      {rows.map(person => members
        ? <UserRow key={person.id} user={person} />
        : <UnclaimedRow key={person.id} person={person} />)}
    </div>
  );
}

export default function MunicipalPeople({ entities, isAuthenticated, activeTab, loading }) {
  const t = useTranslations('municipality');
  return (
    <section id="location-people" aria-labelledby="location-people-title" className="scroll-mt-24 border-t border-slate-200 pt-4">
      <h3 id="location-people-title" className="font-semibold">{t('localPeople')}</h3>
      {PEOPLE_TABS.map(tab => (
        <details key={tab} open={activeTab === tab}>
          <summary className="cursor-pointer py-3 text-sm font-semibold text-blue-800">
            {tab === 'users' ? t('communityMembers') : t('unclaimedProfiles')}
            {!loading && ` (${entities[tab + 'Count']})`}
          </summary>
          {loading ? <p role="status">{t('loadingActivity')}</p> : (
            <PeopleList tab={tab} entities={entities} isAuthenticated={isAuthenticated} />
          )}
        </details>
      ))}
    </section>
  );
}

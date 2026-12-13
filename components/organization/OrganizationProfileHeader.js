'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  AcademicCapIcon, BuildingLibraryIcon, BuildingOffice2Icon, BriefcaseIcon, FlagIcon,
  HomeModernIcon, MapPinIcon, PencilSquareIcon, UserPlusIcon, ChevronDownIcon, EllipsisHorizontalIcon,
} from '@heroicons/react/24/outline';
import { CheckBadgeIcon } from '@heroicons/react/24/solid';
import OrgAvatar from './OrgAvatar';

const typeIcons = {
  company: BriefcaseIcon,
  institution: BuildingLibraryIcon,
  school: AcademicCapIcon,
  university: AcademicCapIcon,
  party: FlagIcon,
  block: HomeModernIcon,
};

const primaryLabels = {
  tab_roles: 'profile_people',
  tab_positions: 'profile_positions',
  tab_info: 'tab_info',
  tab_members: 'tab_members',
};

function ProfileNavigation({ tabs, activeTab, onSelect }) {
  const t = useTranslations('organizations');
  const menu = useRef(null);
  const moreActive = !primaryLabels[activeTab];
  const tabClass = 'flex min-h-12 items-center gap-1 border-b-[3px] border-transparent pt-1 text-[13px] font-semibold text-stone-600 hover:text-copper aria-[current=true]:border-copper aria-[current=true]:text-blue-600 sm:text-sm';

  useEffect(() => {
    const dismiss = event => {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, []);

  function closeMenu() {
    menu.current.open = false;
    menu.current.querySelector('summary').focus({ preventScroll: true });
  }

  return (
    <nav aria-labelledby="organization-name"
      className="sticky top-0 z-30 flex items-center justify-between gap-1 border-b border-brand-border bg-white px-3 sm:justify-start sm:gap-8 sm:px-7">
      {Object.entries(primaryLabels).map(([key, label]) => (
        <button key={key} type="button" aria-current={activeTab === key || undefined}
          className={`${tabClass} ${key === 'tab_members' ? 'hidden sm:flex' : ''}`}
          onClick={() => onSelect(key)}>
          {t(label)}
        </button>
      ))}
      <details ref={menu} className="group relative sm:ml-auto"
        onKeyDown={event => { if (event.key === 'Escape') closeMenu(); }}>
        <summary aria-current={moreActive || undefined}
          className={`${tabClass} min-w-10 cursor-pointer list-none justify-center [&::-webkit-details-marker]:hidden ${activeTab === 'tab_members' ? 'max-sm:border-copper max-sm:text-blue-600' : ''}`}>
          <span className="sr-only sm:not-sr-only">{t('profile_more')}</span>
          <EllipsisHorizontalIcon className="h-6 w-6 sm:hidden" />
          <ChevronDownIcon className="hidden h-4 w-4 group-open:rotate-180 sm:block" />
        </summary>
        <div className="absolute right-0 top-full max-h-[60dvh] w-60 overflow-y-auto rounded-xl border border-brand-border bg-white p-1.5 shadow-lg">
          {tabs.filter(key => !primaryLabels[key] || key === 'tab_members').map(key => (
            <button type="button" key={key} aria-current={activeTab === key || undefined}
              className={`min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-ivory aria-[current=true]:bg-ivory aria-[current=true]:font-semibold aria-[current=true]:text-blue-600 ${key === 'tab_members' ? 'sm:hidden' : ''}`}
              onClick={() => { closeMenu(); onSelect(key); }}>
              {t(key)}
            </button>
          ))}
        </div>
      </details>
    </nav>
  );
}

export default function OrganizationProfileHeader({
  organization, canEdit, canClaim, claimSubmitted, showMembership, counts, tabs, activeTab, openSection,
}) {
  const t = useTranslations('organizations');
  const Icon = typeIcons[organization.type] || BuildingOffice2Icon;
  const party = organization.type === 'party';
  const metrics = [
    ['tab_positions', 'profile_positions', 'summary_positions', counts.positions],
    ['tab_members', 'tab_members', 'summary_active_members', counts.members],
    ['tab_roles', 'summary_roles', 'summary_roles', counts.roles],
    ['tab_info', 'summary_branches', 'summary_branches', counts.branches],
  ];

  return (
    <>
      <header className="space-y-4 p-4 pb-2 sm:p-7 sm:pb-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <OrgAvatar org={organization} expandable size="h-16 w-16 sm:h-24 sm:w-24" fallback={
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-ivory text-copper sm:h-24 sm:w-24">
              <Icon className="h-8 w-8 sm:h-11 sm:w-11" />
            </div>
          } />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-blue-600">
              {t(`type_${organization.type}`)}
              {!organization.isPublic && <span className="text-stone-600"> · {t('private_badge')}</span>}
            </p>
            <h1 id="organization-name" className="my-1 text-xl font-bold tracking-tight text-charcoal [overflow-wrap:anywhere] sm:text-3xl">
              {organization.name}
              {organization.isVerified && (
                <span title={t('verified_badge')} className="ml-1.5 inline-block align-middle text-copper">
                  <CheckBadgeIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                  <span className="sr-only">{t('verified_badge')}</span>
                </span>
              )}
            </h1>
            {organization.location && (
              <Link href={`/locations/${organization.location.slug}`} className="inline-flex items-center gap-1 text-sm text-stone-600 hover:text-copper hover:underline">
                <MapPinIcon className="h-4 w-4 shrink-0" />{organization.location.name}
              </Link>
            )}
          </div>
          {(showMembership || canEdit || canClaim) && (
            <div className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:max-w-[40%]">
              {showMembership && (
                <button type="button" onClick={() => openSection('tab_members')}
                  aria-label={party ? t('party_membership_for', { party: organization.name }) : undefined}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700">
                  <UserPlusIcon className="h-5 w-5 shrink-0" />{t(party ? 'party_membership' : 'profile_membership')}
                </button>
              )}
              {canEdit && (
                <Link href={`/admin/organizations?edit=${organization.id}`} className="btn-secondary text-sm">
                  <PencilSquareIcon className="h-4 w-4" />{t('edit')}
                </Link>
              )}
              {canClaim && (
                <Link href={`/organizations/${organization.slug}/claim`} className="inline-flex min-h-10 items-center justify-center gap-1 text-sm text-blue-700 hover:underline">
                  <CheckBadgeIcon className="h-4 w-4 shrink-0" />{t('claim_organization')}
                </Link>
              )}
            </div>
          )}
        </div>
        {organization.description && activeTab !== 'tab_info' && (
          <p className="line-clamp-2 max-w-prose text-sm leading-relaxed text-stone-600 [overflow-wrap:anywhere] sm:text-base">{organization.description}</p>
        )}
        {claimSubmitted && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{t('claim_submitted_notice')}</p>}
        <div className="grid grid-cols-[repeat(3,1fr)_minmax(5rem,1fr)] divide-x divide-brand-border rounded-xl bg-ivory py-2">
          {metrics.map(([tab, label, fullLabel, value]) => (
            <button type="button" key={tab} onClick={() => openSection(tab)}
              aria-label={`${t(fullLabel)} ${value ?? '—'}`}
              className="group flex min-h-12 min-w-0 flex-col items-center justify-start px-0.5 sm:py-1">
              <strong className="text-lg tabular-nums text-charcoal group-hover:text-copper sm:text-2xl">{value ?? '—'}</strong>
              <span className="max-w-full text-[11px] text-stone-600 group-hover:underline [overflow-wrap:anywhere] sm:text-sm">
                <span className="sm:hidden">{t(label)}</span><span className="hidden sm:inline">{t(fullLabel)}</span>
              </span>
            </button>
          ))}
        </div>
      </header>
      <div id="organization-sections" />
      <ProfileNavigation tabs={tabs} activeTab={activeTab} onSelect={openSection} />
    </>
  );
}

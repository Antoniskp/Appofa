'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import RolePersonPhoto from '@/components/organization/RolePersonPhoto';
import { locationRoleAPI } from '@/lib/api';
import { UserCircleIcon } from '@heroicons/react/24/outline';

function getAssignmentsLabel(count) {
  return `${count} ${count === 1 ? 'ανάθεση' : 'αναθέσεις'}`;
}

export function isGreekMepSection(location, section) {
  return location.type === 'country' && location.slug === 'greece' &&
    section.type === 'official_links' && section.title === 'Ευρωβουλευτές της Ελλάδας (2024–2029)';
}

export function RepresentativeDirectories({ location }) {
  if (location.type !== 'country' || location.slug !== 'greece') return null;

  const linkClass = 'flex min-h-11 items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 hover:underline';
  return (
    <nav aria-label="Περισσότεροι εκπρόσωποι" className="grid gap-3 sm:grid-cols-3">
      <Link href="/citizen-help/government-positions#ministers" className={linkClass}>
        Υπουργοί <span aria-hidden="true">→</span>
      </Link>
      <Link href="/parliamentarians" className={linkClass}>
        Βουλευτές <span aria-hidden="true">→</span>
      </Link>
      <Link href="/europarliamentarians" className={linkClass}>
        Ευρωβουλευτές <span aria-hidden="true">→</span>
      </Link>
    </nav>
  );
}

/**
 * LocationRoles — public display of assigned role holders for a location.
 *
 * Only shows roles that have an assignee (person or user).
 * Unassigned slots are not rendered on the public page.
 */
export default function LocationRoles({
  locationId,
  municipalText,
  compact = false,
  showEmptyState = false,
  canManageLocations = false,
  onEdit,
}) {
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!locationId) return;
    locationRoleAPI.getRoles(locationId)
      .then((res) => {
        if (res?.success) {
          // Only keep roles that have at least one assignment
          const assigned = (res.roles || []).filter(
            (r) => {
              if (r.repeatable) return Array.isArray(r.assignments) && r.assignments.some((a) => a?.userId);
              return r.assignment && (r.assignment.personId || r.assignment.userId);
            }
          );
          setRoles(assigned);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [locationId]);

  if (loading) return null;

  if (municipalText) {
    const members = roles.flatMap(role => (role.repeatable ? role.assignments : [role.assignment])
      .filter(item => item?.user && item.isActive !== false)
      .map(item => ({ key: role.key, user: item.user })));
    const renderMember = ({ key, user }) => {
      const name = [user.firstNameNative, user.lastNameNative].filter(Boolean).join(' ') || user.username;
      return (
        <li key={`${key}-${user.id}`} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <RolePersonPhoto person={user} name={name} compact />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block text-slate-600">{municipalText(key)}</span>
            <Link href={user.slug ? `/persons/${user.slug}` : `/users/${user.username || user.id}`}
              className="font-semibold text-blue-800 hover:underline">
              {name}
            </Link>
          </div>
        </li>
      );
    };
    const grid = 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3';
    const officers = members.filter(member => member.key !== 'municipal_council');
    const council = members.filter(member => member.key === 'municipal_council');
    return (
      <div>
        {officers.length > 0 && <ul className={grid}>{officers.map(renderMember)}</ul>}
        {council.length > 0 && (
          <details>
            <summary className="cursor-pointer py-3 text-sm font-semibold text-blue-800">{municipalText('council')} ({council.length})</summary>
            <ul className={grid}>{council.map(renderMember)}</ul>
          </details>
        )}
        {!members.length && <p className="text-sm text-slate-600">{municipalText('noRepresentatives')}</p>}
        {canManageLocations && onEdit && <button type="button" className="min-h-11 text-sm font-semibold text-blue-700" onClick={onEdit}>{municipalText('editRepresentatives')}</button>}
      </div>
    );
  }

  const flattenedRoles = roles.flatMap((role) => {
    if (role.repeatable) {
      return (role.assignments || [])
        .filter((assignment) => assignment?.userId)
        .map((assignment, idx) => ({
          key: `${role.key}-${assignment.id || assignment.userId}-${idx}`,
          title: role.title,
          assignment,
        }));
    }

    return [{
      key: role.key,
      title: role.title,
      assignment: role.assignment,
    }];
  });

  if (flattenedRoles.length === 0) {
    if (!showEmptyState || compact) return null;

    return (
      <div className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center">
        <h3 className="text-base font-semibold text-gray-900">Δεν έχουν οριστεί ακόμη ρόλοι</h3>
        <p className="mt-2 text-sm leading-6 text-gray-600">
          Δεν υπάρχει ακόμη καταγεγραμμένος εκπρόσωπος ή αξιωματούχος για αυτή την τοποθεσία.
        </p>
        {canManageLocations && typeof onEdit === 'function' ? (
          <button
            type="button"
            onClick={onEdit}
            className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            Προσθήκη ρόλων
          </button>
        ) : (
          <p className="mt-3 text-sm text-gray-500">
            Όταν προστεθούν ρόλοι ή εκπρόσωποι, θα εμφανιστούν εδώ.
          </p>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="text-sm text-gray-700">
        <p className="font-semibold text-gray-800 mb-1">Αξιωματούχοι</p>
        <ul className="space-y-0.5">
          {flattenedRoles.map((role) => {
            const { assignment } = role;
            const user = assignment?.user;
            const name = user?.firstNameNative
              ? `${user.firstNameNative} ${user.lastNameNative || ''}`.trim()
              : user?.username;
            const profileSlug = user?.slug;
            return (
              <li key={role.key} className="flex items-center gap-1">
                <span className="text-gray-500">{role.title}:</span>
                {profileSlug ? (
                  <Link href={`/persons/${profileSlug}`} className="text-blue-600 hover:underline truncate">
                    {name}
                  </Link>
                ) : (
                  <span className="truncate">{name}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-gray-900">Αξιωματούχοι Τοποθεσίας</h3>
        <span className="text-xs font-medium text-gray-500">{getAssignmentsLabel(flattenedRoles.length)}</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {flattenedRoles.map((role) => {
          const { assignment } = role;
          const user = assignment?.user;
          const photo = user?.photo || user?.avatar;
          const name = user?.firstNameNative
            ? `${user.firstNameNative} ${user.lastNameNative || ''}`.trim()
            : user?.username;
          const profileSlug = user?.slug;
          const profileHref = profileSlug ? `/persons/${profileSlug}` : null;

          return (
            <div key={role.key} className="rounded-xl border border-gray-200 bg-gray-50/60 p-3">
              <div className="mb-2">
                <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-blue-700">
                  {role.title}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {photo ? (
                  <Image
                    src={photo}
                    alt={name}
                    width={88}
                    height={88}
                    className="w-11 h-11 rounded-full object-cover flex-shrink-0"
                  />
                ) : (
                  <UserCircleIcon className="w-11 h-11 text-gray-400 flex-shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  {profileHref ? (
                    <Link href={profileHref} className="text-sm font-semibold text-blue-700 hover:underline truncate block">
                      {name}
                    </Link>
                  ) : (
                    <p className="text-sm font-semibold text-gray-800 truncate">{name}</p>
                  )}
                  <>{user?.username && user.username.toLowerCase() !== 'unknown' && <p className="text-xs text-gray-500 truncate">@{user.username}</p>}</>
                </div>
              </div>
              {assignment.termStart ? (
                <p className="mt-2 text-xs text-gray-600">Έναρξη θητείας · <time dateTime={assignment.termStart}>{new Date(assignment.termStart).toLocaleDateString('el-GR', { timeZone: 'UTC' })}</time></p>
              ) : assignment.updatedAt && (
                <p className="mt-2 text-xs text-gray-600">Ενημέρωση καταχώρισης · <time dateTime={assignment.updatedAt}>{new Date(assignment.updatedAt).toLocaleDateString('el-GR')}</time></p>
              )}
              {user?.bio && (
                <p className="mt-3 text-sm leading-5 text-gray-600 line-clamp-3">{user.bio}</p>
              )}
              {profileHref && (
                <Link
                  href={profileHref}
                  className="mt-3 inline-flex items-center rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                >
                  Προβολή προφίλ
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

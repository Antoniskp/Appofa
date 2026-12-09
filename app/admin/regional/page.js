'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminLayout from '@/components/admin/AdminLayout';
import LocationModeratorManager from '@/components/locations/LocationModeratorManager';
import LocationSectionManager from '@/components/LocationSectionManager';
import LocationSelector from '@/components/ui/LocationSelector';
import ProtectedRoute from '@/components/ProtectedRoute';
import { useAsyncData } from '@/hooks/useAsyncData';
import { locationAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const roles = ['admin', 'regional_admin'];
const locationTypes = ['prefecture', 'electoral_district', 'municipality'];
const linkStyle = 'font-medium text-blue-700 hover:underline';
const buttonStyle = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50';

function AssignRegionalAdmins() {
  const t = useTranslations('regionalAdmin');
  const tCalendar = useTranslations('calendar');
  const [type, setType] = useState('prefecture');
  const [locationId, setLocationId] = useState(null);
  return (
    <AdminLayout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <AdminHeader title={t('regionalAdmins')} subtitle={t('assignmentInstructions')} />
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-5 grid gap-3 sm:grid-cols-[12rem_1fr]">
            <label className="block text-sm font-medium text-gray-700">
              {t('locationType')}
              <select value={type} onChange={(event) => {
                setLocationId(null);
                setType(event.target.value);
              }} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2">
                {locationTypes.map(value => <option key={value} value={value}>{t(`types.${value}`)}</option>)}
              </select>
            </label>
            <div className="text-sm font-medium text-gray-700">
              <label htmlFor="regional-assignment-location" className="mb-1 block">{t('location')}</label>
              <LocationSelector id="regional-assignment-location" key={type} filterType={type} value={locationId}
                onChange={setLocationId} placeholder={t('selectLocation')} labels={tCalendar.raw('locationPicker')} searchOnServer />
            </div>
          </div>
          {locationId && (
            <LocationModeratorManager key={locationId} locationId={locationId} roleKey="regional_admin" />
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

function RegionalLocation({ location }) {
  const t = useTranslations('regionalAdmin');
  const locale = useLocale();
  const { user } = useAuth();
  const [panel, setPanel] = useState(null);
  const href = `/locations/${encodeURIComponent(location.slug || location.id)}`;
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link className={linkStyle} href={href}>{(locale === 'el' && location.name_local) || location.name}</Link>
          <p className="text-sm text-gray-600">{t(`types.${location.type}`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link className={linkStyle} href={`${href}/improve?view=review`}>
            {t('contributions', { count: location.pendingContributions })}
          </Link>
          <button type="button" className={buttonStyle} aria-expanded={panel === 'sections'} onClick={() => setPanel(panel === 'sections' ? null : 'sections')}>
            {t(panel === 'sections' ? 'closeSections' : 'editSections')}
          </button>
          {location.canDelegate && (
            <button type="button" className={buttonStyle} aria-expanded={panel === 'assignments'}
              onClick={() => setPanel(panel === 'assignments' ? null : 'assignments')}>
              {t(panel === 'assignments' ? 'closeAssignments' : 'manageAssignments')}
            </button>
          )}
        </div>
      </div>
      {panel === 'sections' && <div className="mt-4 border-t border-gray-200 pt-4"><LocationSectionManager locationId={location.id} /></div>}
      {panel === 'assignments' && location.canDelegate && (
        <div className="mt-4 border-t border-gray-200 pt-4">
          <LocationModeratorManager locationId={location.id} roleKey="regional_admin" delegateId={user.id} />
        </div>
      )}
    </li>
  );
}

function RegionalDashboard({ view, setView }) {
  const t = useTranslations('regionalAdmin');
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useAsyncData(
    () => locationAPI.getRegionalAdminDashboard({ view, page }),
    [view, page],
  );

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <AdminHeader title={t('title')} subtitle={t('dashboardDescription')} />
      <div className="mb-4 flex flex-wrap gap-2">
        {['locations', 'events'].map(option => (
          <button key={option} type="button" aria-pressed={view === option} className={view === option
            ? 'rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white' : buttonStyle}
            onClick={() => setView(option)}>
            {t(option)}
          </button>
        ))}
      </div>
      {loading && <p role="status">{t('loading')}</p>}
      {error && <p className="text-red-700" role="alert">{t('loadError')} <button className="underline" onClick={refetch}>{t('retry')}</button></p>}
      {!loading && !error && data && (
        <>
          {data.items.length === 0 && <p className="rounded-xl border border-gray-200 bg-white p-4">{t(view === 'events' ? 'noEvents' : 'noLocations')}</p>}
          <ul className="space-y-3">
            {view === 'locations' ? data.items.map(location => <RegionalLocation key={location.id} location={location} />)
              : data.items.map(event => (
                <li key={event.id} className="rounded-xl border border-gray-200 bg-white p-4">
                  <Link className={linkStyle} href={`/events/${event.id}`}>{event.title}</Link>
                  <p className="mt-1 text-sm text-gray-600">
                    {(locale === 'el' && event.location.name_local) || event.location.name}
                    {' · '}
                    <time dateTime={event.start}>{new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium', timeZone: event.allDay ? 'UTC' : event.timezone,
                    }).format(new Date(event.start))}</time>
                  </p>
                </li>
              ))}
          </ul>
          {(page > 1 || data.totalPages > 1) && (
            <nav aria-label={t('pagination')} className="mt-4 flex items-center justify-between gap-2">
              <button type="button" className={buttonStyle} disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('previous')}</button>
              <button type="button" className={buttonStyle} disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>{t('next')}</button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}

export default function RegionalAdminPage() {
  const { user } = useAuth();
  const [view, setView] = useState('locations');
  return (
    <ProtectedRoute allowedRoles={roles}>
      {user?.role === 'admin' ? <AssignRegionalAdmins /> : <RegionalDashboard key={`${user?.id}:${view}`} view={view} setView={setView} />}
    </ProtectedRoute>
  );
}

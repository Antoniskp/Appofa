'use client';

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { buildAuthPath } from '@/lib/auth-redirect';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRightIcon, Bars3Icon, CalendarDaysIcon, ClockIcon, FunnelIcon, MapPinIcon,
} from '@heroicons/react/24/outline';
import { calendarAPI } from '@/lib/api/calendar';
import { useAuth } from '@/lib/auth-context';
import { useAsyncData } from '@/hooks/useAsyncData';
import LocationSelector from '@/components/ui/LocationSelector';
import CalendarPill from './CalendarPill';
import CalendarSubscriptions from './CalendarSubscriptions';
import { CALENDAR_CATEGORIES } from '@/lib/calendar/categories';
import { calendarEntryDays, localDateTime, shiftDate } from '@/lib/calendar/dates';
import { mapLayerHref } from '@/lib/map-layers';

const CATEGORY_STYLES = {
  community: { dot: 'bg-emerald-700', label: 'bg-emerald-50 text-emerald-900' },
  meeting: { dot: 'bg-sky-700', label: 'bg-sky-50 text-sky-900' },
  culture: { dot: 'bg-fuchsia-700', label: 'bg-fuchsia-50 text-fuchsia-900' },
  action: { dot: 'bg-rose-700', label: 'bg-rose-50 text-rose-900' },
  borrowers: { dot: 'bg-teal-800', label: 'bg-teal-100 text-teal-950' },
  other: { dot: 'bg-slate-600', label: 'bg-slate-100 text-slate-800' },
  benefits: { dot: 'bg-amber-700', label: 'bg-amber-50 text-amber-900' },
  elections: { dot: 'bg-violet-700', label: 'bg-violet-50 text-violet-900' },
  polls: { dot: 'bg-cyan-700', label: 'bg-cyan-50 text-cyan-900' },
  'name-days': { dot: 'bg-indigo-700', label: 'bg-indigo-50 text-indigo-900' },
  celebrations: { dot: 'bg-teal-700', label: 'bg-teal-50 text-teal-900' },
};
const VIEW_OPTIONS = [
  { value: 'month', Icon: CalendarDaysIcon },
  { value: 'list', Icon: Bars3Icon },
];
const FOCUS_RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-copper';
const SECONDARY_BUTTON = `inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold text-blue-700 hover:bg-ivory ${FOCUS_RING}`;
const subscribeToCalendarDate = () => () => {};

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || value < '1000-01-02' || value > '9999-12-29') return '';
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

function NextEventButton({ knownDay, from, filters, onJump }) {
  const t = useTranslations('calendar');
  const [status, setStatus] = useState('');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  async function jump() {
    if (knownDay) {
      onJump(knownDay);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setStatus('loading');
    try {
      const { day } = await calendarAPI.nextDay({ ...filters, from }, controller.signal);
      if (controller.signal.aborted) return;
      if (day) onJump(day);
      else setStatus('noNextEvent');
    } catch {
      if (!controller.signal.aborted) setStatus('nextEventError');
    }
  }

  return <div className="space-y-2">
    {status !== 'noNextEvent' && <button type="button" disabled={status === 'loading'} onClick={jump}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-border px-3 text-sm font-semibold text-blue-700 hover:border-copper hover:bg-ivory disabled:opacity-60 ${FOCUS_RING}`}>
      {t(status === 'loading' ? status : 'jumpToNextEvent')}
      <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
    </button>}
    {['noNextEvent', 'nextEventError'].includes(status) && <p role="status" className="text-sm text-gray-600">{t(status)}</p>}
  </div>;
}

export default function CalendarView(props) {
  return <Suspense><CalendarSession {...props} /></Suspense>;
}

function CalendarSession(props) {
  const { user, loading } = useAuth();
  return <CalendarContent key={user?.id ?? 'guest'} {...props} user={user} authLoading={loading} />;
}

function CalendarContent({ locationId: fixedLocationId, fixedCategory, municipal = false, title, intro, initialToday, user, authLoading }) {
  const t = useTranslations('calendar');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [localParams, setLocalParams] = useState(() =>
    municipal && typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches ? 'mode=list' : ''
  );
  const [topicsOpen, setTopicsOpen] = useState(false);
  const embedded = Boolean(fixedLocationId || fixedCategory);
  const params = new URLSearchParams(embedded ? localParams : searchParams.toString());
  const getToday = () => fixedLocationId ? new Date().toLocaleDateString('en-CA') : localDateTime(Date.now(), 'Europe/Athens').slice(0, 10);
  const today = useSyncExternalStore(subscribeToCalendarDate, getToday, () => initialToday ?? getToday());
  const currentMonth = today.slice(0, 7);
  const rawMonth = params.get('month');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth || '') && Number(rawMonth.slice(0, 4)) >= 1000 ? rawMonth : currentMonth;
  const locationId = /^\d+$/.test(params.get('location') || '') ? params.get('location') : '';
  const descendants = params.get('descendants') === 'true';
  const requestedMode = params.get('mode');
  const requestedPeriod = params.get('period');
  const hasListPeriod = ['upcoming', 'past', 'month'].includes(requestedPeriod);
  const selectedDay = params.get('day') || '';
  const defaultList = !fixedLocationId && !rawMonth && !selectedDay;
  const mode = requestedMode === 'month' || (requestedMode !== 'list' && !hasListPeriod && !defaultList) ? 'month' : 'list';
  const firstDate = fixedLocationId ? '' : validDate(params.get('date'));
  const through = firstDate && validDate(params.get('through'));
  const finalDate = through && through >= firstDate && Date.parse(through) - Date.parse(firstDate) <= 30 * 86400000
    ? through : firstDate;
  const dateRange = mode === 'list' && firstDate;
  const period = dateRange ? 'dates' : hasListPeriod ? requestedPeriod : 'upcoming';
  const view = ['mine', 'review'].includes(params.get('view')) ? params.get('view') : 'public';
  const requestedBrowseCategories = (params.get('categories') || params.get('category') || '').split(',');
  const browseCategories = CALENDAR_CATEGORIES.filter(category => requestedBrowseCategories.includes(category));
  const browseCategoryParam = fixedCategory || browseCategories.join(',');
  const scope = params.get('calendar');
  const personalRequested = !fixedLocationId && !browseCategoryParam && !locationId && view === 'public' &&
    (scope === 'personal' || (!scope && (params.has('showCategories') || params.has('showLocations'))));
  const hasPersonalCalendar = Boolean(user && !embedded);
  const personal = hasPersonalCalendar && personalRequested;
  const waitingForAuth = !fixedLocationId && authLoading && (personalRequested || view !== 'public');
  const showBrowseFilters = !fixedCategory && !personal && !waitingForAuth;
  const page = Math.max(1, Math.min(100000, Math.floor(Number(params.get('page'))) || 1));
  const agendaHeading = useRef(null);
  const pendingJump = useRef('');
  function update(changes, { navigate = false } = {}) {
    const next = new URLSearchParams(embedded ? localParams : window.location.search);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === '' || value === false || value == null) next.delete(key);
      else next.set(key, String(value));
    });
    if (embedded) {
      setLocalParams(next.toString());
      return;
    }
    const href = window.location.pathname + (next.size ? '?' + next : '') + window.location.hash;
    if (navigate) router.push(href, { scroll: false });
    else window.history.pushState(null, '', href);
  }
  const setPage = value => update({ page: value });
  const setSelectedDay = value => update({ day: value });
  const selectedLocation = fixedLocationId || locationId;
  const filtered = Boolean(browseCategories.length || locationId || (user && view !== 'public') || (selectedLocation && descendants));
  const clearFilters = () => update({ category: '', categories: '', location: '', view: '', descendants: '', page: '' });
  function setBrowseCategories(values) {
    update({ category: values.length === 1 ? values[0] : '', categories: values.length > 1 ? values.join(',') : '', page: '' });
  }
  const canFollow = Boolean(user && fixedCategory);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [followingError, setFollowingError] = useState(false);
  const { data: subscriptions, loading: subscriptionsLoading, error: subscriptionsError, setData: setSubscriptions, refetch: reloadSubscriptions } =
    useAsyncData(async () => hasPersonalCalendar || canFollow ? (await calendarAPI.subscriptions()).data : null, [hasPersonalCalendar, canFollow]);
  const following = subscriptions?.categories.includes(fixedCategory);
  async function toggleFollowing() {
    setFollowingBusy(true);
    setFollowingError(false);
    try {
      const { data } = await calendarAPI.setSubscription({ category: fixedCategory, subscribed: !following });
      setSubscriptions(data);
    } catch {
      setFollowingError(true);
    } finally {
      setFollowingBusy(false);
    }
  }
  const requestedCategories = params.get('showCategories')?.split(',') || [];
  const requestedLocations = params.get('showLocations')?.split(',') || [];
  const selected = {
    showCategories: (subscriptions?.categories || []).filter(value => requestedCategories.includes(value)),
    showLocations: (subscriptions?.locations || []).map(location => String(location.id)).filter(value => requestedLocations.includes(value)),
  };
  const categories = selected.showCategories.join(',');
  const locationIds = selected.showLocations.join(',');
  const noSources = personal && !categories && !locationIds;
  function toggleSource(key, value, enabled) {
    const current = new URLSearchParams(window.location.search);
    const values = new Set(current.get(key)?.split(',') || []);
    if (values.has(value) === enabled) return;
    if (enabled) values.add(value);
    else values.delete(value);
    update({ [key]: [...values].join(','), page: '' });
  }
  function unsubscribeSource({ category, locationId }) {
    if (category) toggleSource('showCategories', category, false);
    else toggleSource('showLocations', String(locationId), false);
  }
  const [response, setResponse] = useState(null);
  const [retry, setRetry] = useState(0);
  const effectiveView = user ? view : 'public';
  const calendarFilters = useMemo(() => personal ? {
    ...(categories ? { categories } : {}),
    ...(locationIds ? { locationIds } : {}),
  } : {
    view: effectiveView,
    ...(browseCategoryParam ? { categories: browseCategoryParam } : {}),
    ...(selectedLocation ? { locationId: selectedLocation, descendants } : {}),
    ...(effectiveView === 'public' && !selectedLocation && !fixedCategory ? { localEvents: 'account' } : {}),
  }, [personal, categories, locationIds, effectiveView, browseCategoryParam, selectedLocation, descendants, fixedCategory]);
  const eventParams = new URLSearchParams();
  if (selectedLocation) eventParams.set('locationId', selectedLocation);
  if (fixedCategory) eventParams.set('category', fixedCategory);
  const eventFormHref = '/events/new' + (eventParams.size ? '?' + eventParams : '');
  const addHref = user ? eventFormHref : buildAuthPath('/login', eventFormHref);
  const monthView = mode === 'month' || period === 'month';
  const [year, number] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, number - 1, 1));
  const end = new Date(Date.UTC(year, number, 1));
  const requestEnabled = !waitingForAuth && !noSources;
  const requestKey = JSON.stringify([month, monthView, dateRange, finalDate, period, calendarFilters, page, retry]);
  const currentResponse = requestEnabled && response?.key === requestKey ? response : null;
  const result = currentResponse?.result;
  const error = currentResponse?.error;
  const loading = waitingForAuth || (requestEnabled && !currentResponse);

  useEffect(() => {
    if (!requestEnabled) return;
    const controller = new AbortController();
    const [y, m] = month.split('-').map(Number);
    const now = Date.now();
    const range = monthView ? {
      start: new Date(Date.UTC(y, m - 1, 1) - 86400000).toISOString(),
      end: new Date(Date.UTC(y, m, 2)).toISOString(), complete: true,
    } : dateRange ? {
      start: `${shiftDate(dateRange, -1)}T00:00:00Z`,
      end: `${shiftDate(finalDate, 2)}T00:00:00Z`, complete: true,
    } : {
      start: new Date(period === 'past' ? now - 365 * 86400000 : now).toISOString(),
      end: new Date(period === 'past' ? now : now + 365 * 86400000).toISOString(), period,
    };
    calendarAPI.list({ ...range, ...calendarFilters, page: range.complete ? 1 : page }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResponse({ key: requestKey, result: { ...data, month } }); })
      .catch(e => { if (!controller.signal.aborted) setResponse({ key: requestKey, error: e.message }); });
    return () => controller.abort();
  }, [requestEnabled, requestKey, month, monthView, dateRange, finalDate, period, calendarFilters, page]);

  const days = Array.from({ length: Math.round((end - start) / 86400000) },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const datedEntries = useMemo(() => (result?.data || []).map(entry => ({ ...entry, ...calendarEntryDays(entry) })), [result]);
  const firstVisibleDay = monthView ? days[0] : dateRange;
  const lastVisibleDay = monthView ? days.at(-1) : finalDate;
  const entries = firstVisibleDay
    ? datedEntries.filter(entry => entry.firstDay <= lastVisibleDay && entry.lastDay >= firstVisibleDay)
    : datedEntries;
  const forDay = day => entries.filter(entry => entry.firstDay <= day && entry.lastDay >= day);
  const activeDay = days.includes(selectedDay) ? selectedDay : today.startsWith(`${month}-`) ? today : days[0];
  const dayEventHref = eventFormHref + '&date=' + activeDay;
  const agenda = mode === 'month' ? forDay(activeDay) : [];
  const nextDayInMonth = mode === 'month' && !agenda.length
    ? days.find(day => day > activeDay && forDay(day).some(entry => entry.status !== 'cancelled'))
    : null;
  const monthCategories = CALENDAR_CATEGORIES.filter(value => entries.some(entry => entry.category === value));
  const loadedMonth = result?.month;
  useEffect(() => {
    if (loading || loadedMonth !== month || pendingJump.current !== activeDay || !agendaHeading.current) return;
    agendaHeading.current.focus();
    pendingJump.current = '';
  }, [activeDay, loadedMonth, loading, month]);

  const formatDay = day => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const tomorrow = shiftDate(today, 1);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const saturday = shiftDate(today, weekday === 0 ? -1 : 6 - weekday);
  const sunday = shiftDate(saturday, 1);
  const dateShortcuts = [
    { key: 'today', start: today, end: today },
    { key: 'tomorrow', start: tomorrow, end: tomorrow },
    { key: 'weekend', start: saturday, end: sunday },
  ];
  function selectDateRange(start, end) {
    // Let the router commit the new date even if it is still restoring a history entry.
    update({ date: start, through: end === start ? '' : end, period: '', mode: 'list', page: '' }, { navigate: true });
  }
  const changePeriod = value => update({ period: value, date: '', through: '', page: '' });
  function changeMode(value) {
    update({
      mode: value, page: '',
      ...(value === 'month' && dateRange ? { month: dateRange.slice(0, 7), day: dateRange } : {}),
    });
  }
  function jumpToDay(day) {
    pendingJump.current = day;
    update({ month: day.slice(0, 7), day, page: '' });
  }
  function changeMonth(value) {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    update({ month: value, page: '', day: '', date: '', through: '' });
  }
  function entryLink(entry, compact = false) {
    const { firstDay: day, lastDay: finalDay } = entry;
    const cancelled = entry.status === 'cancelled';
    const now = new Date();
    const eventToday = entry.allDay ? localDateTime(now, entry.timezone).slice(0, 10) : '';
    const ongoing = !cancelled && !['election', 'poll-deadline'].includes(entry.source) && (entry.allDay
      ? day <= eventToday && finalDay >= eventToday
      : new Date(entry.start) <= now && new Date(entry.end) > now);
    const categoryStyle = CATEGORY_STYLES[entry.category];
    const locationName = entry.location?.name_local || entry.location?.name;
    const place = [entry.venue, locationName && locationName !== entry.venue ? locationName : ''].filter(Boolean).join(' · ');
    const timeLabel = entry.allDay ? t('allDay') : new Date(entry.start).toLocaleTimeString(locale, {
      timeZone: entry.timezone, hour: '2-digit', minute: '2-digit',
    });
    const timing = [
      timeLabel,
      !entry.allDay && (entry.timezone !== 'Europe/Athens' || entry.source === 'poll-deadline') && entry.timezone,
      !compact && finalDay !== day && `${formatDay(day)} – ${formatDay(finalDay)}`,
    ].filter(Boolean).join(' · ');
    return <Link key={entry.id} href={entry.href} className={`group relative block min-w-0 rounded-xl border transition hover:border-copper ${FOCUS_RING} ${cancelled ? 'border-red-200 bg-red-50' : 'border-brand-border bg-white'} ${compact ? 'p-2 text-xs' : 'py-3.5 pl-4 pr-11 text-sm sm:py-4 sm:pl-5 sm:pr-14'}`}>
      {!compact && <ArrowRightIcon aria-hidden="true" className="absolute right-4 top-4 h-4 w-4 text-copper sm:right-5" />}
      <span className={`block font-semibold [overflow-wrap:anywhere] group-hover:text-blue-700 ${compact ? 'line-clamp-2' : 'text-base leading-snug sm:text-lg'}`}>{entry.titles?.[locale] || entry.title}</span>
      <span className="mt-1 flex items-start gap-1.5 text-xs text-gray-700">
        {!compact && <ClockIcon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-copper" />}
        <span className="[overflow-wrap:anywhere]">{timing}</span>
      </span>
      {!compact && place && <span className="mt-1 flex items-start gap-1.5 text-xs text-gray-700">
        <MapPinIcon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-copper" />
        <span className="[overflow-wrap:anywhere]">{place}</span>
      </span>}
      {!compact && entry.source === 'benefit' && <span className="mt-1 block text-xs text-gray-700">{t('benefitEntry')}</span>}
      <span className="mt-2 flex flex-wrap gap-2">
        {categoryStyle && <span className={`max-w-full rounded-md font-medium ${compact ? 'px-1.5 py-0.5 text-[10px] leading-tight' : 'px-2 py-1 text-xs'} ${categoryStyle.label}`}>{t(`categories.${entry.category}`)}</span>}
        {ongoing && <span className="rounded-full bg-green-100 px-2 py-1 text-xs text-green-800">{t('ongoing')}</span>}
        {entry.status && entry.status !== 'published' && <span className={`rounded-full px-2 py-1 text-xs ${cancelled ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{t.has(`statuses.${entry.status}`) ? t(`statuses.${entry.status}`) : entry.status}</span>}
      </span>
    </Link>;
  }
  const listDayFloor = firstVisibleDay || (!fixedLocationId && period === 'upcoming' ? today : '');
  const groups = Object.groupBy(entries, entry => entry.firstDay < listDayFloor ? listDayFloor : entry.firstDay);
  const groupDays = Object.keys(groups).sort((a, b) => period === 'past' ? b.localeCompare(a) : a.localeCompare(b));
  // Node and browsers can use different whitespace around the range separator.
  const dateHeading = dateRange && new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' })
    .formatRange(new Date(`${dateRange}T12:00:00Z`), new Date(`${finalDate}T12:00:00Z`))
    .replace(/\s+/g, ' ');
  const Heading = embedded ? 'h2' : 'h1';
  const emptyState = <div className="rounded-2xl border border-brand-border bg-white px-5 py-7 sm:px-7">
    <h3 className="text-lg font-semibold">{t(filtered ? 'emptyFiltered' : period === 'upcoming' ? 'emptyUpcoming' : 'empty')}</h3>
    {!dateRange && <p className="mt-1 max-w-md text-sm text-gray-600">{t(personal ? 'emptySourcesHint' : filtered ? 'emptyFilteredHint' : 'emptyHint')}</p>}
    {(dateRange || period !== 'past') && <div className="mt-4 flex flex-wrap gap-2">
      {dateRange && <button type="button" onClick={() => changePeriod('upcoming')} className={SECONDARY_BUTTON}>{t('seeUpcoming')}</button>}
      {!dateRange && period !== 'past' && <button type="button" onClick={() => changePeriod('past')} className={SECONDARY_BUTTON}>{t('browsePast')}</button>}
    </div>}
  </div>;

  const headingId = fixedLocationId && !municipal ? undefined : 'calendar-title';
  return <section aria-labelledby={headingId} className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <Heading id={headingId} className={embedded ? 'text-2xl font-bold sm:text-3xl' : 'text-4xl font-bold tracking-tight sm:text-5xl'}>{title || t('title')}</Heading>
        <p className="mt-2 max-w-xl text-sm text-gray-700 sm:text-base">{intro || t('intro')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!embedded && <Link href={mapLayerHref('events')} className={SECONDARY_BUTTON}>
          <MapPinIcon className="h-4 w-4" aria-hidden="true" />{t('eventsMap')}
        </Link>}
        <Link href={addHref} className={SECONDARY_BUTTON}>{t('suggestEvent')}</Link>
        {canFollow && subscriptions && <button type="button" className={SECONDARY_BUTTON} disabled={followingBusy}
          onClick={toggleFollowing}>{t(following ? 'unfollowTopic' : 'followTopic')}</button>}
        {canFollow && following && <Link href={'/calendar?calendar=personal&showCategories=' + encodeURIComponent(fixedCategory)} className={SECONDARY_BUTTON}>{t('myCalendar')}</Link>}
      </div>
    </header>
    {canFollow && subscriptionsError && <p role="alert">{t('subscriptionLoadError')} <button className="underline" onClick={() => reloadSubscriptions()}>{t('retry')}</button></p>}
    {followingError && <p role="alert">{t('subscriptionSaveError')}</p>}
    {hasPersonalCalendar && <div role="group" aria-label={t('calendarScope')} className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!personal} onClick={() => update({ calendar: 'browse', page: '' })}
        className={`min-h-11 rounded-lg border border-brand-border px-4 text-sm font-semibold text-blue-800 hover:bg-ivory aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white aria-pressed:hover:bg-blue-800 ${FOCUS_RING}`}>
        {t('browseEvents')}
      </button>
      <button type="button" aria-pressed={personal}
        onClick={() => update({ calendar: 'personal', category: '', categories: '', location: '', descendants: '', view: '', page: '' })}
        className={`min-h-11 rounded-lg border border-brand-border px-4 text-sm font-semibold text-blue-800 hover:bg-ivory aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white aria-pressed:hover:bg-blue-800 ${FOCUS_RING}`}>
        {t('myCalendar')}
      </button>
    </div>}
    <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-3 shadow-sm sm:p-4">
      {hasPersonalCalendar && <div hidden={!personal} className="border-b border-brand-border pb-3">
        {subscriptionsLoading ? <p role="status" className="text-sm text-gray-600">{t('loadingSubscriptions')}</p>
          : subscriptionsError ? <div className="flex flex-wrap items-center gap-x-3 text-sm">
            <p role="alert" className="text-red-700">{t('subscriptionLoadError')}</p>
            <button type="button" onClick={() => reloadSubscriptions()} className="min-h-11 font-semibold text-blue-700 underline">{t('retry')}</button>
          </div> : subscriptions && <CalendarSubscriptions subscriptions={subscriptions} selected={selected}
            onToggle={toggleSource} onSetCategories={values => update({ showCategories: values.join(','), page: '' })}
            onChange={setSubscriptions} onUnsubscribe={unsubscribeSource} />}
      </div>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <div role="group" aria-label={t('view')} className="inline-flex shrink-0 rounded-xl bg-ivory p-1">
            {VIEW_OPTIONS.map(({ value, Icon }) => (
              <button key={value} type="button" aria-pressed={mode === value} onClick={() => changeMode(value)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition sm:px-4 ${FOCUS_RING} ${mode === value ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-600 hover:bg-blue-100 hover:text-charcoal'}`}>
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {t(value)}
              </button>
            ))}
          </div>
          {mode === 'list' && <select aria-label={t('period')} value={period} onChange={e => changePeriod(e.target.value)}
            className={`min-h-11 min-w-0 flex-1 truncate rounded-lg border border-brand-border bg-white px-2 text-sm sm:flex-none sm:px-2.5 ${FOCUS_RING}`}>
            {dateRange && <option value="dates" disabled>{t('selectedDates')}</option>}
            <option value="upcoming">{t('upcoming')}</option>
            <option value="past">{t('past')}</option>
            <option value="month">{t('thisMonth')}</option>
          </select>}
        </div>
        {municipal && showBrowseFilters && (
          <button type="button" aria-expanded={topicsOpen} aria-controls="calendar-categories"
            onClick={() => setTopicsOpen(value => !value)} className={SECONDARY_BUTTON}>
            <FunnelIcon aria-hidden="true" className="h-4 w-4" />
            {t('filters')}{browseCategories.length > 0 && ` (${browseCategories.length})`}
          </button>
        )}
        {!fixedLocationId && !monthView && <div role="group" aria-label={t('dateShortcuts')} className="flex flex-wrap gap-1">
          {dateShortcuts.map(({ key, start, end }) => <button key={key} type="button"
            aria-pressed={dateRange === start && finalDate === end}
            onClick={() => selectDateRange(start, end)}
            className={`min-h-11 rounded-lg px-2.5 text-sm font-semibold text-blue-700 hover:bg-ivory aria-pressed:bg-sand ${FOCUS_RING}`}>
            {t(key)}
          </button>)}
        </div>}
      </div>
      {showBrowseFilters && <div className="space-y-2 border-t border-brand-border pt-3">
        {!fixedLocationId ? <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-[1_1_100%] items-center gap-2 sm:flex-1">
            <MapPinIcon aria-hidden="true" className="hidden h-5 w-5 shrink-0 text-copper sm:block" />
            <LocationSelector key={locationId} className="min-w-0 flex-1 sm:max-w-sm" value={locationId}
              onChange={id => update({ location: id, descendants: '', view: '', page: '' })} allowClear={false} searchOnServer
              placeholder={t('locationPicker.search')} labels={t.raw('locationPicker')} />
            <button type="button" aria-expanded={topicsOpen} aria-controls="calendar-categories"
              onClick={() => setTopicsOpen(value => !value)}
              className={`${SECONDARY_BUTTON} shrink-0 md:hidden`}>
              <FunnelIcon aria-hidden="true" className="h-4 w-4" />
              {t('category')}{browseCategories.length > 0 && ` (${browseCategories.length})`}
            </button>
          </div>
          {user?.homeLocationId && <button type="button"
            aria-pressed={descendants && locationId === String(user.homeLocationId)}
            onClick={() => update({ location: user.homeLocationId, descendants: true, view: '', page: '' })}
            className={`min-h-10 rounded-lg border border-brand-border px-3 text-sm font-semibold text-blue-700 hover:bg-ivory aria-pressed:border-copper aria-pressed:bg-ivory ${FOCUS_RING}`}>
            {t('myArea')}
          </button>}
          {locationId && <button type="button" onClick={() => update({ location: '', descendants: '', page: '' })}
            className={`min-h-10 rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-ivory ${FOCUS_RING}`}>
            {t('clearLocation')}
          </button>}
        </div> : <Link href="/calendar?calendar=browse" className={`inline-flex items-center gap-2 rounded text-sm font-semibold text-blue-700 hover:underline ${FOCUS_RING}`}>
          <MapPinIcon aria-hidden="true" className="h-4 w-4" />
          {t('browseEvents')} <span aria-hidden="true">→</span>
        </Link>}
        {selectedLocation && <label className="flex min-h-9 w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={descendants} onChange={e => update({ descendants: e.target.checked, page: '' })}
            className={`h-4 w-4 shrink-0 accent-copper ${FOCUS_RING}`} />
          {t('descendants')}
        </label>}
        {filtered && <button type="button" onClick={clearFilters}
          className={`min-h-11 rounded-lg px-2 text-sm font-semibold text-blue-700 hover:bg-ivory hover:underline ${FOCUS_RING}`}>
          {t('clearFilters')}
        </button>}
      </div>}
      {showBrowseFilters && <div id={fixedLocationId && !municipal ? undefined : 'calendar-categories'} role="group" aria-label={t('category')}
        className={`flex-wrap gap-2 ${topicsOpen || (fixedLocationId && !municipal) ? 'flex' : municipal ? 'hidden' : 'hidden md:flex'}`}>
        <CalendarPill pressed={!browseCategories.length} onClick={() => browseCategories.length > 0 && setBrowseCategories([])}>
          {t('allCategories')}
        </CalendarPill>
        {CALENDAR_CATEGORIES.map(category => {
          const pressed = browseCategories.includes(category);
          return <CalendarPill key={category} pressed={pressed}
            onClick={() => setBrowseCategories(pressed ? browseCategories.filter(value => value !== category) : [...browseCategories, category])}>
            {t(`categories.${category}`)}
          </CalendarPill>;
        })}
      </div>}
    </div>
    {monthView && <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-lg font-semibold">{start.toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>
        <button aria-label={t('previousMonth')} onClick={() => changeMonth(new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7))} className="min-h-11 rounded-lg border px-4">←</button>
        <button onClick={() => update({ month: currentMonth, day: today, date: '', through: '', page: '' })} className="min-h-11 rounded-lg border px-3 text-sm">{t('today')}</button>
        <button aria-label={t('nextMonth')} onClick={() => changeMonth(new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7))} className="min-h-11 rounded-lg border px-4">→</button>
        <input aria-label={t('month')} type="month" value={month} onChange={e => changeMonth(e.target.value)} className="min-w-0 max-w-full rounded-lg border p-2 text-sm" />
    </div>}
    {!fixedLocationId && mode === 'list' && !monthView && <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-xl font-bold sm:text-2xl">{dateHeading || t(period === 'past' ? 'past' : 'upcomingHeading')}</h2>
      {entries.length > 0 && <span role="status" className="text-sm text-gray-600">
        {t('dayCount', { count: dateRange ? entries.length : result.pagination.total })}
      </span>}
    </div>}
    {error ? <div className="space-y-2 rounded-xl border border-red-200 bg-white p-4">
      <p role="alert" className="text-sm text-red-800">{t('eventsLoadError')}</p>
      <button type="button" onClick={() => setRetry(value => value + 1)} className={SECONDARY_BUTTON}>{t('retry')}</button>
    </div> : loading ? <p role="status" className="text-sm text-gray-700">{t('loading')}</p> : mode === 'list' ? <div className="space-y-5">
      {groupDays.length ? groupDays.map(day => <section key={day} className="min-w-0 space-y-2">
        <h3 className="border-b border-brand-border pb-1.5 text-sm font-semibold">
          <time dateTime={day}>{new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
            weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
          })}</time>
        </h3>
        {groups[day].map(entry => entryLink(entry))}
      </section>) : noSources ? <p className="text-sm text-gray-600">{t('selectSources')}</p> : emptyState}
    </div> : <>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 7 }, (_, i) => <div key={i} className="min-w-0 truncate py-2 text-center text-xs font-semibold">
          {new Date(Date.UTC(2026, 0, 5 + i)).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })}
        </div>)}
        {Array.from({ length: (start.getUTCDay() + 6) % 7 }, (_, i) => <div key={`blank-${i}`} />)}
        {days.map(day => {
          const events = forDay(day);
          const categories = [...new Set(events.map(entry => entry.category))].filter(value => CATEGORY_STYLES[value]);
          const label = [formatDay(day) + ': ' + t('dayCount', { count: events.length }), ...categories.map(value => t(`categories.${value}`))].join(', ');
          return <div key={day} className={`min-w-0 rounded border p-1 ${activeDay === day ? 'border-blue-500 bg-blue-50' : ''}`}>
            <button onClick={() => setSelectedDay(day)} aria-pressed={activeDay === day} aria-current={day === today ? 'date' : undefined}
              aria-label={label}
              className="flex min-h-12 w-full flex-col items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
              <span className="text-sm">{Number(day.slice(-2))}</span>
              {events.length > 0 && <span className="rounded-full bg-blue-700 px-1.5 text-[10px] text-white">{events.length}</span>}
              {categories.length > 0 && <span aria-hidden="true" className="mt-1 flex max-w-[1.5rem] flex-wrap justify-center gap-0.5 lg:hidden">
                {categories.map(value => <span key={value} className={`h-1 w-1 rounded-full ${CATEGORY_STYLES[value].dot}`} />)}
              </span>}
            </button>
            <div className="hidden space-y-1 lg:block">{events.slice(0, 3).map(entry => entryLink(entry, true))}
              {events.length > 3 && <button onClick={() => setSelectedDay(day)} className="text-xs text-blue-700">{t('more', { count: events.length })}</button>}
            </div>
          </div>;
        })}
      </div>
      {monthCategories.length > 0 && <ul aria-label={t('category')} className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-700 lg:hidden">
        {monthCategories.map(value => <li key={value} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${CATEGORY_STYLES[value].dot}`} />
          {t(`categories.${value}`)}
        </li>)}
      </ul>}
      <section aria-live="polite" className="space-y-3">
        <h3 ref={agendaHeading} tabIndex={-1} className={`w-fit rounded font-semibold ${FOCUS_RING}`}>{t('selectedDay', { date: formatDay(activeDay) })}</h3>
        {fixedCategory === 'borrowers' && activeDay >= today &&
          <Link className={SECONDARY_BUTTON} href={user ? dayEventHref : buildAuthPath('/login', dayEventHref)}>
            {t('suggestEvent')} · {formatDay(activeDay)}
          </Link>}
        {agenda.length ? agenda.map(entry => entryLink(entry)) : <>
          <p className="text-sm text-gray-500">{t(noSources ? 'selectSources' : 'emptyDay')}</p>
          {!noSources && !error && activeDay < '9999-12-31' && <NextEventButton
            key={JSON.stringify([activeDay, calendarFilters, user?.id])}
            knownDay={nextDayInMonth} from={shiftDate(activeDay, 1)} filters={calendarFilters} onJump={jumpToDay} />}
        </>}
      </section>
    </>}
    <p className="text-xs leading-relaxed text-gray-600">{t('timezoneHint')} {!monthView && !dateRange && t(period === 'past' ? 'pastHint' : 'yearHint')}</p>
    {!loading && !monthView && !dateRange && result?.pagination.totalPages > 1 && <div className="flex flex-wrap items-center gap-4 text-sm">
      <button disabled={page === 1} onClick={() => setPage(page - 1)} className={`${SECONDARY_BUTTON} disabled:opacity-50`}>{t('previous')}</button>
      <span>{t('page', { page, total: result.pagination.totalPages })}</span>
      <button disabled={page >= result.pagination.totalPages} onClick={() => setPage(page + 1)} className={`${SECONDARY_BUTTON} disabled:opacity-50`}>{t('next')}</button>
    </div>}
  </section>;
}

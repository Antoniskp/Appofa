'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BuildingLibraryIcon, ChartBarIcon, ExclamationTriangleIcon, LightBulbIcon, ChevronDownIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';

// Follow the page from top to bottom. Participation tabs share one target.
const sections = [
  'location-content', 'location-updates', 'location-projects',
  'location-contacts', 'location-people', 'location-local-info', 'location-map', 'location-calendar', 'location-wall',
];

function tabLink(params, tab, label) {
  const query = new URLSearchParams(params.toString());
  query.set('tab', tab);
  query.delete('scope');
  return { id: 'location-content', tab, label, href: '?' + query + '#location-content' };
}

function openTab(event, item) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  if (window.location.search + window.location.hash !== item.href) window.history.pushState(null, '', item.href);
  document.getElementById(item.id)?.scrollIntoView();
  document.getElementById('tab-' + item.tab)?.focus({ preventScroll: true });
}

export function LocationOverview({ isMunicipality, labels, counts }) {
  const t = useTranslations('municipality');
  const params = useSearchParams();
  const cards = [
    { href: '#location-projects', label: t('tracker.projects'), count: counts.projects, Icon: WrenchScrewdriverIcon },
    { ...tabLink(params, 'council', labels.council), count: counts.council, Icon: BuildingLibraryIcon },
    { ...tabLink(params, 'issues', labels.issues), count: counts.issues, Icon: ExclamationTriangleIcon },
    { ...tabLink(params, 'proposals', labels.proposals), count: counts.proposals, Icon: LightBulbIcon },
    { ...tabLink(params, 'polls', labels.polls), count: counts.polls, Icon: ChartBarIcon },
  ];
  return (
    <div className="mt-5 border-t border-blue-100 pt-4">
      <p className="text-sm leading-6 text-slate-700">{t(isMunicipality ? 'participationIntro.town' : 'participationIntro.area')}</p>
      <p className="mt-1 text-xs text-slate-600">{t('participationIntro.independent')}</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        {cards.map(({ Icon, count, ...item }) => (
          <li key={item.href}>
            <a href={item.href} onClick={item.tab ? event => openTab(event, item) : undefined}
              className="flex h-full flex-col gap-1 rounded-xl border border-blue-100 bg-white p-3 text-sm font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:px-4">
              <span className="flex items-center justify-between text-blue-700">
                <strong className="text-2xl tabular-nums">{Number.isInteger(count) ? count : '—'}</strong>
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="[overflow-wrap:anywhere]">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function MunicipalNav({ contactsLabel, activeTab, labels, counts, hasMap, mapOpen, onOpenMap }) {
  const t = useTranslations('municipality');
  const tNav = useTranslations('nav');
  const tCalendar = useTranslations('calendar');
  const params = useSearchParams();
  const [section, setSection] = useState(sections[0]);
  const [expanded, setExpanded] = useState(false);
  const bar = useRef(null);
  const [compact, setCompact] = useState(true);
  const toggle = useRef(null);

  useEffect(() => {
    let frame;
    function update() {
      frame = null;
      let current = sections[0];
      for (const id of sections) {
        const node = document.getElementById(id);
        if (!node || node.hidden) continue;
        const rect = node.getBoundingClientRect();
        // Account for section scroll margins plus the global 2rem scroll padding.
        if (rect.height && rect.top <= 180) current = id;
      }
      setSection(current);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === bar.current) setCompact(entry.contentRect.width < 960);
      }
      schedule();
    });
    observer.observe(bar.current);
    observer.observe(bar.current.parentElement);
    window.addEventListener('scroll', schedule, { passive: true });
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event) {
      if (!bar.current.contains(event.target)) setExpanded(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  const primary = [
    { id: 'location-content', label: t('participation') },
    { id: 'location-updates', label: t('updates'), count: counts.updates },
    { id: 'location-projects', label: t('tracker.projects') },
    { id: 'location-contacts', label: contactsLabel || t('shortcuts.municipality') },
    { id: 'location-local-info', label: t('information') },
  ];
  if (hasMap) {
    const query = new URLSearchParams(params.toString());
    query.set('map', activeTab === 'proposals' ? 'proposals' : 'issues');
    primary.push({ id: 'location-map', label: t('shortcuts.map'), href: mapOpen ? '#location-map' : '?' + query + '#location-map' });
  }
  primary.push({ id: 'location-calendar', label: tCalendar('title') });
  const more = [
    { id: 'location-people', label: tNav('users') },
    tabLink(params, 'elections', labels.elections || tCalendar('categories.elections')),
    { id: 'location-wall', label: t('discussion') },
  ];
  const links = [...primary, ...more];
  const current = links.find(item => item.id === section && item.tab && item.tab === activeTab)
    || links.find(item => item.id === section) || primary[0];
  const menu = compact ? links : more;
  function renderLink(item) {
    const href = item.href || '#' + item.id;
    return (
      <a key={href} href={href} aria-current={item === current ? 'location' : undefined}
        className="flex min-h-11 min-w-0 items-center gap-1.5 [overflow-wrap:anywhere] rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-offset-[-2px] aria-[current=location]:bg-blue-700 aria-[current=location]:text-white"
        onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          setExpanded(false);
          if (item.tab) {
            openTab(event, item);
          } else if (item.id === 'location-map' && !mapOpen) {
            event.preventDefault();
            onOpenMap();
          }
        }}>
        {item.label}
        {item.count > 0 && <span className="rounded-full bg-slate-500/15 px-1.5 text-xs tabular-nums">{item.count}</span>}
      </a>
    );
  }

  return (
    <nav ref={bar} aria-label={t('navigation')}
      className="sticky top-0 z-[550] mb-5 flex min-w-0 items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          setExpanded(false);
          toggle.current.focus();
        }
      }}>
      {!compact && (
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {primary.map(renderLink)}
        </div>
      )}
      <button ref={toggle} type="button" aria-expanded={expanded} aria-controls="municipal-more"
        onClick={() => setExpanded(!expanded)}
        className={`flex min-h-11 items-center gap-2 text-sm font-semibold ${
          compact ? 'w-full justify-between rounded-lg px-3 text-slate-900 hover:bg-slate-50'
            : 'shrink-0 border-l px-2 ' + (more.includes(current) ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50')
        }`}>
        {compact ? (
          <>
            <span className="sr-only">{t('navigation')} </span>
            <span className="truncate">{current.label}</span>
          </>
        ) : t('shortcuts.more')}
        <ChevronDownIcon className={`h-4 w-4 shrink-0 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id="municipal-more" hidden={!expanded}
        className={`absolute right-0 top-full mt-1 max-h-[60dvh] ${compact ? 'w-full' : 'w-64'} max-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg`}>
        {menu.map(renderLink)}
      </div>
    </nav>
  );
}

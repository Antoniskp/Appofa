'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChevronDownIcon } from '@heroicons/react/24/outline';

// Document order differs from shortcut order. The participation tabs share one target.
const sections = [
  'location-questions', 'municipal-highlights-title', 'municipal-overview',
  'location-organizations', 'location-roles', 'location-map', 'location-issues',
  'location-contacts', 'location-content', 'location-wall', 'location-local-info',
];

export default function MunicipalNav({ activeTab, labels, counts, hasMap, mapOpen, onOpenMap }) {
  const t = useTranslations('municipality');
  const params = useSearchParams();
  const [section, setSection] = useState('municipal-overview');
  const [expanded, setExpanded] = useState(false);
  const bar = useRef(null);
  const strip = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    let frame;
    function update() {
      frame = null;
      let current = 'municipal-overview';
      for (const id of sections) {
        const node = document.getElementById(id);
        if (!node || node.hidden) continue;
        const rect = node.getBoundingClientRect();
        // Account for section scroll margins plus the global 2rem scroll padding.
        if (rect.height && rect.top <= 180) current = id;
      }
      setSection(current === 'municipal-highlights-title' ? 'municipal-overview' : current);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(schedule);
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
    const link = strip.current.querySelector('[aria-current]');
    if (!link) return;
    const bounds = strip.current.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
      strip.current.scrollLeft += rect.left - bounds.left - (bounds.width - rect.width) / 2;
    }
  }, [section, activeTab]);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event) {
      if (!bar.current.contains(event.target)) setExpanded(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  function tabLink(tab, label) {
    const query = new URLSearchParams(params.toString());
    query.set('tab', tab);
    query.delete('scope');
    return { id: 'location-content', tab, label, href: '?' + query + '#location-content' };
  }
  const primary = [
    { id: 'municipal-overview', label: t('shortcuts.overview') },
    { id: 'location-issues', label: t('shortcuts.issues'), count: counts.activity },
    { id: 'location-questions', label: t('shortcuts.council') },
    { id: 'location-roles', label: t('shortcuts.people') },
    { id: 'location-organizations', label: t('shortcuts.organizations'), count: counts.organizations },
    tabLink('events', labels.events),
    tabLink('news', labels.news),
  ];
  if (hasMap) {
    const query = new URLSearchParams(params.toString());
    query.set('map', 'issues');
    primary.push({ id: 'location-map', label: t('shortcuts.map'), href: mapOpen ? '#location-map' : '?' + query + '#location-map' });
  }
  const more = [
    { id: 'location-contacts', label: t('services') },
    ...['polls', 'articles', 'users', 'unclaimed', 'candidates', 'elections']
      .filter(tab => labels[tab]).map(tab => tabLink(tab, labels[tab])),
    { id: 'location-wall', label: t('discussion') },
    { id: 'location-local-info', label: t('shortcuts.local') },
  ];
  const selected = item => section === item.id && (!item.tab || item.tab === activeTab);
  function renderLink(item) {
    const href = item.href || '#' + item.id;
    return (
      <a key={href} href={href} aria-current={selected(item) ? 'location' : undefined}
        className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-offset-[-2px] aria-[current=location]:bg-blue-700 aria-[current=location]:text-white"
        onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          setExpanded(false);
          if (item.tab) {
            event.preventDefault();
            if (window.location.search + window.location.hash !== href) window.history.pushState(null, '', href);
            document.getElementById(item.id)?.scrollIntoView();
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
      <div ref={strip} className="flex min-w-0 flex-1 gap-1 overflow-x-auto overscroll-x-contain whitespace-nowrap [scrollbar-width:thin]">
        {primary.map(renderLink)}
      </div>
      <button ref={toggle} type="button" aria-expanded={expanded} aria-controls="municipal-more"
        onClick={() => setExpanded(!expanded)}
        className={`flex min-h-11 shrink-0 items-center gap-1 border-l px-2 text-sm font-semibold ${more.some(selected) ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'}`}>
        {t('shortcuts.more')} <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
      </button>
      <div id="municipal-more" hidden={!expanded}
        className="absolute right-0 top-full mt-1 max-h-[60dvh] w-64 max-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {more.map(renderLink)}
      </div>
    </nav>
  );
}

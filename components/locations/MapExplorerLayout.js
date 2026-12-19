'use client';

import { useRef, useState } from 'react';
import { MagnifyingGlassIcon, XMarkIcon, ShareIcon, ChevronUpIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

export function MapExplorerToolbar({ label, placeholder = label, clearLabel, query, onQueryChange, onReset,
  shareHref, onSubmit, searchResultsId, onSearchFocus, onDismiss, children }) {
  const t = useTranslations('homeMap');
  const input = useRef(null);

  const [copied, setCopied] = useState(false);
  const copyView = async () => {
    const url = new URL(shareHref(), window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { window.prompt(t('shareView'), url); }
  };
  return <div className="relative z-20 flex items-center gap-2 border-b border-brand-border p-2 sm:px-4">
    <div className="relative min-w-0 flex-1" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) onDismiss?.();
    }} onKeyDown={event => {
      if (event.key === 'Enter' && event.target === input.current && !event.nativeEvent.isComposing) onSubmit?.();
      if (event.key === 'Escape' && searchResultsId) {
        event.preventDefault();
        input.current?.focus();
        onDismiss?.();
      }
    }}>
      <div className="flex items-center gap-2 rounded-xl border border-brand-border bg-ivory/50 px-3 focus-within:border-copper focus-within:ring-1 focus-within:ring-copper">
        <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-copper" aria-hidden="true" />
        <input ref={input} type="search" value={query} maxLength={100} onFocus={onSearchFocus} onChange={event => onQueryChange(event.target.value)}
          aria-label={label} aria-controls={searchResultsId} placeholder={placeholder}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden" />
        {query && <button type="button" onClick={() => {
          onQueryChange('');
          input.current?.focus();
        }} aria-label={clearLabel} className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 hover:text-copper">
          <XMarkIcon className="h-4 w-4" aria-hidden="true" />
        </button>}
      </div>
      {children}
    </div>
    <button type="button" onClick={onReset} className="min-h-11 rounded-xl border border-brand-border px-3 text-xs font-semibold text-charcoal hover:bg-ivory">
      {t('wholeCountry')}
    </button>
    {shareHref && <button type="button" aria-label={t('shareView')} title={t('shareView')} onClick={copyView}
      className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-charcoal px-3 text-xs font-semibold text-white hover:bg-copper">
      <ShareIcon className="h-4 w-4" /><span className="hidden lg:inline">{t('shareView')}</span>
      <span role="status" className="absolute right-2 top-full rounded-lg bg-charcoal text-white shadow-lg empty:hidden">{copied && <span className="block p-3">{t('copied')}</span>}</span>
    </button>}
  </div>;
}

export function MapExplorerLoading() {
  const t = useTranslations('homeMap');
  return <div role="status" className="flex h-full items-center justify-center text-sm text-gray-600">{t('mapLoading')}</div>;
}

export function MapExplorerLayout({ immersive, selection, map, hint, place, tileMode, onTileModeChange, resultsLabel, resultsRef, loading,
  sheetOpen, setSheetOpen, footer, children }) {
  const t = useTranslations('homeMap');

  const [expanded, setExpanded] = useState(false);
  const [hiddenFor, setHiddenFor] = useState(null);
  const collapsed = hiddenFor !== null && hiddenFor === selection;
  const drag = useRef(null);
  const dragged = useRef(false);
  const resize = level => {
    setExpanded(level === 2);
    setSheetOpen?.(level > 0);
  };
  const level = sheetOpen ? expanded ? 2 : 1 : 0;
  const sheetHeight = ['h-11', 'h-[42%]', 'h-[78%]'][level];
  return <>
    <div className={immersive ? 'relative flex min-h-0 flex-1 flex-col md:flex-row' : 'md:grid md:h-[560px] md:grid-cols-[minmax(0,1fr)_340px]'}>
      <div className={immersive ? 'relative min-h-0 min-w-0 flex-1 bg-ivory' : 'relative h-[320px] min-w-0 bg-ivory md:h-full'}>
        {map}
        {immersive && <button type="button" aria-expanded={!collapsed} onClick={() => setHiddenFor(collapsed ? null : selection)}
          className="absolute right-3 bottom-7 z-10 hidden min-h-10 rounded-lg border border-brand-border bg-white px-3 text-xs font-semibold shadow-md md:block">
          {t(collapsed ? 'showResults' : 'hideResults')}
        </button>}
        <div className="pointer-events-none absolute left-14 right-28 top-3 z-10 flex justify-center">
          <span className="max-w-full rounded-xl border border-brand-border bg-white/95 px-3 py-2 text-center text-[11px] font-medium text-charcoal shadow-sm">
            <span className="hidden md:inline">{hint}</span>
            <span className="block truncate md:hidden">{place || hint}</span>
          </span>
        </div>
        <div className="absolute bottom-7 left-3 z-10 flex gap-1 rounded-lg border border-brand-border bg-white/95 p-1 shadow-sm" role="group" aria-label={t('background')}>
          {['light', 'satellite'].map(mode => <button key={mode} type="button" aria-pressed={tileMode === mode} onClick={() => onTileModeChange(mode)}
            className={`min-h-9 rounded-md px-3 text-xs font-semibold ${tileMode === mode ? 'bg-charcoal text-white' : 'text-gray-600 hover:bg-ivory'}`}>{t(mode)}</button>)}
        </div>
      </div>
      <aside className={`flex min-h-0 min-w-0 flex-col border-t border-brand-border bg-white md:border-l md:border-t-0 ${immersive ? 'shrink-0 rounded-t-xl shadow-lg md:h-full md:w-[clamp(320px,29vw,430px)] md:rounded-none ' + (collapsed ? 'md:hidden ' : '') + sheetHeight : ''}`} aria-label={resultsLabel}>
        <div className="flex shrink-0 items-center md:hidden">
        <button type="button" onClick={event => { if (!dragged.current || !event.detail) resize(sheetOpen ? 0 : 1); }}
          onPointerDown={event => {
            if (!immersive) return;
            dragged.current = false;
            drag.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { drag.current = null; }}
          onPointerUp={event => {
            if (drag.current === null) return;
            const delta = drag.current - event.clientY;
            drag.current = null;
            if (Math.abs(delta) > 24) {
              resize(Math.max(0, Math.min(2, level + Math.sign(delta))));
              dragged.current = true;
            }
          }}
          aria-expanded={sheetOpen} aria-controls="home-map-results"
          className="flex min-h-11 flex-1 touch-none items-center justify-center gap-2 text-xs font-semibold text-gray-600">
          <span className="h-1 w-8 rounded-full bg-gray-300" aria-hidden="true" />{t(sheetOpen ? 'hideResults' : 'showResults')}
        </button>
        {immersive && sheetOpen && <button type="button" className="grid h-11 w-11 place-items-center" onClick={() => resize(expanded ? 1 : 2)}
          aria-label={t(expanded ? 'halfSheet' : 'fullSheet')}>{expanded ? <ChevronDownIcon className="h-5 w-5" /> : <ChevronUpIcon className="h-5 w-5" />}</button>}
        </div>
        <div id="home-map-results" ref={resultsRef} className={`${sheetOpen ? 'block' : 'hidden'} ${immersive ? 'min-h-0 flex-1' : 'h-80'} overflow-y-auto overscroll-contain md:block md:h-full`} aria-busy={loading}>
          {children}
        </div>
      </aside>
    </div>
    <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-brand-border bg-ivory/30 px-4 py-2 text-xs text-gray-600">
      {footer}
    </div>
  </>;
}

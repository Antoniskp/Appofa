import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

const PILL_LIMIT = 4;
const pill = 'inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium leading-tight';
const inactive = 'border-brand-border bg-white text-charcoal hover:border-blue-700 hover:text-blue-700';
const active = 'border-blue-700 bg-blue-50 text-blue-700';

export default function EditorialCategoryFilter({
  categories, counts, category, categoryHref, onSelect, allLabel, showCounts = false,
}) {
  const t = useTranslations('articles');
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const options = new Map(categories.map(option => [option.value, option]));
  for (const value of [...Object.keys(counts ?? {}), category]) {
    if (value && !options.has(value)) options.set(value, { value, label: value });
  }
  const count = value => counts && Object.hasOwn(counts, value) ? counts[value] : 0;
  const ranked = [...options.values()].sort((a, b) => count(b.value) - count(a.value));
  const pillCount = counts ? Math.min(PILL_LIMIT, ranked.filter(({ value }) => count(value) > 0).length) : PILL_LIMIT;
  const pills = ranked.slice(0, pillCount);
  const remaining = ranked.slice(pillCount);
  const selectedIndex = remaining.findIndex(({ value }) => value === category);
  if (selectedIndex >= 0) {
    // Keep an active filter visible even when it came from the overflow menu.
    const [selected] = remaining.splice(selectedIndex, 1);
    pills.push(selected);
  }

  useEffect(() => {
    if (!expanded) return;
    function dismissOnOutsideClick(event) {
      const menu = menuRef.current;
      if (menu && !menu.contains(event.target)) setExpanded(false);
    }

    // Let the outside target receive its click before the inline panel collapses.
    document.addEventListener('click', dismissOnOutsideClick, true);
    return () => document.removeEventListener('click', dismissOnOutsideClick, true);
  }, [expanded]);

  function closeMenu() {
    setExpanded(false);
    triggerRef.current?.focus();
  }

  function renderOption({ value, label }, inMenu = false) {
    const selected = category === value;
    const className = inMenu
      ? 'flex min-h-11 items-center gap-1.5 break-words rounded px-3 py-2 text-sm text-charcoal hover:bg-blue-50 hover:text-blue-700'
      : `${pill} ${selected ? active : inactive}`;
    const content = (
      <>
        <span className="min-w-0 break-words">{label}</span>
        {showCounts && count(value) > 0 && <span className="text-xs opacity-70">({count(value)})</span>}
      </>
    );

    if (categoryHref) {
      return (
        <Link key={value} href={categoryHref(value)} scroll={false} aria-current={selected ? 'page' : undefined}
          onNavigate={inMenu ? closeMenu : undefined} className={className}>
          {content}
        </Link>
      );
    }

    return (
      <button key={value} type="button" aria-pressed={selected} className={className}
        onClick={() => {
          if (inMenu) closeMenu();
          onSelect(value);
        }}>
        {content}
      </button>
    );
  }

  if (!ranked.length) return null;

  const label = allLabel || t('all_categories');
  return (
    <div role="group" aria-label={label} className="relative flex min-w-0 flex-wrap items-center gap-2">
      {renderOption({ value: '', label })}
      {pills.map(option => renderOption(option))}
      {remaining.length > 0 && (
        <div ref={menuRef} className="contents"
          onKeyDown={event => {
            if (event.key === 'Escape' && expanded) {
              event.preventDefault();
              closeMenu();
            }
          }}>
          <button ref={triggerRef} type="button" className={`${pill} ${inactive} cursor-pointer`}
            aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(open => !open)}>
            {t('more_categories')}
            <ChevronDownIcon className={`h-4 w-4 shrink-0 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <div id={panelId} hidden={!expanded}
            className={expanded
              ? 'grid min-w-0 basis-full rounded-md border border-brand-border bg-white p-2 sm:grid-cols-2 md:absolute md:left-0 md:top-full md:z-10 md:mt-1 md:max-h-[60vh] md:w-full md:max-w-[34rem] md:overflow-auto md:shadow-lg'
              : 'hidden'}>
            {remaining.map(option => renderOption(option, true))}
          </div>
        </div>
      )}
    </div>
  );
}

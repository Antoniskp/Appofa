'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import LoginLink from '@/components/ui/LoginLink';
import {
  HomeIcon,
  VideoCameraIcon,
  LinkIcon,
  BuildingLibraryIcon,
  BuildingOffice2Icon,
  NewspaperIcon,
  PlusCircleIcon,
  MapPinIcon,
  UserCircleIcon,
  ClipboardDocumentListIcon,
  ChatBubbleLeftRightIcon,
  BugAntIcon,
  ChevronDownIcon,
  LightBulbIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

// Route groups that belong to the "Explore" tab
const EXPLORE_ROOTS = ['/news', '/articles', '/analyses', '/videos', '/topics', '/live', '/map'];

// Route groups that belong to the "Participate" tab (used for active-state only)
const PARTICIPATE_ROOTS = ['/cameras', '/videos/new', '/polls', '/citizens-parliament', '/civic-questions', '/funds', '/suggestions', '/dream-team', '/organizations', '/positions', '/feedback', '/elections/political-parties'];
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

function getFocusableElements(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(element => (
    element.tabIndex >= 0 && !element.closest('[hidden], [aria-hidden="true"]')
  ));
}

export default function MobileBottomNav() {
  const t = useTranslations('nav');
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [sheetOpen, setSheetOpen] = useState(false);
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const participateButtonRef = useRef(null);

  // My area destination
  const myAreaHref = user?.homeLocation?.slug
    ? `/locations/${user.homeLocation.slug}`
    : '/locations';

  // Active-state helpers
  const isPathActive = useCallback(
    (root) => pathname === root || pathname.startsWith(root + '/'),
    [pathname]
  );
  const isHomeActive = pathname === '/';
  const isParticipateActive = PARTICIPATE_ROOTS.some(isPathActive);
  const isExploreActive = !isParticipateActive && EXPLORE_ROOTS.some(isPathActive);
  const isMyAreaActive = isPathActive(myAreaHref);
  const isYouActive = isPathActive('/profile');
  const feedbackHref = pathname === '/feedback' ? '/feedback' : '/feedback?from=' + encodeURIComponent(pathname);

  // Close action sheet on navigation
  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  // Focus first element when sheet opens; restore focus when it closes
  useEffect(() => {
    if (sheetOpen) {
      // Defer to let the DOM render
      const raf = requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [sheetOpen]);

  // Escape key closes the sheet
  useEffect(() => {
    if (!sheetOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSheetOpen(false);
        participateButtonRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab') return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusableElements = getFocusableElements(dialog);
      if (!focusableElements.length) {
        e.preventDefault();
        dialog.focus();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const focusIsOutsideDialog = !dialog.contains(document.activeElement);
      if (e.shiftKey && (focusIsOutsideDialog || document.activeElement === firstElement)) {
        e.preventDefault();
        lastElement.focus();
      } else if (!e.shiftKey && (focusIsOutsideDialog || document.activeElement === lastElement)) {
        e.preventDefault();
        firstElement.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [sheetOpen]);

  // When md:hidden takes effect, release both the focus trap and scroll lock.
  useEffect(() => {
    if (!sheetOpen) return;
    const desktop = window.matchMedia?.('(min-width: 768px)');
    const closeOnDesktop = () => {
      if (desktop?.matches) setSheetOpen(false);
    };
    desktop?.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      desktop?.removeEventListener('change', closeOnDesktop);
      document.body.style.overflow = prev;
    };
  }, [sheetOpen]);

  const handleCloseSheet = useCallback(() => {
    setSheetOpen(false);
    participateButtonRef.current?.focus();
  }, []);

  // â”€â”€ Shared styles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const tabClass = (active) =>
    [
      'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl py-1 text-[10px] font-medium transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600',
      active ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-blue-600',
    ].join(' ');

  const iconClass = (active) =>
    ['h-5 w-5 transition-colors', active ? 'text-blue-700' : 'text-gray-600'].join(' ');

  const tabLabelClass = 'max-w-full text-center text-balance break-words leading-tight';

  return (
    <>
      {/* â”€â”€ Fixed bottom bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <nav
        aria-label={t('bottom_nav_aria')}
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-seafoam bg-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-stretch h-16">
          {/* Home */}
          <Link href="/" aria-label={t('bottom_home')} aria-current={isHomeActive ? 'page' : undefined} className={tabClass(isHomeActive)}>
            <HomeIcon className={iconClass(isHomeActive)} aria-hidden="true" />
            <span className={tabLabelClass} aria-hidden="true">{t('bottom_home')}</span>
          </Link>

          {/* News */}
          <Link href="/news" aria-label={t('news')} aria-current={isExploreActive ? 'page' : undefined} className={tabClass(isExploreActive)}>
            <NewspaperIcon className={iconClass(isExploreActive)} aria-hidden="true" />
            <span className={tabLabelClass} aria-hidden="true">{t('news')}</span>
          </Link>

          {/* Participate â€“ centre action */}
          <button
            ref={participateButtonRef}
            type="button"
            aria-label={t('bottom_participate')}
            aria-expanded={sheetOpen}
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
          >
            <span
              className={[
                'flex items-center justify-center rounded-full p-1.5 -mt-3 transition-colors shadow-md',
                isParticipateActive
                  ? 'bg-blue-700 ring-2 ring-blue-300'
                  : 'bg-blue-600 hover:bg-blue-700',
              ].join(' ')}
            >
              <PlusCircleIcon className="h-7 w-7 text-white" aria-hidden="true" />
            </span>
            <span
              className={[
                tabLabelClass,
                'text-[10px] font-semibold transition-colors',
                isParticipateActive ? 'text-blue-700' : 'text-blue-600',
              ].join(' ')}
              aria-hidden="true"
            >
              {t('bottom_participate')}
            </span>
          </button>

          {/* My area */}
          {loading ? (
            <div className={tabClass(false)} aria-hidden="true">
              <MapPinIcon className="h-6 w-6 text-gray-300" />
              <span className={tabLabelClass}>{t('bottom_my_area')}</span>
            </div>
          ) : (
            <Link href={myAreaHref} aria-label={t('bottom_my_area')} aria-current={isMyAreaActive ? 'page' : undefined} className={tabClass(isMyAreaActive)}>
              <MapPinIcon className={iconClass(isMyAreaActive)} aria-hidden="true" />
              <span className={tabLabelClass} aria-hidden="true">{t('bottom_my_area')}</span>
            </Link>
          )}

          {/* You */}
          {loading ? (
            <div className={tabClass(false)} aria-hidden="true">
              <UserCircleIcon className="h-6 w-6 text-gray-300" />
              <span className={tabLabelClass}>{t('bottom_you')}</span>
            </div>
          ) : user ? (
            <Link href="/profile" aria-label={t('bottom_you')} aria-current={isYouActive ? 'page' : undefined} className={tabClass(isYouActive)}>
              <UserCircleIcon className={iconClass(isYouActive)} aria-hidden="true" />
              <span className={tabLabelClass} aria-hidden="true">{t('bottom_you')}</span>
            </Link>
          ) : (
            <LoginLink aria-label={t('login')} className={tabClass(false)}>
              <UserCircleIcon className={iconClass(false)} aria-hidden="true" />
              <span className={tabLabelClass} aria-hidden="true">{t('login')}</span>
            </LoginLink>
          )}
        </div>
      </nav>

      {/* â”€â”€ Participate action sheet â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      {sheetOpen && (
        <>
          {/* Backdrop */}
          <div
            className="md:hidden fixed inset-0 bg-black/40 z-[610]"
            aria-hidden="true"
            onClick={handleCloseSheet}
          />

          {/* Sheet */}
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="participate-sheet-title"
            tabIndex={-1}
            className="md:hidden fixed inset-x-0 bottom-0 z-[620] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white shadow-xl"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="px-4 pb-4">
              {/* Header */}
              <div className="sticky top-0 flex items-center justify-between bg-white py-2">
                <h2
                  id="participate-sheet-title"
                  className="text-base font-semibold text-blue-900"
                >
                  {t('bottom_participate_sheet_title')}
                </h2>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={handleCloseSheet}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors hover:bg-seafoam/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                  aria-label={t('bottom_participate_close')}
                >
                  <XMarkIcon className="h-5 w-5 text-gray-600" aria-hidden="true" />
                </button>
              </div>

              <ParticipationActions user={user} feedbackHref={feedbackHref} onClose={handleCloseSheet} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function ParticipationActions({ user, feedbackHref, onClose }) {
  const t = useTranslations('nav');
  const tOrganizations = useTranslations('organizations');
  const tPositions = useTranslations('positions');
  const report = useTranslations('localReport');
  const topics = useTranslations('topics');
  const [expanded, setExpanded] = useState(false);
  const ideas = { href: '/suggestions', label: t('bottom_participate_ideas'), icon: LightBulbIcon };
  const primary = [
    { href: '/citizens-parliament', label: t('citizens_parliament'), icon: BuildingLibraryIcon },
    { href: '/polls', label: t('bottom_participate_vote'), icon: ClipboardDocumentListIcon },
    user ? { href: '/suggestions/new', label: t('bottom_participate_suggest'), icon: PlusCircleIcon } : ideas,
    { href: '/suggestions/new/report', label: report('action'), icon: MapPinIcon },
  ];
  const secondary = [
    { href: feedbackHref, label: report('feedback'), icon: BugAntIcon },
    ...(user ? [ideas] : []),
    { href: '/civic-questions', label: t('bottom_participate_civic'), icon: ChatBubbleLeftRightIcon },
    { href: '/funds', label: t('borrowers'), icon: BuildingOffice2Icon },
    { href: '/positions', label: tPositions('heading'), icon: ClipboardDocumentListIcon },
    { href: '/elections/political-parties', label: tOrganizations('parties'), icon: BuildingOffice2Icon },
    { href: '/organizations', label: tOrganizations('title'), icon: BuildingOffice2Icon },
  ];

  const row = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600';
  const shortcut = 'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl bg-blue-50 px-2 py-2 text-center text-sm font-medium leading-tight text-blue-900 hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600';
  const renderAction = ({ href, label, icon: Icon }, highlighted) => (
    <Link
      key={href}
      href={href}
      onClick={onClose}
      className={[row, highlighted ? 'bg-blue-50 text-blue-900 hover:bg-blue-100' : 'text-charcoal hover:bg-ivory'].join(' ')}
    >
      <Icon className="h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
      {label}
    </Link>
  );

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Link href="/cameras" onClick={onClose} className={shortcut}>
          <VideoCameraIcon className="h-5 w-5 text-blue-600" aria-hidden="true" />
          {t('cameras')}
        </Link>
        <Link href="/videos/new" onClick={onClose} className={shortcut}>
          <LinkIcon className="h-5 w-5 text-blue-600" aria-hidden="true" />
          {topics('addVideo')}
        </Link>
      </div>
      {primary.map(action => renderAction(action, true))}
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="participate-more"
        onClick={() => setExpanded(open => !open)}
        className={[row, 'justify-between bg-ivory text-charcoal hover:bg-sand'].join(' ')}
      >
        {t('more')}
        <ChevronDownIcon className={expanded ? 'h-5 w-5 rotate-180' : 'h-5 w-5'} aria-hidden="true" />
      </button>
      <div id="participate-more" hidden={!expanded}>
        {expanded && secondary.map(action => renderAction(action, false))}
      </div>
    </div>
  );
}

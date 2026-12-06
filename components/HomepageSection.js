'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import TopTagPills from '@/components/ui/TopTagPills';

export default function HomepageSection({
  title,
  subtitle,
  linkHref,
  linkLabel,
  additionalLinks = [],
  loading,
  error,
  onRetry,
  items = [],
  emptyTitle,
  emptyDescription,
  skeletonCount = 3,
  skeletonType = 'card',
  bgColor = 'bg-white',
  renderItem,
  renderItems,
  topTags = [],
  tagLinkPrefix,
  mapSlot,
  footerSlot,
  editorialHeader = false,
}) {
  const r = useTranslations('redesign');
  const t = useTranslations('homeRecovery');
  return (
    <section aria-label={title} aria-busy={Boolean(loading)} className={`${bgColor} border-t border-brand-border/70`}>
      <div className="app-container py-10 sm:py-14">
        <div className={`mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between ${editorialHeader ? 'border-b-[3px] border-copper pb-3' : ''}`}>
          <div className="min-w-0">
            {!editorialHeader && <div className="mb-3 h-1 w-12 rounded-full bg-copper" />}
            <h2 className={editorialHeader ? 'font-serif text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl' : 'section-title !mb-0'}>{title}</h2>
            {subtitle && <p className="mt-2 max-w-3xl text-base leading-relaxed text-[#62666A]">{subtitle}</p>}
          </div>
          <div className={`flex flex-wrap items-center gap-2 ${editorialHeader ? 'md:justify-end' : 'shrink-0'}`}>
            {topTags.length > 0 && (
              <TopTagPills tags={topTags} linkPrefix={tagLinkPrefix || linkHref} />
            )}
            {[{ href: linkHref, label: linkLabel || r('viewAll') }, ...additionalLinks].map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={editorialHeader
                  ? 'inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-blue-700 hover:underline'
                  : 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-charcoal shadow-sm transition-all hover:border-copper/50 hover:bg-ivory hover:shadow focus:outline-none focus:ring-2 focus:ring-copper'}
              >
                {label}
                <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
              </Link>
            ))}
          </div>
        </div>
        {mapSlot && !loading && <div className="mb-6">{mapSlot}</div>}
        {loading && items.length === 0 && (
          <div className={skeletonType === 'list' ? undefined : 'grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3'}>
            <SkeletonLoader type={skeletonType} count={skeletonCount} variant="grid" />
          </div>
        )}
        {error && !loading && (
          <div role="alert">
            <EmptyState
              type="error"
              title={t('title')}
              description={t('description')}
              action={onRetry ? { text: t('retry'), onClick: onRetry } : undefined}
            />
          </div>
        )}
        {!loading && !error && items.length === 0 && emptyTitle && (
          <EmptyState
            type="empty"
            title={emptyTitle}
            description={emptyDescription}
          />
        )}
        {items.length > 0 && (renderItems ? renderItems(items) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {items.map(renderItem)}
          </div>
        ))}
        {footerSlot}
      </div>
    </section>
  );
}

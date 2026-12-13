import Link from 'next/link';
import { ArrowLeftIcon, ArrowUpRightIcon } from '@heroicons/react/24/outline';
import StaticPageLayout from './StaticPageLayout';

function GuideSummary({ summary, shortcuts, source }) {
  const domain = new URL(source.href).hostname.replace(/^www\./, '');
  return (
    <aside aria-label="Με μια ματιά" className="rounded-xl border border-brand-border bg-ivory p-4 sm:p-5">
      <p className="font-semibold leading-relaxed">{summary}</p>
      <nav aria-label="Γρήγορη μετάβαση" className="my-3 flex flex-wrap gap-2">
        {shortcuts.map(({ id, label }) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-lg border border-brand-border bg-white px-3 text-sm font-medium hover:border-copper hover:text-blue-600">
            {label}
          </a>
        ))}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-brand-border pt-3">
        <a href={source.href} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 underline underline-offset-4">
          {source.label} · {domain}
          <ArrowUpRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
        {source.linkCheckedOn && (
          <span className="text-xs text-gray-600">
            Έλεγχος συνδέσμου{' '}
            <time dateTime={source.linkCheckedOn}>
              {new Date(source.linkCheckedOn).toLocaleDateString('el-GR', { dateStyle: 'long', timeZone: 'UTC' })}
            </time>
          </span>
        )}
      </div>
    </aside>
  );
}

export default function CitizenGuide({ title, maxWidth, children, summary, shortcuts, source }) {
  return (
    <StaticPageLayout
      title={title}
      maxWidth={maxWidth}
      breadcrumb={
        <Link href="/citizen-help" className="inline-flex min-h-10 items-center gap-2 font-medium text-blue-600 hover:underline">
          <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
          Βοήθεια Πολίτη
        </Link>
      }
    >
      {source && <GuideSummary summary={summary} shortcuts={shortcuts} source={source} />}
      {children}
    </StaticPageLayout>
  );
}

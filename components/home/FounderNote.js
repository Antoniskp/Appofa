import Link from 'next/link';
import { useTranslations } from 'next-intl';

export default function FounderNote() {
  const t = useTranslations('aboutPage');
  return (
    <aside aria-labelledby="founder-note" className="app-container py-7 sm:py-10">
      <div className="flex flex-col gap-5 border-l-2 border-copper pl-5 sm:pl-8 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div className="max-w-3xl">
          <h2 id="founder-note" className="text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">
            {t('note.title')}
          </h2>
          <p className="mt-3 leading-7 text-stone-800">{t('note.body')}</p>
          <p className="mt-3 text-sm text-stone-600">
            <Link href="/users/Antonis" className="font-semibold text-stone-900 hover:underline">{t('name')}</Link>
            {' · '}{t('creator')}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 lg:flex-col">
          <Link href="/contact#contact-form" className="btn-primary text-sm">{t('note.contact')}</Link>
          <Link href="/about#reading-section-1" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-600 hover:underline">
            {t('story')}
          </Link>
        </div>
      </div>
    </aside>
  );
}

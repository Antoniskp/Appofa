import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowUpRightIcon, ChartBarIcon, ChatBubbleLeftRightIcon,
  DocumentTextIcon, LightBulbIcon, NewspaperIcon,
} from '@heroicons/react/24/outline';

const styles = {
  articles: [DocumentTextIcon, 'bg-indigo-50 text-indigo-800'],
  news: [NewspaperIcon, 'bg-sky-50 text-sky-800'],
  suggestions: [LightBulbIcon, 'bg-amber-50 text-amber-900'],
  polls: [ChartBarIcon, 'bg-teal-50 text-teal-800'],
  'civic-questions': [ChatBubbleLeftRightIcon, 'bg-violet-50 text-violet-800'],
};

export default function ArticleLinkCards({ links }) {
  const t = useTranslations('articles.linkedContent');
  return (
    <section aria-label={t('heading')} className="not-prose mt-8 border-t border-gray-200 pt-6">
      <h2 className="mb-4 text-xl font-bold text-gray-900">{t('heading')}</h2>
      <ul className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
        {links.map(({ key, href, type, title, fallback }) => {
          const [Icon, badge] = styles[type];
          return (
            <li key={key} className="min-w-0">
              <Link href={href} prefetch={false}
                className="group flex h-full flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition hover:border-gray-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
                <span className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${badge}`}>
                    <Icon aria-hidden="true" className="size-4" />{t(type)}
                  </span>
                  <ArrowUpRightIcon aria-hidden="true" className="size-4 text-gray-500 group-hover:text-gray-900" />
                </span>
                <span className="line-clamp-4 text-base font-semibold leading-snug text-gray-900 [overflow-wrap:anywhere]">
                  {title || fallback}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

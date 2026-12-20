import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { newsProfileName } from '@/lib/utils/newsProfiles';

export default function NewsProfileLinks({ article }) {
  const t = useTranslations('articles.newsLinks');
  const { linkedPeople = [], linkedOrganizations = [] } = article;
  if (!['news', 'video'].includes(article.type) || (!linkedPeople.length && !linkedOrganizations.length)) return null;

  return (
    <section aria-label={t(article.type === 'video' ? 'relatedProfiles' : 'mentioned')} className="mb-6 space-y-3 rounded-lg bg-gray-50 px-4 py-3">
      {[
        ['people', 'persons', linkedPeople],
        ['organizations', 'organizations', linkedOrganizations],
      ].filter(([, , profiles]) => profiles.length > 0).map(([label, path, profiles]) => (
        <div key={path} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <h2 className="font-medium text-gray-700">{t(label)}</h2>
          <ul className="flex flex-wrap gap-2">
            {profiles.map((profile) => (
              <li key={profile.id}>
                <Link
                  href={`/${path}/${encodeURIComponent(profile.slug)}`}
                  className="inline-block rounded-full bg-blue-50 px-3 py-1 text-blue-800 hover:bg-blue-100 hover:underline"
                >
                  {newsProfileName(profile)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

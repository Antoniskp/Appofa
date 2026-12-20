import Link from 'next/link';
import { useTranslations } from 'next-intl';
import StaticPageLayout from '@/components/StaticPageLayout';
import { publicPageMetadata } from '@/lib/route-metadata';

export const generateMetadata = publicPageMetadata(
  'directDemocracy.title', 'directDemocracy.description', '/amesi-dimokratia'
);

const report = 'https://www.ethnos.gr/greece/article/403519/dhmopshfismagiadethoiepomeneskinhseisthsorganotikhsepitrophsmetatooxitoydhmoythessalonikhs';
const linkStyle = 'font-semibold text-blue-800 underline underline-offset-4 hover:text-blue-600';

export default function DirectDemocracyPage() {
  const t = useTranslations('directDemocracy');
  return (
    <StaticPageLayout title={t('title')} showHelpfulLinks={false}>
      <div className="space-y-4">
        <p className="text-xl leading-relaxed">{t('intro')}</p>
        <a className={linkStyle} href="#participate">{t('invitation')}</a>
      </div>
      <section className="space-y-4">
        <h2 id="referendum">{t('exampleTitle')}</h2>
        <p>{t('example')}</p>
        <a className={linkStyle} href={report}>{t('source')}</a>
        <p className="border-l-4 border-copper pl-4">{t('distinction')}</p>
      </section>
      <section className="space-y-4">
        <h2 id="proposal">{t('proposalTitle')}</h2>
        <ol className="list-decimal space-y-3 pl-6">
          {['question', 'evidence', 'followUp'].map(step => <li key={step}>{t(step)}</li>)}
        </ol>
        <div className="flex flex-wrap gap-5">
          <Link className={linkStyle} href="/suggestions/new">{t('propose')}</Link>
          <Link className={linkStyle} href="/polls">{t('polls')}</Link>
        </div>
      </section>
      <section className="space-y-4 rounded-xl bg-ivory p-5 sm:p-7">
        <h2 id="participate" className="scroll-mt-24">{t('invitation')}</h2>
        <p>{t('volunteer')}</p>
        <p>{t('recommend')}</p>
        <Link className="btn-primary inline-flex" href="/contact#contact-form">{t('contact')}</Link>
      </section>
      <Link className={linkStyle} href="/dream-team/gr">{t('team')}</Link>
    </StaticPageLayout>
  );
}

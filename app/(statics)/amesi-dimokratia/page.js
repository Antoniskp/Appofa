import Link from 'next/link';
import { useTranslations } from 'next-intl';
import WorldVotes from './WorldVotes';
import ProposalDraft from './ProposalDraft';
import QuickQuestion from './QuickQuestion';
import { publicPageMetadata } from '@/lib/route-metadata';

export const generateMetadata = publicPageMetadata(
  'directDemocracy.title', 'directDemocracy.description', '/amesi-dimokratia'
);

const report = 'https://www.ethnos.gr/greece/article/403519/dhmopshfismagiadethoiepomeneskinhseisthsorganotikhsepitrophsmetatooxitoydhmoythessalonikhs';
const linkStyle = 'font-semibold text-blue-800 underline underline-offset-4 hover:text-blue-600';
const constitution = 'https://www.hellenicparliament.gr/el/Vouli-ton-Ellinon/To-Politevma/Syntagma/article-46/';
const results = 'https://www.ypes.gr/wp-content/uploads/2024/01/ApotelDHMOPSIFISMA2015-20240129.pdf';

export default function DirectDemocracyPage() {
  const t = useTranslations('directDemocracy');
  return (
    <div className="app-container space-y-10 py-5 sm:space-y-14 sm:py-9">
      <header className="grid items-center gap-6 rounded-3xl bg-teal-950 p-5 text-white sm:p-9 lg:grid-cols-2 lg:gap-10">
        <div className="space-y-5">
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{t('title')}</h1>
          <p className="text-lg text-teal-50">{t('lead')}</p>
          <nav className="flex flex-wrap gap-x-5 gap-y-3 font-semibold text-amber-100 underline underline-offset-4">
            <a href="#world">{t('abroad')}</a>
            <a href="#referendum">{t('greece')}</a>
            <a href="#proposal">{t('propose')}</a>
            <a href="#participate">{t('join')}</a>
          </nav>
        </div>
        <QuickQuestion />
      </header>
      <WorldVotes />
      <section className="grid gap-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 id="referendum" className="scroll-mt-24 text-2xl font-bold">{t('greece')} · {t('cases')}</h2>
          <p className="mt-2 text-stone-600">{t('scope')}</p>
        </div>
        <article className="space-y-3 rounded-xl border border-brand-border bg-white p-5">
          <p className="text-sm font-semibold text-blue-800">{t('request')}</p>
          <h3 className="text-xl font-bold">{t('exampleTitle')}</h3>
          <p>{t('example')}</p>
          <p>{t('council')}</p>
          <a className={linkStyle} href={report}>{t('source')}</a>
        </article>
        <article className="space-y-3 rounded-xl border border-brand-border bg-white p-5">
          <p className="text-sm font-semibold text-blue-800">{t('result')}</p>
          <h3 className="text-xl font-bold">{t('nationalTitle')}</h3>
          <p>{t('national')}</p>
          <a className={linkStyle} href={results}>{t('ministry')}</a>
        </article>
      </section>
      <section className="space-y-4">
        <h2 id="institutions" className="text-2xl font-bold">{t('rules')}</h2>
        <p>{t('nationalRule')}</p>
        <a className={linkStyle} href={constitution}>{t('parliament')}</a>
        <p className="border-l-4 border-copper pl-4">{t('distinction')}</p>
      </section>
      <ProposalDraft />
      <section className="space-y-4 rounded-xl bg-white p-5 sm:p-7">
        <h2 id="participate" className="scroll-mt-24 text-2xl font-bold">{t('invitation')}</h2>
        {['volunteer', 'recommend', 'submitCase'].map(key => (
          <details key={key} className="border-b border-brand-border pb-4">
            <summary className="cursor-pointer font-semibold">{t(key + 'Title')}</summary>
            <p className="mt-2 max-w-3xl">{t(key)}</p>
          </details>
        ))}
        <Link className="btn-primary inline-flex" href="/contact#contact-form">{t('contact')}</Link>
        <div className="flex flex-wrap gap-5">
          <Link className={linkStyle} href="/polls">{t('polls')}</Link>
          <Link className={linkStyle} href="/dream-team/gr">{t('team')}</Link>
        </div>
      </section>
    </div>
  );
}

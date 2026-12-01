import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import FoundingSigningPanel, { FoundingSigningActions, FoundingSigningProvider } from '@/components/political/FoundingSigningPanel';
import FoundingCandidateDistrictPicker from '@/components/political/FoundingCandidateDistrictPicker';
import { publicPageMetadata } from '@/lib/route-metadata';
import { SITE_URL } from '@/lib/seo';

const namePollUrl = 'https://appofasi.gr/polls/78';
const foundingLawUrl = 'https://www.hellenicparliament.gr/UserFiles/67715b2c-ec81-4f0c-ad6a-476a34d732bd/13130509.pdf';
const ministerialAppointmentsUrl = 'https://www.hellenicparliament.gr/Vouli-ton-Ellinon/To-Politevma/Syntagma/article-39/';
const founderName = 'Αντώνιος Παναγιωτόπουλος';
const foundingDocuments = [
  { key: 'proclamation', versions: [
    { number: 3, date: '2026-12-01', url: '/documents/founding-initiative/founding-proclamation-v3.el.pdf' },
    { number: 2, date: '2026-11-27', url: '/documents/founding-initiative/founding-proclamation-v2.el.pdf' },
    { number: 1, date: '2026-11-27', url: '/documents/founding-initiative/founding-proclamation-v1.el.pdf' },
    { url: '/documents/founding-proclamation-review.el.pdf' },
  ] },
  { key: 'statement', versions: [
    { number: 3, date: '2026-12-01', url: '/documents/founding-initiative/founding-statement-v3.el.pdf' },
    { number: 2, date: '2026-11-27', url: '/documents/founding-initiative/founding-statement-v2.el.pdf' },
    { number: 1, date: '2026-11-27', url: '/documents/founding-initiative/founding-statement-v1.el.pdf' },
  ] },
  { key: 'statute', versions: [
    { number: 4, date: '2026-12-01', url: '/documents/founding-initiative/party-statute-v4.el.pdf' },
    { number: 3, date: '2026-11-27', url: '/documents/founding-initiative/party-statute-v3.el.pdf' },
    { number: 2, date: '2026-11-27', url: '/documents/founding-initiative/party-statute-v2.el.pdf' },
    { number: 1, date: '2026-11-27', url: '/documents/founding-initiative/party-statute-v1.el.pdf' },
  ] },
];

const ogImage = `${SITE_URL}/images/branding/founding-initiative-og.png?v=2`;
const baseMetadata = publicPageMetadata('foundingInitiative.title', 'foundingInitiative.intro', '/founding-initiative');

export async function generateMetadata() {
  const metadata = await baseMetadata();
  const image = { url: ogImage, width: 1200, height: 630, alt: metadata.openGraph.title };
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images: [image] },
    twitter: { ...metadata.twitter, images: [ogImage] },
  };
}

export default async function FoundingInitiativePage() {
  const [t, format] = await Promise.all([getTranslations('foundingInitiative'), getFormatter()]);

  return (
    <div className="bg-ivory py-8 sm:py-12">
      <div className="app-container max-w-5xl space-y-8">
        <FoundingSigningProvider>
          <header className="grid gap-6 rounded-3xl bg-charcoal px-6 py-7 text-white sm:px-9 sm:py-9 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-center lg:gap-8">
            <div>
              <h1 className="max-w-xl text-3xl font-bold tracking-tight sm:text-5xl">{t('title')}</h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-ivory sm:text-lg">{t('intro')}</p>
            </div>
            <FoundingSigningActions />
          </header>

          <section aria-labelledby="founding-purpose" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 id="founding-purpose" className="text-2xl font-semibold text-slate-900">{t('purpose')}</h2>
            <ol className="mt-5 grid gap-4 md:grid-cols-3">
              {['beforeDecision', 'afterDecision', 'evaluateDecision'].map(step => (
                <li key={step} className="border-l-2 border-copper pl-4">
                  <h3 className="font-semibold text-slate-900">{t(step)}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-700">{t(`${step}Detail`)}</p>
                </li>
              ))}
            </ol>
            <p className="mt-5 max-w-3xl text-sm leading-6 text-slate-700">{t('purposeIntro')}</p>
            <Link href="/parliamentary-consultations" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand)] hover:underline">
              {t('seeConsultations')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </section>

          <section aria-labelledby="founding-about" className="grid gap-4 rounded-2xl border border-brand-border px-6 py-5 sm:grid-cols-2 sm:px-8">
            <div>
              <h2 id="founding-about" className="font-semibold text-slate-900">{t('about.title')}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">{t('about.founder', { name: founderName })}</p>
              <Link href="/contact" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand)] hover:underline">
                {t('about.contactAction')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">{t('about.fundingTitle')}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-700">{t('about.funding')}</p>
            </div>
          </section>

          <section id="get-involved" aria-labelledby="founding-interest" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 id="founding-interest" className="text-2xl font-semibold text-slate-900">{t('getInvolved')}</h2>
            <p className="mt-2 max-w-3xl leading-7 text-slate-700">{t('signingIntro')}</p>
            <FoundingSigningPanel />
            <details className="mt-4 border-t border-slate-200 pt-2">
              <summary className="w-fit cursor-pointer rounded py-2 text-sm font-semibold text-[var(--brand)]">{t('signingRequirements')}</summary>
              <p className="mt-2 text-sm leading-6 text-slate-700">{t('signingLaw')}</p>
              <a href={foundingLawUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--brand)] underline">{t('signingSource')}</a>
            </details>
          </section>

          <section id="proclamation" aria-labelledby="founding-proclamation" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 id="founding-proclamation" className="text-2xl font-semibold text-slate-900">{t('documents.title')}</h2>
            <p className="mt-2 max-w-3xl leading-7 text-slate-700">{t('documents.intro')}</p>
            <div className="mt-5 rounded-xl border border-brand-border bg-ivory p-4 sm:p-5">
              <h3 className="font-semibold text-slate-900">{t('proclamation.summaryTitle')}</h3>
              <ul className="mt-2 grid gap-x-6 gap-y-2 pl-5 text-sm leading-6 text-slate-700 marker:text-[var(--brand)] sm:grid-cols-2">
                {['purpose', 'ask', 'explain', 'members'].map(point => (
                  <li key={point} className="list-disc">{t(`proclamation.${point}`)}</li>
                ))}
              </ul>
            </div>
            <ul className="mt-5 grid gap-4 lg:grid-cols-3">
              {foundingDocuments.map(({ key, versions: [current, ...previous] }) => {
                const title = t(`documents.${key}.title`);
                const changesKey = `documents.${key}.changes.v${current.number}`;
                return (
                  <li key={key} className="flex flex-col items-start rounded-xl bg-slate-50 p-4 sm:p-5">
                    <h3 className="font-semibold text-slate-900">{title}</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {t('documents.version', { number: current.number })} {' · '}
                      <time dateTime={current.date}>{format.dateTime(new Date(current.date), { dateStyle: 'long', timeZone: 'UTC' })}</time>
                    </p>
                    <div className="mt-2 flex-1 text-sm leading-6 text-slate-700">
                      <p>{t(`documents.${key}.description`)}</p>
                      {t.has(changesKey) && (
                        <p className="mt-3">
                          <strong className="block text-slate-900">{t('documents.changesTitle')}</strong>
                          {t(changesKey)}
                        </p>
                      )}
                    </div>
                    <a href={current.url} target="_blank" rel="noreferrer" aria-label={t('documents.pdfLabel', { title })}
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-[var(--brand-hover)] hover:bg-ivory">
                      {t('documents.readPdf')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </a>
                    {previous.length > 0 && (
                      <details className="mt-2 text-sm text-slate-700">
                        <summary className="cursor-pointer py-2 font-medium text-[var(--brand-hover)]">{t('documents.history')}</summary>
                        <ul className="space-y-2">
                          {previous.map(version => (
                            <li key={version.url}>
                              <a href={version.url} target="_blank" rel="noreferrer" className="inline-block py-2 text-[var(--brand-hover)] underline">
                                {version.number ? t('documents.versionPdf', { number: version.number }) : t('documents.olderDraft')}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5">
              <p className="text-sm leading-6 text-slate-700">{t('documents.feedbackNote')}</p>
              <Link href="/contact#contact-form" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand)] hover:underline">
                {t('documents.feedbackAction')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </section>

          <section id="candidates" aria-labelledby="founding-candidates" className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div>
              <h2 id="founding-candidates" className="text-2xl font-semibold text-slate-900">{t('candidates.title')}</h2>
              <p className="mt-3 max-w-3xl leading-7 text-slate-700">{t('candidates.intro')}</p>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{t('candidates.pledge')}</p>
            </div>
            <FoundingCandidateDistrictPicker />
          </section>

          <div className="grid gap-6 border-t border-brand-border px-2 pt-6 md:grid-cols-2 md:gap-10">
            <section aria-labelledby="founding-name">
              <h2 id="founding-name" className="text-lg font-semibold text-slate-900">{t('nameHeading')}</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-700">{t('nameIntro')}</p>
              <Link href={namePollUrl} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand)] hover:underline">
                {t('voteOnName')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </section>
            <section id="government-choices" aria-labelledby="founding-government-choices" className="scroll-mt-24">
              <h2 id="founding-government-choices" className="text-lg font-semibold text-slate-900">{t('governmentChoices.title')}</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-700">{t('governmentChoices.intro')}</p>
              <Link href="/dream-team/gr" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand)] hover:underline">
                {t('governmentChoices.voteAction')} <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <details className="text-sm leading-6 text-slate-700">
                <summary className="w-fit cursor-pointer py-2 font-semibold text-[var(--brand)]">{t('governmentChoices.details')}</summary>
                <p className="mt-2">{t('governmentChoices.voteDetail')}</p>
                <p className="mt-2">{t('governmentChoices.exploreDetail')}</p>
                <Link href="/users" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand)] underline">{t('governmentChoices.exploreAction')}</Link>
                <p>{t('governmentChoices.followUp')}</p>
                <p className="mt-2">
                  {t('governmentChoices.appointments')}{' '}
                  <a href={ministerialAppointmentsUrl} className="font-medium text-[var(--brand)] underline">{t('governmentChoices.appointmentsSource')}</a>
                </p>
              </details>
            </section>
          </div>
        </FoundingSigningProvider>
      </div>
    </div>
  );
}

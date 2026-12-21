import { getLocale } from 'next-intl/server';
import sources from '@/lib/borrowers/sources.json';
import dates from '@/lib/borrowers/dates.json';
import { DecisionLibrary, DealExplorer, RequestLetter } from './LoanTools';

const decisions = [
  { key: 'ruling26', date: '2026-06-04', number: '6/2026' },
  { key: 'ruling23', date: '2023-02-16', number: '1/2023' },
  { key: 'ibercaja', date: '2022-05-17', number: 'C-600/19', celex: '62019CJ0600' },
  { key: 'piraeus', date: '2021-12-21', number: 'C-243/20', celex: '62020CJ0243' },
  { key: 'lexitor', date: '2019-09-11', number: 'C-383/18', celex: '62018CJ0383' },
  { key: 'aziz', date: '2013-03-14', number: 'C-415/11', celex: '62011CJ0415' },
];

const link = 'font-semibold text-teal-900 underline decoration-teal-600/50 underline-offset-4 hover:text-copper';
const panel = 'scroll-mt-24 rounded-2xl border border-brand-border bg-white p-5 sm:p-7';
const heading = 'text-xl font-bold sm:text-2xl';

function Source({ name, label }) {
  return <a className={link} href={sources[name]} rel="noreferrer" target="_blank">{label} ↗</a>;
}

export default async function LoanGuide() {
  const locale = await getLocale();
  const { default: t } = await import(`../../messages/loans/${locale}.json`);
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

  return <section className="space-y-5" aria-label={t.guide}>
    <nav className="flex flex-wrap gap-2" aria-label={t.guide}>
      {['sales', 'trace', 'rights', 'court', 'help'].map(key =>
        <a key={key} href={'#' + key} className="inline-flex min-h-11 items-center rounded-full border border-teal-800 bg-white px-4 text-sm font-semibold text-teal-950 hover:bg-teal-50">{key === 'court' ? t.library.title : t[key]}</a>)}
    </nav>
    <aside className="rounded-xl border-l-4 border-amber-600 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
      {t.urgent} <Source name="track" label={t.track} /> · <a href="#help" className={link}>{t.help}</a>
    </aside>
    <section id="sales" className={panel}>
      <h2 className={heading}>{t.saleTitle}</h2>
      <p className="my-3 max-w-4xl leading-7">{t.caution}</p>
      <DealExplorer locale={locale} labels={t.deals} />
    </section>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section id="trace" className={panel}>
        <h2 className={heading}>{t.trace}</h2>
        <ol className="my-4 list-decimal space-y-3 pl-5 leading-6">
          {t.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
        <Source name="registry" label={t.registry} />
        <RequestLetter labels={t.letter} />
      </section>
      <section id="rights" className={panel}>
        <h2 className={heading}>{t.rights}</h2>
        <p className="my-3 text-sm text-stone-600">{t.review} · 20/12/2026</p>
        {Object.entries(t.rules).map(([name, [title, body, label]]) =>
          <article key={name} className="border-t border-brand-border py-3">
            <h3 className="font-bold">{title}</h3>
            <p className="my-2 text-sm leading-6">{body}</p>
            <Source name={name} label={label} />
          </article>)}
      </section>
    </div>
    <section id="court" className={panel}>
      <h2 className={heading}>{t.library.title}</h2>
      <DecisionLibrary labels={t.library} decisions={decisions.map(({ key, date, number, celex }) => {
        const [title, summary] = t.rules[key] ?? t.judgments[key];
        return {
          date, number, title, summary, displayDate: format.format(new Date(date)),
          court: celex ? t.library.eu : t.library.gr,
          href: celex
            ? `https://eur-lex.europa.eu/legal-content/${locale.toUpperCase()}/TXT/?uri=CELEX%3A${celex}`
            : sources[key],
        };
      })} />
      <h2 className={heading}>{t.court}</h2>
      <p className="my-3 max-w-4xl leading-7">{t.courtHint}</p>
      <div className="mb-4 flex flex-wrap gap-4"><Source name="track" label={t.track} /><Source name="docket" label={t.docket} /></div>
      {dates.slice().reverse().map(({ source, date, titles }) => {
        const id = source + '-' + date;
        return <article id={id} key={id} className="grid scroll-mt-24 gap-2 border-t border-brand-border py-3 target:bg-teal-50 sm:grid-cols-[10rem_1fr_auto]">
          <time dateTime={date} className="font-bold text-teal-900">{format.format(new Date(date))}</time>
          <span>{titles[locale]}</span><Source name={source} label={t.source} />
        </article>;
      })}
    </section>
    <section id="help" className={panel}>
      <h2 className={heading}>{t.help}</h2>
      <p className="my-3 max-w-4xl leading-7">{t.advice}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(t.contacts).map(([key, [title, note]]) =>
          <div className="rounded-xl bg-ivory p-4" key={key}>
            <Source name={key} label={title} /><p className="mt-2 text-sm leading-6">{note}</p>
          </div>)}
      </div>
    </section>
  </section>;
}

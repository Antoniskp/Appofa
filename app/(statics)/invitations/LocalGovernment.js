import Link from 'next/link';
import {
  ArrowRightIcon, ChartBarIcon, ChatBubbleLeftRightIcon, CheckIcon, ChevronDownIcon,
  MegaphoneIcon, NewspaperIcon,
} from '@heroicons/react/24/outline';
import PlatformTown from '@/components/PlatformTown';
import { AccountLinks, InterestForm } from './Participation';
import { MunicipalitySearch, RecentUpdates } from './LocalParticipation';

const heading = 'text-2xl font-semibold tracking-tight sm:text-3xl';
const link = 'inline-flex min-h-11 items-center gap-2 font-semibold text-blue-700 hover:underline';
const features = [
  ['/news', NewspaperIcon],
  ['/polls', MegaphoneIcon],
  ['/progress', ChartBarIcon],
  ['/civic-questions', ChatBubbleLeftRightIcon],
];

function ProjectExample({ sample }) {
  return (
    <article className="overflow-hidden rounded-3xl border border-brand-border bg-white shadow-sm">
      <div className="flex items-center justify-between gap-2 bg-[#f7e6cc] px-5 sm:px-7">
        <p className="py-4 text-sm font-semibold text-[#674233]">{sample.label}</p>
        <PlatformTown className="w-1/2 max-w-48" />
      </div>
      <div className="px-5 py-5 sm:px-7">
        <h2 className="text-xl font-semibold sm:text-2xl">{sample.title}</h2>
        <div className="mt-4 flex justify-between text-sm font-semibold text-[#163f40]">
          <span>{sample.stage}</span><span>60%</span>
        </div>
        <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-sand">
          <div className="h-full w-3/5 rounded-full bg-[#28645b]" />
        </div>
        <ol className="my-4 space-y-2 text-sm">
          {sample.milestones.map((step, i) => (
            <li key={step} aria-current={i === 2 ? 'step' : undefined} className="flex items-center gap-3 aria-current:font-semibold">
              {i < 2 ? <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-[#28645b]" strokeWidth={3} />
                : <span aria-hidden="true" className={`mx-1 size-2 shrink-0 rounded-full ${i === 2 ? 'bg-copper ring-4 ring-sand' : 'border border-slate-500'}`} />}
              {step}
            </li>
          ))}
        </ol>
        <p className="border-t border-brand-border pt-3 text-sm font-semibold">{sample.next}</p>
        <details className="mt-1 text-sm">
          <summary className={`group cursor-pointer ${link}`}>{sample.more}<ChevronDownIcon aria-hidden="true" className="size-4 group-open:rotate-180" /></summary>
          <p className="leading-6">{sample.note}</p>
          <p className="mt-2 text-slate-600">{sample.source}</p>
        </details>
      </div>
    </article>
  );
}

export default function LocalGovernment({ text, form, account, destination }) {
  return (
    <>
      <header className="grid items-center gap-7 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
        <div>
          <p className="font-semibold text-blue-600">{text.audience}</p>
          <h1 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-tight">{text.headline}</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8">{text.intro}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 sm:justify-start">
            <a href="#municipality" className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-copper px-5 py-3 font-semibold text-white hover:bg-blue-600 sm:w-auto">
              {text.search.title}<ArrowRightIcon aria-hidden="true" className="size-5 shrink-0" />
            </a>
            <a className={link} href="#join">{text.contact}</a>
          </div>
        </div>
        <ProjectExample sample={text.sample} />
      </header>

      <section className="my-10 border-t border-brand-border pt-8">
        <h2 className={heading}>{text.benefits}</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(([href, Icon], i) => (
            <Link key={href} href={href} className="group flex gap-3 lg:block">
              <Icon aria-hidden="true" className="mb-3 size-7 shrink-0 text-copper" />
              <div>
                <h3 className="font-semibold group-hover:underline">{text.tasks[i][0]} →</h3>
                <p className="mt-2 leading-7 text-slate-700">{text.tasks[i][1]}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="municipality" className="scroll-mt-24 rounded-3xl bg-sand p-5 sm:p-8">
        <h2 className={heading}>{text.start}</h2>
        <ol className="mt-6 space-y-6">
          {text.steps.map(([title, detail], i) => (
            <li key={title} className="relative flex gap-3 before:absolute before:-bottom-6 before:left-5 before:top-0 before:border-l before:border-copper/40 last:before:hidden sm:gap-4">
              <span aria-hidden="true" className="relative grid size-10 shrink-0 place-items-center rounded-full bg-[#163f40] font-semibold text-white">
                0{i + 1}
              </span>
              <div className="min-w-0 flex-1 pt-1.5">
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-1 leading-7 text-slate-700">{detail}</p>
                {i === 0 && <MunicipalitySearch labels={text.search} />}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <RecentUpdates title={text.recent} more={text.more} />

      <section className="my-10">
        <h2 className={heading}>{text.questions}</h2>
        <div className="mt-5 divide-y divide-brand-border border-y border-brand-border">
          {text.faq.map(([question, answer]) => (
            <details key={question}>
              <summary className="group flex cursor-pointer items-center justify-between gap-4 py-4 font-semibold">
                {question}<ChevronDownIcon className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="max-w-3xl pb-5 leading-7 text-slate-700">{answer}</p>
            </details>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-6 text-sm">
          <Link className={link} href="/about">{text.about} →</Link>
          <Link className={link} href="/rules">{text.rules} →</Link>
        </div>
      </section>

      <section id="join" aria-labelledby="join-title" className="scroll-mt-24 rounded-3xl border border-brand-border bg-white p-5 sm:p-8">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr] lg:gap-12">
          <div>
            <h2 id="join-title" className={heading}>{text.join}</h2>
            <p className="mt-3 leading-7">{text.invite}</p>
            <p className="mt-3 font-semibold text-[#163f40]">{text.guest}</p>
            <p className="mt-4 text-sm leading-6 text-slate-700">{text.privacy} {text.access}</p>
          </div>
          <div className="min-w-0 [&_button]:w-full sm:[&_button]:w-auto">
            <InterestForm role="local-government" title={text.title} tasks={text.tasks.map(([title]) => title)} labels={{ ...form, ...text.form }} />
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 border-t border-brand-border pt-4 text-sm">
          <p>{text.self}</p>
          <AccountLinks secondary destination={destination} action={text.action} labels={{ ...account, register: text.register }} />
        </div>
      </section>
    </>
  );
}

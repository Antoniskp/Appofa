import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRightIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { invitations, invitationCopy } from './directory';
import { AccountLinks, InterestForm } from './Participation';
import LocalGovernment from './LocalGovernment';

export default async function Invitation({ role }) {
  const [copy, platform] = await Promise.all([invitationCopy(), getTranslations('platformGuide')]);
  return (
    <div className="bg-ivory text-charcoal">
      <div className="app-container max-w-6xl pb-12 pt-5">
        <Link href="/invitations" className="mb-5 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">
          ← {platform('pages.invitations.title')}
        </Link>
        {role === 'local-government' ? (
          <LocalGovernment text={copy[role]} form={copy.form} account={copy.account} destination={invitations[role].destination} />
        ) : <StandardInvitation role={role} copy={copy} />}
      </div>
    </div>
  );
}

function StandardInvitation({ role, copy }) {
  const { Icon, color, links, destination } = invitations[role];
  const text = copy[role];
  return (
    <>
        <header className="grid items-center gap-7 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
          <div>
            <p className="font-semibold text-blue-600">{text.title}</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-tight">{text.headline}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-8">{text.intro}</p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
              <a href="#join" className="inline-flex min-h-12 items-center gap-3 rounded-xl bg-copper px-5 py-3 font-semibold text-white hover:bg-blue-600">
                {copy.join} <ArrowRightIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
              </a>
            </div>
          </div>
          <section className={`rounded-3xl p-6 text-white sm:p-8 ${color}`}>
            <Icon aria-hidden="true" className="mb-5 h-12 w-12 text-[#f4cd9d]" />
            <h2 className="text-xl font-semibold">{copy.start}</h2>
            <p className="mb-5 mt-2 leading-7 text-white/90">{text.first}</p>
            {links.map((href, i) => (
              <Link key={href} href={href} className="flex min-h-11 items-center justify-between gap-3 border-t border-white/25 py-3 font-semibold hover:underline">
                {text.links[i]} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#f4cd9d]" />
              </Link>
            ))}
          </section>
        </header>
        <section className="my-10 border-t border-brand-border pt-8">
          <h2 className="text-2xl font-semibold sm:text-3xl">{copy.tasks}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {text.tasks.map(([title, detail]) => (
              <div key={title} className="border-l-2 border-copper pl-4">
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-2 leading-7 text-slate-700">{detail}</p>
              </div>
            ))}
          </div>
          {text.guidelines && (
            <details className="mt-6 rounded-xl border border-brand-border bg-white px-5">
              <summary className="group flex min-h-14 cursor-pointer items-center justify-between gap-4 font-semibold">
                {text.guideTitle}<ChevronDownIcon className="h-5 w-5 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <ul className="list-disc space-y-3 pb-5 pl-5 leading-7">{text.guidelines.map(line => <li key={line}>{line}</li>)}</ul>
            </details>
          )}
        </section>
        <section id="join" aria-labelledby="join-title" className="scroll-mt-24 rounded-3xl bg-sand p-5 sm:p-8">
          <h2 id="join-title" className="text-2xl font-semibold">{copy.account.title}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <AccountLinks destination={destination} action={text.action} labels={copy.account} />
          </div>
          <details className="mt-5 border-t border-brand-border">
            <summary className="group flex min-h-14 cursor-pointer items-center justify-between gap-4 font-semibold">
              {copy.form.title}
              <ChevronDownIcon className="h-5 w-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr] lg:gap-12">
              <div className="space-y-3 text-sm leading-6 text-slate-700">
                <p>{copy.form.privacy}</p>
                <p>{text.access}</p>
              </div>
              <InterestForm role={role} title={text.title} tasks={text.tasks.map(([title]) => title)} labels={copy.form} />
            </div>
          </details>
        </section>
    </>
  );
}

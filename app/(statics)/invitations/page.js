import Link from 'next/link';
import Image from 'next/image';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { getTranslations } from 'next-intl/server';
import { publicPageMetadata } from '@/lib/route-metadata';
import { invitations, invitationCopy } from './directory';
import { invitationCategories, invitationPath } from '@/lib/invitationRoutes';

export const generateMetadata = publicPageMetadata(
  'platformGuide.pages.invitations.title', 'platformGuide.pages.invitations.description', '/invitations'
);

function InvitationCard({ role, copy }) {
  const { Icon, color } = invitations[role];
  const { title, summary } = copy[role];
  if (role === 'citizens') {
    return (
      <li className="sm:col-span-2">
        <Link href={invitationPath(role)} className="group grid items-center gap-2 rounded-3xl bg-[#f7e6cc] p-6 text-[#163f40] transition-shadow hover:shadow-lg sm:grid-cols-[1.3fr_1fr] sm:p-8">
          <div>
            <h3 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{title}</h3>
            <p className="mt-3 leading-7">{summary}</p>
            <span className="mt-5 inline-flex min-h-12 items-center gap-3 rounded-xl bg-[#163f40] px-5 py-3 font-semibold text-white group-hover:underline">
              {copy.startHere} <ArrowRightIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
            </span>
          </div>
          <Image unoptimized src="/images/platform-town.svg" width={540} height={270} alt="" className="mx-auto w-full max-w-[16rem] sm:max-w-none" />
        </Link>
      </li>
    );
  }
  return (
    <li>
      <Link href={invitationPath(role)} className="surface-card surface-card-interactive group block h-full p-5">
        <div className="flex items-center gap-3">
          <span className={`shrink-0 rounded-xl p-2 text-white ${color}`}><Icon aria-hidden="true" className="h-6 w-6" /></span>
          <h3 className="text-lg font-semibold leading-6 group-hover:underline">{title}</h3>
          <ArrowRightIcon aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-copper" />
        </div>
        <p className="mt-3 leading-7 text-slate-700">{summary}</p>
      </Link>
    </li>
  );
}

export default async function InvitationsPage() {
  const [copy, platform] = await Promise.all([invitationCopy(), getTranslations('platformGuide')]);
  const categoryLinks = (
    <div className="divide-y divide-brand-border">
      {Object.keys(invitationCategories).map(key => (
        <a key={key} href={`#${key}`} className="flex min-h-12 items-center py-2 font-semibold text-blue-700 hover:underline">{copy.categories[key]}</a>
      ))}
    </div>
  );
  return (
    <div className="bg-ivory text-charcoal">
      <div className="app-container py-8 sm:py-12">
        <header className="mb-7 max-w-4xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{platform('pages.invitations.title')}</h1>
          <p className="mt-3 leading-7 text-slate-700 sm:text-lg">{copy.intro}</p>
        </header>
        <div className="grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
          <nav aria-label={copy.headline} className="lg:sticky lg:top-24">
            <div className="hidden lg:block">{categoryLinks}</div>
            <details className="lg:hidden">
              <summary className="cursor-pointer rounded-xl border border-brand-border bg-white px-4 py-3 font-semibold">{copy.headline}</summary>
              {categoryLinks}
            </details>
          </nav>
          <div className="min-w-0 space-y-10">
            {Object.entries(invitationCategories).map(([key, roles]) => (
              <section key={key} id={key} aria-labelledby={`heading-${key}`} className="scroll-mt-24">
                <h2 id={`heading-${key}`} className="mb-4 text-2xl font-semibold">{copy.categories[key]}</h2>
                <ul className="grid gap-4 sm:grid-cols-2">
                  {roles.map(role => <InvitationCard key={role} role={role} copy={copy} />)}
                </ul>
              </section>
            ))}
          </div>
        </div>
        <section className="mt-8 rounded-2xl bg-sand p-6 sm:p-8">
          <h2 className="text-xl font-semibold">{copy.exampleTitle}</h2>
          <p className="mt-2 max-w-4xl leading-7">{copy.example}</p>
          <Link href="/contribute" className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-blue-700 hover:underline">
            {copy.more} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
          </Link>
        </section>
      </div>
    </div>
  );
}

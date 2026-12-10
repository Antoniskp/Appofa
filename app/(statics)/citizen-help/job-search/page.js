import Link from 'next/link';
import { ArrowUpRightIcon } from '@heroicons/react/24/outline';
import { StaticPageLayout } from '@/components/layout';

const pagePath = '/citizen-help/job-search';
const title = 'Αναζήτηση εργασίας';
const description = 'Πλατφόρμες αγγελιών εργασίας στην Ελλάδα και την Ευρώπη, υπηρεσίες ΔΥΠΑ και προκηρύξεις ΑΣΕΠ.';

export const metadata = {
  title,
  description,
  alternates: { canonical: pagePath },
  openGraph: { title, description, url: pagePath, type: 'website' },
};

const sections = [
  {
    id: 'greece',
    title: 'Αγγελίες στην Ελλάδα',
    platforms: [
      {
        name: 'Kariera.gr',
        href: 'https://www.kariera.gr/jobs',
        description: 'Αναζήτηση αγγελιών με φίλτρα για περιοχή και κλάδο.',
      },
      {
        name: 'Skywalker.gr',
        href: 'https://www.skywalker.gr/el',
        description: 'Αγγελίες πλήρους ή μερικής απασχόλησης και πρακτικής άσκησης.',
      },
      {
        name: 'Jobfind.gr',
        href: 'https://www.jobfind.gr/jobads/',
        description: 'Θέσεις ανά πόλη και ειδικότητα, με κατηγορίες για τουρισμό, εστίαση και άλλους κλάδους.',
      },
      {
        name: 'Χρυσή Ευκαιρία (xe.gr)',
        href: 'https://www.xe.gr/',
        description: 'Επιλέξτε «Εργασία» στην αρχική σελίδα για αγγελίες ανά ειδικότητα και περιοχή.',
      },
    ],
  },
  {
    id: 'international',
    title: 'Διεθνείς πλατφόρμες',
    platforms: [
      {
        name: 'LinkedIn Jobs',
        href: 'https://www.linkedin.com/jobs/jobs-in-greece',
        description: 'Θέσεις στην Ελλάδα με φίλτρα για εταιρεία, εμπειρία και τύπο εργασίας.',
      },
      {
        name: 'Indeed',
        href: 'https://gr.indeed.com/',
        description: 'Αναζήτηση θέσεων και εργοδοτών με λέξεις-κλειδιά και τοποθεσία.',
      },
      {
        name: 'Jooble',
        href: 'https://gr.jooble.org/',
        description: 'Συγκεντρώνει αγγελίες από διαφορετικές πηγές και τις εμφανίζει ανά πόλη και ειδικότητα.',
      },
    ],
  },
  {
    id: 'public-services',
    title: 'Δημόσιες υπηρεσίες και προκηρύξεις',
    platforms: [
      {
        name: 'ΔΥΠΑ',
        href: 'https://www.dypa.gov.gr/anazitisi-thesis-ergasias',
        description: 'Αναζήτηση θέσεων και υπηρεσίες εύρεσης εργασίας της Δημόσιας Υπηρεσίας Απασχόλησης.',
      },
      {
        name: 'ΑΣΕΠ',
        href: 'https://info.asep.gr/positions',
        description: 'Επίσημες προκηρύξεις για μόνιμο και ορισμένου χρόνου προσωπικό στο Δημόσιο.',
      },
      {
        name: 'EURES',
        href: 'https://eures.europa.eu/',
        description: 'Ευρωπαϊκή πύλη με θέσεις εργασίας ανά χώρα και πληροφορίες για εργασία στο εξωτερικό.',
      },
    ],
  },
];

export default function JobSearchPage() {
  return (
    <StaticPageLayout
      title={title}
      showHelpfulLinks={false}
      breadcrumb={
        <Link href="/citizen-help" className="hover:text-copper hover:underline">
          ← Βοήθεια Πολίτη
        </Link>
      }
    >
      <p className="text-lg leading-relaxed text-gray-700">
        Αναζητήστε αγγελίες με βάση την ειδικότητα και την περιοχή σας.
        Για προκηρύξεις του Δημοσίου, συμβουλευτείτε το ΑΣΕΠ. Για εργασία σε άλλη ευρωπαϊκή χώρα, ξεκινήστε από το EURES.
      </p>

      {sections.map(({ id, title: sectionTitle, platforms }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id} className="mb-4 text-2xl font-semibold">{sectionTitle}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {platforms.map(({ name, href, description: platformDescription }) => (
              <li key={href}>
                <a
                  href={href}
                  className="group flex h-full items-start justify-between gap-4 rounded-lg border border-brand-border bg-ivory p-4 hover:border-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-copper"
                >
                  <span>
                    <span className="block font-semibold text-copper group-hover:underline">{name}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-gray-700">{platformDescription}</span>
                  </span>
                  <ArrowUpRightIcon className="mt-1 h-4 w-4 shrink-0 text-copper" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-brand-border pt-5 text-sm font-medium">
        <Link href="/dypa-unemployment" className="text-copper underline underline-offset-4">Υπηρεσίες ανεργίας της ΔΥΠΑ</Link>
        <Link href="/labor-market" className="text-copper underline underline-offset-4">Εργασιακά δικαιώματα</Link>
      </div>
    </StaticPageLayout>
  );
}

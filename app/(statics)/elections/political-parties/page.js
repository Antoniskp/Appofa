import { cookies } from 'next/headers';
import { DIRECTORY_COOKIE, directoryCountry } from '@/lib/geo/directoryCountry';
import Link from 'next/link';
import { StaticPageLayout } from '@/components/layout';
import PoliticalPartyComparison from '@/components/political/PoliticalPartyComparison';
import { fetchPublicMetadata } from '@/lib/route-metadata';
import { pageMetadata } from '@/lib/seo';
import { buildQueryEndpoint } from '@/lib/utils/queryString';

const title = 'Πολιτικά Κόμματα';
export const metadata = pageMetadata(title,
  'Γνώρισε τα πολιτικά κόμματα που καταγράφονται στην Απόφαση. Δες τις θέσεις τους, τις επίσημες πηγές και τις ψήφους των συμμετεχόντων.',
  '/elections/political-parties');

async function getPublicParties(countryCode) {
  const parties = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const path = buildQueryEndpoint('/api/organizations', { countryCode, type: 'party', publicOnly: true, positionStats: true, limit: 100, page });
    const data = (await fetchPublicMetadata(path, { cache: 'no-store' }))?.data;
    if (!Array.isArray(data?.organizations)) return null;
    if (!data.organizations.length) break;
    parties.push(...data.organizations);
    totalPages = data.pagination.totalPages;
  }
  return parties;
}

export default async function PoliticalPartiesPage({ searchParams } = {}) {
  const showClaim = (await searchParams)?.claim === '1';
  const countryCode = directoryCountry((await cookies()).get(DIRECTORY_COOKIE)?.value);
  const parties = await getPublicParties(countryCode);
  const suffix = { GR: ' στην Ελλάδα', CY: ' στην Κύπρο', RO: ' στη Ρουμανία', ALL: '' }[countryCode];
  return (
    <StaticPageLayout
      title={title + suffix}
      maxWidth="max-w-6xl"
      showHelpfulLinks={false}
      breadcrumb={
        <Link href="/elections" className="text-gray-500 hover:text-blue-600 transition-colors">
          ← Εκλογές &amp; Πολιτική
        </Link>
      }
    >
      <p className="text-lg text-gray-700 -mt-2">
        Βρες κόμματα με δημόσιο προφίλ στην Απόφαση, μέσα και έξω από τη Βουλή. Δες τις θέσεις που έχουμε καταγράψει, τις πηγές τους και πώς ψήφισαν οι συμμετέχοντες.
      </p>

      <PoliticalPartyComparison key={countryCode} parties={parties} showClaim={showClaim} />

      <section>
        <h2 className="border-t border-gray-200 pt-4 font-semibold text-gray-900">Πηγές και κάλυψη</h2>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Ο κατάλογος καλύπτει τα κόμματα που έχουν καταχωριστεί στην Απόφαση.
          Οι ψήφοι αφορούν τη συμμετοχή στην πλατφόρμα. Οι ημερομηνίες ελέγχου
          αφορούν τις πηγές των δημοσιευμένων θέσεων.{' '}
          {countryCode === 'GR' && <>Για την κοινοβουλευτική εκπροσώπηση, συμβουλεύσου το{' '}
            <a href="https://www.hellenicparliament.gr" target="_blank" rel="noopener noreferrer"
              className="underline hover:text-gray-600">Ελληνικό Κοινοβούλιο</a>.{' '}</>}
          Για σύγκριση ανά θέμα, δες τις{' '}
          <Link href="/positions" className="underline hover:text-blue-700">πολιτικές θέσεις κομμάτων και οργανισμών</Link>.
        </p>
      </section>
    </StaticPageLayout>
  );
}

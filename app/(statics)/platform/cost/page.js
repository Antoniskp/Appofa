import Link from 'next/link';
import { StaticPageLayout } from '@/components/layout';
import OrganizationFinances from '@/components/organization/OrganizationFinances';
import history from './history.json';

const title = 'Οικονομικά και κόστος ανάπτυξης';
const description = 'Οι δημόσιες οικονομικές εγγραφές της Απόφασης και μια εκτίμηση της αξίας της προσωπικής εργασίας στο Appofasi με βάση το ιστορικό του GitHub.';
const url = `${process.env.SITE_URL || 'https://appofasi.gr'}/platform/cost`;

export const metadata = {
  title, description,
  openGraph: { title, description, url, type: 'website' },
  twitter: { card: 'summary', title, description },
  alternates: { canonical: url },
};

const repo = 'https://github.com/Antoniskp/Appofa';
const date = value => new Intl.DateTimeFormat('el-GR', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
const euros = value => value.toLocaleString('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const scenarios = [30, 60, 90].map(minutes => ({
  minutes,
  hours: Math.round(history.elapsedSeconds / 3600 + history.sessions * minutes / 60),
}));
const central = scenarios[1];
const rates = [30, 50, 80];
const heading = 'text-xl font-semibold tracking-tight text-charcoal sm:text-2xl';
const link = 'font-medium text-blue-800 underline underline-offset-4';

export default function CostPage() {
  return (
    <StaticPageLayout title={title} showHelpfulLinks={false}
      breadcrumb={<Link href="/platform" className={link}>← Πλατφόρμα</Link>}>
      <section className="space-y-4">
        <h2 id="finances" className={heading}>Οικονομική εικόνα</h2>
        <p>
          Εδώ εμφανίζονται μόνο οι δημόσιες εγγραφές του οργανισμού{' '}
          <Link className={link} href="/organizations/apofasi?tab=tab_finances">Απόφαση</Link>.
          Η εκτίμηση της προσωπικής εργασίας που ακολουθεί δεν προστίθεται στα έξοδα.
        </p>
        <OrganizationFinances publicSlug="apofasi"
          unavailable="Δεν ήταν δυνατή η φόρτωση των εγγραφών. Μπορείτε να τις αναζητήσετε στο προφίλ του οργανισμού." />
      </section>

      <section className="space-y-5 border-t border-brand-border pt-8">
        <h2 id="work" className={heading}>Προσωπική εργασία ανάπτυξης</h2>
        <p>
          Από {date(history.from)} έως {date(history.to)}, ο Antonis έκανε{' '}
          <strong>{history.commits} καταχωρίσεις κώδικα (commits)</strong> σε {history.days} διαφορετικές ημέρες στο{' '}
          <a className={link} href={repo}>GitHub</a>. Οι χρονικές σημάνσεις δείχνουν πότε καταχωρίστηκαν αλλαγές.
          Η διάρκεια της εργασίας είναι εκτίμηση.
        </p>
        <div className="rounded-xl bg-slate-900 p-5 text-white sm:p-7">
          <p className="text-sm font-medium text-slate-200">Βασικό σενάριο · {central.minutes} λεπτά πριν από το πρώτο commit κάθε περιόδου</p>
          <dl className="mt-4 grid gap-5 tabular-nums sm:grid-cols-2">
            <div>
              <dt className="text-sm text-slate-200">Εκτιμώμενος χρόνος</dt>
              <dd className="mt-1 text-3xl font-semibold">{central.hours} ώρες</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-200">Αξία εργασίας με {euros(rates[1])} ανά ώρα</dt>
              <dd className="mt-1 text-3xl font-semibold">{euros(central.hours * rates[1])}</dd>
            </div>
          </dl>
        </div>
        <p>
          Αν αναθέταμε ισάριθμες ώρες σε προγραμματιστή, πόσο θα κόστιζαν;
          Ο πίνακας δείχνει πώς αλλάζει το ποσό ανάλογα με τον χρόνο και την ωριαία αμοιβή.
          Οι τιμές είναι υποθετικές και δεν τεκμηριώνουν πληρωμή ή οφειλή.
        </p>
        <div className="overflow-x-auto rounded-xl border border-brand-border">
          <table className="w-full text-right text-sm tabular-nums">
            <caption className="sr-only">Ενδεικτικό κόστος ανά διάρκεια εργασίας και ωριαία αμοιβή</caption>
            <thead className="bg-ivory">
              <tr>
                <th scope="col" className="p-2 text-left sm:p-4">Χρόνος</th>
                {rates.map(rate => <th key={rate} scope="col" className="p-1 sm:p-4">{euros(rate)}/ώρα</th>)}
              </tr>
            </thead>
            <tbody>
              {scenarios.map(row => (
                <tr key={row.minutes} className={`border-t border-brand-border ${row === central ? 'bg-slate-100 font-semibold' : ''}`}>
                  <th scope="row" className="p-2 text-left sm:p-4">
                    {row.hours} ώρες
                    <span className="block text-xs font-normal text-stone-600">+{row.minutes}′ ανά περίοδο</span>
                  </th>
                  {rates.map(rate => <td key={rate} className="whitespace-nowrap p-1 sm:p-4">{euros(row.hours * rate)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-l-4 border-slate-400 pl-4 text-base">
          <strong>Τι αξίζει το έργο σήμερα;</strong> Τα ποσά εκφράζουν μόνο το κόστος αντικατάστασης
          της προσωπικής εργασίας. Για αποτίμηση της πλατφόρμας θα χρειάζονταν και στοιχεία για τη χρήση,
          τα έσοδα, τα δικαιώματα και το κόστος μελλοντικής συντήρησης.
        </p>
      </section>

      <section className="space-y-4 border-t border-brand-border pt-8">
        <h2 id="method" className={heading}>Πώς υπολογίστηκαν οι ώρες</h2>
        <ol className="list-decimal space-y-3 pl-5 text-base marker:font-semibold">
          <li>Μετράμε μόνο commits με όνομα συντάκτη «Antonis», με βάση την ώρα του συντάκτη (UTC).
            Εξαιρούμε συγχωνεύσεις, άλλους συντάκτες και αυτοματοποιημένους λογαριασμούς.</li>
          <li>Κενό πάνω από {history.gapMinutes} λεπτά ξεκινά νέα περίοδο εργασίας.
            Στις {history.sessions} περιόδους, ο χρόνος από το πρώτο έως το τελευταίο commit
            αθροίζεται σε {(history.elapsedSeconds / 3600).toLocaleString('el-GR', { maximumFractionDigits: 1 })} ώρες.</li>
          <li>Προσθέτουμε 30, 60 ή 90 λεπτά για την προετοιμασία πριν από το πρώτο commit κάθε περιόδου,
            ακόμη κι αν είναι το μοναδικό. Στρογγυλοποιούμε το σύνολο στην πλησιέστερη ώρα
            και το πολλαπλασιάζουμε με την ωριαία αμοιβή.</li>
        </ol>
        <p className="text-base">
          Διαλείμματα μέσα στην ίδια περίοδο μπορεί να αυξάνουν την εκτίμηση.
          Σχεδιασμός, δοκιμές και υποστήριξη χωρίς commit μπορεί να μένουν εκτός.
          Το ιστορικό δεν διαχωρίζει τον χρόνο χρήσης εργαλείων τεχνητής νοημοσύνης.
        </p>
        <p className="text-sm text-stone-600">
          Η εκτίμηση αφορά την έκδοση{' '}
          <a className={link} href={`${repo}/commits/${history.revision}/`}>{history.revision.slice(0, 8)}</a>
          {' '}του Antoniskp/Appofa και δεν ενημερώνεται αυτόματα.{' '}
          <a className={link} href={`${repo}/blob/main/scripts/platform-cost.cjs`}>Κώδικας υπολογισμού</a>
        </p>
      </section>
    </StaticPageLayout>
  );
}

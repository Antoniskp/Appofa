import Link from 'next/link';
import StaticPageLayout from '@/components/StaticPageLayout';
import TelecomCostCalculator from './TelecomCostCalculator';

const SITE_URL = process.env.SITE_URL || 'https://appofasi.gr';
const title = 'Σύγκριση τιμών τηλεπικοινωνιών';
const description = 'Τρέχουσες τιμές κινητής, σταθερής και internet από την ΕΕΤΤ, έλεγχος κάλυψης και υπολογισμός του συνολικού κόστους δύο προσφορών.';

export const metadata = {
  title,
  description,
  openGraph: {
    title: `${title} - Απόφαση`,
    description,
    url: `${SITE_URL}/price-comparison/telecom`,
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: `${title} - Απόφαση`,
    description,
  },
  alternates: {
    canonical: `${SITE_URL}/price-comparison/telecom`,
  },
};

const eettComparison = 'https://www.eett.gr/online-efarmoges/efarmoges-gia-katanalotes/eett-360o-sygkrisi-timon-tilepikoinoniakon-programmaton-kai-tachydromikon-ypiresion/';
const coverageMap = 'https://www.gov.gr/ipiresies/polites-kai-kathemerinoteta/telepikoinonies/khartes-euruzonikotetas';
const portability = 'https://www.eett.gr/docs/sychnes-erotiseis-gia-katanalotes/tilefonia-amp-diadiktyo/foritotita-arithmon/';
const linkClass = 'font-semibold text-copper underline underline-offset-4 hover:text-charcoal';
const headingClass = 'mb-3 text-2xl font-semibold tracking-tight';

const planTypes = [
  {
    title: 'Κινητή τηλεφωνία',
    style: 'border-blue-200 bg-blue-50 text-blue-950',
    description: 'Ξεκίνα από τα GB και τα λεπτά που χρησιμοποιείς σε έναν συνηθισμένο μήνα.',
    check: 'Κάλυψη στα μέρη που κινείσαι, όρια ορθής χρήσης και χρεώσεις περιαγωγής.',
  },
  {
    title: 'Σταθερή & internet',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    description: 'Έλεγξε ποιες συνδέσεις είναι διαθέσιμες στη διεύθυνσή σου, όπως οπτική ίνα μέχρι το σπίτι (FTTH).',
    check: 'Ταχύτητες λήψης και αποστολής, κόστος εγκατάστασης και τι περιλαμβάνει η σταθερή τηλεφωνία.',
  },
  {
    title: 'Συνδυαστικά πακέτα',
    style: 'border-orange-200 bg-orange-50 text-orange-950',
    description: 'Σύγκρινε το κόστος ενός πακέτου κινητής και internet με το άθροισμα των χωριστών συνδρομών.',
    check: 'Πότε λήγει η συνδυαστική έκπτωση και πώς αλλάζει το πάγιο αν διακόψεις μια υπηρεσία.',
  },
];

export default function TelecomPriceComparisonPage() {
  return (
    <StaticPageLayout
      title={title}
      maxWidth="max-w-5xl"
      breadcrumb={
        <>
          <Link href="/pages" className="hover:underline">Σελίδες</Link>
          {' → '}
          <Link href="/price-comparison" className="hover:underline">Σύγκριση Τιμών</Link>
          {' → '}
          <span aria-current="page" className="text-charcoal">Τηλεπικοινωνίες</span>
        </>
      }
    >
      <section aria-labelledby="current-plans" className="rounded-2xl border border-brand-border bg-ivory p-5 sm:p-7">
        <h2 id="current-plans" className={headingClass}>Τρέχουσες τιμές κινητής και internet</h2>
        <p>
          Στο ΕΕΤΤ 360° μπορείς να συγκρίνεις προγράμματα κινητής, σταθερής και internet με βάση
          τη μηνιαία τιμή, τα GB ή την ταχύτητα σύνδεσης.
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <a className="btn-primary" href={eettComparison}>Δες τις τιμές στο ΕΕΤΤ 360°</a>
          <a className="btn-secondary" href={coverageMap}>Έλεγξε την κάλυψη</a>
        </div>
        <p className="mt-4 text-sm">
          Πριν υπογράψεις, επιβεβαίωσε την τελική τιμή, τους όρους και τη διαθεσιμότητα με τον πάροχο.
        </p>
      </section>

      <section aria-labelledby="plan-types">
        <h2 id="plan-types" className={headingClass}>Τι να συγκρίνεις ανά πακέτο</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {planTypes.map(({ title, style, description, check }) => (
            <article key={title} className={`rounded-xl border p-4 text-sm leading-relaxed ${style}`}>
              <h3 className="mb-2 text-base font-semibold">{title}</h3>
              <p>{description}</p>
              <p className="mt-2"><strong>Τι να ελέγξεις.</strong> {check}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="compare-offers">
        <h2 id="compare-offers" className={headingClass}>Πώς να συγκρίνεις δύο προσφορές</h2>
        <ol className="mb-5 list-decimal space-y-2 pl-5 text-base">
          <li>Ζήτησε γραπτή προσφορά με το τελικό πάγιο, τη διάρκεια της έκπτωσης και την τιμή που θα πληρώνεις μετά.</li>
          <li>Πρόσθεσε τα εφάπαξ έξοδα, όπως ενεργοποίηση, εγκατάσταση, εξοπλισμό ή χρέωση αποχώρησης από το σημερινό συμβόλαιο.</li>
          <li>Σύγκρινε το συνολικό κόστος για τους ίδιους μήνες και έλεγξε χωριστά τη διάρκεια δέσμευσης κάθε προσφοράς.</li>
        </ol>
        <TelecomCostCalculator />
      </section>

      <section aria-labelledby="switch-provider">
        <h2 id="switch-provider" className={headingClass}>Πριν αλλάξεις πάροχο</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-brand-border p-4">
            <dt className="font-semibold">Φορητότητα αριθμού</dt>
            <dd className="mt-1">
              Αν θέλεις να κρατήσεις τον αριθμό σου, υπέβαλε αίτηση στον νέο πάροχο. Ενημερώσου από
              τις <a className={linkClass} href={portability}>οδηγίες φορητότητας της ΕΕΤΤ</a>.
            </dd>
          </div>
          <div className="rounded-xl border border-brand-border p-4">
            <dt className="font-semibold">Δέσμευση και ενεργοποίηση</dt>
            <dd className="mt-1">
              Ζήτησε το ακριβές κόστος πρόωρης αποχώρησης και μάθε πότε ενεργοποιείται η νέα γραμμή,
              ώστε να προγραμματίσεις τη μετάβαση.
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a className={linkClass} href="https://www.eett.gr/katanalotes/tilefonia-amp-diadiktyo/diacheirisi-kataggelion/">
            Καταγγελίες για τηλεφωνία και internet στην ΕΕΤΤ
          </a>
          <a className={linkClass} href="https://www.synigoroskatanaloti.gr/el">
            Συνήγορος του Καταναλωτή
          </a>
        </div>
      </section>

      <section className="border-t border-brand-border pt-5 text-sm">
        <p>
          Θέλεις να μοιραστείς την εμπειρία σου από κάποιο πρόγραμμα τηλεπικοινωνιών;{' '}
          <Link href="/polls" className={linkClass}>Δες τις ψηφοφορίες της κοινότητας</Link>.
        </p>
      </section>
    </StaticPageLayout>
  );
}

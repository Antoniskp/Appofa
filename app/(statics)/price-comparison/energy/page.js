import Link from 'next/link';
import StaticPageLayout from '@/components/StaticPageLayout';
import { SupplyCostCalculator, SolarExportCalculator } from './EnergyCalculators';

const SITE_URL = process.env.SITE_URL || 'https://appofasi.gr';
const title = 'Σύγκριση τιμολογίων ρεύματος';
const description = 'Τρέχουσες τιμές ρεύματος από τη ΡΑΑΕΥ, σύγκριση χρωμάτων και χρεώσεων, έλεγχος Κοινωνικού Οικιακού Τιμολογίου και αποζημίωση φωτοβολταϊκών.';

export const metadata = {
  title,
  description,
  openGraph: {
    title: `${title} - Απόφαση`,
    description,
    url: `${SITE_URL}/price-comparison/energy`,
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: `${title} - Απόφαση`,
    description,
  },
  alternates: {
    canonical: `${SITE_URL}/price-comparison/energy`,
  },
};

const householdPrices = 'https://energycost.gr/καταχωρημένα-τιμολόγια-προμήθειας-η-3/';
const householdComparison = 'https://energycost.gr/υπολογισμός-τιμής-βάσει-κατανάλωσης-2/';
const dynamicComparison = 'https://energycost.gr/price-calculator-electric-home-dynamic/';
const linkClass = 'font-semibold text-copper underline underline-offset-4 hover:text-charcoal';
const headingClass = 'mb-3 text-2xl font-semibold tracking-tight';

const tariffs = [
  {
    label: 'Μπλε · Σταθερό',
    style: 'border-blue-200 bg-blue-50 text-blue-950',
    pricing: 'Η τιμή της kWh συμφωνείται για τη διάρκεια της σύμβασης.',
    check: 'Διάρκεια, πάγιο και τυχόν χρέωση πρόωρης αποχώρησης.',
  },
  {
    label: 'Πράσινο · Ειδικό',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    pricing: 'Η τιμή ανακοινώνεται έως την πρώτη ημέρα του μήνα κατανάλωσης.',
    check: 'Τιμή του ίδιου μήνα σε κάθε πάροχο, κλίμακες kWh και όροι έκπτωσης.',
  },
  {
    label: 'Κίτρινο · Κυμαινόμενο',
    style: 'border-yellow-200 bg-yellow-50 text-yellow-950',
    pricing: 'Η χρέωση ακολουθεί τον μηχανισμό του προγράμματος. Μπορεί να είναι γνωστή πριν ή μετά την περίοδο κατανάλωσης.',
    check: 'Πότε οριστικοποιείται η τιμή και ποια περίοδο αφορά η τιμή που βλέπεις.',
  },
  {
    label: 'Πορτοκαλί · Δυναμικό',
    style: 'border-orange-200 bg-orange-50 text-orange-950',
    pricing: 'Η χρέωση μεταβάλλεται μέσα στην ημέρα. Το κόστος εξαρτάται από το πότε καταναλώνεις ρεύμα.',
    check: 'Συμβατός έξυπνος μετρητής και δυνατότητα μεταφοράς κατανάλωσης στις φθηνότερες ώρες.',
  },
];

export default function EnergyPriceComparisonPage() {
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
          <span aria-current="page" className="text-charcoal">Ρεύμα</span>
        </>
      }
    >
      <section aria-labelledby="current-prices" className="rounded-2xl border border-brand-border bg-ivory p-5 sm:p-7">
        <h2 id="current-prices" className={headingClass}>Τρέχουσες τιμές οικιακού ρεύματος</h2>
        <p>
          Βρες τις χρεώσεις που έχουν δημοσιευτεί για τον μήνα που σε ενδιαφέρει στο EnergyCost της ΡΑΑΕΥ.
          Μπορείς να φιλτράρεις ανά πάροχο και χρώμα και να επιλέξεις μόνο τα προγράμματα που δέχονται νέους πελάτες.
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <a className="btn-primary" href={householdPrices}>Δες τις δημοσιευμένες τιμές</a>
          <a className="btn-secondary" href={householdComparison}>Σύγκρινε με τις δικές σου kWh</a>
        </div>
        <p className="mt-4 text-sm">
          Ορισμένες κυμαινόμενες τιμές οριστικοποιούνται μετά το τέλος του μήνα. Για τον τιμοκατάλογο
          του πράσινου οικιακού προγράμματος της ΔΕΗ, δες το{' '}
          <a className={linkClass} href="https://www.dei.gr/el/gia-to-spiti/revma/g1-g1n/">Γ1/Γ1Ν Οικιακό</a>.
        </p>
      </section>

      <section aria-labelledby="tariff-colours">
        <h2 id="tariff-colours" className={headingClass}>Τι σημαίνουν τα χρώματα</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {tariffs.map(({ label, style, pricing, check }) => (
            <article key={label} className={`rounded-xl border p-4 text-sm leading-relaxed ${style}`}>
              <h3 className="mb-2 text-base font-semibold">{label}</h3>
              <p>{pricing}</p>
              <p className="mt-2"><strong>Τι να ελέγξεις.</strong> {check}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-sm">
          Η πράσινη σήμανση δηλώνει τον τύπο τιμολόγησης. Για την προέλευση του ρεύματος, έλεγξε τις εγγυήσεις
          προέλευσης του προϊόντος.
        </p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a className={linkClass} href="https://ypen.gov.gr/10-erotiseis-apantiseis-gia-ta-nea-timologia-sti-chamili-tasi/">
            Οδηγός χρωμάτων του ΥΠΕΝ
          </a>
          <a className={linkClass} href={dynamicComparison}>Σύγκριση με δυναμικά τιμολόγια</a>
        </div>
      </section>

      <section aria-labelledby="compare-bill">
        <h2 id="compare-bill" className={headingClass}>Πώς να συγκρίνεις δύο προσφορές</h2>
        <ol className="mb-5 list-decimal space-y-2 pl-5 text-base">
          <li>Βρες τις kWh και τις ημέρες χρέωσης στον εκκαθαριστικό λογαριασμό. Για εκτίμηση 30 ημερών, πολλαπλασίασε τις kWh επί 30 και διαίρεσε με τις ημέρες χρέωσης. Αν έχεις διζωνική χρέωση, υπολόγισε κάθε ζώνη χωριστά.</li>
          <li>Σύγκρινε την τελική χρέωση προμήθειας ανά kWh και το μηνιαίο πάγιο για την ίδια κατανάλωση. Έλεγξε αν η τιμή προϋποθέτει συνέπεια πληρωμών, πάγια εντολή ή ηλεκτρονικό λογαριασμό.</li>
          <li>Πριν αλλάξεις πρόγραμμα, έλεγξε τη διάρκεια, πότε λήγουν οι προσφορές και τυχόν χρέωση αποχώρησης από το σημερινό συμβόλαιο.</li>
        </ol>
        <SupplyCostCalculator />
        <p className="mt-3 text-sm">
          Για προγράμματα με κλιμάκια ή διαφορετική τιμή ανά ζώνη, χρησιμοποίησε τη{' '}
          <a className={linkClass} href={householdComparison}>σύγκριση της ΡΑΑΕΥ</a>.
        </p>
      </section>

      <section aria-labelledby="eligibility">
        <h2 id="eligibility" className={headingClass}>Κοινωνικό Οικιακό Τιμολόγιο (ΚΟΤ)</h2>
        <p>
          Το ΚΟΤ μειώνει τη χρέωση ρεύματος στην κύρια κατοικία των δικαιούχων και παρέχεται από όλους τους προμηθευτές.
        </p>
        <dl className="my-4 grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl border border-brand-border p-4">
            <dt className="font-semibold">ΚΟΤ Α</dt>
            <dd>Για νοικοκυριά που πληρούν τις προϋποθέσεις του Ελάχιστου Εγγυημένου Εισοδήματος.</dd>
          </div>
          <div className="rounded-xl border border-brand-border p-4">
            <dt className="font-semibold">ΚΟΤ Β</dt>
            <dd>Με εισοδηματικά και περιουσιακά κριτήρια που εξαρτώνται από τη σύνθεση του νοικοκυριού.</dd>
          </div>
          <div className="rounded-xl border border-brand-border p-4">
            <dt className="font-semibold">ΚΟΤ Γ</dt>
            <dd>Για πολύτεκνες οικογένειες που πληρούν τα κριτήρια του ειδικού τιμολογίου.</dd>
          </div>
        </dl>
        <h3 className="mb-2 text-lg font-semibold">Πώς ελέγχεις αν το δικαιούσαι</h3>
        <ol className="list-decimal space-y-2 pl-5 text-base">
          <li>Έχε πρόχειρα τον ΑΜΚΑ σου και τον αριθμό παροχής της κύριας κατοικίας. Έλεγξε ότι ο λογαριασμός είναι στο όνομά σου ή του/της συζύγου σου, σύμφωνα με τις οδηγίες της υπηρεσίας.</li>
          <li>Συνδέσου στην ΗΔΙΚΑ με Taxisnet, επίλεξε κατηγορία και δήλωσε την παροχή, το email και το κινητό σου. Για ΚΟΤ Β μπορεί να χρειαστεί συναίνεση ενήλικων φιλοξενούμενων.</li>
          <li>Δες το αποτέλεσμα, το τετραμηνιαίο όριο κατανάλωσης ή τον λόγο απόρριψης. Ολοκλήρωσε την οριστική υποβολή και έλεγχε στην ΗΔΙΚΑ πότε ανοίγει η ετήσια επανυποβολή.</li>
        </ol>
        <a className="btn-primary mt-5 text-sm" href="https://www.idika.gr/kot/">Έλεγχος και αίτηση στην ΗΔΙΚΑ</a>
        <p className="mt-3 text-sm">
          Στην ίδια υπηρεσία μπορείς να ελέγξεις αν δικαιούσαι ένταξη στο Μητρώο Ευάλωτων Πελατών. Δες και τις{' '}
          <a className={linkClass} href="https://www.idika.gr/kot/Home/Info">συχνές ερωτήσεις της ΗΔΙΚΑ</a>.
        </p>

        <div className="mt-6 grid gap-4 border-t border-brand-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <h3 className="text-base font-semibold">Διζωνική μειωμένη χρέωση</h3>
            <p className="mt-1">Έλεγξε αν η παροχή σου είναι στο διζωνικό σύστημα και δες το ισχύον ωράριο.</p>
            <a className={linkClass} href="https://apps.deddie.gr/ccrWebapp/dizoniko.html">Έλεγχος παροχής στον ΔΕΔΔΗΕ</a>
          </div>
          <div>
            <h3 className="text-base font-semibold">Δυναμικό τιμολόγιο</h3>
            <p className="mt-1">Ζήτησε από τον πάροχο να επιβεβαιώσει ότι η παροχή σου διαθέτει συμβατό έξυπνο μετρητή.</p>
            <a className={linkClass} href="https://www.deddie.gr/el/ypiresies/eksipnoi-metrites/">Έξυπνοι μετρητές ΔΕΔΔΗΕ</a>
          </div>
        </div>
      </section>

      <section aria-labelledby="solar">
        <h2 id="solar" className={headingClass}>Πόσο πληρώνει η ΔΕΗ για φωτοβολταϊκά;</h2>
        <p>
          Η αξία του πλεονάσματος εξαρτάται από το καθεστώς σύνδεσης, τη σύμβαση και την τιμή που εφαρμόζεται
          όταν εξάγεις ρεύμα. Στον λογαριασμό ή στην εκκαθάριση αναζήτησε τις kWh που αποζημιώθηκαν,
          την περίοδο, την τιμή και τυχόν κρατήσεις.
        </p>
        <dl className="my-5 space-y-3 text-base">
          <div>
            <dt className="font-semibold">Οικιακό net billing με αποζημίωση</dt>
            <dd>Η παραγωγή που χρησιμοποιείς στο σπίτι μειώνει τις αγορές από το δίκτυο. Η ΔΕΗ περιγράφει αποτίμηση του πλεονάσματος βάσει της Αγοράς Επόμενης Ημέρας για το SolarNet. Στο ειδικό πρόγραμμα οικιακών φωτοβολταϊκών έως 10,8 kW, η αξία πιστώνεται στον εκκαθαριστικό λογαριασμό. Για εγκαταστάσεις του προγράμματος που αποζημιώνονται μέσω της Αγοράς Επόμενης Ημέρας, η αρνητική τιμή ενός διαστήματος λογίζεται ως μηδενική. Στα μη διασυνδεδεμένα νησιά εφαρμόζεται η προβλεπόμενη Ειδική Τιμή Αγοράς.</dd>
          </div>
          <div>
            <dt className="font-semibold">Υφιστάμενο net metering</dt>
            <dd>Η σύμβαση προβλέπει συμψηφισμό σε kWh. Τυχόν πλεόνασμα μηδενίζεται στην εκκαθάριση που ορίζει η σύμβαση.</dd>
          </div>
          <div>
            <dt className="font-semibold">Παραγωγοί που πωλούν ρεύμα</dt>
            <dd>Η εκκαθάριση εξαρτάται από τη σύμβαση πώλησης, λειτουργικής ενίσχυσης ή εκπροσώπησης στην αγορά. Για παλιό συμβόλαιο φωτοβολταϊκών στέγης, δες την τιμή της δικής σου σύμβασης. Έλεγξε ποιος εκκαθαρίζει την παραγωγή σου, όπως ο ΔΑΠΕΕΠ, ο εκπρόσωπός σου ή ο αγοραστής.</dd>
          </div>
        </dl>
        <SolarExportCalculator />
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a className={linkClass} href="https://www.dei.gr/el/gia-to-spiti/myenergy/myenergy-solar/myenergy-solarnet/">Net billing στη ΔΕΗ</a>
          <a className={linkClass} href="https://search.et.gr/el/fek/?fekId=805299">Πλαίσιο αυτοκατανάλωσης (ΦΕΚ Β΄ 5573/2026)</a>
          <a className={linkClass} href="https://api.et.gr/apiLAW/1/2026/5356/pdf#page=30">Αποζημίωση οικιακών φωτοβολταϊκών (άρθρο 29)</a>
          <a className={linkClass} href="https://www.enexgroup.gr/el/markets-publications-el-day-ahead-market">Τιμές Αγοράς Επόμενης Ημέρας</a>
          <a className={linkClass} href="https://www.dapeep.gr/">Εκκαθαρίσεις παραγωγών ΔΑΠΕΕΠ</a>
        </div>
      </section>

      <section className="border-t border-brand-border pt-5 text-sm">
        <p>
          Θέλεις να μοιραστείς την εμπειρία σου από κάποιο πρόγραμμα ρεύματος;{' '}
          <Link href="/polls" className={linkClass}>Δες τις ψηφοφορίες της κοινότητας</Link>.
        </p>
      </section>
    </StaticPageLayout>
  );
}

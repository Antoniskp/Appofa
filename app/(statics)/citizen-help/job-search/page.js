import Link from 'next/link';
import { ArrowUpRightIcon } from '@heroicons/react/24/outline';
import { StaticPageLayout } from '@/components/layout';

const pagePath = '/citizen-help/job-search';
const title = 'Αναζήτηση εργασίας';
const description = 'Αγγελίες εργασίας στην Ελλάδα και την Ευρώπη, τηλεργασία, πρακτική άσκηση, εποχικές θέσεις, υπηρεσίες ΔΥΠΑ και προκηρύξεις ΑΣΕΠ.';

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
        href: 'https://www.skywalker.gr/el/theseis-ergasias-ellada',
        description: 'Αγγελίες πλήρους ή μερικής απασχόλησης και πρακτικής άσκησης.',
      },
      {
        name: 'Jobfind.gr',
        href: 'https://www.jobfind.gr/jobads/',
        description: 'Θέσεις ανά πόλη και ειδικότητα, με κατηγορίες για τουρισμό, εστίαση και άλλους κλάδους.',
      },
      {
        name: 'Χρυσή Ευκαιρία (xe.gr)',
        href: 'https://www.xe.gr/εργασία/εύρεση-εργασίας',
        description: 'Τοπικές αγγελίες για καταστήματα, τεχνικά επαγγέλματα και υπηρεσίες.',
      },
      {
        name: 'Jobily',
        href: 'https://jobily.gr/jobs/aggelies-ergasias/',
        description: 'Φιλτράρετε θέσεις ανά περιοχή, ειδικότητα και τρόπο εργασίας.',
      },
      {
        name: 'WhereWeWork',
        href: 'https://www.wherewework.gr/el/theseis-ergasias',
        description: 'Δείτε αγγελίες μαζί με αξιολογήσεις εργοδοτών και πληροφορίες για μισθούς.',
      },
      {
        name: 'linq (πρώην CollegeLink)',
        href: 'https://app.linq.co/el/job-board',
        description: 'Αναζητήστε πρακτική άσκηση ή την πρώτη σας δουλειά ανά κλάδο.',
      },
      {
        name: 'Jobseeker.gr',
        href: 'https://www.jobseeker.gr/',
        description: 'Αγγελίες για μόνιμη και εποχική εργασία στην Ελλάδα και το εξωτερικό.',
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
        name: 'ΔΥΠΑ – Hot Jobs',
        href: 'https://www2.dypa.gov.gr/hotjobs',
        description: 'Αναζητήστε αγγελίες επιχειρήσεων με φίλτρα για περιοχή και επίπεδο εκπαίδευσης.',
      },
      {
        name: 'ΑΣΕΠ',
        href: 'https://info.asep.gr/positions',
        description: 'Επίσημες προκηρύξεις για μόνιμο και ορισμένου χρόνου προσωπικό στο Δημόσιο.',
      },
      {
        name: 'Άτλας',
        href: 'https://atlas.grnet.gr/practice-offers.html',
        description: 'Θέσεις πρακτικής άσκησης για φοιτητές ΑΕΙ. Συνδεθείτε με τον ιδρυματικό σας λογαριασμό.',
      },
      {
        name: 'EURES μέσω Europass',
        href: 'https://europass.europa.eu/el/find-jobs',
        description: 'Αναζητήστε θέσεις σε ευρωπαϊκές χώρες με λέξεις-κλειδιά και τόπο εργασίας.',
      },
      {
        name: 'EU Careers',
        href: 'https://eu-careers.europa.eu/el',
        description: 'Διαγωνισμοί και ευκαιρίες απασχόλησης στα θεσμικά όργανα της Ευρωπαϊκής Ένωσης.',
      },
    ],
  },
  {
    id: 'recruitment',
    title: 'Εταιρείες στελέχωσης',
    platforms: [
      {
        name: 'Randstad Ελλάδας',
        href: 'https://www.randstad.gr/theseis-ergasias/',
        description: 'Θέσεις ανά περιφέρεια και κλάδο, από πωλήσεις έως μηχανική και πληροφορική.',
      },
      {
        name: 'ManpowerGroup Ελλάδας',
        href: 'https://www.manpower.gr/el/anazetese-ergasias',
        description: 'Αναζητήστε θέσεις σε επιχειρήσεις που προσλαμβάνουν μέσω της Manpower.',
      },
      {
        name: 'Adecco Ελλάδας',
        href: 'https://www.adecco.com/el-gr/ypopsifioi/theseis-ergasias',
        description: 'Δείτε διαθέσιμες θέσεις και ορίστε ειδοποιήσεις για νέες αγγελίες.',
      },
      {
        name: 'iTechScope',
        href: 'https://www.itechscope.com/',
        description: 'Θέσεις για προγραμματιστές, μηχανικούς και τεχνικούς υποστήριξης.',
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
      {
        name: 'Jobs by Workable',
        href: 'https://jobs.workable.com/',
        description: 'Βρείτε αγγελίες εταιρειών που δέχονται αιτήσεις μέσω Workable.',
      },
      {
        name: 'HiringCafe',
        href: 'https://hiringcafe.com/jobs',
        description: 'Αναζητήστε θέσεις ανά χώρα, ειδικότητα και εύρος αποδοχών.',
      },
      {
        name: 'Welcome to the Jungle',
        href: 'https://www.welcometothejungle.com/en/jobs',
        description: 'Δείτε θέσεις εργασίας και γνωρίστε τις ομάδες των εταιρειών που προσλαμβάνουν.',
      },
    ],
  },
  {
    id: 'remote',
    title: 'Τηλεργασία',
    note: 'Πριν κάνετε αίτηση, ελέγξτε αν ο εργοδότης δέχεται υποψηφίους που εργάζονται από την Ελλάδα και ποια ζώνη ώρας απαιτεί.',
    platforms: [
      {
        name: 'Working Nomads',
        href: 'https://www.workingnomads.com/remote-greece-jobs',
        description: 'Θέσεις για εργασία από την Ελλάδα σε πωλήσεις, υποστήριξη, τεχνολογία και άλλους κλάδους.',
      },
      {
        name: 'Himalayas',
        href: 'https://himalayas.app/jobs/countries/greece',
        description: 'Αγγελίες για υποψηφίους στην Ελλάδα με πληροφορίες για απαιτούμενη εμπειρία και δεξιότητες.',
      },
      {
        name: 'WorkRemotely.eu',
        href: 'https://workremotely.eu/remote-jobs/greece',
        description: 'Θέσεις εξ αποστάσεως για κατοίκους Ελλάδας, με επιλογές ανά γλώσσα εργασίας.',
      },
      {
        name: 'Jobgether',
        href: 'https://jobgether.com/remote-jobs/greece',
        description: 'Δείτε εξ αποστάσεως θέσεις με επιλεγμένη χώρα την Ελλάδα.',
      },
      {
        name: 'EU Remote Jobs',
        href: 'https://euremotejobs.com/',
        description: 'Θέσεις πλήρους απασχόλησης και έργα για συνεργάτες σε ευρωπαϊκές ζώνες ώρας.',
      },
      {
        name: 'We Work Remotely',
        href: 'https://weworkremotely.com/',
        description: 'Αναζητήστε αγγελίες με ένδειξη «Anywhere in the World» ή με την Ελλάδα στις επιλέξιμες χώρες.',
      },
      {
        name: 'Remotive',
        href: 'https://remotive.com/remote-jobs',
        description: 'Αναζήτηση ανά ειδικότητα, από σχεδιασμό και μάρκετινγκ έως εξυπηρέτηση πελατών.',
      },
      {
        name: 'Remote',
        href: 'https://remote.com/jobs',
        description: 'Βρείτε διεθνείς θέσεις τηλεργασίας με βάση την ειδικότητα και την τοποθεσία σας.',
      },
    ],
  },
  {
    id: 'technology',
    title: 'Τεχνολογία, startups και έρευνα',
    platforms: [
      {
        name: 'Wellfound',
        href: 'https://wellfound.com/location/greece',
        description: 'Θέσεις σε νεοφυείς επιχειρήσεις με τοποθεσία την Ελλάδα.',
      },
      {
        name: 'Y Combinator',
        href: 'https://www.ycombinator.com/jobs/location/europe',
        description: 'Θέσεις σε ευρωπαϊκές νεοφυείς επιχειρήσεις, από ανάπτυξη λογισμικού έως πωλήσεις.',
      },
      {
        name: 'WordPress Jobs',
        href: 'https://jobs.wordpress.net/',
        description: 'Θέσεις και έργα για κατασκευή, σχεδιασμό και υποστήριξη ιστοτόπων WordPress.',
      },
      {
        name: 'EURAXESS',
        href: 'https://euraxess.ec.europa.eu/jobs/search',
        description: 'Ερευνητικές θέσεις, διδακτορικά και υποτροφίες ανά επιστημονικό πεδίο και χώρα.',
      },
    ],
  },
  {
    id: 'tourism',
    title: 'Τουρισμός και εστίαση',
    platforms: [
      {
        name: 'JOBmatch by ΔΥΠΑ',
        href: 'https://jobmatch.dypa.gov.gr/',
        description: 'Βρείτε προσωρινή ή μόνιμη δουλειά στον τουρισμό και την εστίαση με βάση την περιοχή και το ωράριο.',
      },
      {
        name: 'Hosco',
        href: 'https://www.hosco.com/en/jobs',
        description: 'Θέσεις εργασίας και πρακτικής άσκησης σε ξενοδοχεία και εστιατόρια.',
      },
      {
        name: 'Job Trust',
        href: 'https://jobtrust.gr/en/jobs',
        description: 'Εποχική εργασία σε ξενοδοχεία και τουριστικά θέρετρα στην Ελλάδα.',
      },
      {
        name: 'HotelTechJobs',
        href: 'https://hoteltechjobs.com/',
        description: 'Θέσεις σε εταιρείες που αναπτύσσουν και υποστηρίζουν λογισμικό για ξενοδοχεία.',
      },
    ],
  },
  {
    id: 'maritime',
    title: 'Ναυτιλία και σκάφη αναψυχής',
    platforms: [
      {
        name: 'Γραφείο Ευρέσεως Ναυτικής Εργασίας (ΓΕΝΕ)',
        href: 'https://generg.gr/prosferomenes-theseis-ergasias/',
        description: 'Δείτε ποιες ειδικότητες ζητούν οι πλοιοκτήτριες εταιρείες, τον τύπο του πλοίου και τα στοιχεία επικοινωνίας.',
      },
      {
        name: 'Skipper & Crew Greece',
        href: 'https://skipperandcrew.gr/el/crew/',
        description: 'Αγγελίες στην Ελλάδα για κυβερνήτες, πληρώματα και προσωπικό βάσης σκαφών.',
      },
      {
        name: 'Crew HQ',
        href: 'https://www.crewhq.me/jobs',
        description: 'Αναζητήστε θέσεις σε θαλαμηγούς ανά τμήμα και ειδικότητα.',
      },
      {
        name: 'Yacrew',
        href: 'https://www.yacrew.com/browse/',
        description: 'Θέσεις σε σκάφη αναψυχής για προσωπικό καταστρώματος, μηχανής και φιλοξενίας.',
      },
      {
        name: 'Faststream',
        href: 'https://www.faststream.com/disciplines/shipping-jobs-maritime-jobs',
        description: 'Θέσεις στη στεριά για διαχείριση πλοίων, ναυλώσεις και τεχνικές υπηρεσίες.',
      },
      {
        name: 'Spinnaker',
        href: 'https://spinnaker-global.com/jobseekers/',
        description: 'Εμπορικές, διοικητικές και τεχνικές θέσεις σε ναυτιλιακές εταιρείες.',
      },
    ],
  },
  {
    id: 'freelance',
    title: 'Ανεξάρτητη εργασία και έργα AI',
    note: 'Ελέγξτε τη διάρκεια του έργου, τον τρόπο πληρωμής και τυχόν προμήθειες της πλατφόρμας.',
    platforms: [
      {
        name: 'Upwork',
        href: 'https://www.upwork.com/freelance-jobs/',
        description: 'Βρείτε έργα με ωριαία ή συμφωνημένη αμοιβή και υποβάλετε πρόταση στον πελάτη.',
      },
      {
        name: 'Freelancer',
        href: 'https://www.freelancer.com/jobs/',
        description: 'Αναθέσεις έργων και διαγωνισμοί για σχεδιασμό, προγραμματισμό, συγγραφή και άλλες ειδικότητες.',
      },
      {
        name: 'PeoplePerHour',
        href: 'https://www.peopleperhour.com/freelance-jobs',
        description: 'Αναζητήστε έργα για μετάφραση, δημιουργία περιεχομένου και ψηφιακές υπηρεσίες.',
      },
      {
        name: 'TELUS Digital AI Community',
        href: 'https://www.telusdigital.com/careers/ai-community',
        description: 'Έργα αξιολόγησης αποτελεσμάτων αναζήτησης και ψηφιακού περιεχομένου ανά γλώσσα και χώρα.',
      },
      {
        name: 'Outlier',
        href: 'https://app.outlier.ai/opportunities',
        description: 'Εργασίες εκπαίδευσης μοντέλων τεχνητής νοημοσύνης, όπως η αξιολόγηση απαντήσεων.',
      },
      {
        name: 'Alignerr',
        href: 'https://www.alignerr.com/jobs',
        description: 'Έργα τεχνητής νοημοσύνης για ειδικούς στον προγραμματισμό, τις θετικές επιστήμες και την επεξεργασία ήχου.',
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
      <div className="space-y-4 text-lg leading-relaxed text-gray-700">
        <p>
          Συμπληρώστε πρώτα το προφίλ σας στο{' '}
          <a href="https://europass.europa.eu/en" className="text-copper underline underline-offset-4">Europass</a>{' '}
          και δημιουργήστε το βιογραφικό σας. Αν θέλετε, ζητήστε από ένα εργαλείο τεχνητής νοημοσύνης
          να σας βοηθήσει να περιγράψετε με σαφήνεια την εμπειρία και τις δεξιότητές σας.
        </p>
        <p>
          Συμπληρώστε επίσης το προφίλ σας στο{' '}
          <a href="https://www.linkedin.com/" className="text-copper underline underline-offset-4">LinkedIn</a>.
          Ορισμένοι εργοδότες ζητούν βιογραφικό Europass, σύνδεσμο προς το προφίλ σας στο LinkedIn ή και τα δύο.
        </p>
        <p>
          Για θέσεις κοντά σας, αναζητήστε την ειδικότητά σας μαζί με την πόλη ή το νησί σας.
          Στις διεθνείς πλατφόρμες, δοκιμάστε και τον αγγλικό τίτλο της θέσης με τοποθεσία «Greece».
        </p>
      </div>

      {sections.map(({ id, title: sectionTitle, note, platforms }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id} className="mb-4 text-2xl font-semibold">{sectionTitle}</h2>
          {note && <p className="mb-4 text-gray-700">{note}</p>}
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

import { pageMetadata } from '@/lib/seo';
import ServiceGuide from '../ServiceGuide';
import { propertyServices } from '../services';
import styles from '../services.module.css';

const service = propertyServices.pleistiriasmoi;
const searchUrl = 'https://www.eauction.gr/Home/HlektronikoiPleistiriasmoi';

export const metadata = pageMetadata(service.title, service.description, service.path);

const links = [
  {
    href: service.url,
    title: 'Πλατφόρμα eAuction',
    description: 'Ανοίξτε την επίσημη πλατφόρμα και επιλέξτε «Πλειστηριασμοί» ή «Είσοδος».',
  },
  {
    href: 'https://www.eauction.gr/Home/HowTo',
    title: 'Οδηγίες εγγραφής και συμμετοχής',
    description: 'Δείτε τα βήματα για τη δημιουργία λογαριασμού, την υποβολή αίτησης και τη συμμετοχή στη διαδικασία.',
  },
  {
    href: 'https://www.eauction.gr/FAQ',
    title: 'Συχνές ερωτήσεις eAuction',
    description: 'Βρείτε απαντήσεις για την αναζήτηση, τις αιτήσεις συμμετοχής και τη χρήση της πλατφόρμας.',
  },
  {
    href: 'https://www.eauction.gr/Contact',
    title: 'Επικοινωνία με το eAuction',
    description: 'Βρείτε τα επίσημα στοιχεία εξυπηρέτησης για υποψήφιους πλειοδότες.',
  },
];

export default function PleistiriasmoiPage() {
  return (
    <ServiceGuide
      service={service}
      action={{ href: searchUrl, label: 'Αναζήτηση πλειστηριασμών' }}
      linksTitle="Επίσημοι σύνδεσμοι eAuction"
      links={links}
      related={[
        { href: propertyServices.ktimatologio.path, label: propertyServices.ktimatologio.title },
        { href: '/property-transfer', label: 'Μεταβίβαση ακινήτου' },
      ]}
    >
      <section className={styles.helpPanel} aria-labelledby="auction-steps">
        <h2 id="auction-steps">Από την αναζήτηση στη συμμετοχή</h2>
        <ol className={styles.steps}>
          <li><strong>Βρείτε την ανάρτηση.</strong> Αναζητήστε τον πλειστηριασμό και ανοίξτε την καταχώριση για να δείτε την κατάσταση, την ημερομηνία, την τιμή πρώτης προσφοράς και τα αναρτημένα έγγραφα.</li>
          <li><strong>Εγγραφείτε ως υποψήφιος πλειοδότης.</strong> Ακολουθήστε τις οδηγίες εγγραφής του eAuction για την περίπτωσή σας.</li>
          <li><strong>Υποβάλετε αίτηση για τον συγκεκριμένο πλειστηριασμό.</strong> Ελέγξτε στην καταχώριση την προθεσμία, τους όρους, τα δικαιολογητικά και τις οδηγίες για την εγγύηση συμμετοχής.</li>
        </ol>
      </section>
    </ServiceGuide>
  );
}

import { pageMetadata } from '@/lib/seo';
import ServiceGuide from '../ServiceGuide';
import { propertyServices } from '../services';
import styles from '../services.module.css';

const service = propertyServices.ktimatologio;

export const metadata = pageMetadata(service.title, service.description, service.path);

const links = [
  {
    href: 'https://www.ktimatologio.gr/maps',
    title: 'Ψηφιακός Χάρτης Κτηματολογίου',
    description: 'Εντοπίστε το γεωτεμάχιο και δείτε τα όρια, την έκταση και τον ΚΑΕΚ του, όπου είναι διαθέσιμα.',
  },
  {
    href: 'https://www.ktimatologio.gr/e-services/2',
    title: 'Ηλεκτρονική δήλωση',
    description: 'Υποβάλετε δήλωση για τα δικαιώματά σας σε ακίνητο σε περιοχή υπό κτηματογράφηση.',
  },
  {
    href: 'https://www.ktimatologio.gr/e-services/14',
    title: 'Τα ακίνητά μου',
    description: 'Δείτε τα κτηματολογικά στοιχεία που συνδέονται με εσάς σε περιοχές όπου λειτουργεί Κτηματολόγιο.',
  },
  {
    href: 'https://www.ktimatologio.gr/e-services/12',
    title: 'Πιστοποιητικά και αντίγραφα',
    description: 'Υποβάλετε αίτηση για πιστοποιητικό ή αντίγραφο, όπως κτηματολογικό φύλλο ή απόσπασμα διαγράμματος.',
  },
  {
    href: 'https://www.ktimatologio.gr/e-services/9',
    title: 'Καταχώριση πράξης ή διόρθωση',
    description: 'Βρείτε την υπηρεσία για υποβολή συμβολαίου ή αίτηση διόρθωσης πρόδηλου σφάλματος.',
  },
  {
    href: 'https://www.ktimatologio.gr/eksipiretisi-politon',
    title: 'Εξυπηρέτηση πολιτών',
    description: 'Βρείτε στοιχεία επικοινωνίας και στείλτε ερώτημα στο Ελληνικό Κτηματολόγιο.',
  },
];

export default function KtimatologioPage() {
  return (
    <ServiceGuide
      service={service}
      action={{ href: service.url, label: 'Υπηρεσίες για πολίτες' }}
      linksTitle="Υπηρεσίες Κτηματολογίου"
      links={links}
      related={[
        { href: '/property-transfer', label: 'Μεταβίβαση ακινήτου' },
        { href: propertyServices.pleistiriasmoi.path, label: propertyServices.pleistiriasmoi.title },
      ]}
    >
      <section className={styles.helpPanel} aria-labelledby="registry-stage">
        <h2 id="registry-stage">Ποια υπηρεσία χρειάζεστε;</h2>
        <p>Ξεκινήστε από τον χάρτη για να δείτε σε ποιο στάδιο βρίσκεται η περιοχή του ακινήτου. Κατά την κτηματογράφηση, οι διαθέσιμες ενέργειες εξαρτώνται από το στάδιο της περιοχής. Αν λειτουργεί ήδη Κτηματολόγιο, μπορείτε να δείτε εγγραφές, να ζητήσετε πιστοποιητικά ή να βρείτε την κατάλληλη διαδικασία διόρθωσης.</p>
      </section>
    </ServiceGuide>
  );
}

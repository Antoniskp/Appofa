import {
  ScaleIcon,
  TruckIcon,
  BriefcaseIcon,
  HeartIcon,
  BuildingLibraryIcon,
  UsersIcon,
  CalculatorIcon,
  HomeIcon,
  BuildingOfficeIcon,
  WrenchIcon,
  GlobeAltIcon,
  RocketLaunchIcon,
  ChartBarIcon,
  ComputerDesktopIcon,
  CurrencyEuroIcon,
  MagnifyingGlassIcon,
  MapIcon,
  CalendarDaysIcon,
} from '@heroicons/react/24/outline';
import CitizenDirectory from './CitizenDirectory';
import { civicToolsPath } from '../education/digital-tools/tools';

export const metadata = {
  title: 'Βοήθεια Πολίτη',
  description: 'Οδηγοί για αναζήτηση εργασίας, επιδόματα, δημόσιες υπηρεσίες, δικαιώματα, φορολογία και μεταβιβάσεις.',
  alternates: { canonical: '/citizen-help' },
};

const categories = [
  {
    id: 'benefits',
    title: 'Επιδόματα & κοινωνική στήριξη',
    pages: [
      { href: '/citizen-help/benefits', keywords: 'επίδομα παιδιού στέγαση θέρμανση ενοίκιο ΟΠΕΚΑ Α21 αναπηρία', label: 'Επιδόματα', description: 'Δικαιούχοι, ποσά, αιτήσεις και προθεσμίες ανά παροχή', Icon: CurrencyEuroIcon },
      { href: '/calendar?category=benefits', label: 'Ημερολόγιο επιδομάτων', description: 'Επιβεβαιωμένες προθεσμίες αιτήσεων και ημερομηνίες παροχών', Icon: CalendarDaysIcon },
    ],
  },
  {
    id: 'transparency',
    title: 'Διαφάνεια & Λογοδοσία',
    pages: [
      { href: civicToolsPath, label: 'Εργαλεία διαφάνειας', description: 'MizAI, OpenCouncil, Vouliwatch, Διαύγεια — δείτε πώς αποφασίζει και ξοδεύει το Δημόσιο', Icon: MagnifyingGlassIcon },
      { href: '/citizen-help/public-officials-salaries', label: 'Αμοιβές Αξιωματούχων', description: 'Μισθοί και αντιμισθίες αιρετών και αξιωματούχων', Icon: CurrencyEuroIcon },
    ],
  },
  {
    id: 'rights',
    title: 'Δικαιώματα & Προστασία',
    pages: [
      { href: '/consumer-rights', keywords: 'εγγύηση επιστροφή καταγγελία υπαναχώρηση', label: 'Δικαιώματα Καταναλωτή', description: 'Γνωρίστε τα δικαιώματά σας στις αγορές', Icon: ScaleIcon },
    ],
  },
  {
    id: 'work',
    title: 'Εργασία & Ασφάλιση',
    pages: [
      { href: '/citizen-help/job-search', keywords: 'δουλειά θέσεις προκήρυξη τηλεργασία', label: 'Αναζήτηση εργασίας', description: 'Αγγελίες στην Ελλάδα και την Ευρώπη, ΔΥΠΑ και προκηρύξεις ΑΣΕΠ', Icon: MagnifyingGlassIcon },
      { href: '/dypa-unemployment', keywords: 'ΟΑΕΔ άνεργος εγγραφή κατάρτιση', label: 'ΔΥΠΑ - Ανεργία', description: 'Επίδομα ανεργίας και υπηρεσίες ΔΥΠΑ', Icon: BriefcaseIcon },
      { href: '/health-insurance', keywords: 'ΕΟΠΥΥ γιατρός ασφαλιστική ικανότητα περίθαλψη', label: 'Ασφάλιση Υγείας', description: 'ΕΦΚΑ και κάλυψη υγείας', Icon: HeartIcon },
      { href: '/labor-market', keywords: 'μισθός άδεια απόλυση ΕΡΓΑΝΗ', label: 'Αγορά Εργασίας', description: 'Δικαιώματα εργαζομένων και εργοδοτών', Icon: UsersIcon },
    ],
  },
  {
    id: 'services',
    title: 'Δημόσιες Υπηρεσίες',
    pages: [
      { href: '/kep-services', keywords: 'πιστοποιητικά έγγραφα ραντεβού', label: 'Υπηρεσίες ΚΕΠ', description: 'Τι μπορείτε να κάνετε στο ΚΕΠ', Icon: BuildingLibraryIcon },
      { href: '/digital-services', keywords: 'πιστοποιητικό γέννησης ένσημα myAADE', label: 'Ψηφιακές Υπηρεσίες', description: 'gov.gr και ψηφιακές δημόσιες υπηρεσίες', Icon: ComputerDesktopIcon },
    ],
  },
  {
    id: 'transport',
    title: 'Μεταφορά & Μεταβιβάσεις',
    pages: [
      { href: '/driving-license', keywords: 'άδεια οδήγησης', label: 'Δίπλωμα Οδήγησης', description: 'Οδηγός για απόκτηση & ανανέωση διπλώματος', Icon: TruckIcon },
      { href: '/car-transfer', keywords: 'αυτοκίνητο ΙΧ ΚΤΕΟ τέλη', label: 'Μεταβίβαση Αυτοκινήτου', description: 'Διαδικασία αλλαγής κυριότητας οχήματος', Icon: WrenchIcon },
      { href: '/boat-transfer', label: 'Μεταβίβαση Σκάφους', description: 'Διαδικασία μεταβίβασης σκάφους', Icon: GlobeAltIcon },
    ],
  },
  {
    id: 'housing',
    title: 'Ακίνητα',
    pages: [
      { href: '/rental-guide', keywords: 'ενοίκιο μισθωτήριο μίσθωση ΑΑΔΕ', label: 'Οδηγός Ενοικίασης', description: 'Συμβόλαια, δικαιώματα ενοικιαστών', Icon: HomeIcon },
      { href: '/property-transfer', label: 'Μεταβίβαση Ακινήτου', description: 'Βήματα για αγορά και μεταβίβαση', Icon: BuildingOfficeIcon },
      { href: '/digital-services/ktimatologio', label: 'Ελληνικό Κτηματολόγιο', description: 'Χάρτης, δήλωση ακινήτου και πιστοποιητικά', Icon: MapIcon },
      { href: '/digital-services/pleistiriasmoi', label: 'Ηλεκτρονικοί πλειστηριασμοί', description: 'Αναζήτηση και οδηγίες συμμετοχής στο eAuction', Icon: ScaleIcon },
    ],
  },
  {
    id: 'tax',
    title: 'Φορολογία & Οικονομία',
    pages: [
      { href: '/taxation-guide', keywords: 'Ε1 Ε2 Ε3 ΕΝΦΙΑ φορολογική δήλωση', label: 'Φορολογικός Οδηγός', description: 'Δηλώσεις, φόροι και ΑΑΔΕ', Icon: CalculatorIcon },
      { href: '/price-comparison', keywords: 'ρεύμα ενέργεια τηλεφωνία', label: 'Σύγκριση Τιμών', description: 'Εργαλεία σύγκρισης τιμών αγοράς', Icon: ChartBarIcon },
      { href: '/economy', label: 'Οικονομία', description: 'Οικονομικοί δείκτες για την Ελλάδα και την Ευρώπη', Icon: CurrencyEuroIcon },
    ],
  },
  {
    id: 'business',
    title: 'Επιχειρηματικότητα',
    pages: [
      { href: '/start-business', keywords: 'εταιρεία σύσταση ΓΕΜΗ', label: 'Έναρξη Επιχείρησης', description: 'Πώς να ξεκινήσετε τη δική σας επιχείρηση', Icon: RocketLaunchIcon },
    ],
  },
];

export default function CitizenHelpPage() {
  // Pass rendered icons so search doesn't need the icon library or tool catalog.
  const groups = categories.map(({ pages, ...category }) => ({
    ...category,
    pages: pages.map(({ Icon, ...page }) => ({
      ...page,
      icon: <Icon aria-hidden="true" className="h-5 w-5" />,
    })),
  }));

  return <CitizenDirectory categories={groups} />;
}

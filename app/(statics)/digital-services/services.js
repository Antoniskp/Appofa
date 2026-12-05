import aadeLogo from '@/public/images/digital-services/aade.png';
import dypaLogo from '@/public/images/digital-services/dypa.png';
import eauctionLogo from '@/public/images/digital-services/eauction.png';
import efkaLogo from '@/public/images/digital-services/efka.png';
import erganiLogo from '@/public/images/digital-services/ergani.png';
import govLogo from '@/public/images/digital-services/govgr.png';
import ktimatologioLogo from '@/public/images/digital-services/ktimatologio.png';
import myHealthLogo from '@/public/images/digital-services/myhealth.png';

export const propertyServices = {
  ktimatologio: {
    title: 'Ελληνικό Κτηματολόγιο',
    description: 'Δηλώστε ένα ακίνητο, βρείτε τον ΚΑΕΚ του στον χάρτη ή ζητήστε κτηματολογικό πιστοποιητικό.',
    path: '/digital-services/ktimatologio',
    url: 'https://www.ktimatologio.gr/e-services/citizen',
    domain: 'ktimatologio.gr',
    logo: ktimatologioLogo,
    inverseLogo: true,
    tone: 'registry',
  },
  pleistiriasmoi: {
    title: 'Ηλεκτρονικοί πλειστηριασμοί',
    description: 'Αναζητήστε αναρτημένους πλειστηριασμούς και δείτε πώς γίνεται η εγγραφή και η αίτηση συμμετοχής.',
    path: '/digital-services/pleistiriasmoi',
    url: 'https://www.eauction.gr/',
    domain: 'eauction.gr',
    logo: eauctionLogo,
    inverseLogo: true,
    tone: 'auction',
  },
};

export const platforms = [
  {
    title: 'gov.gr',
    category: 'Έγγραφα & αιτήσεις',
    description: 'Πιστοποιητικά, υπεύθυνες δηλώσεις, εξουσιοδοτήσεις και Gov.gr Wallet.',
    url: 'https://www.gov.gr/',
    domain: 'gov.gr',
    logo: govLogo,
    inverseLogo: true,
  },
  {
    title: 'myAADE / TAXISnet',
    category: 'Φορολογία',
    description: 'Φορολογικές δηλώσεις, ΕΝΦΙΑ, φορολογική ενημερότητα και μισθωτήρια.',
    url: 'https://myaade.gov.gr/',
    domain: 'myaade.gov.gr',
    logo: aadeLogo,
  },
  {
    title: 'e-ΕΦΚΑ',
    category: 'Κοινωνική ασφάλιση',
    description: 'Ιστορικό ασφάλισης, ασφαλιστική ενημερότητα, αιτήσεις σύνταξης και παροχές.',
    url: 'https://www.e-efka.gov.gr/el',
    domain: 'e-efka.gov.gr',
    logo: efkaLogo,
    inverseLogo: true,
  },
  {
    title: 'ΕΡΓΑΝΗ',
    category: 'Εργασία',
    description: 'Δηλώσεις εργοδότη, ωράριο, υπερωρίες και στοιχεία της Ψηφιακής Κάρτας Εργασίας.',
    url: 'https://myergani.gov.gr/',
    domain: 'myergani.gov.gr',
    logo: erganiLogo,
  },
  {
    title: 'MyHealth',
    category: 'Υγεία',
    description: 'Συνταγές, παραπεμπτικά, αποτελέσματα εξετάσεων και ιατρικές βεβαιώσεις.',
    url: 'https://myhealth.gov.gr/',
    domain: 'myhealth.gov.gr',
    logo: myHealthLogo,
  },
  {
    title: 'ΔΥΠΑ',
    category: 'Απασχόληση',
    description: 'Εγγραφή στο μητρώο ανέργων, επιδόματα ανεργίας, θέσεις εργασίας και κατάρτιση.',
    url: 'https://www.dypa.gov.gr/',
    domain: 'dypa.gov.gr',
    logo: dypaLogo,
  },
];

import Link from 'next/link';
import {
  BuildingLibraryIcon,
  GlobeAltIcon,
  KeyIcon,
} from '@heroicons/react/24/outline';
import { pageMetadata } from '@/lib/seo';
import { ServiceBreadcrumb, ServiceLogo } from './ServiceLinks';
import { platforms, propertyServices } from './services';
import styles from './services.module.css';

export const metadata = pageMetadata(
  'Ψηφιακές Υπηρεσίες Δημοσίου',
  'Οδηγός για gov.gr, myAADE, e-ΕΦΚΑ, ΕΡΓΑΝΗ, MyHealth, ΔΥΠΑ, Ελληνικό Κτηματολόγιο και ηλεκτρονικούς πλειστηριασμούς.',
  '/digital-services',
);

const commonTasks = [
  ['Φορολογική δήλωση (Ε1)', 'myAADE', 'https://www.aade.gr/dilosi-forologias-eisodimatos-fp-e1-e2-e3'],
  ['Βεβαίωση αποδοχών', 'myAADE', 'https://myaade.gov.gr/'],
  ['Ασφαλιστική ενημερότητα', 'e-ΕΦΚΑ', 'https://www.gov.gr/upourgeia/upourgeio-ergasias-kai-koinonikes-asphalises/elektronikos-ethnikos-phoreas-koinonikes-asphalises-e-ephka/asphalistike-enemeroteta-phusikon-nomikon-prosopon-eephka'],
  ['Πιστοποιητικό γέννησης', 'gov.gr', 'https://www.gov.gr/el/services/1001458/pistopoietiko-genneses'],
  ['Ιστορικό ασφάλισης (ένσημα)', 'e-ΕΦΚΑ', 'https://www.e-efka.gov.gr/el/elektronikes-yperesies/atomikos-logariasmos-asphalises'],
];

export default function DigitalServicesPage() {
  return (
    <div className={`app-container ${styles.directory}`}>
      <ServiceBreadcrumb />

      <header className={styles.hero}>
        <div>
          <h1>Ψηφιακές Υπηρεσίες Δημοσίου</h1>
          <p>Βρείτε την επίσημη πλατφόρμα για την εργασία σας, από πιστοποιητικά και φορολογικές δηλώσεις μέχρι το Κτηματολόγιο και τους ηλεκτρονικούς πλειστηριασμούς.</p>
        </div>
        <nav className={styles.jumpLinks} aria-label="Ενότητες ψηφιακών υπηρεσιών">
          <a href="#property"><BuildingLibraryIcon aria-hidden="true" />Ακίνητα &amp; πλειστηριασμοί</a>
          <a href="#platforms"><GlobeAltIcon aria-hidden="true" />Ψηφιακές πλατφόρμες</a>
          <a href="#access"><KeyIcon aria-hidden="true" />Κωδικοί &amp; πρόσβαση</a>
        </nav>
      </header>

      <section id="property" className={styles.section} aria-labelledby="property-heading">
        <h2 id="property-heading">Ακίνητα &amp; πλειστηριασμοί</h2>
        <div className={styles.featureGrid}>
          {Object.values(propertyServices).map((service) => (
            <article key={service.path} className={styles.feature} data-tone={service.tone}>
              <ServiceLogo service={service} />
              <h3>{service.title}</h3>
              <p>{service.description}</p>
              <div className={styles.actions}>
                <Link className={styles.primaryLink} href={service.path} aria-label={`Δείτε τον οδηγό – ${service.title}`}>
                  Δείτε τον οδηγό
                </Link>
                <a className={styles.textLink} href={service.url} target="_blank" rel="noopener noreferrer">
                  {service.domain}
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="platforms" className={styles.section} aria-labelledby="platforms-heading">
        <h2 id="platforms-heading">Ψηφιακές πλατφόρμες</h2>
        <ul className={styles.platformGrid}>
          {platforms.map((service) => (
            <li key={service.title}>
              <a className={styles.platform} href={service.url} target="_blank" rel="noopener noreferrer">
                <ServiceLogo service={service} />
                <span className={styles.category}>{service.category}</span>
                <h3>{service.title}</h3>
                <p>{service.description}</p>
                <span className={styles.platformDomain}>{service.domain}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.helpGrid}>
        <section className={styles.helpPanel} aria-labelledby="tasks-heading">
          <h2 id="tasks-heading">Συχνές εργασίες</h2>
          <ul className={styles.resourceList}>
            {commonTasks.map(([label, provider, url]) => (
              <li key={label}>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <span>{label}</span>
                  <small>{provider}</small>
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section id="access" className={styles.helpPanel} aria-labelledby="access-heading">
          <h2 id="access-heading">Κωδικοί &amp; πρόσβαση</h2>
          <p>Πολλές υπηρεσίες χρησιμοποιούν τους κωδικούς TAXISnet. Ανοίξτε την υπηρεσία που χρειάζεστε και ακολουθήστε τις δικές της οδηγίες σύνδεσης.</p>
          <ul className={styles.resourceList}>
            <li><a href="https://www.aade.gr/psifiakes-ypiresies/forologikes-ypiresies/mitroo/efarmogi/kleidarithmos-myaadelive" target="_blank" rel="noopener noreferrer">Κωδικοί TAXISnet και κλειδάριθμος</a></li>
            <li><a href="https://emep.gov.gr/" target="_blank" rel="noopener noreferrer">Επιβεβαίωση κινητού στο ΕΜΕπ</a></li>
            <li><a href="https://wallet.gov.gr/" target="_blank" rel="noopener noreferrer">Εφαρμογή Gov.gr Wallet</a></li>
          </ul>
        </section>
      </div>
    </div>
  );
}

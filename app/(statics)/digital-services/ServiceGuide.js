import Link from 'next/link';
import { ServiceBreadcrumb, ServiceLogo } from './ServiceLinks';
import styles from './services.module.css';

export default function ServiceGuide({ service, action, linksTitle, links, related, children }) {
  return (
    <div className={`app-container ${styles.directory} ${styles.guide}`}>
      <ServiceBreadcrumb current={service.title} />

      <header className={styles.guideHero} data-tone={service.tone}>
        <ServiceLogo service={service} />
        <h1>{service.title}</h1>
        <p>{service.description}</p>
        <a className={styles.primaryLink} href={action.href} target="_blank" rel="noopener noreferrer">
          {action.label}
        </a>
      </header>

      <section className={styles.section} aria-labelledby="official-links">
        <h2 id="official-links">{linksTitle}</h2>
        <ul className={styles.guideGrid}>
          {links.map(({ href, title, description }) => (
            <li key={href}>
              <a className={styles.guideResource} href={href} target="_blank" rel="noopener noreferrer">
                <h3>{title}</h3>
                <p>{description}</p>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {children}

      <nav className={styles.related} aria-label="Σχετικοί οδηγοί">
        {related.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}
      </nav>
    </div>
  );
}

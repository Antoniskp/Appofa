import Image from 'next/image';
import Link from 'next/link';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import styles from './services.module.css';

export function ServiceLogo({ service }) {
  const [file, width, height] = service.logo;

  return (
    <span className={styles.logo} data-inverse={service.inverseLogo || undefined}>
      <Image
        src={`/images/digital-services/${file}`}
        alt=""
        width={width}
        height={height}
        unoptimized
      />
    </span>
  );
}

export function ServiceBreadcrumb({ current }) {
  return (
    <nav aria-label="Διαδρομή σελίδας" className={styles.breadcrumb}>
      <Link href="/citizen-help">Βοήθεια Πολίτη</Link>
      <ChevronRightIcon aria-hidden="true" />
      {current ? (
        <>
          <Link href="/digital-services">Ψηφιακές Υπηρεσίες</Link>
          <ChevronRightIcon aria-hidden="true" />
          <span aria-current="page">{current}</span>
        </>
      ) : (
        <span aria-current="page">Ψηφιακές Υπηρεσίες</span>
      )}
    </nav>
  );
}

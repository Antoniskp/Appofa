import Image from 'next/image';
import { BuildingLibraryIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import styles from './directory.module.css';

export default function ToolLogo({ tool }) {
  const Icon = tool.model === 'publicService' ? BuildingLibraryIcon : GlobeAltIcon;

  return (
    <span className={styles.logo} style={{ backgroundColor: tool.tint }} aria-hidden="true">
      {tool.logo ? (
        <Image src={`/images/digital-tools/${tool.logo}`} alt="" width={36} height={36} unoptimized />
      ) : (
        <Icon className={styles.toolIcon} />
      )}
    </span>
  );
}

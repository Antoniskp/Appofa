'use client';

import { useState } from 'react';
import { UserCircleIcon } from '@heroicons/react/24/outline';
import Image from 'next/image';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';

export default function RolePersonPhoto({ person, name, expandable = false }) {
  const [failedSources, setFailedSources] = useState([]);
  const src = [person?.photo, person?.avatarUrl, person?.avatar].find(
    value => value && !failedSources.includes(value)
  );

  if (src) {
    const portrait = (
      <Image
        src={src}
        alt={name}
        width={192}
        height={192}
        unoptimized={src.startsWith('/uploads/')}
        className="h-16 w-16 shrink-0 rounded-full border border-brand-border object-cover sm:h-20 sm:w-20"
        onError={() => setFailedSources(previous => [...previous, src])}
      />
    );
    return expandable ? <ExpandablePhoto src={src} name={name} className="rounded-full">{portrait}</ExpandablePhoto> : portrait;
  }

  return (
    <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-ivory text-copper sm:h-20 sm:w-20" aria-hidden="true">
      {person && name ? (
        <span className="text-lg font-semibold">{name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
      ) : <UserCircleIcon className="h-10 w-10" />}
    </div>
  );
}

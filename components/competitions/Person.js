import Link from 'next/link';
import UserAvatar from '@/components/user/UserAvatar';

export default function Person({ person, large = false }) {
  const name = [person.firstNameNative, person.lastNameNative].filter(Boolean).join(' ')
    || [person.firstNameEn, person.lastNameEn].filter(Boolean).join(' ')
    || person.nickname || person.slug;
  return (
    <Link href={'/persons/' + person.slug} className="flex min-w-0 items-center gap-3 hover:underline">
      <span className="shrink-0">
        <UserAvatar user={{ username: name, avatar: person.photo || person.avatar || person.avatarUrl }}
          size={large ? 'h-16 w-16' : 'h-10 w-10'} showBadges={false} />
      </span>
      <span className={large ? 'break-words font-serif text-2xl font-bold' : 'break-words font-semibold'}>{name}</span>
    </Link>
  );
}

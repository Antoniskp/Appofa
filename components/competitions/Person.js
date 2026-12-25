import Link from 'next/link';
import { useTranslations } from 'next-intl';
import UserAvatar from '@/components/user/UserAvatar';

export function personName(person) {
  return [person.firstNameNative, person.lastNameNative].filter(Boolean).join(' ')
    || [person.firstNameEn, person.lastNameEn].filter(Boolean).join(' ')
    || person.nickname || (person.username ? '@' + person.username : person.slug);
}

export default function Person({ person, large = false, children }) {
  const t = useTranslations('competitions');
  const isUser = Boolean(person.username);
  const href = isUser ? '/users/' + encodeURIComponent(person.username) : '/persons/' + person.slug;
  const name = personName(person);
  const role = ['mayor', 'prefect', 'parliamentary'].includes(person.position) ? t(person.position) : person.profession;
  return (
    <Link href={href} className={'flex min-w-0 items-center gap-3 hover:underline ' + (large ? 'w-full flex-col text-center sm:flex-row sm:text-left' : '')}>
      <span className="shrink-0">
        <UserAvatar user={{ username: name, avatar: person.photo || person.avatar || person.avatarUrl }}
          size={large ? 'h-20 w-20' : 'h-12 w-12'} showBadges={false} />
      </span>
      <span className={'min-w-0 max-w-full [overflow-wrap:anywhere] ' + (large ? 'font-serif text-xl font-bold sm:text-2xl' : 'font-semibold')}>
        {name}
        {role && <span className="block font-sans text-sm font-normal opacity-80">{role}</span>}
        {isUser && name !== '@' + person.username && (
          <span className="block font-sans text-sm font-normal">@{person.username}</span>
        )}
        {children}
      </span>
    </Link>
  );
}

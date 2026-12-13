import { ChevronDownIcon, ListBulletIcon } from '@heroicons/react/24/outline';

export default function SectionNavigation({ label, items }) {
  const links = (
    <ol>
      {items.map(({ id, label: title, count }) => (
        <li key={id}>
          <a href={`#${id}`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm leading-snug hover:bg-white hover:text-copper hover:underline">
            {title}
            {count != null && <span className="text-xs tabular-nums text-gray-500">{count}</span>}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <nav aria-label={label} className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1">
      <details className="group rounded-xl border border-brand-border bg-white px-3 lg:hidden">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ListBulletIcon className="h-5 w-5 text-copper" aria-hidden="true" />
          {label}
          <ChevronDownIcon className="ml-auto h-4 w-4 group-open:rotate-180" aria-hidden="true" />
        </summary>
        {links}
      </details>
      <div className="hidden lg:block">
        <p className="mb-2 border-b border-brand-border px-2 pb-3 text-sm font-semibold text-blue-600">{label}</p>
        {links}
      </div>
    </nav>
  );
}

import Link from 'next/link';
import { period, roleTitle } from '@/lib/personDirectory';

const types = { education: 'Εκπαίδευση', activity: 'Δραστηριότητα', statement: 'Δήλωση', role: 'Ιδιότητα' };

function Source({ item }) {
  return <>
    {item.source && <a className="font-medium text-blue-700 underline" href={item.source} rel="noreferrer" target="_blank">Πηγή · {new URL(item.source).hostname} ↗</a>}
    {item.checked && <span className="text-gray-500">Έλεγχος πηγής · {item.checked.split('-').reverse().join('/')}</span>}
  </>;
}

export default function PersonTimeline({ profile }) {
  const roles = profile.publicRoles || [];
  const timeline = [
    ...roles.filter(r => r.start || r.end),
    ...(profile.personHistory || []).filter(r => r.kind !== 'role'),
  ].sort((a, b) => (b.start || b.end).localeCompare(a.start || a.end));
  const undated = roles.filter(r => !r.start && !r.end);
  if (!roles.length && !timeline.length) return null;
  return (
    <section className="my-4 [overflow-wrap:anywhere]">
      {undated.length > 0 && <>
        <h2 className="mb-2 font-semibold">Ιδιότητες</h2>
        <ul className="mb-5 space-y-2">
          {undated.map((r, i) => <li key={i} className="text-sm">
            <Link className="font-medium text-blue-700 hover:underline" href={'/users?role=' + encodeURIComponent(r.key)}>{roleTitle(r)}</Link>
            <span className="ml-2 text-xs text-gray-500">{period(r)}</span>
            {r.subject && <p className="text-gray-600">{r.subject}</p>}
            {r.source && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs"><Source item={r} /></div>}
          </li>)}
        </ul>
      </>}
      {timeline.length > 0 && <>
        <h2 className="mb-4 font-semibold">Χρονολόγιο & πηγές</h2>
        <ol className="ml-1 space-y-5 border-l border-blue-200 pl-5">
          {timeline.map((item, index) => (
            <li className="relative" key={index}>
              <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
              <p className="text-xs font-medium text-gray-600">{period(item)} · {types[item.kind || 'role']}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{roleTitle(item)}</p>
              {item.subject && <p className="text-sm text-gray-600">{item.subject}</p>}
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <Source item={item} />
                {item.key && <Link className="text-blue-700 hover:underline" href={'/users?role=' + encodeURIComponent(item.key)}>Ίδια ιδιότητα →</Link>}
              </div>
            </li>
          ))}
        </ol>
      </>}
    </section>
  );
}

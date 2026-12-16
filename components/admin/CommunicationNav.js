import Link from 'next/link';

const channels = {
  outreach: 'Επαφές και προσχέδια', communications: 'Μαζικές ειδοποιήσεις', newsletter: 'Ενημερωτικό δελτίο',
};

export default function CommunicationNav({ current }) {
  return (
    <nav aria-label="Επικοινωνία" className="mb-5 flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1 text-sm font-medium">
      {Object.entries(channels).map(([key, label]) => (
        <Link key={key} href={'/admin/' + key} aria-current={current === key ? 'page' : undefined}
          className={'rounded-lg px-3 py-2 ' + (current === key ? 'bg-blue-700 text-white' : 'text-gray-700 hover:bg-gray-100')}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

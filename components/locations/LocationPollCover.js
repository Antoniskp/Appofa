'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import {
  AcademicCapIcon, BuildingLibraryIcon, BuildingStorefrontIcon, ChatBubbleLeftRightIcon,
  ClockIcon, ComputerDesktopIcon, CpuChipIcon, FilmIcon, GlobeEuropeAfricaIcon,
  HeartIcon, HomeModernIcon, MapPinIcon, PuzzlePieceIcon,
  SparklesIcon, SunIcon, TrophyIcon, UserGroupIcon,
} from '@heroicons/react/24/outline';

const themes = {
  'Λειτουργίες εφαρμογής': [ComputerDesktopIcon, '#37528b'],
  'Πολιτική & Κοινωνία': [BuildingLibraryIcon, '#524780'],
  'Τοπική Κοινότητα': [HomeModernIcon, '#126a78'],
  'Ψυχαγωγία & Πολιτισμός': [FilmIcon, '#96365b'],
  'Τεχνολογία & Καινοτομία': [CpuChipIcon, '#295c99'],
  'Αθλητισμός': [TrophyIcon, '#a2491c'],
  'Τρόπος Ζωής': [SparklesIcon, '#874887'],
  'Εκπαίδευση': [AcademicCapIcon, '#3b5097'],
  'Υγεία & Wellness': [HeartIcon, '#ae3855'],
  'Οικονομία & Επιχειρήσεις': [BuildingStorefrontIcon, '#146856'],
  'Περιβάλλον': [GlobeEuropeAfricaIcon, '#33734c'],
  'Ταξίδια & Τουρισμός': [SunIcon, '#086789'],
  'Φαγητό & Ποτό': [BuildingStorefrontIcon, '#a44730'],
  'Διασκέδαση & Games': [PuzzlePieceIcon, '#6341a0'],
  'Γνώμες & Συμβουλές': [ChatBubbleLeftRightIcon, '#336586'],
};

function Illustration({ theme }) {
  const [Icon, color] = theme || [MapPinIcon, '#336586'];
  return (
    <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pb-6" style={{ backgroundColor: color }}>
      <svg viewBox="0 0 480 160" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="white">
        <path opacity=".70" d="M0 0H480V95Q370 34 245 91T0 68Z" />
        <path opacity=".42" d="M0 0H480V51Q394 72 345 106T149 97T0 87Z" />
        <path opacity=".24" d="M0 0H480V120Q375 98 277 129T0 89Z" />
      </svg>
      <span className="relative rounded-full bg-white/95 p-4 shadow-sm ring-4 ring-white/30" style={{ color }}>
        <Icon className="h-12 w-12" />
      </span>
    </div>
  );
}

export function useTimedPolls(polls) {
  const [now, setNow] = useState(Date.now);
  const nextDeadline = polls.reduce((next, poll) => {
    const end = Date.parse(poll.deadline);
    return end > now && ['active', 'open'].includes(poll.status) ? Math.min(next, end) : next;
  }, Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextDeadline)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(60000, Math.max(0, nextDeadline - Date.now())));
    return () => clearTimeout(timer);
  }, [now, nextDeadline]);

  return polls.map(poll => {
    const remaining = Date.parse(poll.deadline) - now;
    const expired = remaining <= 0 && ['active', 'open'].includes(poll.status);
    return { ...poll, remaining, status: expired ? 'closed' : poll.status };
  });
}

function timeLabel({ status, remaining }) {
  if (status === 'draft') return 'Πρόχειρη';
  if (!['active', 'open'].includes(status)) return 'Έληξε';
  if (!Number.isFinite(remaining)) return 'Χωρίς προθεσμία';
  if (remaining < 60000) return 'Λήγει σε <1 λεπτό';
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor(remaining / 3600000);
  if (days) return days === 1 ? 'Λήγει σε 1 μέρα' : `Λήγει σε ${days} μέρες`;
  if (hours) return hours === 1 ? 'Λήγει σε 1 ώρα' : `Λήγει σε ${hours} ώρες`;
  const minutes = Math.floor(remaining / 60000);
  return minutes === 1 ? 'Λήγει σε 1 λεπτό' : `Λήγει σε ${minutes} λεπτά`;
}

export default function LocationPollCover({ poll, location }) {
  const [failed, setFailed] = useState([]);
  const theme = Object.hasOwn(themes, poll.category) && themes[poll.category];
  const photo = location?.imageUrl;
  const version = location?.imageUpdatedAt ? '?v=' + Date.parse(location.imageUpdatedAt) : '';
  const src = [
    poll.bannerImageUrl,
    ...(!theme ? [photo && photo + version, location?.wikipedia_image_url] : []),
  ].find(url => url && !failed.includes(url));
  const votes = poll.totalVotes;
  const badge = 'inline-flex items-center gap-1.5 rounded-full bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-white';

  return (
    <div className="relative h-40 overflow-hidden">
      {src ? (
        <Image key={src} src={src} alt="" fill unoptimized className="object-cover"
          onError={() => setFailed(previous => [...previous, src])} />
      ) : <Illustration theme={theme} />}
      <div className="absolute inset-0 flex flex-wrap content-end justify-between gap-1 bg-gradient-to-t from-black/40 via-transparent to-transparent p-3">
        {Number.isFinite(votes) && (
          <span className={badge}><UserGroupIcon aria-hidden="true" className="h-4 w-4" />
            {votes === 1 ? '1 ψήφος' : `${votes.toLocaleString('el-GR')} ψήφοι`}
          </span>
        )}
        <span className={badge}><ClockIcon aria-hidden="true" className="h-4 w-4" />{timeLabel(poll)}</span>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, ArrowsRightLeftIcon,
  HeartIcon, MagnifyingGlassIcon, ShareIcon, UserIcon,
} from '@heroicons/react/24/outline';
import { HeartIcon as HeartSolid } from '@heroicons/react/24/solid';
import positionsData from '@/config/governmentPositions.json';
import { normalizeGreek } from '@/lib/normalizeGreek';
import { getFormationProgress } from '@/lib/utils/formationProgress';
import ShareModal from './ShareModal';

const categories = { serious: 'Σοβαρή', fun: 'Αστεία', custom: 'Προσαρμοσμένη' };
const leaders = positionsData.positions.filter((p) => p.positionTypeKey !== 'minister');
const ministers = positionsData.positions.filter((p) => p.positionTypeKey === 'minister');

function Portrait({ name, photo, avatar, size, className }) {
  const [failed, setFailed] = useState([]);
  const src = [photo, avatar].find((url) => url && !failed.includes(url) && /^(https:\/\/|\/(?!\/))/i.test(url));
  const parts = name?.trim().split(/\s+/) || [];
  const initials = [parts[0], parts.length > 1 && parts.at(-1)]
    .filter(Boolean).map((part) => part[0]).join('').toLocaleUpperCase('el');

  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sand font-semibold text-blue-700 ${className}`}>
      {src ? (
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized={src.startsWith('/uploads/')}
          className="h-full w-full object-cover object-[center_30%]"
          onError={() => setFailed((prev) => [...prev, src])}
        />
      ) : (
        <span aria-hidden="true">{initials || <UserIcon className="h-6 w-6 text-stone-400" />}</span>
      )}
    </span>
  );
}

function Member({ position, pick, featured = false }) {
  const name = pick?.personName || (pick?.candidateUserId ? 'Επιλεγμένο πρόσωπο' : '');
  const href = pick?.profileSlug ? `/persons/${encodeURIComponent(pick.profileSlug)}`
    : pick?.profileUsername ? `/users/${encodeURIComponent(pick.profileUsername)}` : null;
  const Wrapper = href ? 'a' : 'div';
  return (
    <li className="min-w-0">
      <Wrapper
        href={href || undefined}
        className={`group relative flex h-full items-center gap-4 bg-white p-4 sm:p-5 ${featured
          ? 'rounded-2xl border border-brand-border md:flex-col md:gap-3 md:px-4 md:py-6 md:text-center'
          : 'rounded-xl border border-stone-200'}
          ${href ? 'transition hover:border-copper/60 hover:shadow-sm' : ''}`}
      >
        <Portrait
          name={name}
          photo={pick?.photo}
          avatar={pick?.avatar}
          size={featured ? 144 : 80}
          className={featured
            ? 'h-20 w-20 text-xl ring-1 ring-brand-border ring-offset-[3px] md:h-32 md:w-32 md:text-3xl'
            : 'h-16 w-16 text-lg sm:h-[76px] sm:w-[76px]'}
        />
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className={`font-bold leading-snug tracking-tight ${featured ? 'text-lg md:text-xl' : 'text-base sm:text-lg'}
            ${name ? 'text-charcoal' : 'text-stone-500'} ${href ? 'group-hover:text-blue-700' : ''}`}>
            {name || 'Κενή θέση'}
          </h3>
          <p className={`mt-1 text-sm leading-snug ${featured ? 'font-medium text-blue-600' : 'text-stone-600'}`}>
            {position.title}
          </p>
        </div>
        {href && (
          <ArrowUpRightIcon aria-hidden="true" className={`h-4 w-4 shrink-0 text-stone-400 group-hover:text-copper ${featured ? 'md:absolute md:right-5 md:top-5' : ''}`} />
        )}
      </Wrapper>
    </li>
  );
}

export default function FormationView({ formation, onBack, showToast, onLike, onCompare, isOwner }) {
  const [shareOpen, setShareOpen] = useState(false);
  const [search, setSearch] = useState('');

  if (!formation) return <p className="py-16 text-center text-stone-600">Η σύνθεση δεν βρέθηκε.</p>;

  const picks = formation.picks || [];
  const byPosition = new Map(picks.map((p) => [p.positionSlug || p.slug, p]));
  const { filledCount, total, percentage } = getFormationProgress(picks);
  const query = normalizeGreek(search.trim());
  const visibleMinisters = ministers.filter(({ slug, title }) =>
    normalizeGreek(`${title} ${byPosition.get(slug)?.personName || ''}`).includes(query),
  );

  return (
    <article className="space-y-6 text-charcoal sm:space-y-9">
      {onBack && (
        <button onClick={onBack} className="flex items-center gap-2 text-sm text-stone-600 hover:text-copper">
          <ArrowLeftIcon className="h-4 w-4" /> Πίσω
        </button>
      )}

      <header className="flex flex-col gap-4 border-b border-brand-border pb-5 sm:flex-row sm:items-center sm:justify-between sm:pb-6">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold text-blue-600">
            Ιδανική κυβέρνηση <span className="mx-1 text-blue-300">/</span> {categories[formation.category] || categories.custom} σύνθεση
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">{formation.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-stone-600">
            {formation.authorName && (
              <div className="flex min-w-0 items-center gap-2">
                <Portrait name={formation.authorName} avatar={formation.authorAvatar} size={32} className="h-8 w-8 text-xs" />
                <span className="font-semibold text-charcoal">{formation.authorName}</span>
              </div>
            )}
            <div className="flex items-center gap-2 tabular-nums">
              <span>{filledCount}/{total} θέσεις</span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-stone-200">
                <span className="block h-full rounded-full bg-copper" style={{ width: `${percentage}%` }} />
              </span>
              <span>{Math.round(percentage)}%</span>
            </div>
          </div>
          {formation.description && (
            <p className="mt-4 max-w-3xl whitespace-pre-line leading-relaxed text-stone-600">{formation.description}</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 text-sm sm:max-w-xs sm:justify-end">
          {onLike && !isOwner && (
            <button onClick={onLike} aria-pressed={!!formation.likedByMe} className="btn-secondary px-4" aria-label={formation.likedByMe ? 'Αφαίρεση like' : 'Μου αρέσει'}>
              {formation.likedByMe ? <HeartSolid className="h-5 w-5 text-rose-600" /> : <HeartIcon className="h-5 w-5" />}
              {formation.likeCount || 0}
            </button>
          )}
          {onCompare && (
            <button onClick={onCompare} className="btn-secondary">
              <ArrowsRightLeftIcon className="h-4 w-4" /> Σύγκριση
            </button>
          )}
          <button onClick={() => setShareOpen(true)} className="btn-primary">
            <ShareIcon className="h-4 w-4" /> Κοινοποίηση
          </button>
        </div>
      </header>

      <section aria-labelledby="formation-leaders">
        <h2 id="formation-leaders" className="mb-4 text-xl font-bold tracking-tight sm:text-2xl">Ανώτατες θέσεις</h2>
        <ul className="grid gap-3 md:grid-cols-3 md:gap-5">
          {leaders.map((p) => <Member key={p.slug} position={p} pick={byPosition.get(p.slug)} featured />)}
        </ul>
      </section>

      <section aria-labelledby="formation-cabinet">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="formation-cabinet" className="text-xl font-bold tracking-tight sm:text-2xl">Υπουργικό συμβούλιο</h2>
          <label className="relative">
            <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-stone-500" />
            <input
              type="search" aria-label="Αναζήτηση στο υπουργικό συμβούλιο" placeholder="Όνομα ή υπουργείο"
              value={search} onChange={(event) => setSearch(event.target.value)}
              className="h-11 w-full rounded-xl border border-brand-border bg-white pl-10 pr-3 text-base placeholder:text-stone-500 sm:w-72 sm:text-sm"
            />
          </label>
        </div>
        <ul className="grid gap-3 lg:grid-cols-2 lg:gap-x-5">
          {visibleMinisters.map((p) => <Member key={p.slug} position={p} pick={byPosition.get(p.slug)} />)}
        </ul>
        {!visibleMinisters.length && (
          <p role="status" className="py-8 text-center text-stone-600">
            Δεν βρέθηκαν αποτελέσματα.{' '}
            <button className="font-semibold text-blue-600 underline" onClick={() => setSearch('')}>Εμφάνιση όλων</button>
          </p>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-brand-border pt-6">
        <p className="text-xl font-bold tracking-tight">Ποιους θα επιλέγατε εσείς;</p>
        <a href="/dream-team/gr?tab=formations" className="btn-primary text-sm">
          Φτιάξτε τη δική σας σύνθεση <ArrowRightIcon className="h-4 w-4" />
        </a>
      </footer>

      {shareOpen && <ShareModal formation={formation} onClose={() => setShareOpen(false)} showToast={showToast} />}
    </article>
  );
}

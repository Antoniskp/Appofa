'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowPathIcon, ChevronDownIcon, LockClosedIcon, TrophyIcon } from '@heroicons/react/24/outline';

const medals = { bronze: '🥉', silver: '🥈', gold: '🥇' };
const finishes = {
  bronze: 'from-orange-50 text-orange-900',
  silver: 'from-slate-100 text-slate-700',
  gold: 'from-amber-50 text-amber-900',
};
const groups = {
  content: 'Περιεχόμενο',
  community: 'Κοινότητα',
  profile: 'Προφίλ',
  popularity: 'Απήχηση',
  'dream-team': 'Dream Team',
};

function Medal({ slug, tier, size }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span aria-hidden="true" className="text-2xl">{medals[tier] || '🏅'}</span>
  ) : (
    <Image
      src={`/images/badges/${slug}-${tier}.svg`}
      alt=""
      width={size}
      height={size}
      className="shrink-0 drop-shadow-sm"
      onError={() => setFailed(true)}
    />
  );
}

function BadgeCard({ badge }) {
  const { name, slug, tiers, category, currentValue } = badge;
  const best = tiers.filter(t => t.earned).at(-1);
  const next = tiers.find(t => !t.earned);
  const special = tiers.length === 1;
  const finish = best ? finishes[best.tier] : 'from-stone-100 text-stone-600';

  return (
    <article className={`flex flex-col rounded-2xl border border-brand-border bg-gradient-to-br to-white to-60% p-4 ${finish}`}>
      <div className="flex items-center gap-3">
        <div className={best ? '' : 'grayscale opacity-60'}>
          <Medal slug={slug} tier={(best || next).tier} size={56} />
        </div>
        <div className="min-w-0">
          {!special && <p className="text-xs text-stone-600">{groups[category]}</p>}
          <h4 className="font-semibold leading-tight text-charcoal">{name}</h4>
          <p className="mt-1 flex items-center gap-1 text-xs font-semibold">
            {!best && <LockClosedIcon className="h-3.5 w-3.5" />}
            {best ? (special ? 'Αποκτήθηκε' : best.label) : 'Κλειδωμένο'}
          </p>
        </div>
      </div>
      {special ? (
        <p className="mt-3 text-sm text-stone-600">
          {best?.earnedAt ? new Date(best.earnedAt).toLocaleDateString('el-GR') : tiers[0].criteria}
        </p>
      ) : (
        <>
          <div className="my-4 text-xs text-stone-700">
            {next ? (
              <>
                <div className="flex flex-wrap justify-between gap-1 font-medium">
                  <span>Επόμενο · {next.label}</span>
                  <span className="tabular-nums">{currentValue} / {next.threshold}</span>
                </div>
                <div className="my-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                  <div className="h-full rounded-full bg-copper" style={{ width: `${next.progress}%` }} />
                </div>
                <p>{next.criteria}</p>
              </>
            ) : (
              <p className="font-medium text-emerald-800">✓ Όλα τα επίπεδα ολοκληρώθηκαν</p>
            )}
          </div>
          <details className="group mt-auto border-t border-stone-200">
            <summary className="flex cursor-pointer list-none items-center justify-between pt-3 text-sm font-medium text-copper">
              Όλα τα επίπεδα
              <ChevronDownIcon className="h-4 w-4 group-open:rotate-180" />
            </summary>
            {tiers.map(t => (
              <div key={t.tier} className="mt-3 flex items-center gap-2 text-xs text-stone-600">
                <Medal slug={slug} tier={t.tier} size={28} />
                <div>
                  <p className="font-semibold text-charcoal">
                    {t.label} {t.earned && '✓'} {t.earnedAt && new Date(t.earnedAt).toLocaleDateString('el-GR')}
                  </p>
                  <p>{t.criteria}</p>
                </div>
              </div>
            ))}
          </details>
        </>
      )}
    </article>
  );
}

export default function ProfileBadgesSection({
  badgeProgress,
  badgeEvaluating,
  displayBadge,
  savingDisplayBadge,
  onEvaluate,
  onSelectDisplayBadge,
  onClearDisplayBadge,
}) {
  const badges = badgeProgress || [];
  const tiers = badges.flatMap(b => b.tiers);
  const earned = tiers.filter(t => t.earned);
  const collections = [
    ['Επιτεύγματα', badges.filter(b => b.tiers.length > 1)],
    ['Ειδικές διακρίσεις', badges.filter(b => b.tiers.length === 1)],
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-charcoal">Τα Badges μου</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm text-copper">
          <Link href="/platform/badges" className="hover:underline">Πληροφορίες</Link>
          <button
            type="button"
            onClick={onEvaluate}
            disabled={badgeEvaluating}
            className="flex items-center gap-2 rounded-lg border border-brand-border px-3 py-2 font-medium hover:bg-ivory disabled:opacity-60"
          >
            <ArrowPathIcon className={`h-4 w-4 ${badgeEvaluating ? 'motion-safe:animate-spin' : ''}`} />
            {badgeEvaluating ? 'Αξιολόγηση…' : 'Αξιολόγηση τώρα'}
          </button>
        </div>
      </div>
      {badgeProgress === null ? (
        <p role="status">Φόρτωση διακριτικών…</p>
      ) : !tiers.length ? (
        <p>Δεν υπάρχουν διαθέσιμα διακριτικά.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-gradient-to-r from-charcoal to-stone-700 p-4 text-white sm:p-5">
            <div className="flex items-center gap-3">
              <TrophyIcon className="h-10 w-10 text-amber-200" />
              <div>
                <p className="text-2xl font-bold">{earned.length} <span className="text-base font-normal text-stone-300">/ {tiers.length}</span></p>
                <p className="text-sm text-stone-100">Κερδισμένα διακριτικά</p>
              </div>
            </div>
            <div className="flex w-full justify-between gap-2 sm:max-w-xs sm:flex-1">
              {Object.entries({ gold: 'Χρυσά', silver: 'Ασημένια', bronze: 'Χάλκινα' }).map(([tier, label]) => (
                <div key={tier} className="text-center">
                  <p className="text-lg font-semibold"><span aria-hidden="true">{medals[tier]}</span> {earned.filter(t => t.tier === tier).length}</p>
                  <p className="text-xs text-stone-200">{label}</p>
                </div>
              ))}
            </div>
          </div>
          {earned.length > 0 && (
            <label className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-ivory p-3 text-sm font-medium text-charcoal">
              {displayBadge.slug && <Medal key={displayBadge.slug} {...displayBadge} size={32} />}
              Εμφάνιση στο avatar
              <select
                className="min-w-0 max-w-full flex-auto rounded-lg border border-brand-border bg-white p-2"
                disabled={savingDisplayBadge}
                value={displayBadge.slug ? `${displayBadge.slug}:${displayBadge.tier}` : ''}
                onChange={event => {
                  const [slug, tier] = event.target.value.split(':');
                  if (slug) onSelectDisplayBadge(slug, tier);
                  else onClearDisplayBadge();
                }}
              >
                <option value="">Χωρίς διακριτικό</option>
                {badges.map(b => b.tiers.filter(t => t.earned).map(t => (
                  <option key={`${b.slug}:${t.tier}`} value={`${b.slug}:${t.tier}`}>
                    {b.name}{b.tiers.length > 1 && ` · ${t.label}`}
                  </option>
                )))}
              </select>
            </label>
          )}
          {collections.map(([title, items]) => items.length > 0 && (
            <section key={title} className="mt-6">
              <h3 className="mb-3 font-semibold text-charcoal">{title}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {items.map(badge => <BadgeCard key={badge.slug} badge={badge} />)}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

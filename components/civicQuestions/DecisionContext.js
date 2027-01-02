'use client';

import { useLocale, useTranslations } from 'next-intl';
import Badge from '@/components/ui/Badge';

const styles = {
  approved: ['success', 'bg-emerald-50 border-emerald-200'],
  rejected: ['danger', 'bg-rose-50 border-rose-200'],
  pending: ['info', 'bg-sky-50 border-sky-200'],
  postponed: ['warning', 'bg-amber-50 border-amber-200'],
  positive_opinion: ['purple', 'bg-violet-50 border-violet-200'],
  negative_opinion: ['danger', 'bg-red-50 border-red-200'],
  decided: ['info', 'bg-cyan-50 border-cyan-200'],
  unknown: ['default', 'bg-slate-50 border-slate-200'],
};

function stageOf(question) {
  return question.decisionStatus || question.decisionStage || 'unknown';
}

export function DecisionContext({ question, compact = false, participationBadge }) {
  const t = useTranslations('civicQuestions');
  const locale = useLocale();
  const countries = useTranslations('nav.countries');
  const flag = { GR: '🇬🇷', RO: '🇷🇴', CY: '🇨🇾' }[question.countryCode];
  if (question.parliamentaryConsultation) return null;
  const stage = stageOf(question);
  const [variant, tint] = styles[stage] || styles.unknown;
  const location = (locale === 'el' && question.location?.name_local) || question.location?.name;
  const summary = question.decisionSummary || question.sourceStatus;
  const showSubject = !question.decisionSummary && question.officialTitle && question.officialTitle !== question.title;
  return (
    <div className={`border text-sm [overflow-wrap:anywhere] ${tint} ${compact ? 'space-y-1 rounded-t-xl border-x-0 border-t-0 px-3 py-2 sm:space-y-2 sm:px-5 sm:py-3' : 'space-y-2 rounded-xl p-4'}`}>
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        <span className="mr-auto font-semibold text-slate-800">
          {t(`source_types.${question.sourceType}`)}
          {flag && <span> · {flag} {countries(question.countryCode)}</span>}
          {location && (!flag || question.sourceType !== 'parliament') && ' · ' + location}
        </span>
        <Badge variant={variant}>{t(`decision.${stage}`)}</Badge>
        {participationBadge}
      </div>
      {showSubject && <p className={`text-slate-800 ${compact ? 'line-clamp-2' : ''}`}>{question.officialTitle}</p>}
      {summary && <p className="leading-relaxed text-slate-700">{summary}</p>}
      {(question.decisionDate || question.originalLink) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          {question.decisionDate && <time dateTime={question.decisionDate}>
            {new Date(question.decisionDate).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}
          </time>}
          {question.originalLink && <a className="font-semibold text-blue-800 underline underline-offset-2" href={question.originalLink} target="_blank" rel="noopener noreferrer">
            {t('decision.source')} <span aria-hidden="true">↗</span>
          </a>}
        </div>
      )}
    </div>
  );
}

export function OpinionPrompt({ question, compact = false }) {
  const t = useTranslations('civicQuestions.decision');
  const stage = stageOf(question);
  if (question.parliamentaryConsultation || stage === 'unknown') return null;
  const awaiting = stage === 'pending' || stage === 'postponed';
  const council = ['municipal_council', 'regional_council'].includes(question.sourceType);
  if (compact && awaiting && !council) return null;
  const message = awaiting ? (council ? 'beforeCouncil' : 'before') : stage.endsWith('_opinion') ? 'afterOpinion' : 'after';
  return <p className="mt-1 text-sm leading-relaxed text-slate-600">{t(message)}</p>;
}

// Show only like-for-like motions. Include abstentions and neutral responses
// in the denominators and never infer a majority from rounded percentages.
export function VoteComparison({ question }) {
  const t = useTranslations('civicQuestions.decision');
  const official = question.officialVotes;
  const citizen = question.voteCounts;
  const stage = stageOf(question);
  if (!['approved', 'rejected'].includes(stage) || !official?.verified || !official.sameMotion
    || !question.originalLink || !question.decisionDate || !citizen || question.canViewResults === false) return null;
  const counts = [official.for, official.against, official.abstain];
  if (![...counts, citizen.agree, citizen.disagree, citizen.present].every(n => Number.isInteger(n) && n >= 0)) return null;
  const voters = citizen.agree + citizen.disagree + citizen.present;
  const total = official.for + official.against + official.abstain;
  if (!voters || !total) return null;
  const aligned = stage === 'approved' ? citizen.agree : citizen.disagree;
  const opposed = stage === 'approved' ? citizen.disagree : citizen.agree;
  const verdict = aligned > voters / 2 ? 'aligned' : opposed > voters / 2 ? 'opposed' : 'noMajority';
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
      <p className="font-semibold">{t('tally')}</p>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
        {['for', 'against', 'abstain'].map((key, index) => (
          <span key={key}>{t(key)} {counts[index]} ({Math.round(counts[index] / total * 100)}%)</span>
        ))}
      </div>
      <p className="mt-2">{t(verdict, { count: voters })}</p>
    </div>
  );
}

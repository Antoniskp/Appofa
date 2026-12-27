'use client';

import { useTranslations } from 'next-intl';

const steps = ['proposal', 'support', 'discussion', 'voting', 'response', 'delivery'];
const icons = ['💡', '🤝', '💬', '🗳️', '🏛️', '✅'];
export const proposalStages = [...steps, 'completed', 'insufficient', 'rejected'];

export function currentStage(proposal) {
  if (proposal.progress?.stage === 'proposal' && proposal.upvotes > 0) return 'support';
  if (proposal.progress?.stage) return proposal.progress.stage;
  const legacy = { implemented: 'completed', rejected: 'rejected', under_review: 'response' };
  return legacy[proposal.status] || (proposal.type === 'problem' ? 'discussion' : proposal.upvotes > 0 ? 'support' : 'proposal');
}

function stepFor(stage) {
  return ({ completed: 'delivery', insufficient: 'support' })[stage] || stage;
}

export function StageBadge({ proposal }) {
  const t = useTranslations('democracy');
  const stage = currentStage(proposal);
  const stopped = ['insufficient', 'rejected'].includes(stage);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${stopped ? 'bg-amber-50 text-amber-900' : 'bg-teal-50 text-teal-900'}`}>
      <span aria-hidden="true">{stopped ? '⏸' : icons[steps.indexOf(stepFor(stage))]}</span>
      {t(`stage_${stage}`)}
    </span>
  );
}

export default function ProposalJourney({ proposal }) {
  const t = useTranslations('democracy');
  const stage = proposal && currentStage(proposal);
  const current = stepFor(stage);
  const recorded = new Set(proposal?.progress?.history?.map(event => stepFor(event.stage)));
  if (proposal) recorded.add('proposal');
  if (proposal?.upvotes > 0) recorded.add('support');
  return (
    <div className="my-4">
      <ol aria-label={t('stages')} className="grid grid-cols-3 gap-y-4 sm:grid-cols-6">
        {steps.map((step, index) => {
          const active = step === current;
          const past = recorded.has(step) && (!current || index < steps.indexOf(current));
          return (
            <li key={step} aria-current={active ? 'step' : undefined}
              className={`relative flex flex-col items-center gap-1.5 text-center text-xs ${active ? 'font-bold text-teal-900' : past ? 'text-emerald-800' : 'text-slate-600'}`}>
              {index < 5 && <span aria-hidden="true" className={`absolute left-[calc(50%+1.4rem)] right-[calc(-50%+1.4rem)] top-5 h-px bg-slate-300 ${index === 2 ? 'hidden sm:block' : ''}`} />}
              <span aria-hidden="true" className={`grid size-10 place-items-center rounded-full text-xl ${active ? 'bg-teal-100 ring-2 ring-teal-700' : past ? 'bg-emerald-50' : 'bg-slate-100'}`}>{icons[index]}</span>
              <span className="max-w-full [overflow-wrap:anywhere]">{t(step === 'delivery' ? 'implementation' : `stage_${step}`)}</span>
            </li>
          );
        })}
      </ol>
      {proposal && (
        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge proposal={proposal} />
            <span>{t('supportCount', { count: proposal.upvotes || 0 })}</span>
            {proposal.progress?.supportTarget && <span>· {t('supportTarget')} {proposal.progress.supportTarget}</span>}
          </div>
          {['proposal', 'support'].includes(stage) && <p className="mt-2">{t('supportHint')}</p>}
          {stage === 'discussion' && <a className="mt-2 inline-block font-semibold underline" href="#proposal-discussion">{t('joinDiscussion')} →</a>}
          {stage === 'response' && !proposal.progress?.response && proposal.progress?.responseDeadline && (
            <p className="mt-2 font-semibold text-amber-800">{t(proposal.progress.responseDeadline < new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens' }).format(new Date()) ? 'overdue' : 'awaiting')}</p>
          )}
        </div>
      )}
    </div>
  );
}

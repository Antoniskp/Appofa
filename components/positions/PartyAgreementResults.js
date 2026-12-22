import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

export const answerLabels = { 1: 'agree', '-1': 'disagree', 2: 'unsure' };

export default function PartyAgreementResults({ answers }) {
  const locale = useLocale();
  const t = useTranslations('policyQuiz');
  const groups = new Map();
  for (const { policy, value } of answers) {
    const party = policy.position.organization;
    if (!groups.has(party.id)) groups.set(party.id, { party, answers: [], agreed: 0, decided: 0 });
    const group = groups.get(party.id);
    group.answers.push({ policy, value });
    if (value === 1) group.agreed += 1;
    if (value !== 2) group.decided += 1;
  }
  const parties = [...groups.values()].sort((a, b) => a.party.name.localeCompare(b.party.name, locale));

  return (
    <ul className="space-y-3">
      {parties.map(({ party, answers, agreed, decided }) => (
        <li key={party.id} className="rounded-lg border border-gray-200 p-3 sm:p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="min-w-0 break-words font-semibold">{party.name}</h3>
            {decided > 0 && <strong className="text-lg tabular-nums text-teal-800">{Math.round(100 * agreed / decided)}%</strong>}
          </div>
          {decided > 0 && (
            <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-teal-700" style={{ width: `${100 * agreed / decided}%` }} />
            </div>
          )}
          <p className="mt-1 text-sm text-gray-700">
            {decided ? t('agreement_count', { agreed, decided }) : t('no_decided_answers')}
          </p>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-medium text-blue-700">{t('review_positions')}</summary>
            <ul className="mt-2 divide-y divide-gray-200">
              {answers.map(({ policy, value }) => (
                <li key={policy.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                  <Link href={`/positions/${policy.positionId}`} className="min-w-0 break-words text-blue-700 underline">{policy.title}</Link>
                  <span className="text-gray-700">{t(answerLabels[value])}</span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

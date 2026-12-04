'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { positionAPI } from '@/lib/api/positions';
import Card from '@/components/ui/Card';
import PartyAgreementResults, { answerLabels } from '@/components/positions/PartyAgreementResults';

async function getPartyAlignment(organization) {
  const votes = [];
  let page = 1;
  let pages = 1;

  do {
    const response = await positionAPI.list({ organizationId: organization.id, page });
    const data = response?.data || response;
    const positions = data?.positions || [];
    for (const policy of positions) {
      if (answerLabels[policy.myVote]) votes.push({ policy, value: policy.myVote });
    }
    pages = data?.pagination?.pages || 0;
    page += 1;
  } while (page <= pages);

  return votes;
}

export default function ProfilePartyAlignment() {
  const t = useTranslations('policyQuiz');
  const [answers, setAnswers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (window.location.hash === '#party-alignment') {
      const heading = document.getElementById('party-alignment');
      heading.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const response = await positionAPI.metadata();
        const data = response?.data || response;
        const organizations = (data?.organizations || []).filter((organization) => organization.type === 'party');
        const alignment = await Promise.all(organizations.map(getPartyAlignment));
        if (current) setAnswers(alignment.flat());
      } catch {
        if (current) setError(true);
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, []);

  return (
    <Card>
      <h2 id="party-alignment" tabIndex={-1} className="scroll-mt-32 text-lg font-semibold text-gray-900">{t('profile_title')}</h2>
      <p className="mb-4 mt-1 text-sm text-gray-600">{t('agreement_help')}</p>
      {loading ? <p className="text-sm text-gray-600" role="status">{t('profile_loading')}</p>
        : error ? <p className="text-sm text-red-700" role="alert">{t('profile_error')}</p>
          : answers.length === 0 ? <p className="text-sm text-gray-600">{t('profile_empty')}</p>
            : <PartyAgreementResults answers={answers} />}
    </Card>
  );
}

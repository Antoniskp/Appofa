'use client';

import PollAudience from '@/components/polls/PollAudience';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ShareIcon } from '@heroicons/react/24/outline';
import { civicQuestionAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import LoginLink from '@/components/ui/LoginLink';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import Badge from '@/components/ui/Badge';
import CivicQuestionVoting from '@/components/civicQuestions/CivicQuestionVoting';
import CivicQuestionResults from '@/components/civicQuestions/CivicQuestionResults';
import ConsultationDecision from '@/components/civicQuestions/ConsultationDecision';
import { DecisionContext, OpinionPrompt, VoteComparison } from '@/components/civicQuestions/DecisionContext';
import CommentsThread from '@/components/comments/CommentsThread';
import {
  getCivicQuestionLifecycleStatus,
  getCivicQuestionStatusBadgeVariant,
} from '@/components/civicQuestions/statusUtils';
import { useLocale, useTranslations } from 'next-intl';
import ShareModal from '@/components/ui/ShareModal';
import { getEmbedPath } from '@/lib/utils/embed';

const toDisplayDate = (value, locale, withTime = false) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return withTime ? date.toLocaleString(locale) : date.toLocaleDateString(locale);
};

export default function CivicQuestionDetailClient({ fromParliament = false }) {
  const t = useTranslations('civicQuestions');
  const chamber = useTranslations('citizensParliament');
  const tConsultations = useTranslations('consultations');
  const locale = useLocale();
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [civicQuestion, setCivicQuestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showShareModal, setShowShareModal] = useState(false);

  const questionId = parseInt(params.id, 10);

  const fetchQuestion = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await civicQuestionAPI.getById(questionId);
      if (response.success) {
        setCivicQuestion(response.data);
      }
    } catch (err) {
      setError(err.message || t('detail.load_error'));
    } finally {
      setLoading(false);
    }
  }, [questionId, t]);

  useEffect(() => {
    if (questionId) fetchQuestion();
  }, [questionId, fetchQuestion]);

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container max-w-5xl">
          <SkeletonLoader type="card" count={1} />
        </div>
      </div>
    );
  }

  if (error || !civicQuestion) {
    return (
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container max-w-5xl">
          <EmptyState
            type="error"
            title={t('detail.not_found_title')}
            description={error || t('detail.not_found_description')}
            action={{ label: t('detail.back_list'), href: '/civic-questions' }}
          />
        </div>
      </div>
    );
  }

  const isCreator = user && civicQuestion.creatorId === user.id;
  const consultation = civicQuestion.parliamentaryConsultation;
  const canEdit = !consultation && (isCreator || user?.role === 'admin');
  const areaId = civicQuestion.locationId;
  const backHref = fromParliament ? '/citizens-parliament' : consultation ? '/parliamentary-consultations' : areaId
    ? '/civic-questions?locationId=' + areaId + (getCivicQuestionLifecycleStatus(civicQuestion) === 'closed' ? '&status=closed' : '')
    : '/civic-questions';
  const backLabel = fromParliament ? chamber('title') : consultation ? tConsultations('title') : t('detail.back_list');
  const lifecycleStatus = getCivicQuestionLifecycleStatus(civicQuestion);
  const participationOpen = lifecycleStatus === 'open' || lifecycleStatus === 'closing_soon';
  const canVote = user && participationOpen;

  const sectionCardClass = 'bg-white border border-gray-200 rounded-lg p-5';

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="app-container max-w-5xl space-y-6">
        <Link href={backHref} className="inline-block text-sm text-blue-700">← {backLabel}</Link>
        {/* Header card */}
        <div className={`${sectionCardClass} space-y-3`}>
          <div className="flex flex-wrap items-start gap-2">
            <Badge variant={getCivicQuestionStatusBadgeVariant(lifecycleStatus)}>{t('card.participation_status', { status: t(`status.${lifecycleStatus}`) })}</Badge>
            <Badge variant="primary">{consultation ? tConsultations('title') : t(`source_types.${civicQuestion.sourceType}`)}</Badge>

            <PollAudience poll={civicQuestion} />
          {civicQuestion.visibility === 'locals_only' && <Badge variant="warning">{t('local_badge')}</Badge>}

          </div>
          <div className="flex flex-col gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 leading-tight">{civicQuestion.title}</h1>
            {consultation && <p className="text-sm font-semibold text-[var(--brand)]">{tConsultations('askedBy', { name: consultation.publisherName })}</p>}
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t('detail.share')}
                title={t('detail.share')}
                onClick={() => setShowShareModal(true)}
                className="flex-shrink-0 p-3 rounded-md text-gray-600 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              >
                <ShareIcon className="w-4 h-4" />
              </button>
              {canEdit && (
                <button
                  type="button"
                  aria-label={t('detail.edit')}
                  title={t('detail.edit')}
                  onClick={() => router.push(`/civic-questions/${civicQuestion.id}/edit`)}
                  className="flex-shrink-0 p-3 rounded-md text-gray-600 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                    <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.343-.885L17.5 5.5a2.121 2.121 0 00-3-3L3.58 13.42a4 4 0 00-.885 1.343z" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>

        <DecisionContext question={civicQuestion} />
        {civicQuestion.simplified && (
          <section className={sectionCardClass}>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">{t('detail.simplified')}</h2>
            <p className="text-gray-700 whitespace-pre-wrap">{civicQuestion.simplified}</p>
          </section>
        )}

        <section className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-700 space-y-2">
          <p><strong>{t('detail.participation_status')}:</strong> {t(`status.${lifecycleStatus}`)}</p>
          {(civicQuestion.deadline || lifecycleStatus === 'open') && <p>{civicQuestion.deadline ? `${t('card.deadline')}: ${toDisplayDate(civicQuestion.deadline, locale, true)}` : t('card.no_deadline')}</p>}
          {civicQuestion.sourceStatus && (consultation || civicQuestion.decisionSummary) && <p><strong>{t(civicQuestion.sourceType === 'parliament' ? 'detail.parliament_stage' : 'detail.source_status')}:</strong> {civicQuestion.sourceStatus}</p>}
          {civicQuestion.sourceCheckedAt && <p>{t('detail.source_checked')}: {toDisplayDate(civicQuestion.sourceCheckedAt, locale)}</p>}
          <p className="text-gray-500">{t('detail.status_help')}</p>
          <a href="#question-sources" className="inline-block text-blue-700 underline">{t('detail.source_origin')}</a>
        </section>

        <p className="text-sm text-gray-600">{consultation ? tConsultations('advisory') : t('detail.editorial_note')}</p>
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-green-50 border border-green-200 rounded-lg p-5">
            <h2 className="text-lg font-semibold text-green-800 mb-3 flex items-center gap-1.5">
              {t('detail.pros')}
            </h2>
            <p className="text-gray-700 whitespace-pre-wrap">{civicQuestion.pros || t('detail.pros_empty')}</p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-5">
            <h2 className="text-lg font-semibold text-red-800 mb-3 flex items-center gap-1.5">
              {t('detail.cons')}
            </h2>
            <p className="text-gray-700 whitespace-pre-wrap">{civicQuestion.cons || t('detail.cons_empty')}</p>
          </div>
        </section>

        {participationOpen && (
          <section className={sectionCardClass} aria-labelledby="participation-question">
            <h2 id="participation-question" className="text-xl font-semibold text-gray-900">{t('detail.vote')}</h2>
            <p className="mt-3 text-lg font-medium text-gray-900">{civicQuestion.title}</p>
            <OpinionPrompt question={civicQuestion} />
            <p className="mb-4 mt-2 text-sm text-gray-600">{t('detail.vote_help')}</p>
            {canVote
              ? <CivicQuestionVoting civicQuestion={civicQuestion} onVoteSuccess={() => fetchQuestion()} />
              : <LoginLink className="font-medium text-blue-700 underline">{t('detail.login_vote')}</LoginLink>}
          </section>
        )}

        <div className={sectionCardClass}>
          <h2 className="text-xl font-semibold text-gray-900 mb-4">{t('detail.results')}</h2>
          {!participationOpen && civicQuestion.myVote && <p className="mb-3 font-medium">{t('area.myVote', { choice: t('choices.' + civicQuestion.myVote) })}</p>}
          <CivicQuestionResults civicQuestion={civicQuestion} />
          <VoteComparison question={civicQuestion} />
          {canEdit && lifecycleStatus === 'closed' && (
            <Link href={'/civic-questions/' + civicQuestion.id + '/edit'} className="mt-4 inline-block font-semibold text-blue-700 underline">{t('area.manage')}</Link>
          )}
        </div>

        {consultation && <ConsultationDecision question={civicQuestion} user={user} votingOpen={participationOpen} onPublished={fetchQuestion} />}

        <details id="question-sources" className={sectionCardClass}>
          <summary className="cursor-pointer text-lg font-semibold">{t('detail.source_origin')}</summary>
          <dl className="mt-4 space-y-4 text-sm text-gray-700">
            {[
              [t('detail.official_title'), civicQuestion.officialTitle],
              [t('detail.source'), civicQuestion.sourceName],
              [t('detail.official_identifier'), civicQuestion.officialIdentifier],
              [t('detail.commission_requirement'), civicQuestion.commissionRequirement],
              [t('detail.location'), (locale === 'el' ? civicQuestion.location?.name_local : null) || civicQuestion.location?.name],
              [t('detail.date_asked'), toDisplayDate(civicQuestion.dateAsked, locale)],
              [t('card.published'), toDisplayDate(civicQuestion.createdAt, locale)],
            ].filter(([, value]) => value).map(([label, value]) => (
              <div key={label}><dt className="font-medium text-gray-500">{label}</dt><dd>{value}</dd></div>
            ))}
            {civicQuestion.originalLink && <div><dt className="font-medium text-gray-500">{t('detail.original_link')}</dt>
              <dd><a href={civicQuestion.originalLink} target="_blank" rel="noreferrer" className="text-blue-700 underline">{t('detail.read_source')} ↗</a></dd>
            </div>}
          </dl>
        </details>

        <div className={sectionCardClass}>
          <CommentsThread
            suggestion={!consultation && !canEdit && lifecycleStatus === 'closed' ? {
              label: t('area.reopen'), draft: t('area.draft'), help: t('area.help'),
            } : undefined}
            entityType="civic_question"
            entityId={civicQuestion.id}
            commentsEnabled={civicQuestion.commentsEnabled !== false}
            commentsLocked={civicQuestion.commentsLocked === true}
          />
        </div>

        <Link href={backHref} className="inline-block text-blue-600 hover:text-blue-800 font-medium">
          ← {backLabel}
        </Link>
      </div>
      {showShareModal && (
        <ShareModal
          url={typeof window !== 'undefined' ? window.location.href : ''}
          title={civicQuestion.title}
          shareText={t('detail.share_text')}
          embedPath={getEmbedPath('civic-questions', civicQuestion.id)}
          embedHeight={620}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
}

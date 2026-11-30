'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { messageStatuses, messageTypes } from '@/lib/adminMessages';
import ProtectedRoute from '@/components/ProtectedRoute';
import Card from '@/components/ui/Card';
import { useAsyncData } from '@/hooks/useAsyncData';
import { messageAPI, adminAPI } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import AdminLayout from '@/components/admin/AdminLayout';

/** Onboarding context card for moderator applications — admin/moderator only */
function OnboardingContextCard({ userId }) {
  const t = useTranslations('adminMessages');
  const format = useFormatter();
  const { data: ctx, loading } = useAsyncData(
    async () => {
      if (!userId) return null;
      const res = await adminAPI.getUserOnboardingContext(userId);
      return res.success ? res.data.context : null;
    },
    [userId],
    { initialData: null }
  );

  if (loading) return <p className="text-sm text-gray-500 py-2">{t('contextLoading')}</p>;
  if (!ctx) return null;

  const { profileCompleteness, contributions, onboardingGoal, homeLocation, emailVerified, followerCount, candidateRegistration, memberSince } = ctx;
  const completeness = profileCompleteness?.completedCount ?? 0;
  const total = profileCompleteness?.totalFields ?? 0;
  const pct = total > 0 ? Math.round((completeness / total) * 100) : 0;

  return (
    <Card>
      <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wider mb-4">{t('context')}</h3>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-sm">
        <div>
          <dt className="text-gray-500">{t('goal')}</dt>
          <dd className="font-medium text-gray-900 capitalize">{onboardingGoal || '—'}</dd>
        </div>
        <div>
          <dt className="text-gray-500">{t('emailVerified')}</dt>
          <dd className={`font-medium ${emailVerified ? 'text-green-700' : 'text-red-600'}`}>
            {emailVerified ? t('yes') : t('no')}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500">{t('profileCompleteness')}</dt>
          <dd className="font-medium text-gray-900">{pct}% ({completeness}/{total})</dd>
        </div>
        <div>
          <dt className="text-gray-500">{t('homeLocation')}</dt>
          <dd className="font-medium text-gray-900">{homeLocation?.name || '—'}</dd>
        </div>
        <div>
          <dt className="text-gray-500">{t('contributions')}</dt>
          <dd className="font-medium text-gray-900">
            {contributions?.total ?? 0}
            <span className="font-normal text-gray-500 ml-1">
              {t('contributionBreakdown', { articles: contributions?.articleCount ?? 0, polls: contributions?.pollCount ?? 0, suggestions: contributions?.suggestionCount ?? 0 })}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-gray-500">{t('followers')}</dt>
          <dd className="font-medium text-gray-900">{followerCount ?? 0}</dd>
        </div>
        {candidateRegistration && (
          <div>
            <dt className="text-gray-500">{t('candidateRegistration')}</dt>
            <dd className="font-medium text-gray-900 capitalize">{candidateRegistration.status}</dd>
          </div>
        )}
        {memberSince && (
          <div>
            <dt className="text-gray-500">{t('memberSince')}</dt>
            <dd className="font-medium text-gray-900">{format.dateTime(new Date(memberSince), { dateStyle: 'medium' })}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

function MessageDetailContent() {
  const t = useTranslations('adminMessages');
  const tw = useTranslations('adminWorkspace');
  const format = useFormatter();
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const suffix = query ? '?' + query : '';
  const params = useParams();
  const messageId = params?.id;
  const { addToast } = useToast();

  const [response, setResponse] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [openNext, setOpenNext] = useState(false);

  const { data: message, loading, error, refetch } = useAsyncData(
    async () => {
      if (!messageId) return null;
      const response = await messageAPI.getById(messageId);
      if (response.success) {
        const msg = response.data?.message || null;
        if (msg) {
          setAdminNotes(msg.adminNotes || '');
          setResponse(msg.response || '');
        }
        return msg;
      }
      return null;
    },
    [messageId],
    { initialData: null }
  );

  const handleSubmitResponse = async (e) => {
    e.preventDefault();
    if (!response.trim()) {
      addToast(t('replyRequired'), { type: 'error' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await messageAPI.respond(messageId, {
        response: response.trim(),
        adminNotes: adminNotes.trim()
      });
      if (res.success) {
        addToast(t('replySent'), { type: 'success' });
        if (openNext) {
          const type = searchParams.get('type');
          const order = searchParams.get('order') === 'asc' ? 'asc' : 'desc';
          const selectedStatus = searchParams.get('status');
          const status = ['pending', 'read', 'in_progress'].includes(selectedStatus) ? selectedStatus : 'pending';
          try {
            const queue = await messageAPI.getAll({ type: messageTypes.includes(type) ? type : '', status, order, limit: 2 });
            const next = queue.data?.messages?.find(item => String(item.id) !== messageId);
            if (next) {
              router.push('/admin/messages/' + next.id + suffix);
              return;
            }
            addToast(tw('savedQueueClear'), { type: 'info' });
          } catch {
            addToast(tw('nextLoadFailed'), { type: 'error' });
          }
        }
        await refetch();
      } else {
        throw new Error(res.message || t('replyFailed'));
      }
    } catch (err) {
      addToast(err.message, { type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      const res = await messageAPI.updateStatus(messageId, newStatus);
      if (res.success) {
        addToast(t('statusSaved'), { type: 'success' });
        refetch();
      } else {
        throw new Error(res.message || t('statusFailed'));
      }
    } catch (err) {
      addToast(err.message, { type: 'error' });
    }
  };

  return (
    <AdminLayout>
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex justify-between items-end">
            <div>
              <Link href={'/admin/messages' + suffix} className="text-sm text-blue-600 hover:text-blue-800 font-medium">
                {t('back')}
              </Link>
              <h1 className="text-3xl font-bold mt-2">{t('detailTitle')}</h1>
            </div>
            {message && (
              <div className="flex items-center gap-2">
                <label htmlFor="messageStatus" className="text-sm font-medium text-gray-700">{t('status')}</label>
                <select
                  id="messageStatus"
                  value={message.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 bg-white shadow-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {messageStatuses.map(status => <option key={status} value={status}>{t('statuses.' + status)}</option>)}
                </select>
              </div>
            )}
          </div>

          {loading && (
            <Card>
              <p className="text-gray-500 text-center py-12">{t('loading')}</p>
            </Card>
          )}

          {error && (
            <Card>
              <p className="text-red-600 text-center py-12">{t('detailLoadFailed')}</p>
            </Card>
          )}

          {!loading && !error && !message && (
            <Card>
              <p className="text-gray-600 text-center py-12">{t('notFound')}</p>
            </Card>
          )}

          {!loading && !error && message && (
            <div className="space-y-6">
              <Card>
                <div className="space-y-6">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <h2 className="text-2xl font-bold text-gray-900">{message.subject}</h2>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                          {messageTypes.includes(message.type) ? t('types.' + message.type) : message.type}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500">
                        {t('submittedAt', { date: format.dateTime(new Date(message.createdAt), { dateStyle: 'medium', timeStyle: 'short' }) })}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-b py-6">
                    <div>
                      <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('sender')}</h3>
                      <p className="text-gray-900 font-medium">
                        {message.user ? (
                          <Link href={`/users/${message.user.username}`} className="text-blue-600 hover:underline">
                            {message.user.firstNameNative} {message.user.lastNameNative} (@{message.user.username})
                          </Link>
                        ) : (
                          message.name || t('guest')
                        )}
                      </p>
                      <p className="text-gray-600 text-sm mt-1">{message.user?.email || message.email}</p>
                    </div>
                    {message.location && (
                      <div>
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('interestLocation')}</h3>
                        <p className="text-gray-900 font-medium">{message.location.name}</p>
                        <p className="text-gray-600 text-xs mt-1 capitalize">{message.location.type}</p>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">{t('content')}</h3>
                    <div className="bg-gray-100 rounded-xl p-5 text-gray-800 whitespace-pre-wrap leading-relaxed shadow-inner">
                      {message.message}
                    </div>
                  </div>
                </div>
              </Card>

              {/* Onboarding context for moderator applications */}
              {message.type === 'moderator_application' && message.userId && (
                <OnboardingContextCard userId={message.userId} />
              )}

              {/* Response Form */}
              <Card>
                <form onSubmit={handleSubmitResponse} className="space-y-6">
                  <h3 className="text-xl font-bold text-gray-900">{t('replyTitle')}</h3>

                  <div>
                    <label htmlFor="response" className="block text-sm font-semibold text-gray-700 mb-2">
                      {t('replyLabel')}
                    </label>
                    <textarea
                      id="response"
                      rows={6}
                      value={response}
                      onChange={(e) => setResponse(e.target.value)}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all placeholder-gray-400"
                      placeholder={t('replyPlaceholder')}
                    />
                    <p className="text-xs text-gray-400 mt-2">
                      {t('replyDelivery')}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="adminNotes" className="block text-sm font-semibold text-gray-700 mb-2">
                      {t('notesLabel')}
                    </label>
                    <textarea
                      id="adminNotes"
                      rows={3}
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all placeholder-gray-400"
                      placeholder={t('notesPlaceholder')}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-4 border-t pt-6">
                    {['pending', 'read', 'in_progress'].includes(message.status) && <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={openNext} disabled={isSubmitting} onChange={event => setOpenNext(event.target.checked)} />
                      {tw('openNextAfterSave')}
                    </label>}
                    <button
                      type="submit"
                      disabled={isSubmitting || !response.trim()}
                      className={`px-8 py-3 rounded-xl font-bold text-white shadow-lg transition-all transform active:scale-95 ${
                        isSubmitting || !response.trim()
                          ? 'bg-gray-400 cursor-not-allowed'
                          : 'bg-blue-600 hover:bg-blue-700 hover:shadow-xl'
                      }`}
                    >
                      {isSubmitting ? (
                        <span className="flex items-center gap-2">
                          <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          {t('sending')}
                        </span>
                      ) : (
                        t('sendReply')
                      )}
                    </button>
                  </div>
                </form>
              </Card>

              {message.respondedAt && (
                <div className="bg-green-50 border border-green-200 rounded-2xl p-6 shadow-sm">
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="text-lg font-bold text-green-900">{t('lastResponse')}</h3>
                    <span className="text-xs font-medium text-green-700 bg-green-100 px-3 py-1 rounded-full">
                      {t('sentAt', { date: format.dateTime(new Date(message.respondedAt), { dateStyle: 'medium', timeStyle: 'short' }) })}
                    </span>
                  </div>
                  <div className="text-green-800 whitespace-pre-wrap italic">
                    "{message.response}"
                  </div>
                  {message.responder && (
                    <p className="mt-4 text-sm text-green-700 font-medium">
                      {t('answeredBy', { name: '@' + message.responder.username })}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

export default function AdminMessageDetailPage() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'moderator']}>
      <MessageDetailContent />
    </ProtectedRoute>
  );
}

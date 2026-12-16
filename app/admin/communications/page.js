'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import { notificationAPI } from '@/lib/api';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminLayout from '@/components/admin/AdminLayout';
import CommunicationNav from '@/components/admin/CommunicationNav';
import OutreachImport from '@/components/admin/OutreachImport';

function BroadcastComposer() {
  const t = useTranslations('adminWorkspace');
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const [broadcastForm, setBroadcastForm] = useState({ title: '', body: '', actionUrl: '', targetRole: 'select' });
  const [broadcastLoading, setBroadcastLoading] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState(null); // { success, message }

  const [broadcastPreview, setBroadcastPreview] = useState(null);
  const previewBroadcast = async (e) => {
    e.preventDefault();
    if (broadcastLoading || !broadcastForm.title.trim() || broadcastForm.targetRole === 'select') return;
    setBroadcastLoading(true);
    setBroadcastResult(null);
    try {
      const response = await notificationAPI.previewBroadcast(broadcastForm.targetRole);
      if (!response.success) throw new Error(t('unavailable'));
      setBroadcastPreview({ ...broadcastForm, count: response.data.count });
    } catch {
      setBroadcastResult({ success: false, message: t('previewFailed') });
    } finally { setBroadcastLoading(false); }
  };
  const handleBroadcast = async () => {
    if (!broadcastPreview || broadcastLoading) return;
    if (!broadcastForm.title.trim()) return;
    setBroadcastLoading(true);
    setBroadcastResult(null);
    try {
      const res = await notificationAPI.broadcast({
        title: broadcastPreview.title,
        body: broadcastPreview.body || undefined,
        actionUrl: broadcastPreview.actionUrl || undefined,
        targetRole: broadcastPreview.targetRole || undefined,
      });
      if (!res.success) throw new Error(tAdmin('broadcast_failed'));
      setBroadcastPreview(null);
      setBroadcastResult({ success: true, message: tAdmin('broadcast_sent_count', { count: res.data?.count ?? 0 }) });
      setBroadcastForm({ title: '', body: '', actionUrl: '', targetRole: 'select' });
    } catch (err) {
      setBroadcastResult({ success: false, message: err.message || tAdmin('broadcast_failed') });
    } finally {
      setBroadcastLoading(false);
    }
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <AdminHeader title={t('nav.Broadcasts')} />
        <CommunicationNav current="communications" />
        <OutreachImport broadcast onApply={({ subject, body }) => {
          setBroadcastPreview(null);
          setBroadcastForm(form => ({ ...form, title: subject, body }));
        }} />
      <Card className="mt-8" header={<h2 className="text-xl font-semibold flex items-center gap-2">{tAdmin('announcements')}</h2>}>
        <form onSubmit={previewBroadcast} className="space-y-4 max-w-xl">
          <div>
            <label htmlFor="broadcastTitle" className="block text-sm font-medium text-gray-700 mb-1">
              {tAdmin('announcement_title')} <span className="text-red-500">*</span>
            </label>
            <input
              id="broadcastTitle"
              type="text"
              maxLength={200}
              value={broadcastForm.title}
              onChange={(e) => setBroadcastForm((f) => ({ ...f, title: e.target.value }))}
              placeholder={tAdmin('announcement_title_placeholder')}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
            <p className="text-xs text-gray-400 mt-0.5 text-right" aria-live="polite">{broadcastForm.title.length}/200</p>
          </div>
          <div>
            <label htmlFor="broadcastBody" className="block text-sm font-medium text-gray-700 mb-1">
              {tAdmin('announcement_content')} <span className="text-gray-400 text-xs">({tCommon('optional')})</span>
            </label>
            <textarea
              id="broadcastBody"
              maxLength={500}
              rows={3}
              value={broadcastForm.body}
              onChange={(e) => setBroadcastForm((f) => ({ ...f, body: e.target.value }))}
              placeholder={tAdmin('announcement_content_placeholder')}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <p className="text-xs text-gray-400 mt-0.5 text-right" aria-live="polite">{broadcastForm.body.length}/500</p>
          </div>
          <div>
            <label htmlFor="broadcastActionUrl" className="block text-sm font-medium text-gray-700 mb-1">
              {tAdmin('action_url')} <span className="text-gray-400 text-xs">({tCommon('optional')})</span>
            </label>
            <input
              id="broadcastActionUrl"
              type="text"
              value={broadcastForm.actionUrl}
              onChange={(e) => setBroadcastForm((f) => ({ ...f, actionUrl: e.target.value }))}
              placeholder="/notifications"
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="broadcastTargetRole" className="block text-sm font-medium text-gray-700 mb-1">
              {tAdmin('audience')} <span className="text-red-500">*</span>
            </label>
            <select
              id="broadcastTargetRole"
              value={broadcastForm.targetRole}
              onChange={(e) => setBroadcastForm((f) => ({ ...f, targetRole: e.target.value }))}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="select" disabled>{t('chooseAudience')}</option>
              <option value="">{tAdmin('audience_all')}</option>
              <option value="citizen">{tAdmin('audience_citizens')}</option>
              <option value="candidate">{tAdmin('audience_candidates')}</option>
              <option value="admin">{tAdmin('audience_admins')}</option>
              <option value="moderator">{tAdmin('audience_moderators')}</option>
            </select>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={broadcastLoading || !broadcastForm.title.trim() || broadcastForm.targetRole === 'select'}
              className="px-4 py-2 bg-blue-600 text-white text-sm rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {broadcastLoading ? t('loading') : t('preview')}
            </button>
            {broadcastResult && (
              <span className={`text-sm ${broadcastResult.success ? 'text-green-600' : 'text-red-600'}`}>
                {broadcastResult.success ? '✓ ' : '✗ '}{broadcastResult.message}
              </span>
            )}
          </div>
        </form>
      </Card>
      </div>
      <Modal isOpen={Boolean(broadcastPreview)} onClose={() => !broadcastLoading && setBroadcastPreview(null)} title={t('preview')}>
        {broadcastPreview && <div className="space-y-4">
          <p className="font-semibold">{t('recipientCount', { count: broadcastPreview.count })}</p>
          <p>{tAdmin('audience')}: {tAdmin(broadcastPreview.targetRole ? 'audience_' + ({ citizen: 'citizens', candidate: 'candidates', admin: 'admins', moderator: 'moderators' })[broadcastPreview.targetRole] : 'audience_all')}</p>
          <h3 className="font-bold break-words">{broadcastPreview.title}</h3>
          <p className="whitespace-pre-wrap break-words">{broadcastPreview.body}</p>
          {broadcastPreview.actionUrl && <p className="break-all">{tAdmin('action_url')}: {broadcastPreview.actionUrl}</p>}
          <p className="text-sm text-gray-600">{t('audienceEstimate')}</p>
          {broadcastResult && !broadcastResult.success && <p role="alert" className="text-red-700">{broadcastResult.message}</p>}
          <button disabled={broadcastLoading || broadcastPreview.count === 0} onClick={handleBroadcast} className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">{broadcastLoading ? tCommon('sending') : t('confirmSend')}</button>
        </div>}
      </Modal>
    </AdminLayout>
  );
}

export default function AdminCommunicationsPage() {
  return <ProtectedRoute allowedRoles={['admin']}><BroadcastComposer /></ProtectedRoute>;
}

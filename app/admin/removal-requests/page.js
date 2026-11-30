'use client';

import { useAdminQueryState } from '@/hooks/useAdminQueryState';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import { useAsyncData } from '@/hooks/useAsyncData';
import { personRemovalRequestAPI } from '@/lib/api';
import AdminTable from '@/components/admin/AdminTable';
import AdminReviewSort from '@/components/admin/AdminReviewSort';
import Pagination from '@/components/ui/Pagination';
import AdminLayout from '@/components/admin/AdminLayout';
import Modal from '@/components/ui/Modal';

const STATUS_COLORS = {
  pending: 'bg-yellow-100 text-yellow-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
};

function RemovalRequestsContent() {
  const tw = useTranslations('adminWorkspace');
  const [statusFilter, setStatusFilter] = useAdminQueryState('status', '');
  const [order, setOrder] = useAdminQueryState('order', 'desc', ['asc', 'desc']);
  const [requestId, setRequestId] = useAdminQueryState('request', '');
  const [page, setPage] = useAdminQueryState('page', 1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [openNext, setOpenNext] = useState(false);

  useEffect(() => {
    if (!/^\d+$/.test(requestId)) return undefined;
    let cancelled = false;
    personRemovalRequestAPI.getById(requestId).then(({ data }) => {
      if (cancelled) return;
      setSelectedRequest(data.request);
      setAdminNotes(data.request.adminNotes || '');
    }).catch(() => { if (!cancelled) setReviewError(tw('itemLoadFailed')); });
    return () => { cancelled = true; };
  }, [requestId, tw]);

  function openRequest(id) {
    setReviewError('');
    setReviewSuccess('');
    setRequestId(id ? String(id) : '');
  }

  const { data: requests, loading, error, refetch } = useAsyncData(
    async () => {
      const params = { page, limit: 20, order };
      if (statusFilter) params.status = statusFilter;
      const res = await personRemovalRequestAPI.getAll(params);
      if (res.success) {
        if (res.data.pagination) setTotalPages(res.data.pagination.totalPages);
        return res.data.requests || [];
      }
      return [];
    },
    [statusFilter, page, order],
    { initialData: [] }
  );

  const handleReview = async (action) => {
    if (!selectedRequest) return;
    setReviewLoading(true);
    setReviewError('');
    setReviewSuccess('');
    try {
      const res = await personRemovalRequestAPI.review(selectedRequest.id, { action, adminNotes });
      if (res.success) {
        setReviewSuccess(`Request ${action === 'approve' ? 'approved' : 'rejected'} successfully.`);
        setSelectedRequest(res.data.request);
        refetch();
        if (openNext) {
          try {
            const next = await personRemovalRequestAPI.getAll({ status: 'pending', order, limit: 1 });
            if (!next.success) throw new Error();
            const request = next.data.requests[0];
            if (request) openRequest(request.id);
            else setReviewSuccess(tw('savedQueueClear'));
          } catch { setReviewError(tw('nextLoadFailed')); }
        }
      } else {
        setReviewError(res.message || 'Review failed.');
      }
    } catch {
      setReviewError('Review failed.');
    } finally {
      setReviewLoading(false);
    }
  };

  const columns = [
    { key: 'id', label: 'ID' },
    { key: 'person', label: 'Person', render: (row) => row.person ? `${row.person.firstNameNative} ${row.person.lastNameNative}` : '-' },
    { key: 'requesterName', label: 'Requester Name' },
    { key: 'requesterEmail', label: 'Email' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[row.status] || 'bg-gray-100 text-gray-700'}`}>
          {row.status}
        </span>
      )
    },
    { key: 'createdAt', label: 'Submitted', render: (row) => new Date(row.createdAt).toLocaleDateString() },
  ];

  return (
    <AdminLayout>
    <div className="p-6">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Removal Requests</h1>
      {requestId && String(selectedRequest?.id) !== requestId && (
        reviewError || !/^\d+$/.test(requestId)
          ? <p role="alert" className="mb-4">{tw('itemLoadFailed')} <button className="underline" onClick={() => openRequest(null)}>{tw('backToList')}</button></p>
          : <p role="status" className="mb-4">{tw('loading')}</p>
      )}

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">Status
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        </label>
        <AdminReviewSort value={order} onChange={setOrder} />
      </div>

      {error && (
        <div role="alert" className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md text-red-700">
          Failed to load removal requests.
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <AdminTable
            columns={columns}
            data={requests}
            onRowClick={(row) => openRequest(row.id)}
          />
          <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {/* Detail Panel */}
      {requestId && String(selectedRequest?.id) === requestId && (
        <Modal isOpen onClose={() => !reviewLoading && openRequest(null)} title={'Removal Request #' + requestId} size="lg">

            <dl className="grid grid-cols-2 gap-4 mb-6 text-sm">
              <div><dt className="font-medium text-gray-500">Person</dt><dd>{selectedRequest.person ? `${selectedRequest.person.firstNameNative} ${selectedRequest.person.lastNameNative}` : '-'}</dd></div>
              <div><dt className="font-medium text-gray-500">Status</dt><dd><span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[selectedRequest.status] || 'bg-gray-100 text-gray-700'}`}>{selectedRequest.status}</span></dd></div>
              <div><dt className="font-medium text-gray-500">Requester</dt><dd>{selectedRequest.requesterName}</dd></div>
              <div><dt className="font-medium text-gray-500">Email</dt><dd>{selectedRequest.requesterEmail}</dd></div>
              <div className="col-span-2"><dt className="font-medium text-gray-500">Message</dt><dd className="mt-1 whitespace-pre-wrap">{selectedRequest.message}</dd></div>
            </dl>

            {reviewError && <div role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-red-700">{reviewError}</div>}
            {reviewSuccess && <div role="status" className="mb-3 rounded border border-green-200 bg-green-50 p-3 text-green-700">{reviewSuccess}</div>}

            {selectedRequest.status === 'pending' && (
              <div className="border-t pt-4">
                <label htmlFor="adminNotes" className="block text-sm font-medium text-gray-700 mb-1">Admin Notes (optional)</label>
                <textarea
                  id="adminNotes"
                  rows={3}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-3"
                  placeholder="Internal notes..."
                />

                <label className="mb-3 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={openNext} disabled={reviewLoading} onChange={event => setOpenNext(event.target.checked)} />
                  {tw('openNextAfterSave')}
                </label>

                <div className="flex gap-3">
                  <button
                    onClick={() => handleReview('approve')}
                    disabled={reviewLoading}
                    className="flex-1 bg-green-600 text-white font-medium py-2 px-4 rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors"
                  >
                    {reviewLoading ? 'Processing...' : 'Approve'}
                  </button>
                  <button
                    onClick={() => handleReview('reject')}
                    disabled={reviewLoading}
                    className="flex-1 bg-red-600 text-white font-medium py-2 px-4 rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors"
                  >
                    {reviewLoading ? 'Processing...' : 'Reject'}
                  </button>
                </div>
              </div>
            )}
        </Modal>
      )}
    </div>
    </AdminLayout>
  );
}

export default function RemovalRequestsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'moderator']}>
      <RemovalRequestsContent />
    </ProtectedRoute>
  );
}

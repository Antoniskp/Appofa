'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EyeIcon, PencilIcon, PlusCircleIcon, TrashIcon } from '@heroicons/react/24/outline';
import { NewsPriorityAction } from '@/components/articles/NewsPriority';
import ProtectedRoute from '@/components/ProtectedRoute';
import { articleAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import Card from '@/components/ui/Card';
import Badge, { StatusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ToastProvider';
import ArticleForm from '@/components/articles/ArticleForm';
import { useAsyncData } from '@/hooks/useAsyncData';
import { usePermissions } from '@/hooks/usePermissions';
import Button from '@/components/ui/Button';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/Modal';
import { TooltipIconButton } from '@/components/ui/Tooltip';
import { getArticleCreatedMessageKey } from '@/lib/utils/articleTypes';

function NewsApprovalBadge({ article }) {
  if (article.type !== 'news') return null;
  if (article.newsApprovedAt) {
    return <Badge variant="success">Εγκεκριμένο</Badge>;
  }
  return <Badge variant="warning">Αναμονή έγκρισης</Badge>;
}

function MyNewsContent() {
  const tArticles = useTranslations('articles');
  const { user } = useAuth();
  const router = useRouter();
  const { addToast } = useToast();
  const showForm = useSearchParams().get('create') === '1';
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const { canEditArticle, canDeleteArticle } = usePermissions();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [articleToDelete, setArticleToDelete] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');

  const setShowForm = (open) => {
    setSubmitError('');
    router.replace(open ? '/my-news?create=1' : '/my-news', { scroll: false });
  };

  const { data: newsItems, loading, refetch } = useAsyncData(
    async () => {
      if (!user?.id) return [];
      const params = { authorId: user.id, type: 'news', limit: 50, orderBy: 'updatedAt', order: 'desc' };
      if (statusFilter) params.status = statusFilter;
      const response = await articleAPI.getAll(params);
      if (response.success) {
        return (response.data.articles || []).filter(a => a.authorId === user.id);
      }
      return [];
    },
    [user?.id, statusFilter],
    { initialData: [] }
  );

  const handleSubmit = async (formData) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await articleAPI.create({ ...formData, type: 'news' });
      if (response.success) {
        const { article } = response.data;
        addToast(tArticles(getArticleCreatedMessageKey(article)), { type: 'success' });
        router.push(`/articles/${article.id}/edit`);
      } else {
        setSubmitError(response.message || 'Αποτυχία δημιουργίας είδησης.');
      }
    } catch (error) {
      setSubmitError(`Αποτυχία δημιουργίας είδησης: ${error.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await articleAPI.delete(id);
      refetch();
      addToast('Η είδηση διαγράφηκε.', { type: 'success' });
    } catch (error) {
      addToast(`Αποτυχία διαγραφής: ${error.message}`, { type: 'error' });
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">Τα νέα μου</h1>
          <Button onClick={() => setShowForm(!showForm)} variant="primary" icon={<PlusCircleIcon className="h-5 w-5" />}>
            Δημιουργία είδησης
          </Button>
        </div>

        {showForm && (
          <Card className="mb-8">
            <h2 className="text-xl font-semibold mb-4">Νέα Είδηση</h2>
            <ArticleForm
              fixedType="news"
              onSubmit={handleSubmit}
              onCancel={() => setShowForm(false)}
              isSubmitting={submitting}
              submitError={submitError}
            />
          </Card>
        )}

        <Card
          header={
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="text-xl font-semibold">Οι ειδήσεις μου</h2>
              <div className="flex gap-2 items-center">
                <label htmlFor="statusFilter" className="text-sm mr-1">Φίλτρο κατάστασης:</label>
                <select
                  id="statusFilter"
                  className="border rounded px-2 py-1 text-sm"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="">Όλες</option>
                  <option value="draft">Πρόχειρο</option>
                  <option value="published">Δημοσιευμένο</option>
                  <option value="archived">Αρχειοθετημένο</option>
                </select>
              </div>
            </div>
          }
        >
          {loading ? (
            <SkeletonLoader type="card" count={5} variant="list" />
          ) : newsItems.length === 0 ? (
            <EmptyState
              type="empty"
              title="Δεν βρέθηκαν ειδήσεις"
              description="Δημιουργήστε την πρώτη σας είδηση!"
            />
          ) : (
            <div className="divide-y divide-gray-200">
              {newsItems.map((article) => (
                <div key={article.id} className="p-6 hover:bg-gray-50">
                  <div className="flex justify-between items-start">
                    <div className="flex-grow">
                      <h3 className="text-lg font-semibold mb-1">
                        <Link href={`/news/${article.id}`} className="hover:text-blue-600">
                          {article.title}
                        </Link>
                      </h3>
                      <p className="text-sm text-gray-600 mb-2">
                        {article.summary || article.content?.substring(0, 100) + '...'}
                      </p>
                      <div className="flex flex-wrap gap-2 text-sm text-gray-500 items-center">
                        <StatusBadge status={article.status} />
                        <NewsApprovalBadge article={article} />
                        {['admin', 'moderator'].includes(user?.role) && (
                          <NewsPriorityAction article={article} onSaved={refetch} />
                        )}
                        {article.category && <Badge variant="primary">{article.category}</Badge>}
                        <span>{new Date(article.createdAt).toLocaleDateString('el-GR')}</span>
                      </div>
                    </div>
                    <div className="flex gap-2 ml-4">
                      <TooltipIconButton
                        icon={EyeIcon}
                        tooltip="Προβολή είδησης"
                        onClick={() => router.push(`/news/${article.id}`)}
                      />
                      {canEditArticle(article) && (
                        <TooltipIconButton
                          icon={PencilIcon}
                          tooltip="Επεξεργασία είδησης"
                          onClick={() => router.push(`/articles/${article.id}/edit`)}
                          variant="primary"
                        />
                      )}
                      {canDeleteArticle(article) && (
                        <TooltipIconButton
                          icon={TrashIcon}
                          tooltip="Διαγραφή είδησης"
                          onClick={() => { setArticleToDelete(article.id); setDeleteDialogOpen(true); }}
                          variant="danger"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        isOpen={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={() => handleDelete(articleToDelete)}
        title="Διαγραφή Είδησης"
        message="Είστε σίγουρος ότι θέλετε να διαγράψετε αυτή την είδηση; Η ενέργεια δεν μπορεί να αναιρεθεί."
        confirmText="Διαγραφή"
        cancelText="Άκυρο"
        variant="danger"
      />
    </div>
  );
}

export default function MyNewsPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<SkeletonLoader type="card" count={3} />}>
        <MyNewsContent />
      </Suspense>
    </ProtectedRoute>
  );
}

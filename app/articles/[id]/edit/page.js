'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import { articleAPI } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import ArticleForm from '@/components/articles/ArticleForm';
import { useFetchArticle } from '@/hooks/useFetchArticle';
import { usePermissions } from '@/hooks/usePermissions';
import { useRegisterAnalysisArticlePath } from '@/components/layout/AnalysisArticleNavigation';
import { getArticleListPath } from '@/lib/utils/taxonomyLinks';
import { editorialPath } from '@/lib/utils/editorialPath';

function EditArticlePageContent() {
  const tArticles = useTranslations('articles');
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { success, error } = useToast();
  const { article, loading, error: loadError } = useFetchArticle(params.id);
  const isAnalysis = article?.type === 'analysis';
  useRegisterAnalysisArticlePath(isAnalysis && Number(article.id) === parseInt(params.id, 10) ? pathname : null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const { canEditArticle, canDeleteArticle } = usePermissions();

  // Show error toast only when loading completes with an error
  useEffect(() => {
    if (!loading && loadError) {
      error(tArticles('not_found'));
    }
  }, [loading, loadError, error, tArticles]);

  // Show permission error toast only once when permission check fails
  useEffect(() => {
    if (!loading && article && !canEditArticle(article)) {
      error(tArticles('no_edit_permission'));
    }
  }, [loading, article, canEditArticle, error, tArticles]);

  const handleSubmit = async (formData) => {
    setSubmitting(true);
    setSubmitError('');

    try {
      const response = await articleAPI.update(params.id, formData);
      if (response.success) {
        const saved = response.data?.article;
        const updatedType = saved?.type || formData.type || article.type;
        success(tArticles(updatedType === 'analysis' ? 'analysis.updated_successfully' : 'updated_successfully'));
        router.push(editorialPath({
          id: article.id,
          type: updatedType,
          title: saved?.title ?? formData.title ?? article.title,
        }));
      } else {
        setSubmitError(response.message || tArticles('update_failed'));
      }
    } catch (err) {
      setSubmitError(`${tArticles('update_failed_prefix')}: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    try {
      await articleAPI.delete(params.id);
      success(tArticles(isAnalysis ? 'analysis.deleted_successfully' : 'deleted_successfully'));
      router.push(getArticleListPath(article.type));
    } catch (err) {
      error(`${tArticles('delete_failed_prefix')}: ${err.message}`);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <p className="text-gray-600">{tArticles('loading_article')}</p>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-red-600 mb-4">{tArticles('not_found')}</p>
        <Link href="/articles" className="inline-block mt-4 text-blue-600 hover:text-blue-800">
          ← {tArticles('back_to_articles')}
        </Link>
      </div>
    );
  }

  const isNews = article.type === 'news';
  const articleDetailPath = article.type === 'video' ? editorialPath(article)
    : isNews ? `/news/${article.id}` : `/articles/${article.id}`;
  const backLabel = tArticles(isAnalysis ? 'analysis.back' : 'back_to_article');

  if (!canEditArticle(article)) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-red-600 mb-4">{tArticles('no_edit_permission')}</p>
        <Link href={articleDetailPath} className="inline-block mt-4 text-blue-600 hover:text-blue-800">
          ← {backLabel}
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link href={articleDetailPath} className="inline-block mb-6 text-blue-600 hover:text-blue-800">
          ← {backLabel}
        </Link>

        <div className="bg-white rounded-lg shadow-md p-8">
          <h1 className="text-3xl font-bold mb-6">{tArticles(isAnalysis ? 'analysis.edit' : 'edit_article_title')}</h1>

          <ArticleForm
            article={article}
            onSubmit={handleSubmit}
            onCancel={() => router.push(articleDetailPath)}
            onDelete={canDeleteArticle(article) ? handleDelete : undefined}
            isSubmitting={submitting}
            submitError={submitError}
          />
        </div>
      </div>
    </div>
  );
}

export default function EditArticlePage() {
  return (
    <ProtectedRoute>
      <EditArticlePageContent />
    </ProtectedRoute>
  );
}

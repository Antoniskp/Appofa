'use client';

import { useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import ProfileLinkFields from './ProfileLinkFields';
import VideoEmbedField from '@/components/articles/VideoEmbedField';
import CascadingLocationSelector from '@/components/ui/CascadingLocationSelector';
import TagInput from '@/components/ui/TagInput';
import { articleAPI, tagAPI } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import categoriesConfig from '@/config/articleCategories.json';
import { useTranslations } from 'next-intl';

const videoCategories = categoriesConfig.articleTypes?.video?.categories || [];

/**
 * VideoPostForm – A streamlined form for fast video posting.
 *
 * Optimised for a "paste URL → submit" workflow.  The VideoEmbedField
 * auto-fills the title and summary from video metadata so users can
 * publish with minimal interaction.
 */
export default function VideoPostForm({ topicTag, topicHref }) {
  const tArticles = useTranslations('articles');
  const tCommon = useTranslations('common');
  const tVideos = useTranslations('videos');
  const router = useRouter();
  const { addToast } = useToast();

  // ── Core form state ────────────────────────────────────────────────
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('');
  const [profiles, setProfiles] = useState({ linkedPeople: [], linkedOrganizations: [] });
  const [tags, setTags] = useState([]);
  const [tagSuggestions, setTagSuggestions] = useState([]);
  const tagSearchRef = useRef(0);
  const [videoKind, setVideoKind] = useState('');
  const [linkedLocationId, setLinkedLocationId] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [embedStatus, setEmbedStatus] = useState('idle');

  // ── Dirty-tracking (prevent auto-fill overwrite) ───────────────────
  const [isTitleDirty, setIsTitleDirty] = useState(false);
  const [isSummaryDirty, setIsSummaryDirty] = useState(false);

  // ── Submission state ───────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // ── Handlers ───────────────────────────────────────────────────────

  /** Called by VideoEmbedField when metadata resolves (or URL is cleared). */
  const handleEmbedChange = useCallback(
    (data) => {
      if (!data) {
        // URL was cleared
        setPreviewData(null);
        if (!isTitleDirty) setTitle('');
        if (!isSummaryDirty) setSummary('');
        return;
      }

      setPreviewData(data);

      if (!isTitleDirty) {
        setTitle(data.title?.slice(0, 200) || '');
      }
      if (!isSummaryDirty) {
        setSummary(data.authorName || '');
      }
    },
    [isTitleDirty, isSummaryDirty],
  );

  const handleTagSearch = useCallback(async (query) => {
    const requestId = ++tagSearchRef.current;
    try {
      const { tags: matches = [] } = await tagAPI.getSuggestions(query ? { q: query } : {});
      if (requestId === tagSearchRef.current) {
        setTagSuggestions(matches.slice(0, 10).map((tag) => tag.name));
      }
    } catch {
      if (requestId === tagSearchRef.current) setTagSuggestions([]);
    }
  }, []);

  /** Submit the video post. */
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError('');

    setSubmitting(true);

    try {
      const payload = {
        title: title.trim(),
        content: summary.trim() || '',
        summary: summary.trim() || '',
        type: 'video',
        status: 'published',
        category: category || undefined,
        locationId: linkedLocationId,
        personIds: profiles.linkedPeople.map(({ id }) => id),
        organizationIds: profiles.linkedOrganizations.map(({ id }) => id),
        tags: topicTag ? [topicTag, ...tags] : tags,
        sourceUrl: previewData.url,
        sourceProvider: previewData.provider,
        sourceMeta: {
          videoKind,
          title: previewData.title,
          authorName: previewData.authorName,
          thumbnailUrl: previewData.thumbnailUrl,
        },
        embedUrl: previewData.embedUrl,
        embedHtml: previewData.embedHtml || null,
      };

      const response = await articleAPI.create(payload);

      if (!response.success) {
        setError(response.message || tArticles('video_publish_failed'));
        return;
      }

      const articleId = response.data?.article?.id;

      addToast(tArticles('video_published'), { type: 'success' });

      router.push(topicHref || (articleId ? `/articles/${articleId}` : '/'));
    } catch (err) {
      setError(`${tArticles('video_publish_failed_prefix')}: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Derived state ──────────────────────────────────────────────────
  const canSubmit = embedStatus === 'success' && !!previewData && !!title.trim() && !!videoKind && !submitting;

  // ── Render ─────────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* ── Error banner ─────────────────────────────────────────── */}
      {error && (
        <div role="alert" className="rounded-md bg-red-50 border border-red-200 p-4">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* 1 ── Video URL (primary input) ──────────────────────────── */}
      <div>
        <VideoEmbedField
          value={previewData?.url}
          onChange={handleEmbedChange}
          onStatusChange={setEmbedStatus}
        />
      </div>

      {/* 2 ── Title ──────────────────────────────────────────────── */}
      <div>
        <label htmlFor="video-title" className="block text-sm font-medium text-gray-700 mb-1">
          {tArticles('form_title_label')}
          {!isTitleDirty && title && (
            <span className="ml-2 text-xs text-gray-400">({tArticles('auto')})</span>
          )}
        </label>
        <input
          id="video-title"
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setIsTitleDirty(true);
          }}
          placeholder={tArticles('video_title_placeholder')}
          maxLength={200}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          required
        />
      </div>

      {/* 3 ── Summary ────────────────────────────────────────────── */}
      <div>
        <label htmlFor="video-summary" className="block text-sm font-medium text-gray-700 mb-1">
          {tArticles('video_description')}{' '}
          <span className="text-gray-400 font-normal">({tCommon('optional')})</span>
          {!isSummaryDirty && summary && (
            <span className="ml-2 text-xs text-gray-400">({tArticles('auto')})</span>
          )}
        </label>
        <input
          id="video-summary"
          type="text"
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            setIsSummaryDirty(true);
          }}
          placeholder={tArticles('video_description_placeholder')}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="video-kind" className="block text-sm font-medium text-gray-700 mb-1">{tVideos('kind_label')}</label>
        <select id="video-kind" value={videoKind} onChange={(e) => setVideoKind(e.target.value)} required
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
          <option value="">{tVideos('choose_kind')}</option>
          <option value="educational">{tVideos('educational')}</option>
          <option value="news">{tVideos('news')}</option>
        </select>
      </div>

      {videoCategories.length > 0 && (
        <div>
          <label htmlFor="video-category" className="block text-sm font-medium text-gray-700 mb-1">
            {topicTag ? tArticles('category') : tVideos('topic')}{' '}
            <span className="text-gray-400 font-normal">({tCommon('optional')})</span>
          </label>
          <select
            id="video-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="">{topicTag ? tArticles('form_select_category_placeholder') : tVideos('choose_topic')}</option>
            {videoCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      )}

      <ProfileLinkFields
        type="video"
        value={profiles}
        onChange={(changes) => setProfiles((previous) => ({ ...previous, ...changes }))}
        disabled={submitting}
      />

      <TagInput
        label={`${tVideos('open_tags')} (${tCommon('optional')})`}
        value={tags}
        onChange={setTags}
        suggestions={tagSuggestions}
        onSearch={handleTagSearch}
        placeholder={tArticles('form_tags_placeholder')}
        helpText={tVideos('open_tags_help')}
      />

      {/* 5 ── Location ───────────────────────────────────────────── */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          {tArticles('location')}{' '}
          <span className="text-gray-400 font-normal">({tCommon('optional')})</span>
        </label>
        <CascadingLocationSelector
          value={linkedLocationId}
          onChange={setLinkedLocationId}
          placeholder={tArticles('select_location')}
          allowClear={true}
        />
      </div>

      {/* 6 ── Submit ─────────────────────────────────────────────── */}
      <div className="pt-2">
        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full rounded-md px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors ${
            canSubmit
              ? 'bg-red-600 hover:bg-red-700 focus:ring-2 focus:ring-red-500 focus:ring-offset-2'
              : 'bg-gray-300 cursor-not-allowed'
          }`}
        >
          {submitting ? tArticles('publishing') : tArticles('publish_video')}
        </button>
      </div>
    </form>
  );
}

'use client';

import { editorialPreview, hasAuthoringPrompt } from '@/lib/utils/editorialPreview';
import Image from 'next/image';
import { useState, useEffect, useRef, useCallback } from 'react';
import { InformationCircleIcon, TrashIcon } from '@heroicons/react/24/outline';
import { ConfirmDialog } from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import AlertMessage from '@/components/ui/AlertMessage';
import FormInput from '@/components/ui/FormInput';
import FormSelect from '@/components/ui/FormSelect';
import CascadingLocationSelector from '@/components/ui/CascadingLocationSelector';
import TagInput from '@/components/ui/TagInput';
import VideoEmbedField from '@/components/articles/VideoEmbedField';
import FacebookEmbedPlayer from '@/components/articles/FacebookEmbedPlayer';
import { parseFacebookVideoUrl } from '@/lib/utils/facebookVideo';
import ArticleBannerImageField from '@/components/articles/ArticleBannerImageField';
import { NewsPriorityFields } from './NewsPriority';
import ArticleMapPin from './ArticleMapPin';
import VideoTagInput from './VideoTagInput';
import ProfileLinkFields from './ProfileLinkFields';
import { locationAPI, tagAPI } from '@/lib/api';
import articleCategories from '@/config/articleCategories.json';
import { isCategoryRequired } from '@/lib/utils/articleTypes';
import Tooltip from '@/components/ui/Tooltip';
import { useAuth } from '@/lib/auth-context';
import { useTranslations } from 'next-intl';

export default function ArticleForm({
  article = null,
  fixedType,
  initialType = 'personal',
  onSubmit,
  onCancel,
  onDelete,
  isSubmitting = false,
  submitError = ''
}) {
  const tArticles = useTranslations('articles');
  const tCommon = useTranslations('common');
  const tVideos = useTranslations('videos');
  const isAnalysis = article?.type === 'analysis';
  const deleteLabel = tArticles(isAnalysis ? 'analysis.delete' : 'delete_confirm_title');
  const { user } = useAuth();
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [priority, setPriority] = useState(null);
  const isAdminOrModerator = user?.role === 'admin' || user?.role === 'moderator';
  const canManageArticleMedia = ['admin', 'moderator', 'editor'].includes(user?.role);
  const contentInputRef = useRef(null);
  const [contentSelection, setContentSelection] = useState({ start: 0, end: 0 });
  const [tagSuggestions, setTagSuggestions] = useState([]);
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    summary: '',
    bannerImageUrl: '',
    coverImageId: '',
    bannerImageAltText: '',
    bannerImageCaption: '',
    bannerImageCredit: '',
    hasScenePhotos: false,
    type: fixedType || initialType,
    category: '',
    tags: [],
    linkedPeople: [],
    linkedOrganizations: [],
    status: 'draft',
    hideAuthor: false,
    commentsEnabled: true,
    commentsLocked: false,
    approved: false,
    sourceUrl: '',
    sourceProvider: '',
    sourceMeta: null,
    embedUrl: '',
    embedHtml: '',
  });

  const [linkedLocations, setLinkedLocations] = useState([]);
  const [newLocationId, setNewLocationId] = useState(null);
  const [newLocation, setNewLocation] = useState(null);
  const [locationError, setLocationError] = useState('');
  // Track whether the title/summary fields have been manually edited by the user
  const [isTitleDirty, setIsTitleDirty] = useState(false);
  const [isSummaryDirty, setIsSummaryDirty] = useState(false);
  const [embedStatus, setEmbedStatus] = useState('idle');
  const isEmbedUnresolved = embedStatus === 'loading' || embedStatus === 'error';

  // Initialize form data from article prop (edit mode)
  useEffect(() => {
    if (article) {
      setFormData({
        title: article.title || '',
        content: article.content || '',
        summary: article.summary || '',
        bannerImageUrl: article.bannerImageUrl || '',
        coverImageId: article.coverImageId ? String(article.coverImageId) : '',
        bannerImageAltText: article.coverImage?.altText || '',
        bannerImageCaption: article.coverImage?.caption || '',
        bannerImageCredit: article.coverImage?.credit || '',
        hasScenePhotos: article.hasScenePhotos === true,
        type: article.type || 'personal',
        mapLat: article.mapLat,
        mapLng: article.mapLng,
        category: article.category || '',
        tags: Array.isArray(article.tags) ? article.tags : [],
        linkedPeople: article.linkedPeople || [],
        linkedOrganizations: article.linkedOrganizations || [],
        status: article.status || 'draft',
        hideAuthor: Boolean(article.hideAuthor),
        commentsEnabled: article.commentsEnabled !== false,
        commentsLocked: Boolean(article.commentsLocked),
        approved: Boolean(article.newsApprovedAt),
        sourceUrl: article.sourceUrl || '',
        sourceProvider: article.sourceProvider || '',
        sourceMeta: article.sourceMeta || null,
        embedUrl: article.embedUrl || '',
        embedHtml: article.embedHtml || '',
      });
      // If article has a manually set title (no sourceUrl), mark title as dirty
      // so VideoEmbedField won't overwrite it if user pastes a new URL later.
      // If article has sourceUrl, the title came from the video - keep it auto-fillable.
      if (article.title && !article.sourceUrl) {
        setIsTitleDirty(true);
      }
      // Same logic for summary: if it was manually set without a video, mark dirty.
      if (article.summary && !article.sourceUrl) {
        setIsSummaryDirty(true);
      }

      // Load linked locations only when article.id exists (edit mode)
      if (article.id) {
        fetchLinkedLocations(article.id);
      }
    }
  }, [article]);

  // Fetch existing tag suggestions for autocomplete
  useEffect(() => {
    tagAPI.getSuggestions()
      .then((data) => {
        if (data?.tags) setTagSuggestions(data.tags.map((t) => t.name || t));
      })
      .catch(() => {});
  }, []);

  const handleTagSearch = useCallback((query) => {
    const params = query ? { q: query } : {};
    tagAPI.getSuggestions(params)
      .then((data) => {
        if (data?.tags) setTagSuggestions(data.tags.map((t) => t.name || t));
      })
      .catch(() => {});
  }, []);

  const fetchLinkedLocations = async (articleId) => {
    try {
      const response = await locationAPI.getEntityLocations('article', articleId);
      if (response.success) {
        setLinkedLocations(response.locations || []);
      }
    } catch (err) {
      console.error('Failed to load locations:', err);
    }
  };

  // Fetch location details when newLocationId changes
  useEffect(() => {
    const fetchLocationDetails = async () => {
      if (newLocationId) {
        try {
          const response = await locationAPI.getById(newLocationId);
          if (response.success) {
            setNewLocation(response.location);
          }
        } catch (err) {
          console.error('Failed to load location details:', err);
          setNewLocation(null);
        }
      } else {
        setNewLocation(null);
      }
    };
    
    fetchLocationDetails();
  }, [newLocationId]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    // Track title dirty state - once user edits the title manually, don't auto-fill it
    if (name === 'title') {
      setIsTitleDirty(true);
    }

    // Track summary dirty state - once user edits the summary manually, don't auto-fill it
    if (name === 'summary') {
      setIsSummaryDirty(true);
    }

    setFormData((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      if (name === 'type') next.category = '';
      if ((name === 'type' || name === 'approved') && next.type === 'news' && !next.approved) {
        next.status = 'draft';
      }
      return next;
    });
  };

  /**
   * Called by VideoEmbedField when a preview is fetched.
   * Stores embed data into formData.
   */
  const handleEmbedChange = (previewData) => {
    if (!previewData) {
      setFormData((prev) => ({
        ...prev,
        sourceUrl: '',
        sourceProvider: '',
        sourceMeta: null,
        embedUrl: '',
        embedHtml: ''
      }));
    } else {
      setFormData((prev) => {
        const updates = {
          ...prev,
          sourceUrl: previewData.url || '',
          sourceProvider: previewData.provider || '',
          sourceMeta: { ...previewData, ...(prev.sourceMeta?.videoKind ? { videoKind: prev.sourceMeta.videoKind } : {}) },
          embedUrl: previewData.embedUrl || '',
          embedHtml: previewData.embedHtml || ''
        };
        // Auto-suggest summary from video author name if summary is not dirty
        if (!isSummaryDirty && !prev.summary && previewData.authorName) {
          updates.summary = previewData.authorName;
        }
        return updates;
      });
    }
  };

  /**
   * Called by VideoEmbedField to auto-suggest a title (only when title is not dirty).
   */
  const handleTitleSuggest = (suggestedTitle) => {
    if (!isTitleDirty) {
      setFormData((prev) => ({ ...prev, title: suggestedTitle }));
    }
  };

  const handleAddLocation = async () => {
    // Block adding international locations to articles
    if (!newLocationId || newLocation?.type === 'international' || !article?.id) return;

    try {
      const response = await locationAPI.link('article', article.id, newLocationId);
      if (response.success) {
        // Reload locations
        await fetchLinkedLocations(article.id);
        setNewLocationId(null);
        setLocationError('');
      }
    } catch (err) {
      setLocationError(`${tArticles('location_link_failed')}: ${err.message}`);
    }
  };

  const handleRemoveLocation = async (locationId) => {
    if (!article?.id) return;

    try {
      const response = await locationAPI.unlink('article', article.id, locationId);
      if (response.success) {
        setLinkedLocations(prev => prev.filter(loc => loc.id !== locationId));
        setLocationError('');
      }
    } catch (err) {
      setLocationError(`${tArticles('location_unlink_failed')}: ${err.message}`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || isEmbedUnresolved) return;
    const { mapLat, mapLng, approved, coverImageId, hasScenePhotos, linkedPeople, linkedOrganizations, ...rest } = formData;
    onSubmit({
      ...rest,
      coverImageId: coverImageId ? Number(coverImageId) : null,
      newsApproved: approved,
      ...(isAdminOrModerator && rest.type === 'news' && approved && rest.status === 'published' && priority),
      ...(rest.type === 'news' && { hasScenePhotos }),
      ...(['news', 'video'].includes(rest.type) && {
        mapLat, mapLng,
        ...(!article?.id && newLocationId && newLocation?.type !== 'international' && { locationId: newLocationId }),
        personIds: linkedPeople.map(({ id }) => id),
        organizationIds: linkedOrganizations.map(({ id }) => id),
      }),
    });
  };

  const updateContent = (nextContent) => {
    setFormData((prev) => ({
      ...prev,
      content: nextContent,
    }));
  };

  const updateSelectionFromTextarea = () => {
    const textarea = contentInputRef.current;
    if (!textarea) return;

    setContentSelection({
      start: textarea.selectionStart ?? 0,
      end: textarea.selectionEnd ?? 0,
    });
  };

  const insertAtCursor = (insertText) => {
    const textarea = contentInputRef.current;
    if (!textarea) {
      updateContent(`${formData.content}${insertText}`);
      return;
    }

    const isFocused = document.activeElement === textarea;
    const start = isFocused ? (textarea.selectionStart ?? formData.content.length) : contentSelection.start;
    const end = isFocused ? (textarea.selectionEnd ?? formData.content.length) : contentSelection.end;
    const before = formData.content.slice(0, start);
    const after = formData.content.slice(end);
    const nextValue = `${before}${insertText}${after}`;
    const scrollTop = textarea.scrollTop;

    updateContent(nextValue);

    requestAnimationFrame(() => {
      const nextPosition = start + insertText.length;
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(nextPosition, nextPosition);
      textarea.scrollTop = scrollTop;
      setContentSelection({ start: nextPosition, end: nextPosition });
    });
  };

  const wrapSelection = (prefix, suffix, fallbackText = 'text') => {
    const textarea = contentInputRef.current;
    if (!textarea) {
      insertAtCursor(`${prefix}${fallbackText}${suffix}`);
      return;
    }

    const isFocused = document.activeElement === textarea;
    const start = isFocused ? (textarea.selectionStart ?? formData.content.length) : contentSelection.start;
    const end = isFocused ? (textarea.selectionEnd ?? formData.content.length) : contentSelection.end;
    const selectedText = formData.content.slice(start, end) || fallbackText;
    const before = formData.content.slice(0, start);
    const after = formData.content.slice(end);
    const insertion = `${prefix}${selectedText}${suffix}`;
    const nextValue = `${before}${insertion}${after}`;
    const scrollTop = textarea.scrollTop;

    updateContent(nextValue);

    requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true });
      const selectionStart = start + prefix.length;
      const selectionEnd = selectionStart + selectedText.length;
      textarea.setSelectionRange(selectionStart, selectionEnd);
      textarea.scrollTop = scrollTop;
      setContentSelection({ start: selectionStart, end: selectionEnd });
    });
  };

  const insertHeading = (level) => {
    const prefix = `${'#'.repeat(level)} `;
    insertAtCursor(`\n${prefix}`);
  };

  const handleInsertBulletList = () => {
    insertAtCursor('\n- Item 1\n- Item 2\n');
  };

  const handleInsertNumberedList = () => {
    insertAtCursor('\n1. First item\n2. Second item\n');
  };

  const handleInsertQuote = () => {
    insertAtCursor('\n> Quoted text\n');
  };

  const handleInsertCodeBlock = () => {
    insertAtCursor('\n```\ncode here\n```\n');
  };

  const isSafeMediaUrl = (url) => {
    if (!url || typeof url !== 'string') return false;

    const trimmed = url.trim();
    if (!trimmed) return false;

    try {
      const parsed = new URL(trimmed);
      return ['http:', 'https:'].includes(parsed.protocol);
    } catch {
      return false;
    }
  };

  const isImageUrl = (url) => /\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i.test(url);

  const toYouTubeEmbedUrl = (url) => {
    try {
      const parsed = new URL(url);

      if (parsed.hostname === 'youtu.be') {
        const id = parsed.pathname.replace('/', '').trim();
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }

      if (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'youtube.com' || parsed.hostname === 'm.youtube.com') {
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        const id = parsed.searchParams.get('v')
          || (pathParts[0] === 'shorts' ? pathParts[1] : null)
          || (pathParts[0] === 'embed' ? pathParts[1] : null);
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }

      return null;
    } catch {
      return null;
    }
  };

  const toVimeoEmbedUrl = (url) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== 'vimeo.com' && parsed.hostname !== 'www.vimeo.com' && parsed.hostname !== 'player.vimeo.com') return null;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1];
      return id ? `https://player.vimeo.com/video/${id}` : null;
    } catch {
      return null;
    }
  };

  const extractMediaUrls = () => {
    const lines = String(formData.content || '').split('\n');
    const medias = [];

    lines.forEach((rawLine) => {
      const line = rawLine.trim();
      const imageMatch = line.match(/^!\[(.*?)\]\((.+?)\)$/);
      if (imageMatch) {
        const src = imageMatch[2].trim();
        if (isSafeMediaUrl(src)) {
          medias.push({ type: 'image', src, alt: imageMatch[1] || 'Image' });
        }
      }

      const videoMatch = line.match(/^\[video\]\((.+?)\)$/i);
      if (videoMatch) {
        const src = videoMatch[1].trim();
        if (isSafeMediaUrl(src)) {
          medias.push({ type: 'video', src });
        }
      }
    });

    return medias.slice(0, 3);
  };

  const mediaPreviews = extractMediaUrls();
  const isNewsType = formData.type === 'news';
  const isNewsAwaitingApproval = isNewsType && !formData.approved;
  const statusOptions = [{ value: 'draft', label: tArticles('status_draft') }];
  if (!isNewsAwaitingApproval) {
    statusOptions.push({ value: 'published', label: tArticles('status_published') });
  }
  if (article || !isNewsAwaitingApproval) {
    statusOptions.push({ value: 'archived', label: tArticles('status_archived') });
  }

  let submitLabel = tArticles('create_new');
  if (isSubmitting) submitLabel = tArticles(article ? 'saving' : 'creating');
  else if (article) submitLabel = tCommon('save');
  else if (isNewsAwaitingApproval) submitLabel = tArticles('submit_for_review');
  else if (formData.status === 'draft') submitLabel = tArticles('save_draft');
  else if (formData.status === 'published') submitLabel = tArticles('publish_article');

  const handleInsertLink = () => {
    const textarea = contentInputRef.current;
    const start = textarea?.selectionStart ?? 0;
    const end = textarea?.selectionEnd ?? 0;
    const selectedText = formData.content.slice(start, end).trim();
    const linkText = selectedText || window.prompt(tArticles('link_text_prompt'), tArticles('link_text_default'));
    if (!linkText) return;

    const url = window.prompt(tArticles('link_url_prompt'), 'https://');
    if (!url) return;

    insertAtCursor(`[${linkText}](${url.trim()})`);
  };

  const handleInsertImage = () => {
    const url = window.prompt(tArticles('image_url_prompt'), 'https://');
    if (!url) return;

    const alt = window.prompt(tArticles('image_alt_prompt'), tArticles('image_alt_default')) || tArticles('image_alt_default');
    insertAtCursor(`\n![${alt}](${url.trim()})\n`);
  };

  const handleInsertVideo = () => {
    const url = window.prompt(tArticles('video_url_prompt'), 'https://');
    if (!url) return;

    insertAtCursor(`\n[video](${url.trim()})\n`);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <AlertMessage className="mb-6" message={submitError} />

      {/* Video embed */}
      <VideoEmbedField
        value={formData.sourceUrl}
        onChange={handleEmbedChange}
        onStatusChange={setEmbedStatus}
        onTitleSuggest={handleTitleSuggest}
        isTitleDirty={isTitleDirty}
      />

      <FormInput
        name="title"
        label={tArticles('form_title_label')}
        value={formData.title}
        onChange={handleInputChange}
        required
        maxLength={200}
        showCharCount
        placeholder={tArticles('form_title_placeholder')}
        helpText={tArticles('form_title_help')}
      />

      <FormInput
        name="summary"
        label={tArticles('form_summary_label')}
        value={formData.summary}
        onChange={handleInputChange}
        placeholder={formData.sourceUrl ? tArticles('form_summary_video_placeholder') : tArticles('form_summary_placeholder')}
      />
 
      <section aria-label="Προεπισκόπηση δημοσίευσης" className="rounded-lg border bg-gray-50 p-4">
        <h2 className="font-semibold">Προεπισκόπηση δημοσίευσης</h2>
        <p className="mt-2 font-bold">{formData.title}</p>
        <p className="mt-2 text-sm">{editorialPreview(formData)}</p>
        {(hasAuthoringPrompt(formData.summary) || hasAuthoringPrompt(formData.content)) && <p role="alert" className="mt-3 text-sm text-amber-800">Το κείμενο φαίνεται να περιέχει οδηγία συγγραφής. Έλεγξε τη σύνοψη και το άρθρο πριν δημοσιεύσεις.</p>}
      </section>
      {!formData.sourceUrl && (
        <ArticleBannerImageField
          value={formData.bannerImageUrl}
          coverImageId={formData.coverImageId}
          altText={formData.bannerImageAltText}
          caption={formData.bannerImageCaption}
          credit={formData.bannerImageCredit}
          onChange={handleInputChange}
          canManageMedia={canManageArticleMedia}
          label={tArticles('form_banner_url_label')}
          placeholder={tArticles('form_banner_url_placeholder')}
          uiText={{
            upload: tArticles('media_upload_button'),
            uploading: tArticles('media_uploading_button'),
            refresh: tArticles('media_refresh_button'),
            loading: tArticles('media_loading_button'),
            searchPlaceholder: tArticles('media_search_placeholder'),
            altLabel: tArticles('media_alt_label'),
            captionLabel: tArticles('media_caption_label'),
            creditLabel: tArticles('media_credit_label'),
            emptyLibrary: tArticles('media_empty_library'),
            quotaStatus: tArticles('media_quota_status'),
          }}
        />
      )}

      {formData.type === 'video' ? (
        <VideoTagInput
          profiles={formData}
          onProfilesChange={(changes) => setFormData((previous) => ({ ...previous, ...changes }))}
          disabled={isSubmitting}
          value={formData.tags}
          onChange={(tags) => setFormData((prev) => ({ ...prev, tags }))}
          suggestions={tagSuggestions}
          onSearch={handleTagSearch}
        />
      ) : (
        <TagInput
          label={tArticles('table_tags')}
          value={formData.tags}
          onChange={(tags) => setFormData((prev) => ({ ...prev, tags }))}
          suggestions={tagSuggestions}
          onSearch={handleTagSearch}
          placeholder={tArticles('form_tags_placeholder')}
        />
      )}

      {formData.type === 'news' && (
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            name="hasScenePhotos"
            checked={formData.hasScenePhotos}
            onChange={handleInputChange}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span>
            <span className="block font-medium">{tArticles('scene_photos_label')}</span>
            <span className="text-gray-600">{tArticles('scene_photos_help')}</span>
          </span>
        </label>
      )}

      {isNewsType && (
        <aside className="rounded-xl border-l-4 border-copper bg-ivory p-4 text-sm">
          <strong>{tArticles('voice_title')}</strong>
          <p className="mt-1">{tArticles('voice_help')}</p>
        </aside>
      )}
      <FormInput
        name="content"
        type="textarea"
        label={tArticles('form_content_label')}
        rows={formData.sourceUrl ? 3 : 10}
        value={formData.content}
        onChange={handleInputChange}
        onSelect={updateSelectionFromTextarea}
        onKeyUp={updateSelectionFromTextarea}
        onClick={updateSelectionFromTextarea}
        ref={contentInputRef}
        required={!formData.sourceUrl}
        maxLength={50000}
        showCharCount
        placeholder={formData.sourceUrl ? tArticles('form_content_video_placeholder') : tArticles('form_content_placeholder')}
        helpText={formData.sourceUrl ? tArticles('form_content_video_help') : tArticles('form_content_help')}
      />

      {!formData.sourceUrl && (
        <div className="-mt-2 rounded-md border border-gray-200 bg-gray-50 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">{tArticles('quick_formatting')}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => insertHeading(2)}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            H2
          </button>
          <button
            type="button"
            onClick={() => insertHeading(3)}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            H3
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('**', '**', tArticles('format_bold_fallback'))}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_bold')}
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('*', '*', tArticles('format_italic_fallback'))}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm italic text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_italic')}
          </button>
          <button
            type="button"
            onClick={handleInsertLink}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_link')}
          </button>
          <button
            type="button"
            onClick={handleInsertImage}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_image')}
          </button>
          <button
            type="button"
            onClick={handleInsertVideo}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_video')}
          </button>
          <button
            type="button"
            onClick={handleInsertBulletList}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_list')}
          </button>
          <button
            type="button"
            onClick={handleInsertNumberedList}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_numbered_list')}
          </button>
          <button
            type="button"
            onClick={handleInsertQuote}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_quote')}
          </button>
          <button
            type="button"
            onClick={handleInsertCodeBlock}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
          >
            {tArticles('format_code')}
          </button>
        </div>
      </div>
      )}

      {!formData.sourceUrl && mediaPreviews.length > 0 && (
        <div className="rounded-md border border-gray-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">{tArticles('media_preview')}</p>
          <div className="space-y-3">
            {mediaPreviews.map((media, index) => {
              if (media.type === 'image' && isImageUrl(media.src)) {
                return (
                  <Image
                    key={`${media.src}-${index}`}
                    src={media.src}
                    alt={media.alt}
                    width={960}
                    height={540}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    unoptimized
                    className="w-full max-h-48 object-cover rounded border border-gray-200"
                  />
                );
              }

              if (media.type === 'video') {
                if (parseFacebookVideoUrl(media.src)) {
                  return <FacebookEmbedPlayer key={`${media.src}-${index}`} sourceUrl={media.src} />;
                }
                const youtubeEmbed = toYouTubeEmbedUrl(media.src);
                const vimeoEmbed = toVimeoEmbedUrl(media.src);
                const embed = youtubeEmbed || vimeoEmbed;

                if (embed) {
                  return (
                    <div key={`${media.src}-${index}`} className="relative w-full overflow-hidden rounded-lg" style={{ paddingTop: '56.25%' }}>
                      <iframe
                        src={embed}
                        title={tArticles('video_preview')}
                        className="absolute left-0 top-0 h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  );
                }

                return (
                  <video key={`${media.src}-${index}`} controls className="w-full rounded border border-gray-200">
                    <source src={media.src} />
                  </video>
                );
              }

              return (
                <p key={`${media.src}-${index}`} className="text-sm text-gray-600 break-all">
                  {tArticles('media_url')}: {media.src}
                </p>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <label className="block text-sm font-medium text-gray-700">
              {tArticles('form_article_type')}
            </label>
            <Tooltip content={tArticles('form_article_type_help')}>
              <InformationCircleIcon className="h-4 w-4 text-gray-400 cursor-help" />
            </Tooltip>
          </div>
          <FormSelect
            name="type"
            value={formData.type}
            onChange={handleInputChange}
            disabled={Boolean(fixedType)}
            showPlaceholder={false}
            options={Object.values(articleCategories.articleTypes).map((articleType) => ({
              value: articleType.value,
              label: `${articleType.labelEl} (${articleType.label})`
            }))}
            helpText={articleCategories.articleTypes[formData.type]?.description}
          />
        </div>

        {isNewsType && (
          <ProfileLinkFields
            value={formData}
            onChange={(changes) => setFormData((previous) => ({ ...previous, ...changes }))}
            disabled={isSubmitting}
          />
        )}

        {formData.type === 'video' && (
          <FormSelect
            name="videoKind"
            label={tVideos('kind_label')}
            value={formData.sourceMeta?.videoKind || ''}
            onChange={(event) => {
              const videoKind = event.target.value;
              setFormData((prev) => {
                const sourceMeta = { ...prev.sourceMeta };
                if (videoKind) sourceMeta.videoKind = videoKind;
                else delete sourceMeta.videoKind;
                return { ...prev, sourceMeta };
              });
            }}
            options={['educational', 'news'].map((value) => ({ value, label: tVideos(value) }))}
            placeholder={tVideos('choose_kind')}
          />
        )}

        {articleCategories.articleTypes[formData.type]?.categories.length > 0 ? (
          <FormSelect
            name="category"
            label={tArticles('category')}
            value={formData.category}
            onChange={handleInputChange}
            required={isCategoryRequired(formData.type, articleCategories)}
            options={articleCategories.articleTypes[formData.type].categories}
            placeholder={tArticles('form_select_category_placeholder')}
          />
        ) : (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {tArticles('category')}
            </label>
            <input
              type="text"
              disabled
              value={tArticles('form_not_required')}
              className="w-full px-4 py-2 border border-gray-300 rounded-md bg-gray-100 text-gray-500"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <FormSelect
          name="status"
          label={tArticles('table_status')}
          value={formData.status}
          onChange={handleInputChange}
          showPlaceholder={false}
          options={statusOptions}
          helpText={isNewsAwaitingApproval ? tArticles('news_requires_approval_help') : undefined}
        />
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          name="hideAuthor"
          checked={formData.hideAuthor}
          onChange={handleInputChange}
          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
        />
        <span className="text-sm text-gray-700">{tArticles('hide_author')}</span>
      </div>

      <div className="border-t pt-4 space-y-3">
        <p className="text-sm font-medium text-gray-700">{tArticles('comments_settings')}</p>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            name="commentsEnabled"
            checked={formData.commentsEnabled}
            onChange={handleInputChange}
            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
          />
          <span className="text-sm text-gray-700">{tArticles('enable_comments')}</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            name="commentsLocked"
            checked={formData.commentsLocked}
            onChange={handleInputChange}
            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
          />
          <span className="text-sm text-gray-700">{tArticles('lock_comments')}</span>
        </div>
      </div>

      {isAdminOrModerator && (
        <div className="border-t pt-4 space-y-3">
          <p className="text-sm font-medium text-red-700">{tArticles('approval_settings')}</p>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              name="approved"
              checked={formData.approved}
              onChange={handleInputChange}
              className="h-4 w-4 accent-red-600 border-red-300 rounded focus:ring-red-500"
            />
            <span className="text-sm font-medium text-red-700">{tArticles('approved')}</span>
          </div>
        </div>
      )}

      {isAdminOrModerator && isNewsType && formData.approved && formData.status === 'published' && (
        <NewsPriorityFields article={article} value={priority} onChange={setPriority} />
      )}

      {['news', 'video'].includes(formData.type) && (
        <ArticleMapPin pin={formData} defaultCenter={newLocation || linkedLocations[0]}
          onChange={pin => setFormData(previous => ({ ...previous, ...pin }))} />
      )}
      {article?.id ? (
        <div className="border-t pt-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {tArticles('locations')}
          </label>
          
          {locationError && (
            <AlertMessage message={locationError} className="mb-3" />
          )}
          
          {/* Linked Locations */}
          {linkedLocations.length > 0 && (
            <div className="mb-3 space-y-2">
              {linkedLocations.map(location => (
                <div key={location.id} className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-md">
                  <div>
                    <span className="font-medium text-gray-900">{location.name}</span>
                    {location.name_local && (
                      <span className="text-gray-500 ml-2">({location.name_local})</span>
                    )}
                    <span className="ml-2">
                      <Badge variant="primary">{location.type}</Badge>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveLocation(location.id)}
                    className="text-red-600 hover:text-red-800 text-sm font-medium"
                  >
                    {tCommon('remove')}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Add New Location */}
          <div className="flex gap-2">
            <div className="flex-1">
              <CascadingLocationSelector
                value={newLocationId}
                onChange={setNewLocationId}
                placeholder={tArticles('select_location')}
                allowClear={true}
              />
            </div>
            <button
              type="button"
              onClick={handleAddLocation}
              disabled={!newLocationId || newLocation?.type === 'international'}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {tArticles('add_location')}
            </button>
          </div>
        </div>
      ) : ['news', 'video'].includes(formData.type) ? (
        <div>
          <span className="block text-sm font-medium mb-2">{tArticles('location')}</span>
          <CascadingLocationSelector value={newLocationId} onChange={setNewLocationId}
            placeholder={tArticles('select_location')} allowClear />
        </div>
      ) : (
        <div className="border-t pt-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {tArticles('locations')}
          </label>
          <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
            <p className="text-sm text-blue-800">
              <span className="font-semibold" aria-label={tCommon('information')}>ℹ️ {tArticles('note_label')}</span> {tArticles('locations_note')}
            </p>
          </div>
        </div>
      )}

      <div className="flex gap-4 items-center">
        <button
          type="submit"
          disabled={isSubmitting || isEmbedUnresolved}
          className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 transition disabled:opacity-50"
        >
          {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="bg-gray-300 text-gray-700 px-6 py-2 rounded hover:bg-gray-400 transition"
        >
          {tCommon('cancel')}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="ml-auto flex items-center gap-2 bg-red-600 text-white px-6 py-2 rounded hover:bg-red-700 transition"
          >
            <TrashIcon className="h-4 w-4" />
            {deleteLabel}
          </button>
        )}
      </div>

      {onDelete && (
        <ConfirmDialog
          isOpen={deleteConfirmOpen}
          onClose={() => setDeleteConfirmOpen(false)}
          onConfirm={onDelete}
          title={deleteLabel}
          message={tArticles(isAnalysis ? 'analysis.delete_confirmation' : 'delete_confirm_message')}
          confirmText={deleteLabel}
          cancelText={tCommon('cancel')}
          variant="danger"
        />
      )}
    </form>
  );
}

'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { formatDistanceToNow } from 'date-fns';
import { el, ro, enUS } from 'date-fns/locale';
import { useLocale, useTranslations } from 'next-intl';
import { commentAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import ReportButton from '@/components/ReportButton';
import { useToast } from '@/components/ToastProvider';
import LoginLink from '@/components/ui/LoginLink';
import CommentForm from './CommentForm';

const DEFAULT_AVATAR_COLOR = '#64748b';
const MAX_DEPTH = 5;
const COLLAPSE_AFTER = 3;

function getLinkedComment() {
  const match = window.location.hash.match(/^#comment-(\d{1,10})$/);
  const id = match ? Number(match[1]) : null;
  return id > 0 && id <= 2147483647 ? id : null;
}

function subscribeToCommentLink(listener) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function CommentAvatar({ author }) {
  const [avatarError, setAvatarError] = useState(false);
  const initial = (author?.username || 'U').charAt(0).toUpperCase();
  return (
    <div
      className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-white text-sm font-semibold overflow-hidden"
      style={{ backgroundColor: author?.avatarColor || DEFAULT_AVATAR_COLOR }}
      aria-hidden="true"
    >
      {author?.avatar && !avatarError ? (
        <Image
          src={author.avatar}
          alt=""
          width={64}
          height={64}
          className="h-full w-full object-cover"
          onError={() => setAvatarError(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

function CommentItem({
  comment,
  depth,
  thread,
  targetId,
  onCommentAdded,
  onCommentUpdated,
  onCommentDeleted,
}) {
  const t = useTranslations('commentThread');
  const locale = useLocale();
  const toast = useToast();
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [branchChoice, setBranchChoice] = useState(null);
  const [initiallyLong] = useState(comment.replyCount > COLLAPSE_AFTER);
  const { entityType, entityId, user, canPost } = thread;
  const { id, status, author, createdAt, replies, replyCount, containsTarget } = comment;
  const isModerator = ['admin', 'moderator'].includes(user?.role);
  const isDeleted = status === 'deleted';
  const isHidden = status === 'hidden';
  const canReply = canPost && status === 'visible' && depth < MAX_DEPTH;
  const canDelete = !isDeleted && user && (isModerator || user.id === comment.authorId);
  const canHide = !isDeleted && isModerator;
  const showBranchToggle = replyCount > COLLAPSE_AFTER;
  const expanded = !showBranchToggle || (branchChoice?.targetId === targetId
    ? branchChoice.expanded
    : containsTarget || !initiallyLong);

  const handleModeration = async (action) => {
    setModerating(true);
    try {
      const { data } = await action(id);
      if (action === commentAPI.deleteComment) {
        onCommentDeleted(id, data?.comment);
      } else {
        onCommentUpdated(data?.comment);
      }
    } catch {
      toast.error(t('moderation_error'));
    } finally {
      setModerating(false);
    }
  };

  const copyLink = async () => {
    const url = new URL(window.location.href);
    url.hash = `comment-${id}`;
    try {
      await navigator.clipboard.writeText(url.href);
      toast.success(t('link_copied'));
    } catch {
      toast.error(t('copy_error'));
    }
  };

  return (
    <article id={`comment-${id}`} tabIndex={-1} className="scroll-mt-32 rounded-md focus-visible:outline-blue-600">
      <div className={`flex min-w-0 gap-2 rounded-md p-1 sm:gap-3 ${id === targetId ? 'bg-blue-50 ring-1 ring-blue-300' : ''}`}>
        {!isDeleted && <CommentAvatar author={author} />}
        <div className="flex-1 min-w-0">
          {isDeleted ? (
            <p className="text-sm italic text-gray-500">{t('deleted')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-all text-sm font-semibold text-gray-800">
                  {author?.username || t('unknown')}
                </span>
                {createdAt && (
                  <time dateTime={createdAt} className="text-xs text-gray-500">
                    {formatDistanceToNow(new Date(createdAt), { addSuffix: true, locale: ({ el, ro, en: enUS })[locale] || enUS })}
                  </time>
                )}
                {isHidden && (
                  <span className="rounded bg-yellow-100 px-1 text-xs text-yellow-800">{t('hidden')}</span>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700 [overflow-wrap:anywhere]">
                {isHidden && !isModerator ? <em>{t('hidden_body')}</em> : comment.body}
              </p>
              {!isHidden && !!comment.attachments?.length && <div className="mt-2 flex flex-wrap items-center gap-2">
                {comment.attachments.map((file, slot) => {
                  const href = `/api/comments/${id}/files/${slot}`;
                  return file.type === 'pdf'
                    ? <a key={slot} href={href} download className="break-all rounded bg-slate-100 p-2 text-sm text-blue-800 underline">{file.name}</a>
                    : <a key={slot} href={href} target="_blank" rel="noopener noreferrer">
                      <Image unoptimized src={href} width={144} height={108} alt={t('photo', { number: slot + 1 })}
                        className="h-24 w-32 rounded-lg object-cover" />
                    </a>;
                })}
              </div>}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {canReply && (
                  <button type="button" className="min-h-7 text-blue-700 hover:underline" aria-expanded={showReplyForm}
                    onClick={() => setShowReplyForm(value => !value)}>
                    {showReplyForm ? t('cancel') : t('reply')}
                  </button>
                )}
                {(!isHidden || isModerator) && (
                  <button type="button" className="min-h-7 text-gray-600 hover:underline" onClick={copyLink}>
                    {t('copy_link')}
                  </button>
                )}
                {canHide && (
                  <button type="button" className="min-h-7 text-yellow-700 hover:underline disabled:opacity-50"
                    disabled={moderating} onClick={() => handleModeration(isHidden ? commentAPI.unhideComment : commentAPI.hideComment)}>
                    {isHidden ? t('unhide') : t('hide')}
                  </button>
                )}
                {canDelete && (
                  <button type="button" className="min-h-7 text-red-700 hover:underline disabled:opacity-50"
                    disabled={moderating} onClick={() => handleModeration(commentAPI.deleteComment)}>
                    {t('delete')}
                  </button>
                )}
                {user && !isHidden && <ReportButton contentType="comment" contentId={id} />}
              </div>
            </>
          )}
          {canReply && showReplyForm && (
            <div className="mt-2">
              <CommentForm
                entityType={entityType}
                entityId={entityId}
                parentId={id}
                placeholder={t('reply_placeholder')}
                onSuccess={(newComment) => {
                  setShowReplyForm(false);
                  if (newComment) setBranchChoice({ targetId, expanded: true });
                  onCommentAdded(newComment);
                }}
                onCancel={() => setShowReplyForm(false)}
              />
            </div>
          )}
        </div>
      </div>
      {showBranchToggle && (
        <button type="button" className="ml-1 min-h-8 text-sm font-medium text-blue-700 hover:underline"
          aria-expanded={expanded} aria-controls={`comment-replies-${id}`}
          onClick={() => setBranchChoice({ targetId, expanded: !expanded })}>
          {t(expanded ? 'hide_replies' : 'show_replies', { count: replyCount })}
        </button>
      )}
      {replies.length > 0 && (
        <div id={`comment-replies-${id}`} hidden={!expanded}
          className="ml-2 mt-1 space-y-3 border-l border-gray-200 pl-2 sm:ml-6 sm:pl-3">
          {expanded && replies.map(reply => (
            <CommentItem
              key={reply.id}
              comment={reply}
              depth={depth + 1}
              thread={thread}
              targetId={targetId}
              onCommentAdded={onCommentAdded}
              onCommentUpdated={onCommentUpdated}
              onCommentDeleted={onCommentDeleted}
            />
          ))}
        </div>
      )}
    </article>
  );
}

function buildTree(comments, targetId) {
  const nodes = new Map(
    [...comments].sort((a, b) => a.id - b.id).map(comment => [comment.id, {
      ...comment, replies: [], replyCount: 0, containsTarget: comment.id === targetId,
    }])
  );
  const roots = [];
  for (const comment of nodes.values()) {
    const parent = nodes.get(comment.parentId);
    if (parent) parent.replies.push(comment);
    else roots.push(comment);
  }
  function summarizeReplies(comment) {
    for (const reply of comment.replies) {
      summarizeReplies(reply);
      comment.replyCount += 1 + reply.replyCount;
      comment.containsTarget ||= reply.containsTarget;
    }
  }
  roots.forEach(summarizeReplies);
  return roots.reverse();
}

function appendComments(current, incoming, removedIds) {
  const existing = new Set(current.map(comment => comment.id));
  return current.concat(incoming.filter(comment => !existing.has(comment.id) && !removedIds.has(comment.id)));
}

function CommentThread({
  entityType, entityId, commentsEnabled = true, commentsLocked = false, authLoading, user,
  title, composerPlaceholder, emptyMessage, suggestion,
}) {
  const t = useTranslations('commentThread');
  const linkedId = useSyncExternalStore(subscribeToCommentLink, getLinkedComment, () => null);
  const [page, setPage] = useState(null);
  const [error, setError] = useState(false);
  const [targetError, setTargetError] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = useRef(null);
  const removedIds = useRef(new Set());
  const enabled = commentsEnabled && page?.permissions?.enabled !== false;
  const locked = commentsLocked || page?.permissions?.locked === true;
  const hasLinkedComment = !!linkedId && !!page?.comments.some(comment => comment.id === linkedId);
  const needsLinkedBranch = enabled && !!page && !!linkedId && !hasLinkedComment && page.targetId !== linkedId;

  useEffect(() => {
    if (authLoading || !commentsEnabled) return;
    const controller = new AbortController();
    request.current = controller;
    const targetId = getLinkedComment();
    commentAPI.getComments(entityType, entityId, { targetId, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setPage({ ...data, targetId });
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [authLoading, commentsEnabled, entityType, entityId, attempt]);

  useEffect(() => {
    if (!needsLinkedBranch) return;
    const controller = new AbortController();
    commentAPI.getComments(entityType, entityId, { targetId: linkedId, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) {
        setTargetError(false);
        setPage(current => ({
          ...current,
          comments: appendComments(current.comments, data.comments, removedIds.current),
          targetId: linkedId,
        }));
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setTargetError(true);
        setPage(current => ({ ...current, targetId: linkedId }));
      }
    });
    return () => controller.abort();
  }, [entityType, entityId, linkedId, needsLinkedBranch]);

  useEffect(() => {
    if (!hasLinkedComment || !enabled) return;
    const target = document.getElementById(`comment-${linkedId}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }, [enabled, hasLinkedComment, linkedId]);

  const loadMore = async () => {
    const signal = request.current.signal;
    setLoadingMore(true);
    setPageError(false);
    try {
      const { data } = await commentAPI.getComments(entityType, entityId, { before: page.nextCursor, signal });
      if (!signal.aborted) {
        setPage(current => ({
          ...current,
          comments: appendComments(current.comments, data.comments, removedIds.current),
          nextCursor: data.nextCursor,
          permissions: data.permissions,
        }));
      }
    } catch {
      if (!signal.aborted) setPageError(true);
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  };

  const handleCommentAdded = (comment) => {
    if (!comment) return;
    setPage(current => ({
      ...current,
      comments: appendComments(current.comments, [comment], removedIds.current),
      totalCount: current.totalCount + Number(!current.comments.some(existing => existing.id === comment.id)),
    }));
  };

  const handleCommentUpdated = (comment) => {
    if (!comment) return;
    setPage(current => ({
      ...current,
      comments: current.comments.map(existing => existing.id === comment.id ? { ...existing, ...comment } : existing),
    }));
  };

  const handleCommentDeleted = (id, placeholder) => {
    if (!placeholder) removedIds.current.add(id);
    setPage(current => ({
      ...current,
      comments: placeholder
        ? current.comments.map(comment => comment.id === id ? placeholder : comment)
        : current.comments.filter(comment => comment.id !== id),
      totalCount: Math.max(0, current.totalCount - 1),
    }));
  };

  const retry = () => {
    setError(false);
    setAttempt(value => value + 1);
  };
  const canPost = !!user && enabled && !locked;
  const roots = enabled && page ? buildTree(page.comments, linkedId) : [];

  return (
    <section className="mt-8 border-t border-gray-200 pt-6">
      <h2 className="mb-4 text-lg font-semibold">
        {title || t('title')}{' '}
        {enabled && page?.totalCount > 0 && (
          <span className="text-base font-normal text-gray-500">({page.totalCount})</span>
        )}
      </h2>
      {!enabled ? (
        <p className="text-sm italic text-gray-500">{t('disabled')}</p>
      ) : error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-700">{t('load_error')}</p>
          <button type="button" className="text-sm text-blue-700 underline" onClick={retry}>{t('retry')}</button>
        </div>
      ) : !page ? (
        <p role="status" className="text-sm text-gray-500">{t('loading')}</p>
      ) : (
        <>
          {locked ? (
            <p className="mb-4 rounded border border-yellow-200 bg-yellow-50 p-2 text-sm text-yellow-700">
              {t('locked')}
            </p>
          ) : (
            <div className="mb-6">
              {canPost ? (
                <CommentForm suggestion={suggestion} entityType={entityType} entityId={entityId} placeholder={composerPlaceholder || t('placeholder')}
                  onSuccess={handleCommentAdded} />
              ) : (
                <p className="text-sm italic text-gray-500">
                  <LoginLink className="text-blue-700 hover:underline">{t('login')}</LoginLink>{' '}{t('login_suffix')}
                </p>
              )}
            </div>
          )}
          {linkedId && !hasLinkedComment && (
            <p role="status" className="mb-3 text-sm text-gray-600">
              {t(needsLinkedBranch ? 'loading' : targetError ? 'load_error' : 'link_unavailable')}
            </p>
          )}
          {roots.length ? (
            <div className="space-y-4">
              {roots.map(comment => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  depth={1}
                  thread={{ entityType, entityId, user, canPost }}
                  targetId={linkedId}
                  onCommentAdded={handleCommentAdded}
                  onCommentUpdated={handleCommentUpdated}
                  onCommentDeleted={handleCommentDeleted}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500">{emptyMessage || t(canPost ? 'empty_invite' : 'empty')}</p>
          )}
          {pageError && <p role="alert" className="mt-3 text-sm text-red-700">{t('load_error')}</p>}
          {page.nextCursor && (
            <button type="button" className="mt-4 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-blue-700 disabled:opacity-50"
              onClick={loadMore} disabled={loadingMore}>
              {t(loadingMore ? 'loading' : 'load_more')}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function CommentsThread(props) {
  const { user, loading } = useAuth();
  const key = [props.entityType, props.entityId, props.commentsEnabled, user?.id, user?.role, loading].join(':');
  return <CommentThread key={key} {...props} user={user} authLoading={loading} />;
}

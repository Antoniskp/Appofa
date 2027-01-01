'use client';

import PollAudience from './PollAudience';
import { useState, useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import Card from '@/components/ui/Card';
import { ImageTopCard } from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { TruncatedTextTooltip } from '@/components/ui/Tooltip';
import { ArrowRightIcon, ChartBarIcon, CheckCircleIcon, XCircleIcon, ClockIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/hooks/usePermissions';
import { idSlug } from '@/lib/utils/slugify';
import { pollAPI } from '@/lib/api';
import UserAvatar from '@/components/user/UserAvatar';
import OrgAvatar from '@/components/organization/OrgAvatar';
import AuthModal from '@/components/auth/AuthModal';
import { savePendingVote, takePendingVote, clearPendingVote } from '@/lib/pending-vote';
import { applyPollVoteCounts, getPollVoteGroups, hasGuestPollResults } from '@/lib/poll-results';
import { PollVoteGroupTotals } from './PollVoteBreakdown';

/**
 * Reusable poll card component
 * @param {Object} poll - Poll object with title, description, type, status, etc.
 * @param {string} variant - 'homepage' for question-first cards
 */
export default function PollCard({ poll, onVoted, variant }) {
  const isHomepage = variant === 'homepage';
  const tHome = useTranslations('home');
  const tPolls = useTranslations('polls');
  const tAuth = useTranslations('auth');
  const { user } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const pendingVoteHandled = useRef(false);
  const { isAdmin } = usePermissions();
  
  const defaultPollImage = '/images/branding/news default.png';
  const createdAt = new Date(poll.createdAt);
  const formattedDate = createdAt.toLocaleDateString('el-GR');
  const formattedTime = createdAt.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit' });
  const isOfficialOrgPoll = Boolean(poll.isOfficialPost && poll.organization);
  
  const isPollActive = poll.status === 'active' && (!poll.deadline || new Date(poll.deadline) > new Date());
  const r = useTranslations('redesign');
  const locale = useLocale();
  const totalVotes = poll.totalVotes || 0;
  const [bannerError, setBannerError] = useState(false);

  // ── Inline voting state ───────────────────────────────────────────────────
  const initialVotedId = poll.userVote?.optionId ?? null;
  const [inlineVotedId, setInlineVotedId]       = useState(initialVotedId);
  const [inlineVoteResult, setInlineVoteResult] = useState(null);
  const [isInlineSubmitting, setIsInlineSubmitting] = useState(false);
  const [inlineVoteError, setInlineVoteError] = useState(false);
  const [inlineJustVoted, setInlineJustVoted]   = useState(null); // optionId that triggered pop animation

  // ── Countdown timer state ─────────────────────────────────────────────────
  const deadlineDate = poll.deadline ? new Date(poll.deadline) : null;
  const [timeLeft, setTimeLeft] = useState(() => {
    if (!poll.deadline) return null;
    const diff = new Date(poll.deadline) - new Date();
    return diff > 0 ? diff : 0;
  });

  useEffect(() => {
    if (!poll.deadline) return;
    const deadline = new Date(poll.deadline);
    const diff = deadline - new Date();
    if (diff <= 0) return;
    setTimeLeft(diff);
    const interval = setInterval(() => {
      const remaining = deadline - new Date();
      if (remaining <= 0) {
        setTimeLeft(0);
        clearInterval(interval);
      } else {
        setTimeLeft(remaining);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [poll.deadline]);

  // Which poll types can be voted on inline (binary OR simple with ≤3 options)
  const options = poll.options || [];
  // Guests can tap an option on members-only polls; a quick sign-in then records it.
  const guestMustSignInToVote = !isHomepage && !user && poll.voteRestriction !== 'anyone' && poll.purpose !== 'voting_intention' && !poll.organizationId;
  const isInlineVotable =
    (!poll.localAudience || (user && poll.localEligible)) &&
    isPollActive &&
    (user || poll.voteRestriction === 'anyone' || guestMustSignInToVote) &&
    (!isHomepage || (!poll.organizationId && poll.purpose !== 'voting_intention' && poll.voteRestriction !== 'locals_only' && options.length >= 2)) &&
    (poll.type === 'binary' ||
      (poll.type === 'simple' && options.length >= 2 && options.length <= 3));

  const handleInlineVote = async (e, optionId) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (isInlineSubmitting) return;

    if (guestMustSignInToVote) {
      savePendingVote({ pollId: poll.id, optionId });
      setAuthOpen(true);
      return;
    }

    const prevVotedId = inlineVotedId;
    setInlineVoteError(false);
    setIsInlineSubmitting(true);
    // Optimistic: mark the selection immediately
    setInlineVotedId(optionId);

    // Trigger pop animation
    setInlineJustVoted(optionId);
    setTimeout(() => setInlineJustVoted(null), 280);

    try {
      const res = await pollAPI.vote(poll.id, optionId);
      if (res === null) {
        setInlineVotedId(prevVotedId);
        return;
      }
      if (!res.success) throw new Error(res.message || 'Vote failed');
      if (res.data?.voteCounts) {
        setInlineVoteResult({ baseline: poll, data: res.data });
      }
      onVoted?.();
    } catch (error) {
      // Rollback to the previous vote on error
      setInlineVotedId(prevVotedId);
      setInlineVoteError(error?.message || tHome('poll_vote_error'));
    } finally {
      setIsInlineSubmitting(false);
    }
  };
  
  // After signing in (pop-up or return from Google), cast the vote chosen as a guest.
  useEffect(() => {
    if (isHomepage || !user || pendingVoteHandled.current) return;
    const pending = takePendingVote(poll.id);
    if (!pending) return;
    pendingVoteHandled.current = true;
    handleInlineVote(null, pending.optionId);
    // handleInlineVote reads the latest state; run once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHomepage, user, poll.id]);

  // Whether the user has voted (from server data or from an inline vote this session)
  const hasVoted = inlineVotedId !== null;

  // Check if user can view results
  const canViewResults = () => {
    if (!poll) return false;
    
    // Creator and admin can always view
    if (user && (poll.creatorId === user.id || isAdmin)) return true;
    
    // Check visibility settings
    if (poll.resultsVisibility === 'always') return true;
    if (poll.resultsVisibility === 'after_deadline' && (poll.status === 'closed' || (poll.deadline && new Date() >= new Date(poll.deadline)))) return true;
    if (poll.resultsVisibility === 'after_vote' && hasVoted) return true;
    
    return false;
  };
  
  // Color palette for donut chart
  const chartColors = [
    '#3B82F6', // blue-600
    '#10B981', // green-600
    '#F97316', // orange-600
    '#8B5CF6', // purple-600
    '#EC4899', // pink-600
    '#F59E0B', // amber-600
    '#14B8A6', // teal-600
    '#EF4444', // red-600
  ];

  // Default colors for binary polls (green for Yes / red for No)
  const BINARY_DEFAULTS = ['#16a34a', '#dc2626'];
  
  // Type badge variant mapping
  const getTypeBadge = (type) => {
    switch (type) {
      case 'simple':
        return <Badge variant="primary">Απλή</Badge>;
      case 'complex':
        return <Badge variant="purple">Σύνθετη</Badge>;
      case 'binary':
        return <Badge variant="success">Δυαδική</Badge>;
      default:
        return <Badge variant="secondary">{type}</Badge>;
    }
  };
  
  // Status badge
  const getStatusBadge = (status, isActive) => {
    if (status === 'closed' || !isActive) {
      return <Badge variant="gray"><XCircleIcon className="h-3 w-3 inline mr-1" />Κλειστή</Badge>;
    }
    return <Badge variant="success"><CheckCircleIcon className="h-3 w-3 inline mr-1" />Ενεργή</Badge>;
  };

  // Render result bars component
  // Render donut chart using SVG
  const renderDonutChart = () => {
    const options = poll.options || [];
    if (options.length === 0) return null;

    const totalVotesForResults = options.reduce((sum, opt) => sum + (opt.voteCount || 0), 0);
    
    if (totalVotesForResults === 0) {
      return (
        <div className="h-32 bg-gradient-to-br from-gray-50 to-white px-4 flex items-center justify-between gap-4">
          <div className="flex items-center">
            <div className="relative">
              <svg width="128" height="128" viewBox="0 0 100 100" className="block">
                <circle cx="50" cy="50" r="40" fill="#e5e7eb" />
                <circle cx="50" cy="50" r="25" fill="white" />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-center text-xs">
                <div className="text-gray-400 font-semibold leading-tight px-1">Χωρίς ψήφους</div>
              </div>
            </div>
          </div>
          <div className="flex-1 min-w-0" />
        </div>
      );
    }

    // Calculate segments for donut chart
    const radius = 40;
    const innerRadius = 25;
    const cx = 50;
    const cy = 50;

    let currentAngle = -90; // Start from top
    const segments = options.map((option, index) => {
      const percentage = (option.voteCount || 0) / totalVotesForResults;
      const angle = percentage * 360;
      
      const startAngle = currentAngle;
      const endAngle = currentAngle + angle;

      currentAngle = endAngle;

      // Skip tiny segments that would be nearly invisible as SVG arcs
      if (angle < 0.5) {
        return null;
      }

      const color = (poll.useCustomColors && option.color)
        ? option.color
        : (poll.type === 'binary' && index < BINARY_DEFAULTS.length)
          ? BINARY_DEFAULTS[index]
          : chartColors[index % chartColors.length];

      // Treat near-360° arcs as full circles to avoid SVG degenerate-arc rendering issues
      if (angle >= 359.99) {
        return {
          isFullCircle: true,
          color,
          percentage: (percentage * 100).toFixed(0),
          label: option.text,
          votes: option.voteCount || 0,
        };
      }
      
      const startRad = (startAngle * Math.PI) / 180;
      const endRad = (endAngle * Math.PI) / 180;
      
      const x1 = cx + radius * Math.cos(startRad);
      const y1 = cy + radius * Math.sin(startRad);
      const x2 = cx + radius * Math.cos(endRad);
      const y2 = cy + radius * Math.sin(endRad);
      
      const ix1 = cx + innerRadius * Math.cos(startRad);
      const iy1 = cy + innerRadius * Math.sin(startRad);
      const ix2 = cx + innerRadius * Math.cos(endRad);
      const iy2 = cy + innerRadius * Math.sin(endRad);
      
      const largeArc = angle > 180 ? 1 : 0;
      
      const path = `
        M ${x1} ${y1}
        A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}
        L ${ix2} ${iy2}
        A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${ix1} ${iy1}
        Z
      `;
      
      return {
        isFullCircle: false,
        path,
        color,
        percentage: (percentage * 100).toFixed(0),
        label: option.text,
        votes: option.voteCount || 0,
      };
    }).filter(Boolean);

    const topOptions = [...segments]
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 4);

    return (
      <div className="h-32 bg-gradient-to-br from-gray-50 to-white px-4 flex items-center justify-between gap-4">
        <div className="flex items-center">
          <div className="relative">
            <svg width="128" height="128" viewBox="0 0 100 100" className="block">
              {segments.map((segment, index) =>
                segment.isFullCircle ? (
                  <g key={index}>
                    <circle cx={cx} cy={cy} r={radius} fill={segment.color} stroke="white" strokeWidth="1" />
                    <circle cx={cx} cy={cy} r={innerRadius} fill="white" />
                  </g>
                ) : (
                  <path
                    key={index}
                    d={segment.path}
                    fill={segment.color}
                    stroke="white"
                    strokeWidth="1"
                  />
                )
              )}
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-center text-xs">
              <div>
                <div className="font-semibold text-gray-700">{totalVotesForResults}</div>
                <div className="text-gray-500">
                  {totalVotesForResults === 1 ? 'ψήφος' : 'ψήφοι'}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold text-gray-600 mb-2">Κορυφαίες Επιλογές</div>
          <div className="space-y-1.5">
            {topOptions.map((option) => (
              <div key={option.label} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: option.color }} />
                <span className="text-xs text-gray-700 truncate flex-1">{option.label}</span>
                <span className="text-xs font-semibold text-gray-800">{option.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const pollHref = `/polls/${idSlug(poll.id, poll.title)}`;
  
  // Show results if user can view them
  const showResults = canViewResults();
  const splitGuestResults = hasGuestPollResults(poll);
  const currentOptions = inlineVoteResult?.baseline === poll
    ? applyPollVoteCounts(options, inlineVoteResult.data)
    : options;
  const voteGroups = splitGuestResults && showResults ? getPollVoteGroups(currentOptions) : null;
  const currentTotalVotes = currentOptions === options ? totalVotes : currentOptions.reduce((sum, option) => sum + option.voteCount, 0);

  // Format remaining milliseconds as a human-readable Greek string
  const formatTimeLeft = (ms) => {
    if (ms <= 0) return 'Η ψηφοφορία έληξε';
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (days > 0) return `${days}η ${hours}ω ${minutes}λ`; // η=days, ω=hours, λ=minutes
    return `${hours}ω ${minutes}λ ${seconds}δ`; // ω=hours, λ=minutes, δ=seconds
  };

  // Render the contextual info panel shown in the h-32 top area when the poll
  // has no custom banner and results are not yet visible.
  const renderInfoPanel = () => {
    const isAfterDeadline = poll.resultsVisibility === 'after_deadline';
    const hasDeadline = deadlineDate !== null;
    const mustLoginToVote = !user && poll.voteRestriction !== 'anyone';

    // Case 3: after_deadline — always show countdown (or "ended" if race condition)
    if (isAfterDeadline && hasDeadline) {
      return (
        <div className="h-32 bg-gradient-to-br from-gray-50 to-white flex flex-col items-center justify-center gap-1 px-4">
          <ClockIcon className="h-6 w-6 text-gray-400" />
          {timeLeft > 0 ? (
            <>
              <p className="text-xs text-gray-500 text-center">Αποτελέσματα μετά τη λήξη</p>
              <p className="text-sm font-semibold text-gray-600">{formatTimeLeft(timeLeft)}</p>
            </>
          ) : (
            <p className="text-xs text-gray-500 text-center">Η ψηφοφορία έληξε</p>
          )}
        </div>
      );
    }

    // Cases 1 & 2: after_vote + not voted (with or without deadline)
    return (
      <div className="h-32 bg-gradient-to-br from-gray-50 to-white flex flex-col items-center justify-center gap-1 px-4">
        {mustLoginToVote ? (
          <>
            <LockClosedIcon className="h-6 w-6 text-gray-400" />
            <p className="text-xs text-gray-500 text-center">Συνδεθείτε για να ψηφίσετε</p>
          </>
        ) : hasDeadline && timeLeft > 0 ? (
          <>
            <ClockIcon className="h-6 w-6 text-gray-400" />
            <p className="text-xs text-gray-500 text-center">Ψηφίστε για να δείτε τα αποτελέσματα</p>
            <p className="text-sm font-semibold text-gray-600">{formatTimeLeft(timeLeft)}</p>
          </>
        ) : (
          <>
            <ChartBarIcon className="h-6 w-6 text-gray-400" />
            <p className="text-xs text-gray-500 text-center">Ψηφίστε για να δείτε τα αποτελέσματα</p>
          </>
        )}
      </div>
    );
  };
  
  // Render badges
  const badgesContent = (
    <div className="flex flex-wrap gap-2 mb-2">
      {user && <Badge variant={hasVoted ? 'success' : 'primary'}>{tPolls(hasVoted ? 'hub_answered_badge' : 'hub_unanswered_badge')}</Badge>}
      {getTypeBadge(poll.type)}
      {getStatusBadge(poll.status, isPollActive)}
      {poll.category && (
        <Badge variant="primary">{poll.category}</Badge>
      )}
      {Array.isArray(poll.tags) && poll.tags.length > 0 && (
        <Badge variant="tag">{poll.tags.map((t) => `#${t}`).join(' ')}</Badge>
      )}
      <PollAudience poll={poll} />
      {poll.voteRestriction === 'locals_only' && !poll.localAudience && poll.location && (
        <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
          📍 {poll.location.name}
        </span>
      )}
      {poll.voteRestriction === 'locals_only' && !poll.localAudience && !poll.location && (
        <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
          📍 Μόνο τοπικοί
        </span>
      )}
      {poll.visibility === 'private' && (
        <span className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
          🔒 Μόνο συνδεδεμένοι
        </span>
      )}
      {poll.visibility === 'locals_only' && (
        <span className="inline-flex items-center gap-1 text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
          👥 Τοπική ορατότητα
        </span>
      )}
      {poll.voteRestriction === 'anyone' && (
        <span className="inline-flex items-center gap-1 text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
          🗳️ Ανοικτό σε όλους
        </span>
      )}
    </div>
  );

  // Inline voting section for binary / simple polls with ≤3 options.
  // Only used when results are NOT already shown (avoids nested <Link> issues).
  const renderInlineResults = () => {
    const counts = currentOptions;
    const total = counts.reduce((s, o) => s + (o.voteCount || 0), 0);
    return (
      <div className="mt-3 space-y-1.5">
        {counts.map((option, idx) => {
          const pct = total > 0 ? Math.round(((option.voteCount || 0) / total) * 100) : 0;
          const isVoted = option.id === inlineVotedId;
          const customColor = (poll.useCustomColors && option.color) ? option.color : null;
          const isBinaryDefault = !customColor && poll.type === 'binary' && idx < BINARY_DEFAULTS.length;
          const barColor = customColor || (isBinaryDefault ? BINARY_DEFAULTS[idx] : null);
          const labelClass = `font-medium truncate max-w-[70%] ${isVoted && !barColor ? 'text-blue-700' : 'text-gray-700'}`;
          const pctClass = `font-semibold ${isVoted && !barColor ? 'text-blue-700' : 'text-gray-500'}`;
          const barClass = `h-full rounded-full transition-all duration-500 ${barColor ? '' : isVoted ? 'bg-blue-500' : 'bg-gray-300'}`;
          return (
            <div key={option.id} className="relative">
              <div className="flex items-center justify-between text-xs mb-0.5">
                <span
                  className={labelClass}
                  style={barColor && isVoted ? { color: barColor } : undefined}
                >
                  {isVoted && (
                    <CheckCircleIcon
                      className={`h-3.5 w-3.5 inline mr-1${!barColor ? ' text-blue-600' : ''}`}
                      style={barColor ? { color: barColor } : undefined}
                    />
                  )}
                  {option.text}
                </span>
                <span
                  className={pctClass}
                  style={barColor && isVoted ? { color: barColor } : undefined}
                >{pct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                <div
                  className={barClass}
                  style={{ width: `${pct}%`, ...(barColor ? { backgroundColor: barColor } : {}) }}
                />
              </div>
            </div>
          );
        })}
        {!isHomepage && <p className="text-xs text-gray-400 mt-1">
          {total} {total === 1 ? 'ψήφος' : 'ψήφοι'}
        </p>}
      </div>
    );
  };

  const renderVoteOptions = () => {
    const isBinary = poll.type === 'binary';
    return (
      <div className={`mt-3 ${isBinary ? 'flex gap-2' : 'space-y-1.5'}`}>
        {options.map((option, idx) => {
          const customColor = (poll.useCustomColors && option.color) ? option.color : null;
          const colorClass = customColor
            ? ''
            : isBinary
              ? idx === 0
                ? 'border-green-400 text-green-700 hover:bg-green-50 focus:ring-green-300'
                : 'border-red-400 text-red-600 hover:bg-red-50 focus:ring-red-300'
              : 'border-blue-300 text-blue-700 hover:bg-blue-50 focus:ring-blue-300';
          return (
            <button
              key={option.id}
              type="button"
              disabled={isInlineSubmitting}
              onClick={(e) => handleInlineVote(e, option.id)}
              className={`${isBinary ? 'min-w-0 flex-1' : 'w-full text-left'} ${isHomepage ? 'min-h-11 break-words' : ''} px-3 py-1.5 rounded-lg border text-sm font-medium transition focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${colorClass}${inlineJustVoted === option.id ? ' animate-vote-pop' : ''}`}
              style={customColor ? { borderColor: customColor, color: customColor } : undefined}
            >
              {isInlineSubmitting ? '…' : option.text}
            </button>
          );
        })}
      </div>
    );
  };

  const authModal = guestMustSignInToVote && (
    <AuthModal
      isOpen={authOpen}
      onClose={() => { clearPendingVote(); setAuthOpen(false); }}
      onSuccess={() => setAuthOpen(false)}
      title={tAuth('modal_vote_title')}
      description={tAuth('modal_vote_body')}
    />
  );

  if (isHomepage) {
    const confirmedVote = hasVoted && !isInlineSubmitting;
    const canSeeSummary = confirmedVote && showResults && options.length > 0 && options.length <= 3;
    const openToGuests = poll.voteRestriction === 'anyone' && !poll.organizationId && poll.purpose !== 'voting_intention';
    const actionLabel = isPollActive && (!poll.localAudience || poll.localEligible)
      ? (confirmedVote ? tHome('poll_change_vote') : tHome('poll_vote'))
      : tHome('poll_open');
    return (
      <article className="flex min-w-0 flex-col rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
        <h3 className="break-words text-lg font-bold leading-snug text-charcoal">
          <Link href={pollHref} className="rounded-sm hover:text-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-copper">
            {poll.title}
          </Link>
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <ChartBarIcon aria-hidden="true" className="h-4 w-4 text-copper" />
            {tHome('poll_vote_count', { count: currentTotalVotes })}
          </span>
          <PollAudience poll={poll} />
          {poll.homepagePlacement === 'recent' && <span className="font-semibold text-copper">{tHome('poll_recent')}</span>}
          {!user && openToGuests && <span>{tHome('poll_guest_access')}</span>}
        </div>
        <div className="mt-auto pt-4">
          {isInlineVotable && !confirmedVote && <div role="group" aria-label={tHome('poll_vote')} aria-busy={isInlineSubmitting}>{renderVoteOptions()}</div>}
          <div aria-live="polite">
            {confirmedVote && <p className="flex items-center gap-1.5 text-sm font-medium text-green-800"><CheckCircleIcon aria-hidden="true" className="h-4 w-4" />{tPolls('hub_answered_badge')}</p>}
            {canSeeSummary && (splitGuestResults
              ? <PollVoteGroupTotals groups={voteGroups} className="mt-3 text-xs text-gray-700" />
              : renderInlineResults())}
          </div>
          {inlineVoteError && <p role="alert" className="mt-2 text-sm text-red-700">{inlineVoteError}</p>}
          {(!isInlineVotable || confirmedVote) && (
            <Link href={pollHref} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-charcoal px-4 text-sm font-semibold text-white hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-copper">
              {actionLabel}<ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
            </Link>
          )}
        </div>
      </article>
    );
  }

  // Render poll info
  // Non-inline cards already have one enclosing link. Their visual action must
  // not introduce a nested anchor (invalid HTML and a hydration failure).
  const PollAction = isInlineVotable && !showResults ? Link : 'span';
  const actionHref = isInlineVotable && !showResults ? pollHref : undefined;
  const pollInfoContent = (
    <div className="flex flex-col flex-1">
      <h3 className="headline hover:text-blue-600 mb-2">
        <TruncatedTextTooltip maxLines={2}>
          {poll.title}
        </TruncatedTextTooltip>
      </h3>
      
      <p className="body-copy mb-4 line-clamp-2 text-gray-600">
        {poll.description || 'Χωρίς περιγραφή'}
      </p>
      
      {poll.deadline && <p className="mb-3 text-sm font-semibold text-copper">{r('deadline', { date: new Date(poll.deadline).toLocaleDateString(locale) })}</p>}
      <div className="mt-auto">
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>
            <ChartBarIcon className="h-4 w-4 inline mr-1" />
            {currentTotalVotes} {currentTotalVotes === 1 ? 'ψήφος' : 'ψήφοι'}
          </span>
          <span>
            {isOfficialOrgPoll ? (
              <span className="flex items-center gap-1.5">
                <OrgAvatar org={poll.organization} size="h-6 w-6" />
                <span className="font-medium text-gray-700">{poll.organization.name}</span>
              </span>
            ) : poll.hideCreator ? (
              <span>Ανώνυμος</span>
            ) : poll.creator ? (
              <span className="flex items-center gap-1.5">
                <UserAvatar user={poll.creator} size="h-6 w-6" textSize="text-xs" showBadges={false} />
                <span>{poll.creator.username}</span>
              </span>
            ) : null}
          </span>
        </div>
        
        <div className="mt-1 text-xs text-gray-400">
          {formattedDate} {formattedTime}
        </div>
        
        {isInlineVotable && !showResults ? (
          (hasVoted && !splitGuestResults ? renderInlineResults() : renderVoteOptions())
        ) : (
          <div className="mt-4">
            {isPollActive ? (
              hasVoted ? (
                <PollAction
                  href={actionHref}
                  className="inline-flex items-center gap-1.5 bg-charcoal text-white px-4 py-2 rounded-lg hover:bg-black transition text-sm font-medium"
                >
                  <CheckCircleIcon className="h-4 w-4" />
                  Αλλαγή Ψήφου
                </PollAction>
              ) : (
                <PollAction
                  href={actionHref}
                  className="inline-block bg-charcoal text-white px-4 py-2 rounded-lg hover:bg-black transition text-sm font-medium"
                >
                  {poll.localAudience && !poll.localEligible ? 'Προϋποθέσεις συμμετοχής' : 'Ψηφοφορία Τώρα'}
                </PollAction>
              )
            ) : (
              <PollAction
                href={actionHref}
                className="inline-block bg-gray-600 text-white px-4 py-2 rounded-md hover:bg-gray-700 transition text-sm font-medium"
              >
                Προβολή Αποτελεσμάτων
              </PollAction>
            )}
          </div>
        )}
      </div>
    </div>
  );
  
  // Render with results bars instead of image
  if (showResults) {
    return (
      <Link href={pollHref} className="block h-full">
        <Card hoverable padding="none" className="overflow-hidden h-full flex flex-col">
          {splitGuestResults
            ? <PollVoteGroupTotals groups={voteGroups} className="border-b border-gray-200 bg-gray-50 px-6 py-3 text-sm text-gray-700" />
            : renderDonutChart()}
          <div className="p-6 flex flex-col flex-1">
            {badgesContent}
            {pollInfoContent}
          </div>
        </Card>
      </Link>
    );
  }
  
  // For inline-votable polls (not showing full results): render as a plain card
  // (not wrapped in a link) so the vote buttons work without triggering navigation.
  if (isInlineVotable && !showResults) {
    return (
      <Card hoverable padding="none" className="overflow-hidden h-full flex flex-col">
        <Link href={pollHref} className="block">
          {poll.bannerImageUrl ? (
            <Image
              src={bannerError ? defaultPollImage : poll.bannerImageUrl}
              alt={`${poll.title} banner`}
              width={1280}
              height={720}
              sizes="(max-width: 768px) 100vw, 40vw"
              className="w-full h-32 object-cover"
              onError={() => setBannerError(true)}
            />
          ) : (
            renderInfoPanel()
          )}
        </Link>
        <div className="p-6 flex flex-col flex-1">
          <Link href={pollHref} className="block">
            {badgesContent}
          </Link>
          {pollInfoContent}
        </div>
        {authModal}
      </Card>
    );
  }

  // Render with image (non-inline-votable)
  // Only use ImageTopCard when there is an actual banner image.
  // Without one, show renderInfoPanel() so polls don't inherit the news default image.
  if (!poll.bannerImageUrl) {
    return (
      <Link href={pollHref} className="block h-full">
        <Card hoverable padding="none" className="overflow-hidden h-full flex flex-col">
          {renderInfoPanel()}
          <div className="p-6 flex flex-col flex-1">
            {badgesContent}
            {pollInfoContent}
          </div>
        </Card>
      </Link>
    );
  }

  return (
    <ImageTopCard
      image={poll.bannerImageUrl}
      imageAlt={`${poll.title} banner`}
      imageFallback={defaultPollImage}
      imageClassName="h-32"
      href={pollHref}
      hoverable
      className="overflow-hidden"
    >
      {badgesContent}
      {pollInfoContent}
    </ImageTopCard>
  );
}

'use client';

import PollAudience from '@/components/polls/PollAudience';
import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import SuggestionLocation from '@/components/suggestions/SuggestionLocation';
import { useTranslations } from 'next-intl';
import { StageBadge } from '@/components/ProposalJourney';
import Badge from '@/components/ui/Badge';
import { TruncatedTextTooltip } from '@/components/ui/Tooltip';
import InlineSuggestionVote from '@/components/InlineSuggestionVote';
import UserAvatar from '@/components/user/UserAvatar';
import OrgAvatar from '@/components/organization/OrgAvatar';
import RecipientLabel from '@/components/suggestions/RecipientLabel';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';

const TYPE_LABELS = {
  legislative_initiative: 'Νομοθετική Πρωτοβουλία Πολιτών',
  idea: 'Ιδέα',
  problem: 'Πρόβλημα',
  problem_request: 'Ερώτημα',
  location_suggestion: 'Τοποθεσία',
};


export default function SuggestionCard({ suggestion }) {
  const tCommon = useTranslations('common');
  const [failedPhotos, setFailedPhotos] = useState([]);
  const [voteUpdate, setVoteUpdate] = useState(null);
  const photo = suggestion.photos?.find(item => item?.url && !failedPhotos.includes(item.url));

  const organizationIdentity = suggestion.organization
    && (suggestion.organization.name || suggestion.organization.logo)
    ? suggestion.organization
    : null;
  const showLocationBadge = suggestion.location && suggestion.voteRestriction !== 'locals_only';

  return (
    <div className="bg-white border border-brand-border rounded-2xl p-6 hover:shadow-md transition-shadow duration-200 flex flex-col h-full">
      {!photo && <SuggestionLocation suggestion={suggestion} preview />}
      {photo && (
        <ExpandablePhoto src={photo.url} name={photo.caption || suggestion.title} className="mb-3 w-full rounded-lg">
          <Image src={photo.url} alt="" width={640} height={320} sizes="(max-width: 768px) 100vw, 50vw"
            unoptimized={photo.url.startsWith('/uploads/')} className="h-40 w-full rounded-lg object-cover"
            onError={() => setFailedPhotos(urls => [...urls, photo.url])} />
        </ExpandablePhoto>
      )}
      <Link href={`/suggestions/${suggestion.id}`} className="block flex-1">
        <div className="flex flex-wrap gap-2 mb-3">
          <Badge variant="default">
            {TYPE_LABELS[suggestion.type] || suggestion.type}
          </Badge>
          {suggestion.type !== 'legislative_initiative' && suggestion.type !== 'problem' && <StageBadge proposal={{ ...suggestion, ...voteUpdate }} />}
          {suggestion.category && (
            <Badge variant="default">{suggestion.category}</Badge>
          )}
          <PollAudience poll={suggestion} />
          {!suggestion.localAudience && suggestion.voteRestriction === 'locals_only' && suggestion.location && (
            <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
              📍 {suggestion.location.name}
            </span>
          )}
          {showLocationBadge && (
            <span className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-medium">
              📍 {suggestion.location.name}
            </span>
          )}
          {Array.isArray(suggestion.tags) && suggestion.tags.map((t) => (
            <Badge key={t} variant="default">{t}</Badge>
          ))}
        </div>
        <h3 className="text-xl font-semibold text-charcoal mb-4">
          <TruncatedTextTooltip maxLines={2}>
            {suggestion.title}
          </TruncatedTextTooltip>
        </h3>
      </Link>
      {suggestion.recipient && (
        <Link href={`/suggestions?recipientKey=${encodeURIComponent(suggestion.recipientKey)}`} className="mb-3 text-sm font-medium text-blue-700 hover:underline">
          <RecipientLabel recipient={suggestion.recipient} />
        </Link>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between text-sm text-gray-500 pt-2 border-t border-gray-100 gap-3">
        <div className="flex items-center gap-2">
          {organizationIdentity ? (
            <>
              <OrgAvatar org={organizationIdentity} size="h-6 w-6" />
              <span className="font-medium text-gray-700">{organizationIdentity.name}</span>
            </>
          ) : (
            <>
              {suggestion.author && (
                <>
                  <UserAvatar user={suggestion.author} size="h-6 w-6" textSize="text-xs" showBadges={false} />
                  <span>{suggestion.author.username}</span>
                </>
              )}
              {!suggestion.author && (
                <span>{suggestion.hideCreator ? tCommon('anonymous') : tCommon('unknown')}</span>
              )}
            </>
          )}
          {suggestion.createdAt && (
            <span className="text-xs text-gray-400">
              {new Date(suggestion.createdAt).toLocaleDateString('el-GR')}
            </span>
          )}
        </div>
        {suggestion.type === 'legislative_initiative' ? (
          <Link className="text-sm font-semibold text-blue-700" href={`/suggestions/${suggestion.id}`}>
            Υποστήριξη στην Απόφαση{suggestion.supportCount != null && ` · ${suggestion.supportCount.toLocaleString('el-GR')}`}
          </Link>
        ) : suggestion.localAudience && suggestion.localEligible === false ? (
          <Link className="text-sm font-semibold text-blue-700" href={`/suggestions/${suggestion.id}`}>Προϋποθέσεις συμμετοχής</Link>
        ) : <InlineSuggestionVote
          onVoted={setVoteUpdate}
          suggestionId={suggestion.id}
          type={suggestion.type}
          initialUpvotes={suggestion.upvotes ?? 0}
          initialDownvotes={suggestion.downvotes ?? 0}
          initialMyVote={suggestion.myVote ?? null}
        />}
      </div>
    </div>
  );
}

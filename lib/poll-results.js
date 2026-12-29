export function hasGuestPollResults(poll) {
  return poll.visibility === 'public' && poll.voteRestriction === 'anyone'
    && !poll.organizationId && poll.purpose !== 'voting_intention';
}

export function applyPollVoteCounts(options, { voteCounts, authenticatedVoteCounts, localVoteCounts }) {
  return options.map(option => ({
    ...option,
    voteCount: voteCounts[option.id] ?? 0,
    authenticatedVotes: authenticatedVoteCounts ? authenticatedVoteCounts[option.id] ?? 0 : undefined,
    localVotes: localVoteCounts ? localVoteCounts[option.id] ?? 0 : undefined,
  }));
}

export function getPollVoteGroups(options) {
  if (options.some(option => !Number.isInteger(option.authenticatedVotes))) return null;

  const counts = {
    account: option => option.authenticatedVotes,
    guest: option => option.voteCount - option.authenticatedVotes,
  };
  if (options.length && options.every(option => Number.isInteger(option.localVotes))) {
    counts.local = option => option.localVotes;
  }
  return Object.entries(counts).map(([key, count]) => {
    const groupOptions = options.map(option => ({
      ...option,
      voteCount: count(option),
      publicVoters: key === 'account' ? option.publicVoters : [],
    }));
    return {
      key,
      options: groupOptions,
      totalVotes: groupOptions.reduce((sum, option) => sum + option.voteCount, 0),
    };
  });
}

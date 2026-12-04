export function hasGuestPollResults(poll) {
  return poll.visibility === 'public' && poll.voteRestriction === 'anyone'
    && !poll.organizationId && poll.purpose !== 'voting_intention';
}

export function applyPollVoteCounts(options, { voteCounts, authenticatedVoteCounts }) {
  return options.map(option => ({
    ...option,
    voteCount: voteCounts[option.id] ?? 0,
    authenticatedVotes: authenticatedVoteCounts ? authenticatedVoteCounts[option.id] ?? 0 : undefined,
  }));
}

export function getPollVoteGroups(options) {
  if (options.some(option => !Number.isInteger(option.authenticatedVotes))) return null;

  return ['account', 'guest'].map(key => {
    const groupOptions = options.map(option => ({
      ...option,
      voteCount: key === 'account' ? option.authenticatedVotes : option.voteCount - option.authenticatedVotes,
      publicVoters: key === 'account' ? option.publicVoters : [],
    }));
    return {
      key,
      options: groupOptions,
      totalVotes: groupOptions.reduce((sum, option) => sum + option.voteCount, 0),
    };
  });
}

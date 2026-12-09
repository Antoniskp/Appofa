export const PUBLIC_POSITION_SEED = 48271;
export const positionSorts = ['shuffle', 'top', 'support', 'approval', 'divisive', 'newest'];
export const positionVoteViews = ['unanswered', 'agree', 'disagree', 'unsure', 'all'];
export const publicPositionDefaults = {
  categoryId: '', organization: '', search: '', sort: 'shuffle', voteView: 'unanswered', page: 1,
};

function positiveNumber(value, max) {
  return /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= max ? Number(value) : undefined;
}

export function readPositionQuery(query, defaultSeed = PUBLIC_POSITION_SEED) {
  const get = typeof query.get === 'function' ? key => query.get(key) :
    key => Array.isArray(query[key]) ? query[key][0] : query[key];
  const sort = get('sort');
  const voteView = get('voteView');
  return {
    categoryId: String(positiveNumber(get('categoryId'), 2147483647) || ''),
    organization: (get('organization') || '').trim().slice(0, 255),
    sort: positionSorts.includes(sort) ? sort : publicPositionDefaults.sort,
    seed: positiveNumber(get('seed'), 2147483646) || defaultSeed,
    search: (get('search') || '').slice(0, 200),
    voteView: positionVoteViews.includes(voteView) ? voteView : publicPositionDefaults.voteView,
    page: positiveNumber(get('page'), 100000) || 1,
  };
}

export function positionPageHref(page, query) {
  const params = new URLSearchParams(query);
  if (page > 1) params.set('page', page);
  else params.delete('page');
  return params.size ? `/positions?${params}` : '/positions';
}

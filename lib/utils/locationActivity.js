import { getArticleTypeLabel } from './articleTypes';

export function locationArticleLabel(type) {
  const label = getArticleTypeLabel(type);
  return label === type || type === 'articles' ? 'Άρθρο' : label;
}

export function activityScopeLabel(location) {
  if (location?.type === 'country' && (location.code === 'GR' || location.slug === 'greece')) return 'Πανελλαδικά';
  return location?.name_local || location?.name;
}

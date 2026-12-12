import { getArticleTypeLabel } from './articleTypes';

export function locationArticleLabel(type) {
  const label = getArticleTypeLabel(type);
  return label === type || type === 'articles' ? 'Άρθρο' : label;
}

export function activityScopeLabel(location) {
  if (location?.type === 'country' && (location.code === 'GR' || location.slug === 'greece')) return 'Πανελλαδικά';
  return location?.name_local || location?.name;
}

export function currentLocationAnnouncements(items, now = Date.now()) {
  return items.filter(item => (!item.startsAt || Date.parse(item.startsAt) <= now)
    && (!item.endsAt || Date.parse(item.endsAt) >= now))
    .sort((a, b) => (b.priority || 0) - (a.priority || 0)
      || (Date.parse(b.startsAt) || 0) - (Date.parse(a.startsAt) || 0));
}

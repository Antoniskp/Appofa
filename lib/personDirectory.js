import groups from '@/src/data/personRoles.json';

export const categories = Object.entries(groups);

export function period(role) {
  if (role.status === 'unknown') return 'Χωρίς χρονολόγηση';
  const date = value => value?.split('-').reverse().join('/');
  if (role.kind && role.kind !== 'role') return date(role.start);
  if (!role.start) return role.end ? 'Έως ' + date(role.end) : 'Σε ισχύ';
  return date(role.start) + ' – ' + (date(role.end) || 'σήμερα');
}

export function roleTitle(role) {
  return [role.title || role.label, role.organization, role.area].filter(Boolean).join(' · ');
}

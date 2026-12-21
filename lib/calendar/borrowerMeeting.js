import borrowers from '@/lib/borrowers.json';

export function borrowerMeeting(t, goal) {
  if (!borrowers.priorities.includes(goal)) return null;
  const title = t('meetings.' + goal);
  const items = [t('startMeeting'), t('meetings.' + goal + 'Task'), t('endMeeting')];
  const description = [...items, '', t('meetingPrivacy')].join('\n');
  return { title, items, description };
}

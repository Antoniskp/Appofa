export const localAudiences = [
  { value: 'resident', label: 'Κάτοικοι' },
  { value: 'voter', label: 'Ψηφοφόροι' },
  { value: 'both', label: 'Κάτοικοι ή ψηφοφόροι' },
];

export default function PollAudience({ poll }) {
  if (!poll.localAudience) return null;
  const label = localAudiences.find(item => item.value === poll.localAudience)?.label;
  return <span className="inline-flex flex-wrap items-center rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium leading-5 text-amber-950">
    {[label, poll.location?.name_local || poll.location?.name,
      poll.requireModeratorVerification ? 'Με επιβεβαίωση συντονιστή' : 'Αρκεί η δήλωση'].filter(Boolean).join(' · ')}
  </span>;
}

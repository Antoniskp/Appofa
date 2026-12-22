// Existing invitations retain their public URLs. New ones live under /invitations.
export const invitationCategories = {
  community: ['citizens', 'students', 'greeks-abroad'],
  science: ['healthcare', 'researchers'],
  governance: ['public-servants', 'local-government', 'legal-professionals', 'political-leaders'],
  economy: ['economists', 'statisticians'],
  education: ['educators', 'reporters', 'creators'],
  technology: ['engineers', 'technologists'],
};

const existing = ['reporters', 'technologists', 'economists', 'legal-professionals', 'creators', 'political-leaders'];
export const invitationRoles = Object.values(invitationCategories).flat().filter(role => !existing.includes(role));

export function invitationPath(role) {
  return invitationRoles.includes(role) ? `/invitations/${role}` : `/${role}`;
}

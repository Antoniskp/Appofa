import { getElectoralDistrictId } from '@/lib/electoral-districts';
import parliamentaryAssignments from '@/src/data/currentParliamentaryAssignments';

const assignmentByProfileSlug = new Map(
  parliamentaryAssignments.flatMap(assignment => {
    const slugs = [assignment.profileSlug, assignment.previousProfileSlug].filter(Boolean);
    return slugs.map(slug => [slug, assignment]);
  })
);

export function deduplicateParliamentarianProfiles(profiles) {
  const availableSlugs = new Set(profiles.map(profile => profile.slug));
  const profilesById = new Map();
  for (const profile of profiles) {
    const currentSlug = assignmentByProfileSlug.get(profile.slug)?.profileSlug;
    if (currentSlug && currentSlug !== profile.slug && availableSlugs.has(currentSlug)) continue;
    profilesById.set(profile.id, profile);
  }
  return [...profilesById.values()];
}

// Prefer the curated parliamentary assignment when a profile's constituency is stale.
export function getProfileDistrictId(profile) {
  const rosterSlug = assignmentByProfileSlug.get(profile.slug)?.electoralDistrictSlug;
  return getElectoralDistrictId(rosterSlug) || getElectoralDistrictId(profile.constituency?.slug);
}

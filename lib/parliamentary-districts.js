import { getElectoralDistrictId } from '@/lib/electoral-districts';
import parliamentaryAssignments from '@/src/data/currentParliamentaryAssignments';

const assignmentByProfileSlug = new Map(
  parliamentaryAssignments.map(assignment => [assignment.profileSlug, assignment])
);

// Prefer the curated parliamentary assignment when a profile's constituency is stale.
export function getProfileDistrictId(profile) {
  const rosterSlug = assignmentByProfileSlug.get(profile.slug)?.electoralDistrictSlug;
  return getElectoralDistrictId(rosterSlug) || getElectoralDistrictId(profile.constituency?.slug);
}

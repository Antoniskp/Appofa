export { electoralDistrictOptions as foundingCandidateDistricts } from '@/lib/electoral-districts';

export function foundingCandidateRegistrationPath(district) {
  return district
    ? `/candidates/register?initiative=founding&district=${encodeURIComponent(district)}`
    : '/candidates/register?initiative=founding';
}

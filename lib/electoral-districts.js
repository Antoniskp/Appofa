import districtSlugs from '@/config/map-data/electoral-district-location-slugs.json';
import metadata from '@/config/map-data/electoral-districts.metadata.json';
import { electoralDistrictAPI } from '@/lib/api/locations';

const districtIdBySlug = new Map(Object.entries(districtSlugs));
const slugByDistrictId = new Map(Object.entries(districtSlugs).map(([slug, id]) => [id, slug]));
const districtIdByName = new Map(metadata.electoralDistricts.map(({ id, name }) => [name, id]));
// Some district records still use the nominative rather than the ballot name.
const legacyNames = new Map([
  ['Αιτωλοακαρνανία', 'district-aitoloakarnania'],
  ['Αργολίδα', 'district-argolida'],
  ['Αρκαδία', 'district-arcadia'],
]);

export const electoralDistrictOptions = metadata.electoralDistricts
  .filter(({ id }) => id !== 'district-state' && slugByDistrictId.has(id))
  .map(({ id, name }) => ({ id, name, slug: slugByDistrictId.get(id) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'el'));

export function getElectoralDistrictId(slug) {
  return districtIdBySlug.get(slug) || null;
}

function getDistrictRecordId({ slug, code, name_local: name }) {
  return getElectoralDistrictId(slug)
    || (slugByDistrictId.has(code) ? code : null)
    || districtIdByName.get(name?.trim())
    || legacyNames.get(name?.trim())
    || null;
}

export async function loadMappedElectoralDistrictIds(locationId) {
  const response = await electoralDistrictAPI.getMunicipalityDistricts(locationId);
  if (!response?.success) throw new Error('Districts unavailable');

  return [...new Set((response.districts || []).map(getDistrictRecordId).filter(Boolean))];
}

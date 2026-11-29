import districtSlugs from '@/config/map-data/electoral-district-location-slugs.json';
import metadata from '@/config/map-data/electoral-districts.metadata.json';
import { electoralDistrictAPI } from '@/lib/api/locations';

const districtIdBySlug = new Map(Object.entries(districtSlugs));
const slugByDistrictId = new Map(Object.entries(districtSlugs).map(([slug, id]) => [id, slug]));

export const electoralDistrictOptions = metadata.electoralDistricts
  .filter(({ id }) => id !== 'district-state' && slugByDistrictId.has(id))
  .map(({ id, name }) => ({ id, name, slug: slugByDistrictId.get(id) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'el'));

export function getElectoralDistrictId(slug) {
  return districtIdBySlug.get(slug) || null;
}

export async function loadMappedElectoralDistrictIds(locationId) {
  const response = await electoralDistrictAPI.getMunicipalityDistricts(locationId);
  if (!response?.success) throw new Error('Districts unavailable');

  return [...new Set((response.districts || []).map(({ slug }) => getElectoralDistrictId(slug)).filter(Boolean))];
}

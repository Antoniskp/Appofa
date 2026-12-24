import fs from 'node:fs';
import path from 'node:path';
import ParliamentarianDirectory from '@/components/political/ParliamentarianDirectory';
import { pageMetadata } from '@/lib/seo';

const districtsGeoJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'config', 'map-data', 'electoral-districts.geojson'), 'utf8'));

export const metadata = pageMetadata(
  'Βουλευτές της Ελλάδας ανά κόμμα και εκλογική περιφέρεια',
  'Αναζητήστε τους βουλευτές ανά κόμμα και εκλογική περιφέρεια.',
  '/parliamentarians',
);

export default function ParliamentariansPage() {
  return <ParliamentarianDirectory districtsGeoJson={districtsGeoJson} />;
}

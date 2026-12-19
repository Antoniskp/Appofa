import CamerasPageClient from '@/components/cameras/CamerasPageClient';
import { fetchPublicMetadata, publicPageMetadata } from '@/lib/route-metadata';

export const generateMetadata = publicPageMetadata('cameras.title', 'cameras.subtitle', '/cameras');

export default async function CamerasPage() {
  const result = await fetchPublicMetadata('/api/locations/cameras', { cache: 'no-store' });
  const initialCameras = result?.success && Array.isArray(result.cameras) ? result.cameras : null;
  return <CamerasPageClient initialCameras={initialCameras} />;
}

import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { pageMetadata, SITE_URL } from '@/lib/seo';
import PositionDetailClient from './PositionDetailClient';

const API_URL = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const getPublicPosition = cache(async (id) => {
  try {
    const response = await fetch(new URL(`/api/positions/${id}`, API_URL), {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) return null;
    if (response.ok) return (await response.json()).data;
  } catch {
    // Let the browser retry a temporary API failure.
  }
  return undefined;
});

async function getPosition(params) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) notFound();

  const position = await getPublicPosition(id);
  // Signed-in organization members may have access through the authenticated API.
  if (position === null && !(await cookies()).has('auth_token')) notFound();
  return { id, position };
}

export async function generateMetadata({ params }) {
  const { id, position } = await getPosition(params);
  if (position) {
    return pageMetadata(position.title, (position.body || '').trim().replace(/\s+/g, ' ').slice(0, 160), `/positions/${id}`);
  }
  const t = await getTranslations('metadata');
  return {
    title: t('positionDetails'),
    ...(position === undefined && { alternates: { canonical: `${SITE_URL}/positions/${id}` } }),
    ...(position === null && { robots: { index: false, follow: true } }),
  };
}

export default async function PositionPage({ params }) {
  const { id, position } = await getPosition(params);
  return <PositionDetailClient key={id} id={id} initialRow={position} />;
}

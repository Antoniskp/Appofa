import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { editorialPath, matchesEditorialPath } from '@/lib/utils/editorialPath';
import { SITE_URL } from '@/lib/seo';

const API_URL = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const fetchEditorial = cache(async (id) => {
  try {
    const response = await fetch(`${API_URL}/api/articles/${id}`, {
      // A stale title redirects the client back to the slug it just replaced.
      // React cache still shares this read between metadata and the page.
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { status: response.status };
    return { article: (await response.json())?.data?.article };
  } catch {
    return {};
  }
});

export async function getEditorialArticle(params) {
  const { id } = await params;
  const numericId = parseInt(id, 10);
  if (!Number.isInteger(numericId) || numericId < 1 || numericId > 2147483647) notFound();

  const { article, status } = await fetchEditorial(numericId);
  // Signed-in authors and moderators can still load restricted previews in the client.
  if (status === 404 || (status === 403 && !(await cookies()).has('auth_token'))) notFound();
  return { id, article, restricted: status === 403 };
}

// A temporary API outage must not make a detail page inherit the section URL.
// Only retain well-formed slug URLs. Numeric aliases need the real title first.
export function editorialFallbackMetadata(section, id, restricted, title) {
  const metadata = { title, alternates: null, openGraph: null, twitter: null };
  if (restricted) return { ...metadata, robots: { index: false, follow: true } };
  let slug;
  try {
    slug = decodeURIComponent(id);
  } catch {
    return metadata;
  }
  if (/^[1-9]\d*(?:-[\p{L}\p{N}]+)+$/u.test(slug)) {
    metadata.alternates = { canonical: `${SITE_URL}/${section}/${encodeURIComponent(slug)}` };
  }
  return metadata;
}

export async function getCanonicalEditorialArticle(section, params, searchParams) {
  const { id, article } = await getEditorialArticle(params);
  if (!article) return null;

  const canonical = editorialPath(article);
  if (!matchesEditorialPath(`/${section}/${id}`, canonical)) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams || {})) {
      if (value === undefined) continue;
      for (const entry of Array.isArray(value) ? value : [value]) query.append(key, entry);
    }
    const destination = query.size ? `${canonical}?${query}` : canonical;
    // A previous video title can become current again after another edit.
    if (article.type === 'video') redirect(destination);
    else permanentRedirect(destination);
  }
  return article;
}

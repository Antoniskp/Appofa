import MunicipalProjects from '@/components/locations/MunicipalProjects';
import { fetchPublicMetadata } from '@/lib/route-metadata';
import { SITE_URL } from '@/lib/seo';

export async function generateMetadata({ params }) {
  const { slug, projectId } = await params;
  const path = '/locations/' + encodeURIComponent(slug) + '/projects/' + encodeURIComponent(projectId);
  const data = await fetchPublicMetadata('/api' + path, { cache: 'no-store' });
  if (!data?.project) return { robots: { index: false }, alternates: null };
  const { title, description, note } = data.project.current;
  const url = SITE_URL + path;
  return {
    title, description: description || note, alternates: { canonical: url },
    openGraph: { title, url, description: description || note }, twitter: { title, description: description || note },
  };
}

export default async function ProjectPage({ params }) {
  const { slug, projectId } = await params;
  return <div className="mx-auto max-w-4xl px-4 py-8">
    <MunicipalProjects locationId={slug} projectId={projectId} />
  </div>;
}

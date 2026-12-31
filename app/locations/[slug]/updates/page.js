import UpdatesArchive from './UpdatesArchive';

export const metadata = { alternates: { canonical: null } };

export default async function UpdatesPage({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const filter = ['news', 'articles'].includes(query.filter) ? query.filter : 'all';
  const page = Math.max(1, Math.min(10000000, parseInt(query.page, 10) || 1));
  return <UpdatesArchive key={JSON.stringify([slug, filter, page])} slug={slug} filter={filter} page={page} />;
}

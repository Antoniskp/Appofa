import Competition from '@/components/competitions/Competition';

export default async function CompetitionsPage({ searchParams }) {
  const category = (await searchParams)?.category;
  const initialCategory = ['month', 'year'].includes(category) ? category : 'day';
  return <Competition key={initialCategory} initialCategory={initialCategory} />;
}

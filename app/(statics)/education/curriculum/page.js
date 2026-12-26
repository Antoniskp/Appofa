import Link from 'next/link';
import StaticPageLayout from '@/components/StaticPageLayout';
import { grades } from '@/src/data/curriculum';
import Curriculum from './Curriculum';

export const metadata = {
  title: 'Το σχολείο που θέλουμε | Εκπαίδευση',
  description: 'Ωρολόγιο πρόγραμμα ανά τάξη, ψηφοφορία για τα μαθήματα και προτάσεις πολιτών.',
  alternates: { canonical: '/education/curriculum' },
};

export default async function CurriculumPage({ searchParams }) {
  const { grade, view } = await searchParams;
  const id = grades.find(item => item.id === grade)?.id || 'd1';
  return (
    <StaticPageLayout title="Το σχολείο που θέλουμε" maxWidth="max-w-5xl" showHelpfulLinks={false}
      breadcrumb={<Link href="/education">← Εκπαίδευση</Link>}>
      <Curriculum key={id} id={id} voting={view === 'vote'} />
    </StaticPageLayout>
  );
}

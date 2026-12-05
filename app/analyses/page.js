import { publicPageMetadata } from '@/lib/route-metadata';
import ArticlesPage from '../articles/page';

export const generateMetadata = publicPageMetadata('articles.analyses_title', 'articles.analyses_description', '/analyses');

export default function AnalysesPage() {
  return <ArticlesPage defaultType="analysis" />;
}

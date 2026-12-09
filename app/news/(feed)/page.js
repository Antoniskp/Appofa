import NewsListing from './NewsListing';
import { getNewsFeed, newsFeedMetadata, newsFeedQuery } from './news-feed';

export async function generateMetadata({ searchParams }) {
  return newsFeedMetadata(await searchParams);
}

export default async function NewsPage({ searchParams }) {
  const query = newsFeedQuery(await searchParams);
  const { data, locationPath } = await getNewsFeed(query);
  return <NewsListing query={query} data={data} locationPath={locationPath} />;
}

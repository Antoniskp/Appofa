import { getLocale, getTranslations } from 'next-intl/server';
import PolicyQuiz from '@/components/home/PolicyQuiz';
import { pageMetadata, SITE_URL } from '@/lib/seo';
import Compass from './Compass';

export async function generateMetadata() {
  const t = await getTranslations('policyQuiz');
  const metadata = pageMetadata(t('headline'), t('intro'), '/quiz');
  const url = `${SITE_URL}/quiz/card/${await getLocale()}`;
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images: [{ url, width: 1200, height: 630, alt: t('headline') }] },
    twitter: { ...metadata.twitter, images: [url] },
  };
}

export default async function QuizPage() {
  const t = await getTranslations('policyQuiz');
  return (
    <div className="bg-ivory pb-12">
      <header className="bg-[#103e40] px-4 pb-14 pt-7 text-white sm:pt-10">
        <div className="mx-auto grid max-w-3xl grid-cols-[1fr_auto] items-center gap-x-3 gap-y-3 sm:gap-x-5">
          <div>
            <p className="text-sm font-bold tracking-wide text-[#ffd09b]">{t('label')}</p>
            <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight sm:text-4xl">{t('headline')}</h1>
          </div>
          <div className="hidden min-[380px]:block min-[380px]:w-16 sm:row-span-2 sm:w-[148px] [&_svg]:h-auto [&_svg]:w-full"><Compass size={148} /></div>
          <p className="col-span-2 max-w-xl text-pretty leading-6 text-teal-50 sm:col-span-1">{t('intro')}</p>
        </div>
      </header>
      <div className="mx-auto -mt-7 max-w-[50rem] px-4">
        <PolicyQuiz standalone />
      </div>
    </div>
  );
}

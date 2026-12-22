import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { SUPPORTED_LOCALES } from '@/lib/constants/i18n';
import Compass from '../../Compass';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map(locale => ({ locale }));
}

// One public invitation per language. The card never reads a visitor's quiz.
export async function GET(_request, { params }) {
  const { locale } = await params;
  const { policyQuiz } = (await import(`@/messages/${locale}.json`)).default;
  const font = await readFile(join(process.cwd(), 'public/fonts/NotoSans-SemiBold.ttf'));
  return new ImageResponse(
    <div style={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%', background: '#252627', color: 'white', padding: 72, fontFamily: 'Noto' }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: 680 }}>
        <div style={{ color: '#EAE4DA', fontSize: 32 }}>{policyQuiz.label}</div>
        <div style={{ fontSize: 74, lineHeight: 1.15, marginTop: 32 }}>{policyQuiz.headline}</div>
        <div style={{ fontSize: 34, color: '#C3B5A8', marginTop: 48 }}>appofasi.gr/quiz</div>
      </div>
      <Compass size={376} />
    </div>,
    { width: 1200, height: 630, fonts: [{ name: 'Noto', data: font }] }
  );
}

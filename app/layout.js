import { SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/seo';
import { AuthProvider } from '@/lib/auth-context';
import { ToastProvider } from '@/components/ToastProvider';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import GeoTracker from '@/components/GeoTracker';
import AppShell from '@/components/layout/AppShell';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import './globals.css';
import localFont from 'next/font/local';

const notoSans = localFont({
  src: [
    { path: '../public/fonts/NotoSans-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/NotoSans-SemiBold.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-noto-sans',
  display: 'swap',
});

const APP_ICON = '/images/branding/appofa-app-icon.png';

const siteMetadata = {
  metadataBase: new URL(SITE_URL),
  description: 'Προτάσεις πολιτών, δημόσιες διαβουλεύσεις και παρακολούθηση της υλοποίησης στην κοινότητά σας',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/favicon.ico', sizes: '48x48', type: 'image/x-icon' }],
    apple: [{ url: APP_ICON, sizes: '512x512', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Απόφαση',
    startupImage: APP_ICON,
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  openGraph: {
    type: 'website',
    siteName: 'Απόφαση',
    title: 'Απόφαση',
    description: 'Προτάσεις πολιτών, δημόσιες διαβουλεύσεις και παρακολούθηση της υλοποίησης στην κοινότητά σας',
    images: [{ url: DEFAULT_OG_IMAGE, width: 1536, height: 1024, alt: 'Απόφαση' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Απόφαση',
    description: 'Προτάσεις πολιτών, δημόσιες διαβουλεύσεις και παρακολούθηση της υλοποίησης στην κοινότητά σας',
    images: [DEFAULT_OG_IMAGE],
  },
};

export async function generateMetadata() {
  const t = await getTranslations('common');
  const brand = t('app_name');
  return { ...siteMetadata, title: { default: brand, template: `%s | ${brand}` } };
}

export default async function RootLayout({ children }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className={`${notoSans.variable} flex flex-col min-h-screen`}>
        <GoogleAnalytics />
        <GeoTracker />
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AuthProvider>
            <ToastProvider>
              <AppShell copyrightYear={new Date().getUTCFullYear()}>{children}</AppShell>
            </ToastProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

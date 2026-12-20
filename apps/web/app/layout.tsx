import type { Metadata, Viewport } from 'next';
import './globals.css';
import './powerplay.css';
import './controls.css';
import { LanguageProvider } from '../components/LanguageProvider';
import { ThemeProvider } from '../components/ThemeProvider';
import { ConfirmationProvider } from '../components/ConfirmationDialog';
import SkipToContent from '../components/SkipToContent';
import SiteFooter from '../components/SiteFooter';

const BOOTH_SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://cam.powerplay.my.id').replace(
  /\/+$/,
  '',
);

export const metadata: Metadata = {
  metadataBase: new URL(BOOTH_SITE_URL),
  applicationName: 'PowerPlay 3.0',
  manifest: '/manifest.webmanifest',
  title: { default: 'PowerPlay 3.0 · Photobooth & Galeri AI', template: '%s | PowerPlay 3.0' },
  description:
    'Klaim foto Photobooth HD & cari momen wajahmu otomatis dengan AI Face Match di galeri resmi PowerPlay 3.0 Teknik Elektro UNS.',
  openGraph: {
    siteName: 'PowerPlay 3.0 · Photobooth',
    title: 'PowerPlay 3.0 · Photobooth & Galeri AI',
    description:
      'Klaim hasil Photobooth HD & temukan foto momenmu otomatis dengan AI Face Match · Teknik Elektro UNS 2026.',
    url: '/',
    locale: 'id_ID',
    type: 'website',
    images: [
      {
        url: '/og-photobooth.jpg?v=2',
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: 'PowerPlay 3.0 Photobooth & Galeri AI',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PowerPlay 3.0 · Photobooth & Galeri AI',
    description:
      'Klaim hasil Photobooth HD & temukan foto momenmu otomatis dengan AI Face Match · Teknik Elektro UNS 2026.',
    images: ['/og-photobooth.jpg?v=2'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#84254f',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('pp_theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}})();`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="powerplay-shell min-h-screen flex flex-col font-sans antialiased"
      >
        <ThemeProvider>
          <LanguageProvider>
            <ConfirmationProvider>
              <SkipToContent />
              {children}
              <SiteFooter />
            </ConfirmationProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

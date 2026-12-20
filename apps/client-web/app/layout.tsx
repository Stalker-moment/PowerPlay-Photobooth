import type { Metadata, Viewport } from 'next';
import './globals.css';
import './powerplay.css';
import './controls.css';
import { LanguageProvider } from '../components/LanguageProvider';
import { ConfirmationProvider } from '../components/ConfirmationDialog';
import SkipToContent from '../components/SkipToContent';
import SiteFooter from '../components/SiteFooter';

export const metadata: Metadata = {
  applicationName: 'PowerPlay 3.0',
  manifest: '/manifest.webmanifest',
  title: { default: 'PowerPlay 3.0 · Portal Foto', template: '%s | PowerPlay 3.0' },
  description:
    'Klaim hasil photobooth dan jelajahi galeri PowerPlay 3.0 dari Teknik Elektro UNS. Satu irama, satu suara, satu warna.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#84254f',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="scroll-smooth">
      <head>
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
        <LanguageProvider>
          <ConfirmationProvider>
            <SkipToContent />
            {children}
            <SiteFooter />
          </ConfirmationProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}

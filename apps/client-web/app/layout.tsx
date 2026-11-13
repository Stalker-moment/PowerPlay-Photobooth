import type { Metadata } from 'next';
import './globals.css';
import './powerplay.css';
import { LanguageProvider } from '../components/LanguageProvider';
import SiteFooter from '../components/SiteFooter';

export const metadata: Metadata = {
  title: 'CAM. — Capture At Moment | Event AI Gallery & Vault',
  description: 'Temukan foto acara dan unduh hasil sesi photobooth Anda dengan mudah. Capture at moment.',
  viewport: 'width=device-width, initial-scale=1, maximum-scale=5',
  themeColor: '#FFCF36',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="powerplay-shell min-h-screen flex flex-col font-sans antialiased bg-[#FFF5DC] text-[#233958]">
        <LanguageProvider>
          {children}
          <SiteFooter />
        </LanguageProvider>
      </body>
    </html>
  );
}


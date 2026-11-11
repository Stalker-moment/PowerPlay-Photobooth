import type { Metadata } from 'next';
import './globals.css';
import './powerplay.css';
import { LanguageProvider } from '../components/LanguageProvider';
import SiteFooter from '../components/SiteFooter';

export const metadata: Metadata = {
  title: 'Powerplay 3.0 · CAM.',
  description: 'Step into the photo booth and find your favourite event photos and videos. Capture at moment.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="powerplay-shell min-h-screen flex flex-col font-sans antialiased">
        <LanguageProvider>{children}<SiteFooter /></LanguageProvider>
      </body>
    </html>
  );
}

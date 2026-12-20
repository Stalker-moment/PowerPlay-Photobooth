'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Lock } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

function InstagramIcon({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.4 6.7h.01" />
    </svg>
  );
}

export const informationLinks = [
  ['/terms', 'Terms of use'],
  ['/privacy', 'Privacy policy'],
  ['/cookies', 'Storage & cookies'],
  ['/help', 'Help & contact'],
] as const;

export default function SiteFooter() {
  const { t, language } = useLanguage();
  const pathname = usePathname();
  if (
    pathname === '/photobooth' ||
    pathname?.startsWith('/portal') ||
    pathname === '/login' ||
    pathname === '/register'
  ) {
    return null;
  }
  return (
    <footer className="pp-site-footer mt-auto bg-[#fff3d1] text-[#17352f] dark:bg-[#131314] dark:text-[#e3e3e3]">
      <div className="pp-footer-ribbon" aria-hidden="true" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-9">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <Link href="/" className="shrink-0" aria-label={t('CAM. home')}>
              <img
                src="/event/powerplay-logo.png"
                alt="PowerPlay 3.0"
                className="h-10 w-auto object-contain"
              />
            </Link>
            <div className="pl-3.5 border-l border-[#9e825a]/35">
              <span className="text-sm font-bold text-[#17352f] tracking-tight block">
                <strong>PowerPlay 3.0</strong> · Teknik Elektro UNS
              </span>
              <p className="text-xs text-[#48625a] mt-0.5">
                {language === 'id'
                  ? 'Satu Irama. Satu Suara. Satu Warna. · Photobooth & Galeri CAM.'
                  : 'One Rhythm. One Voice. One Color. · CAM. Photobooth & Gallery'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
            {process.env.NEXT_PUBLIC_POWERPLAY_WEB_URL && (
              <a
                href={process.env.NEXT_PUBLIC_POWERPLAY_WEB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#9e8863] bg-[#fffaf0] hover:bg-[#f5e2b5] text-[#17352f] transition-colors"
              >
                <span>{language === 'id' ? 'Web PowerPlay 3.0' : 'PowerPlay 3.0 Site'}</span>
                <ArrowUpRight size={13} className="text-[#84254f]" />
              </a>
            )}
            <Link
              href="/c"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#9e8863] bg-[#fffaf0] hover:bg-[#f5e2b5] text-[#17352f] transition-colors"
            >
              <span>{language === 'id' ? 'Klaim foto QR' : 'Claim QR photos'}</span>
              <ArrowUpRight size={13} className="text-[#84254f]" />
            </Link>
            <a
              href="https://www.instagram.com/powerplay_3.0/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[#84254f] hover:underline underline-offset-4"
            >
              <InstagramIcon size={14} />
              <span>@powerplay_3.0</span>
            </a>
            <Link
              href="/organizer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#b9a480] bg-[#fff9e5] hover:bg-[#f5e2b5] text-[#48625a] hover:text-[#17352f] transition-colors"
            >
              <Lock size={13} />
              <span>{language === 'id' ? 'Panel panitia' : t('For organisers')}</span>
            </Link>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#ba986b]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#48625a]">
          <span className="flex items-center gap-2">
            <span className="pp-spark !w-3 !h-3 text-[#84254f]" aria-hidden="true" />
            <span>© 2026 PowerPlay 3.0 · Teknik Elektro UNS · CAM.</span>
          </span>
          <nav aria-label={t('Information')} className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold">
            {informationLinks.map(([href, label]) => (
              <Link
                href={href}
                key={href}
                className="hover:text-[#84254f] hover:underline underline-offset-4 transition-colors"
              >
                {t(label)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}

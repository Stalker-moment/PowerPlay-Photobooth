'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

export const informationLinks = [
  ['/terms', 'Terms of use'], ['/privacy', 'Privacy policy'],
  ['/cookies', 'Storage & cookies'], ['/help', 'Help & contact'],
] as const;

export default function SiteFooter() {
  const { t } = useLanguage();
  const pathname = usePathname();
  if (pathname === '/photobooth') return null;
  return <footer className="cam-site-footer studio-container">
    <div className="footer-top"><Link href="/" className="footer-wordmark" aria-label={t('CAM. home')}>CAM.<span>Capture at moment</span></Link><p>{t('Managed by Electrical Engineering Students, UNS 2026.')}</p><Link className="footer-organiser" href="/portal">{t('For organisers')}<ArrowUpRight size={13} /></Link></div>
    <div className="footer-bottom"><span>© 2026 CAM.</span><nav aria-label={t('Information')}>{informationLinks.map(([href, label]) => <Link href={href} key={href}>{t(label)}</Link>)}</nav></div>
  </footer>;
}

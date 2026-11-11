'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import { useLanguage } from './LanguageProvider';
import { informationLinks } from './SiteFooter';
import { InfoSlug, infoPages } from '../lib/info-pages';

export default function InformationPage({ slug }: { slug: InfoSlug }) {
  const { language, t } = useLanguage();
  const content = infoPages[slug][language];
  useEffect(() => { document.title = `${content.title} | CAM.`; }, [content.title]);
  return <div className="info-page">
    <header className="studio-nav"><div className="studio-nav-inner"><Link href="/" className="nav-wordmark" aria-label={t('CAM. home')}>CAM.<span>Capture at moment</span></Link><nav className="info-header-links" aria-label={t('Information')}><Link href="/gallery?tab=all">{t('Event gallery')}<ArrowUpRight size={14} /></Link></nav><LanguageSwitcher /></div></header>
    <main className="studio-container info-main" id="main-content">
      <Link href="/" className="info-back"><ArrowLeft size={15} />{t('Back to home')}</Link>
      <div className="info-heading"><span className="studio-kicker">CAM. / {t('Information')}</span><h1>{content.title}</h1><p>{content.summary}</p><small>{t('Last updated: 5 November 2026')}</small></div>
      <div className="info-layout"><aside className="info-sidebar"><nav aria-label={t('Information')}>{informationLinks.map(([href, label]) => <Link href={href} key={href} aria-current={href === `/${slug}` ? 'page' : undefined}>{t(label)}<ArrowUpRight size={14} /></Link>)}</nav><div className="info-operator"><span className="studio-kicker">CAM.</span><p>{t('Managed by Electrical Engineering Students, UNS 2026.')}</p><small>{t('Contact details coming soon')}</small></div></aside>
      <article className="info-content">{slug === 'help' ? content.sections.map((section, index) => <details className="info-faq" key={section.id} open={index === 0}><summary>{section.title}<span aria-hidden="true">+</span></summary><div>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div></details>) : content.sections.map((section, index) => <section key={section.id} id={section.id}><span className="info-section-number">{String(index + 1).padStart(2, '0')}</span><div><h2>{section.title}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div></section>)}<div className="info-related"><Link href={slug === 'privacy' ? '/terms' : '/privacy'}>{t(slug === 'privacy' ? 'Terms of use' : 'Privacy policy')}<ArrowUpRight size={17} /></Link><Link href="/help">{t('Help & contact')}<ArrowUpRight size={17} /></Link></div></article></div>
    </main>
  </div>;
}

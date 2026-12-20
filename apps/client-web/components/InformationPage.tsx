'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  ShieldCheck,
  FileText,
  Lock,
  Cookie,
  HelpCircle,
  ChevronRight,
} from 'lucide-react';
import Navbar from './Navbar';
import UserAuthModal from './UserAuthModal';
import CamBoothModal from './CamBoothModal';
import { useLanguage } from './LanguageProvider';
import { informationLinks } from './SiteFooter';
import { InfoSlug, infoPages } from '../lib/info-pages';
import { getAuthUser, User } from '../lib/api';

const slugIcons: Record<InfoSlug, React.ReactNode> = {
  terms: <FileText size={16} />,
  privacy: <Lock size={16} />,
  cookies: <Cookie size={16} />,
  help: <HelpCircle size={16} />,
};

export default function InformationPage({ slug }: { slug: InfoSlug }) {
  const { language, t } = useLanguage();
  const content = infoPages[slug][language];

  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  useEffect(() => {
    document.title = `${content.title} | CAM. POWERPLAY 3.0`;
  }, [content.title]);

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col font-sans">
      <Navbar
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenSelfie={() => setShowSelfieModal(true)}
      />

      {/* Subtle Breadcrumb */}
      <div className="border-b border-[#2B2B2B]/8 bg-white/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2 text-xs text-[#5C6573] overflow-x-auto">
          <Link href="/" className="hover:text-[#425D9A] font-medium transition-colors whitespace-nowrap">
            {t('Home')}
          </Link>
          <ChevronRight size={13} className="text-[#5C6573]/50 shrink-0" />
          <span className="whitespace-nowrap">
            {language === 'id' ? 'Informasi' : 'Information'}
          </span>
          <ChevronRight size={13} className="text-[#5C6573]/50 shrink-0" />
          <span className="text-[#1E2D4D] font-semibold truncate">{content.title}</span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-[#2B2B2B] hover:bg-[#FAF7F0] hover:text-[#425D9A] text-xs font-semibold transition-colors"
        >
          <ArrowLeft size={14} />
          <span>{t('Back to home')}</span>
        </Link>

        {/* Clean Hero Banner */}
        <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] overflow-hidden relative">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 sm:p-9 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#425D9A]/10 text-[#425D9A] rounded-full text-[11px] font-bold uppercase tracking-[0.08em]">
                {slugIcons[slug]}
                <span>CAM. · {language === 'id' ? 'Pusat Informasi & Kebijakan' : 'Legal & Information'}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#1E2D4D] tracking-tight leading-tight">
                {content.title}
              </h1>
              <p className="text-sm sm:text-[15px] text-[#5C6573] leading-relaxed">
                {content.summary}
              </p>
            </div>

            <div className="shrink-0 flex md:flex-col items-center md:items-end justify-between gap-2 border-t md:border-t-0 md:border-l border-[#2B2B2B]/10 pt-4 md:pt-0 md:pl-6 text-right">
              <span className="text-[11px] font-semibold text-[#5C6573] uppercase tracking-wider block">
                {language === 'id' ? 'Status Kebijakan' : 'Policy Status'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-[#3EC600]" />
                <span>{language === 'id' ? 'Informasi layanan' : 'Service information'}</span>
              </span>
              <span className="text-[11px] font-mono text-[#5C6573] block">
                {language === 'id' ? 'Diperbarui: 16 November 2026' : 'Updated: 16 November 2026'}
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <nav
              aria-label={t('Information')}
              className="bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-2xs p-3.5 space-y-1.5"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573] block px-3 py-1.5">
                {language === 'id' ? 'Daftar Dokumen' : 'Document Index'}
              </span>

              {informationLinks.map(([href, label]) => {
                const isActive = href === `/${slug}`;
                const itemSlug = href.replace('/', '') as InfoSlug;
                return (
                  <Link
                    href={href}
                    key={href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl transition-colors text-xs sm:text-[13px] font-semibold ${
                      isActive
                        ? 'bg-[#425D9A] text-white'
                        : 'text-[#2B2B2B] hover:bg-[#FAF7F0] hover:text-[#425D9A]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span className={isActive ? 'text-[#FFD100]' : 'text-[#5C6573]'}>
                        {slugIcons[itemSlug] || <FileText size={15} />}
                      </span>
                      <span className="truncate">{t(label)}</span>
                    </div>
                    <ArrowUpRight size={14} className={isActive ? 'text-white/80' : 'text-[#5C6573]/50'} />
                  </Link>
                );
              })}
            </nav>

            <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-5 shadow-2xs">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-lg bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center">
                  <ShieldCheck size={16} />
                </div>
                <span className="font-bold text-xs text-[#1E2D4D] uppercase tracking-wider">
                  CAM. Governance
                </span>
              </div>
              <p className="text-xs text-[#5C6573] leading-relaxed">
                {t('Managed by Electrical Engineering Students, UNS 2026.')}
              </p>
              <div className="mt-3 pt-2.5 border-t border-[#2B2B2B]/8 text-[11px] font-mono text-[#5C6573]">
                Solo, Jawa Tengah · Indonesia
              </div>
            </div>
          </aside>

          {/* Main Article */}
          <article className="lg:col-span-8 space-y-4">
            {slug === 'help' ? (
              <div className="space-y-3">
                {content.sections.map((section, index) => (
                  <details
                    className="group bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-2xs overflow-hidden transition-all"
                    key={section.id}
                    id={section.id}
                    open={index === 0}
                  >
                    <summary className="p-5 font-display font-bold text-base text-[#1E2D4D] flex justify-between items-center cursor-pointer hover:bg-[#FAF7F0]/60 select-none list-none gap-4">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold bg-[#425D9A]/10 text-[#425D9A] w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <span>{section.title}</span>
                      </div>
                      <span className="text-[#425D9A] font-bold text-xl leading-none transition-transform duration-200 group-open:rotate-45 shrink-0">
                        +
                      </span>
                    </summary>
                    <div className="px-5 pb-5 pt-3 text-sm text-[#5C6573] leading-relaxed border-t border-[#2B2B2B]/6 space-y-2.5 bg-[#FAF7F0]/45">
                      {section.paragraphs.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {content.sections.map((section, index) => (
                  <section
                    key={section.id}
                    id={section.id}
                    className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-6 sm:p-7 shadow-2xs scroll-mt-24"
                  >
                    <div className="flex items-start gap-3.5 mb-3">
                      <span className="font-mono text-xs font-bold bg-[#425D9A]/10 text-[#425D9A] px-2.5 py-1 rounded-lg shrink-0 mt-0.5">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <h2 className="font-display text-lg font-bold text-[#1E2D4D] tracking-tight">
                        {section.title}
                      </h2>
                    </div>
                    <div className="text-sm text-[#5C6573] leading-relaxed space-y-2.5 pl-0 sm:pl-11">
                      {section.paragraphs.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* Related Navigation */}
            <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                href={slug === 'privacy' ? '/terms' : '/privacy'}
                className="p-4 bg-white hover:bg-[#FAF7F0] border border-[#2B2B2B]/10 rounded-2xl text-sm font-semibold text-[#1E2D4D] flex items-center justify-between transition-colors shadow-2xs"
              >
                <span>{t(slug === 'privacy' ? 'Terms of use' : 'Privacy policy')}</span>
                <ArrowUpRight size={16} className="text-[#425D9A]" />
              </Link>
              <Link
                href="/help"
                className="p-4 bg-white hover:bg-[#FAF7F0] border border-[#2B2B2B]/10 rounded-2xl text-sm font-semibold text-[#1E2D4D] flex items-center justify-between transition-colors shadow-2xs"
              >
                <span>{t('Help & contact')}</span>
                <ArrowUpRight size={16} className="text-[#425D9A]" />
              </Link>
            </div>
          </article>
        </div>
      </main>

      <UserAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setShowAuthModal(false);
          setUser(getAuthUser());
        }}
      />
      <CamBoothModal
        isOpen={showSelfieModal}
        onClose={() => setShowSelfieModal(false)}
        user={user}
      />
    </div>
  );
}

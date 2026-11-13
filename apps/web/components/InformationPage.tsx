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
  Sparkles,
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
    <div className="min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col font-sans">
      {/* Universal PowerPlay Navbar */}
      <Navbar
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenSelfie={() => setShowSelfieModal(true)}
      />

      {/* Breadcrumb Navigation */}
      <div className="border-b-2 border-[#233958] bg-[#FFF5DC]">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-2 text-xs font-mono text-[#233958]/70 overflow-x-auto">
          <Link href="/" className="hover:text-[#233958] font-bold transition-colors">
            {t('Home')}
          </Link>
          <ChevronRight size={13} className="text-[#233958]" />
          <span className="text-[#233958]/60 font-bold uppercase tracking-wider">
            {language === 'id' ? 'Informasi' : 'Information'}
          </span>
          <ChevronRight size={13} className="text-[#233958]" />
          <span className="text-[#233958] font-black truncate">{content.title}</span>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Back Link */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFFDF7] font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all mb-6"
        >
          <ArrowLeft size={14} />
          <span>{t('Back to home')}</span>
        </Link>

        {/* Hero Banner Header */}
        <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-6 sm:p-10 shadow-[6px_6px_0_#233958] mb-8 sm:mb-10 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FFCF36] border border-[#233958] text-[#233958] rounded-full text-[11px] font-mono font-black uppercase tracking-wider mb-3 shadow-2xs">
                {slugIcons[slug]}
                <span>CAM. ✦ {language === 'id' ? 'KEBIJAKAN & PUSAT INFORMASI' : 'LEGAL & INFORMATION'}</span>
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-[#233958] tracking-tight leading-tight">
                {content.title}
              </h1>
              <p className="text-sm sm:text-base text-[#233958]/80 font-bold mt-3 leading-relaxed">
                {content.summary}
              </p>
            </div>

            <div className="shrink-0 flex md:flex-col items-center md:items-end justify-between gap-2 border-t md:border-t-0 md:border-l-2 border-[#233958]/15 pt-4 md:pt-0 md:pl-6 text-right">
              <span className="font-mono text-[10px] font-bold text-[#233958]/60 uppercase tracking-widest block">
                {language === 'id' ? 'Status Kebijakan' : 'Policy Status'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-400 text-emerald-900 font-mono text-[11px] font-black">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{language === 'id' ? 'Aktif & Berlaku' : 'Active & Enforced'}</span>
              </span>
              <span className="font-mono text-[10px] text-[#233958]/70 block mt-1">
                {t('Last updated: 5 November 2026')}
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Responsive Layout: Sticky Navigation on Left, Article Content on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Navigation Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <nav
              aria-label={t('Information')}
              className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] shadow-[4px_4px_0_#233958] p-3.5 sm:p-4 space-y-2"
            >
              <span className="font-mono text-[11px] font-black uppercase tracking-wider text-[#233958] block px-2.5 py-1 border-b border-[#233958]/10 mb-2">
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
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border-2 transition-all text-xs font-mono font-bold ${
                      isActive
                        ? 'bg-[#FFCF36] text-[#233958] border-[#233958] shadow-[2px_2px_0_#233958] font-black'
                        : 'bg-[#FFFDF7] text-[#233958] border-transparent hover:border-[#233958] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span className={isActive ? 'text-[#233958]' : 'text-[#233958]/60'}>
                        {slugIcons[itemSlug] || <FileText size={15} />}
                      </span>
                      <span className="truncate">{t(label)}</span>
                    </div>
                    <ArrowUpRight size={14} className={isActive ? 'text-[#233958]' : 'text-[#233958]/40'} />
                  </Link>
                );
              })}
            </nav>

            {/* Operator Trust Badge Card */}
            <div className="bg-[#FFF5DC] rounded-2xl border-2 border-[#233958] p-4 shadow-[3px_3px_0_#233958]">
              <div className="flex items-center gap-2 mb-2">
                <ShieldCheck size={18} className="text-[#233958]" />
                <span className="font-black text-xs text-[#233958] tracking-wider uppercase font-mono">
                  CAM. Governance
                </span>
              </div>
              <p className="text-[11px] text-[#233958]/80 font-bold leading-relaxed font-sans">
                {t('Managed by Electrical Engineering Students, UNS 2026.')}
              </p>
              <div className="mt-2.5 pt-2 border-t border-[#233958]/15 text-[10px] font-mono text-[#233958]/70">
                Solo, Jawa Tengah · Indonesia
              </div>
            </div>
          </aside>

          {/* Right Column: Article / Sections Content */}
          <article className="lg:col-span-8 space-y-5">
            {slug === 'help' ? (
              // FAQ Accordion Style for Help
              <div className="space-y-4">
                {content.sections.map((section, index) => (
                  <details
                    className="group bg-white rounded-2xl border-2 sm:border-3 border-[#233958] shadow-[4px_4px_0_#233958] overflow-hidden transition-all"
                    key={section.id}
                    open={index === 0}
                  >
                    <summary className="p-5 font-black text-sm sm:text-base text-[#233958] flex justify-between items-center cursor-pointer hover:bg-[#FFFDF7] select-none list-none">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-black bg-[#FFCF36] border border-[#233958] text-[#233958] w-6 h-6 rounded-md flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <span>{section.title}</span>
                      </div>
                      <span className="text-[#233958] font-mono font-black text-lg transition-transform duration-200 group-open:rotate-45 ml-2 shrink-0">
                        +
                      </span>
                    </summary>
                    <div className="p-5 pt-1 text-xs sm:text-sm text-[#233958]/85 font-medium leading-relaxed border-t border-[#233958]/10 space-y-2.5 font-sans bg-[#FFFDF7]">
                      {section.paragraphs.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              // Detailed Numbered Policy Cards
              <div className="space-y-5">
                {content.sections.map((section, index) => (
                  <section
                    key={section.id}
                    id={section.id}
                    className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 sm:p-7 shadow-[4px_4px_0_#233958] scroll-mt-24"
                  >
                    <div className="flex items-start gap-3.5 mb-3">
                      <span className="font-mono text-xs font-black bg-[#FFCF36] border border-[#233958] text-[#233958] px-2 py-0.5 rounded-lg shadow-2xs shrink-0 mt-0.5">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <h2 className="text-base sm:text-lg font-black text-[#233958] tracking-tight">
                        {section.title}
                      </h2>
                    </div>
                    <div className="text-xs sm:text-sm text-[#233958]/80 font-medium leading-relaxed space-y-2.5 font-sans pl-0 sm:pl-10">
                      {section.paragraphs.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* Bottom Related Navigation Deck */}
            <div className="pt-6 border-t-2 border-[#233958]/15 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Link
                href={slug === 'privacy' ? '/terms' : '/privacy'}
                className="p-4 bg-white hover:bg-[#FFFDF7] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider text-[#233958] shadow-[3px_3px_0_#233958] flex items-center justify-between transition-all"
              >
                <span>{t(slug === 'privacy' ? 'Terms of use' : 'Privacy policy')}</span>
                <ArrowUpRight size={16} />
              </Link>
              <Link
                href="/help"
                className="p-4 bg-white hover:bg-[#FFFDF7] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider text-[#233958] shadow-[3px_3px_0_#233958] flex items-center justify-between transition-all"
              >
                <span>{t('Help & contact')}</span>
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </article>
        </div>
      </main>

      {/* Auth & Selfie Modals for Navbar Actions */}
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

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Camera, Search, User as UserIcon, QrCode, Sparkles, Menu, X } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import LanguageSwitcher from './LanguageSwitcher';
import { User } from '../lib/api';

interface NavbarProps {
  user: User | null;
  onOpenAuth: () => void;
  onOpenSelfie?: () => void;
}

export default function ClientNavbar({ user, onOpenAuth, onOpenSelfie }: NavbarProps) {
  const { t, language } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 bg-[#FFCF36] border-b-2 sm:border-b-3 border-[#233958] shadow-xs select-none">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
        {/* Brand / Logo */}
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#233958] text-[#FFCF36] font-mono text-sm sm:text-base font-black flex items-center justify-center tracking-tighter shadow-[2px_2px_0_#233958] group-hover:translate-x-0.5 group-hover:translate-y-0.5 transition-transform">
            CAM.
          </div>
          <div>
            <span className="block text-xs sm:text-sm font-black tracking-tight uppercase text-[#233958] leading-none">
              Capture At Moment
            </span>
            <span className="block text-[9px] sm:text-[10px] font-bold text-[#233958]/80 font-mono leading-tight mt-0.5">
              PowerPlay 3.0 · Guest Vault
            </span>
          </div>
        </Link>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-2">
          <Link
            href="/events"
            className="px-3.5 py-1.5 rounded-xl border-2 border-transparent hover:border-[#233958] hover:bg-white text-xs font-black uppercase tracking-wider text-[#233958] transition-all"
          >
            {language === 'id' ? 'Galeri Acara' : 'Event Galleries'}
          </Link>
          <Link
            href="/c"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border-2 border-transparent hover:border-[#233958] hover:bg-white text-xs font-black uppercase tracking-wider text-[#233958] transition-all"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Klaim Kode QR' : 'Claim QR'}</span>
          </Link>
          {onOpenSelfie && (
            <button
              type="button"
              onClick={onOpenSelfie}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border-2 border-[#233958] bg-white text-xs font-black uppercase tracking-wider text-[#233958] hover:bg-[#FFFDF7] shadow-[2px_2px_0_#233958] transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#233958]" />
              <span>{language === 'id' ? 'Cari Wajah Saya' : 'Face Search'}</span>
            </button>
          )}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher />

          {user ? (
            <Link
              href="/portal"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-[#233958] bg-[#233958] text-[#FFCF36] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] hover:bg-[#1a2b40] transition-all"
            >
              <UserIcon className="w-3.5 h-3.5 text-[#FFCF36]" />
              <span className="max-w-[90px] sm:max-w-none truncate">{user.name.split(' ')[0]}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border-2 border-[#233958] bg-[#233958] text-[#FFCF36] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] hover:bg-[#1a2b40] transition-all cursor-pointer"
            >
              <UserIcon className="w-3.5 h-3.5 text-[#FFCF36]" />
              <span>{language === 'id' ? 'Masuk' : 'Sign In'}</span>
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-xl border-2 border-[#233958] bg-white text-[#233958] shadow-[1px_1px_0_#233958]"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t-2 border-[#233958] bg-[#FFF5DC] p-4 space-y-2.5 animate-in slide-in-from-top-2">
          <Link
            href="/events"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-4 py-2.5 rounded-xl border-2 border-[#233958] bg-white text-xs font-black uppercase tracking-wider text-[#233958] shadow-[2px_2px_0_#233958]"
          >
            {language === 'id' ? 'Galeri Acara' : 'Event Galleries'}
          </Link>
          <Link
            href="/c"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-[#233958] bg-white text-xs font-black uppercase tracking-wider text-[#233958] shadow-[2px_2px_0_#233958]"
          >
            <QrCode className="w-4 h-4 text-[#233958]" />
            <span>{language === 'id' ? 'Klaim Kode QR Photobooth' : 'Claim Photobooth QR'}</span>
          </Link>
          {onOpenSelfie && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSelfie();
              }}
              className="w-full text-left flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] text-xs font-black uppercase tracking-wider text-[#233958] shadow-[2px_2px_0_#233958]"
            >
              <Sparkles className="w-4 h-4 text-[#233958]" />
              <span>{language === 'id' ? 'Cari Foto dengan Swafoto (AI)' : 'AI Face Search with Selfie'}</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
}


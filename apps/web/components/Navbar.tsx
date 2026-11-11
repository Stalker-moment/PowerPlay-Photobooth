'use client';

import Link from 'next/link';
import { ArrowUpRight, ChevronDown, UserRound } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import { User } from '../lib/api';
import LanguageSwitcher from './LanguageSwitcher';

interface NavbarProps {
  user: User | null;
  onOpenAuth: () => void;
  onOpenSelfie: () => void;
}

// Event-first navigation. General platform routes remain outside this header.
export default function Navbar({ user, onOpenAuth }: NavbarProps) {
  const { t, language } = useLanguage();
  const canManageEvent = user?.role === 'ORGANIZER' || user?.role === 'ADMIN';

  return (
    <header className="studio-nav event-header">
      <div className="studio-nav-inner">
        <Link href="/" aria-label={language === 'id' ? 'Beranda Powerplay 3.0' : 'Powerplay 3.0 home'} className="nav-wordmark">
          CAM.<span>POWERPLAY 3.0</span>
        </Link>
        <div className="nav-actions">
          <LanguageSwitcher />
          {user ? (
            <details className="cam-account-menu">
              <summary aria-label={t('Your account')}>
                <span className="cam-avatar overflow-hidden flex items-center justify-center">
                  {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="w-full h-full object-cover rounded-full" /> : user.name.charAt(0).toUpperCase()}
                </span>
                <span className="event-account-label">{user.name.split(' ')[0]}</span>
                <ChevronDown size={12} />
              </summary>
              <div>
                <button onClick={onOpenAuth}>{t('Your account')}<ArrowUpRight size={13} /></button>
                {canManageEvent && <Link href="/portal">{language === 'id' ? 'Portal panitia' : 'Staff portal'}<ArrowUpRight size={13} /></Link>}
              </div>
            </details>
          ) : (
            <Link href="/login" className="event-signin" aria-label={t('Sign in')}>
              <UserRound size={18} aria-hidden="true" /><span className="event-account-label">{t('Sign in')}</span>
            </Link>
          )}
          <Link href="/photobooth" className="nav-booth"><span>{t('Open booth')}</span><ArrowUpRight size={15} /></Link>
        </div>
      </div>
    </header>
  );
}

'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  ChevronDown,
  UserRound,
  Bell,
  CheckCheck,
  Menu,
  X,
  Camera,
  ShieldCheck,
  Images,
  QrCode,
  FolderHeart,
  HelpCircle,
  LogOut,
} from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import {
  User,
  getUserNotifications,
  getUnreadNotificationCount,
  markAllNotificationsAsRead,
  AppNotificationItem,
  logoutUser,
  createSsoTicket,
} from '../lib/api';
import LanguageSwitcher from './LanguageSwitcher';
import PowerPlayBrandLogo from './PowerPlayBrandLogo';
import { ThemeToggleButton } from './ThemeProvider';
import { flushPendingGalleryAnalytics, getPendingGalleryAnalyticsCount } from '../lib/galleryAnalytics';

interface NavbarProps {
  user: User | null;
  onOpenAuth?: () => void;
  onOpenSelfie?: () => void;
}

export default function Navbar({ user }: NavbarProps) {
  const { t, language } = useLanguage();
  const pathname = usePathname();
  const isId = language === 'id';
  const isAdmin = user?.role === 'ADMIN';
  const canManageEvent = user?.role === 'ORGANIZER' || isAdmin;

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    getUnreadNotificationCount()
      .then((c) => setUnreadCount(c))
      .catch(() => {});
    if (getPendingGalleryAnalyticsCount() > 0) {
      void flushPendingGalleryAnalytics();
    }
  }, [user]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const handleOpenNotif = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && user) {
      try {
        const res = await getUserNotifications({ limit: 5 });
        setNotifications(res.notifications || []);
      } catch {}
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsAsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {}
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems = [
    { href: '/events', label: isId ? 'Galeri' : 'Gallery', match: '/events', icon: Images },
    { href: '/c', label: isId ? 'Klaim Foto' : 'Claim Photos', match: '/c', icon: QrCode },
    { href: '/albums', label: isId ? 'Album' : 'Albums', match: '/albums', icon: FolderHeart },
    { href: '/help', label: isId ? 'Panduan' : 'Guide', match: '/help', icon: HelpCircle },
  ];

  const authRedirectQuery =
    pathname && pathname !== '/' && !pathname.startsWith('/login') && !pathname.startsWith('/register')
      ? `?redirect=${encodeURIComponent(pathname)}`
      : '';
  const loginHref = `/login${authRedirectQuery}`;
  const registerHref = `/register${authRedirectQuery}`;

  return (
    <header className="studio-nav event-header">
      <div className="studio-nav-inner">
        {/* Left: Official PowerPlay 3.0 × CAM. Lockup */}
        <PowerPlayBrandLogo
          href="/"
          badge="ELEKTRO UNS · 2026"
          subtitle={isId ? 'Galeri & Bilik Foto' : 'Gallery & Photo Booth'}
        />

        {/* Center: Clean Pill Navigation */}
        <nav className="pp-event-nav hidden lg:flex" aria-label={isId ? 'Navigasi acara' : 'Event navigation'}>
          {navItems.map((item) => (
            <Link
              key={item.href}
              aria-current={pathname?.startsWith(item.match) ? 'page' : undefined}
              href={item.href}
            >
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link aria-current={pathname?.startsWith('/portal') ? 'page' : undefined} href="/portal">
              {isId ? 'Panel Admin' : 'Admin Portal'}
            </Link>
          )}
          {canManageEvent && !isAdmin && (
            <Link aria-current={pathname?.startsWith('/organizer') ? 'page' : undefined} href="/organizer">
              {isId ? 'Panitia' : 'Organiser'}
            </Link>
          )}
        </nav>

        {/* Right: Utilities & Primary CTA */}
        <div className="nav-actions shrink-0">
          <ThemeToggleButton className="shrink-0" />
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>

          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={handleOpenNotif}
                aria-label={isId ? 'Notifikasi' : 'Notifications'}
                className="cam-icon-button relative !min-w-[38px] !min-h-[38px] w-[38px] h-[38px] rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] text-[#2B2B2B] dark:text-[#E3E3E3] hover:border-[#425D9A]/40 dark:hover:bg-[#33363C] hover:text-[#425D9A] dark:hover:text-white transition-colors"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D12730] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#1B1C1F]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-96 bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/15 shadow-[0_20px_44px_-12px_rgba(24,34,52,0.20)] z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 flex items-center justify-between">
                    <span className="font-bold text-xs text-[#2B2B2B] dark:text-[#E3E3E3] flex items-center gap-1.5">
                      <Bell size={13} className="text-[#D12730] dark:text-[#F28B82]" />
                      <span>{isId ? 'Notifikasi Foto' : 'Photo Alerts'}</span>
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-semibold text-[#425D9A] hover:underline flex items-center gap-1"
                      >
                        <CheckCheck size={12} />
                        <span>{isId ? 'Tandai dibaca' : 'Mark all read'}</span>
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-[#2B2B2B]/6">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-[#5C6573] text-xs">
                        <Bell size={22} className="mx-auto mb-2 opacity-35" />
                        <p>{isId ? 'Belum ada notifikasi baru.' : 'No new notifications yet.'}</p>
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3.5 text-xs transition-colors ${
                            n.isRead ? 'bg-white hover:bg-[#FAF7F0]/60' : 'bg-[#FFD100]/10 hover:bg-[#FFD100]/16'
                          }`}
                        >
                          <p className="font-semibold text-[#2B2B2B]">{n.title}</p>
                          <p className="text-[11px] text-[#5C6573] mt-0.5 leading-snug">{n.message}</p>
                          <span className="text-[10px] text-[#5C6573]/75 mt-1 block">
                            {new Date(n.createdAt).toLocaleDateString(isId ? 'id-ID' : 'en-GB', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <details className="cam-account-menu hidden md:block">
              <summary aria-label={t('Your account')}>
                <span className="cam-avatar overflow-hidden flex items-center justify-center">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="w-full h-full object-cover rounded-full" />
                  ) : (
                    user.name.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="event-account-label font-semibold text-[#2B2B2B] max-w-[90px] truncate">
                  {user.name.split(' ')[0]}
                </span>
                <ChevronDown size={13} className="text-[#5C6573]" />
              </summary>
              <div>
                <Link href="/profile">{isId ? 'Profil & Pengaturan' : 'Profile & Settings'}<ArrowUpRight size={13} className="text-[#5C6573]" /></Link>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const sso = await createSsoTicket('powerplay');
                      window.location.href = sso.ssoUrl;
                    } catch {}
                  }}
                >
                  {isId ? 'Web PowerPlay' : 'PowerPlay Web'}<ArrowUpRight size={13} className="text-[#84254f]" />
                </button>
                <Link href="/c">{isId ? 'Klaim Foto Photobooth' : 'Claim Photobooth'}<ArrowUpRight size={13} className="text-[#5C6573]" /></Link>
                <Link href="/albums">{isId ? 'Album Bersama' : 'Shared Albums'}<ArrowUpRight size={13} className="text-[#5C6573]" /></Link>
                {isAdmin && (
                  <Link href="/photobooth">{isId ? 'Bilik Foto (Kiosk)' : 'Photo Booth Kiosk'}<ArrowUpRight size={13} className="text-[#84254f]" /></Link>
                )}
                {isAdmin && (
                  <Link href="/portal">{isId ? 'Dashboard Admin' : 'Admin Dashboard'}<ArrowUpRight size={13} className="text-[#425D9A]" /></Link>
                )}
                {canManageEvent && (
                  <Link href="/organizer">{isId ? 'Studio Acara Panitia' : 'Organiser Studio'}<ArrowUpRight size={13} className="text-[#425D9A]" /></Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await logoutUser();
                    window.location.href = '/login';
                  }}
                  className="!text-[#D12730] hover:!bg-red-50 mt-1 border-t border-[#2B2B2B]/8 pt-2.5"
                >
                  {isId ? 'Keluar' : 'Sign out'}<LogOut size={13} />
                </button>
              </div>
            </details>
          ) : (
            <Link href={loginHref} className="event-signin hidden md:inline-flex" aria-label={t('Sign in')}>
              <UserRound size={15} aria-hidden="true" />
              <span>{t('Sign in')}</span>
            </Link>
          )}

          {isAdmin ? (
            <Link href="/photobooth" className="nav-booth">
              <Camera size={14} className="shrink-0 hidden sm:inline" />
              <span className="sm:hidden">Booth</span>
              <span className="hidden sm:inline">{t('Open booth')}</span>
              <ArrowUpRight size={14} className="shrink-0" />
            </Link>
          ) : (
            <Link href="/c" className="nav-booth">
              <QrCode size={14} className="shrink-0 hidden sm:inline" />
              <span className="sm:hidden">{isId ? 'Klaim' : 'Claim'}</span>
              <span className="hidden sm:inline">{isId ? 'Klaim QR' : 'Claim QR'}</span>
              <ArrowUpRight size={14} className="shrink-0" />
            </Link>
          )}

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-controls="pp-mobile-nav-drawer"
            aria-label={mobileMenuOpen ? t('Close navigation') : t('Open navigation')}
            className="lg:hidden cam-icon-button !min-w-[38px] !min-h-[38px] w-[38px] h-[38px] rounded-md border-[1.5px] border-[#4e412c] bg-[#fff9e5] text-[#17352f] hover:bg-[#f5cc69] transition-colors"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="pp-mobile-nav-drawer"
          className="lg:hidden border-t border-[#8a7351]/35 bg-[#fff3d1] px-4 py-4 space-y-3.5 shadow-[0_16px_32px_-12px_rgba(23,53,47,0.22)]"
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-[#8a7351]/25 dark:border-white/10">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#84254f] dark:text-[#f7c65b]">
              {isId ? 'Navigasi PowerPlay 3.0' : 'PowerPlay 3.0 Navigation'}
            </span>
            <div className="flex items-center gap-2">
              <ThemeToggleButton showLabel />
              <LanguageSwitcher />
            </div>
          </div>

          <nav className="grid grid-cols-2 gap-2" aria-label={t('Mobile navigation')}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname?.startsWith(item.match);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border-[1.5px] text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39] shadow-[2px_2px_0_#5b1c39]'
                      : 'bg-[#fffaf0] text-[#17352f] border-[#bfa982] hover:bg-[#f8e6b9]'
                  }`}
                >
                  <Icon size={15} className="shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {canManageEvent && (
            <div className="grid grid-cols-1 gap-2 pt-1">
              {isAdmin && (
                <Link
                  href="/portal"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-md border-[1.5px] border-[#b48a34] bg-[#f7c65b]/35 text-[#17352f] text-xs font-bold"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck size={15} className="text-[#84254f]" />
                    {isId ? 'Dashboard Admin & Pengaturan Kiosk' : 'Admin Dashboard & Settings'}
                  </span>
                  <ArrowUpRight size={14} />
                </Link>
              )}
              <Link
                href="/organizer"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-md border-[1.5px] border-[#bfa982] bg-[#fffaf0] text-[#17352f] text-xs font-bold"
              >
                <span className="flex items-center gap-2">
                  <Images size={15} className="text-[#174c48]" />
                  {isId ? 'Studio Dokumentasi Acara' : 'Event Documentation Studio'}
                </span>
                <ArrowUpRight size={14} />
              </Link>
            </div>
          )}

          <div className="pt-2.5 border-t border-[#8a7351]/25 flex items-center justify-between gap-2">
            {user ? (
              <>
                <Link
                  href="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-md border-[1.5px] border-[#bfa982] bg-[#fffaf0] text-xs font-bold text-[#17352f]"
                >
                  <UserRound size={14} className="text-[#84254f]" />
                  <span className="truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await logoutUser();
                    window.location.href = '/login';
                  }}
                  className="px-3.5 py-2.5 rounded-md border-[1.5px] border-[#c87d99] bg-[#fbe7eb] text-[#84254f] text-xs font-bold flex items-center gap-1.5"
                >
                  <LogOut size={14} />
                  <span>{isId ? 'Keluar' : 'Sign out'}</span>
                </button>
              </>
            ) : (
              <div className="w-full">
                <Link
                  href={loginHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full py-2.5 px-3 rounded-md border-[1.5px] border-[#5b1c39] bg-[#84254f] hover:bg-[#9b305c] text-[#fff8dd] text-xs font-bold text-center shadow-[2px_3px_0_#5b1c39] transition-colors"
                >
                  {isId ? 'Masuk' : 'Sign In'}
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

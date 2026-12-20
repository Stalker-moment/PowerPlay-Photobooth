'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Camera,
  Settings,
  Images,
  History,
  ArrowUpRight,
  RefreshCw,
  LogOut,
  CreditCard,
  LayoutDashboard,
  ShieldCheck,
  ExternalLink,
  Menu,
  X,
  ChevronRight,
  Users,
  ScanFace,
  BarChart3,
} from 'lucide-react';
import { useLanguage } from '../LanguageProvider';
import LanguageSwitcher from '../LanguageSwitcher';
import { ThemeToggleButton } from '../ThemeProvider';
import PowerPlayBrandLogo from '../PowerPlayBrandLogo';
import StudioLoader from '../StudioLoader';
import { useDialogFocus } from '../useDialogFocus';
import {
  getCurrentUser,
  getBoothSettings,
  logoutUser,
  User,
  BoothSettingsData,
} from '../../lib/api';

interface AdminPortalShellProps {
  titleId: string;
  titleEn: string;
  subtitleId?: string;
  subtitleEn?: string;
  onRefresh?: () => void | Promise<void>;
  refreshing?: boolean;
  children: (ctx: {
    user: User;
    settings: BoothSettingsData | null;
    setSettings: React.Dispatch<React.SetStateAction<BoothSettingsData | null>>;
    isId: boolean;
  }) => React.ReactNode;
}

export default function AdminPortalShell({
  titleId,
  titleEn,
  subtitleId,
  subtitleEn,
  onRefresh,
  refreshing = false,
  children,
}: AdminPortalShellProps) {
  const { language } = useLanguage();
  const isId = language === 'id';
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [settings, setSettings] = useState<BoothSettingsData | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const sidebarRef = useRef<HTMLElement>(null);
  useDialogFocus(sidebarOpen, sidebarRef, () => setSidebarOpen(false));

  const loadSession = useCallback(async () => {
    if (
      process.env.NODE_ENV === 'development' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('preview') === 'admin'
    ) {
      setUser({
        id: 'design-fixture',
        name: 'Petugas Demo',
        email: 'staff@example.invalid',
        role: 'ADMIN',
      } as User);
      setSettings({
        mode: 'MODEL_1',
        captureDuration: 60,
        stylingDuration: 120,
        autoBurstInterval: 4,
        defaultLayout: '4-cut',
        defaultStyle: 'powerplay-cream',
        cameraAdapter: 'opencv',
        printerName: null,
        printerCopies: 1,
        silentPrintEnabled: false,
        isPaid: false,
        price: 25000,
        dokuMode: 'sandbox',
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setAuthError(false);
    try {
      const u = await getCurrentUser();
      setUser(u);
      if (u?.role === 'ADMIN') {
        const s = await getBoothSettings().catch(() => null);
        if (s) setSettings(s);
      }
    } catch {
      setAuthError(true);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <StudioLoader
        variant="fullscreen"
        label={isId ? 'Memeriksa akses panitia…' : 'Checking staff authorization…'}
        caption={isId ? 'Portal Operator · PowerPlay 3.0' : 'Operator Portal · PowerPlay 3.0'}
      />
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="min-h-screen bg-[#FAF7F0] flex flex-col items-center justify-center p-6 text-[#2B2B2B]">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#2B2B2B]/10 overflow-hidden shadow-[0_20px_46px_-22px_rgba(24,34,52,0.16)] text-center">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-7 sm:p-9">
            <div className="w-14 h-14 rounded-2xl bg-[#425D9A]/10 flex items-center justify-center mx-auto mb-5 text-[#425D9A]">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#D12730] mb-1">
              {isId ? 'Portal Operator' : 'Operator Portal'}
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#1E2D4D] tracking-tight mb-2">
              {isId ? 'Akses Admin Diperlukan' : 'Admin Access Required'}
            </h1>
            <p className="text-sm text-[#5C6573] mb-7 leading-relaxed">
              {authError
                ? isId
                  ? 'Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan masuk kembali.'
                  : 'No active session found. Please sign in again.'
                : isId
                ? 'Akun Anda tidak memiliki peran Admin untuk membuka Portal Operator Kiosk.'
                : 'Your account does not have Admin permissions for the Kiosk Portal.'}
            </p>
            <div className="space-y-2.5">
              <Link
                href={`/login?redirect=${encodeURIComponent(pathname || '/portal')}`}
                className="w-full h-11 px-5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <span>{isId ? 'Masuk dengan Akun Admin' : 'Sign In as Admin'}</span>
                <ArrowUpRight className="w-4 h-4" />
              </Link>
              <Link
                href={user?.role === 'ORGANIZER' ? '/organizer' : '/'}
                className="w-full h-11 px-4 rounded-xl border border-[#2B2B2B]/14 hover:bg-[#FAF7F0] bg-white text-xs font-semibold text-[#2B2B2B] transition-colors flex items-center justify-center"
              >
                {user?.role === 'ORGANIZER'
                  ? isId ? 'Buka Studio Panitia' : 'Open Organiser Studio'
                  : isId ? 'Kembali ke Beranda' : 'Back to Home'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const navLinks = [
    {
      href: '/portal',
      active: pathname === '/portal',
      icon: LayoutDashboard,
      label: isId ? 'Ringkasan & Status' : 'Overview & Status',
    },
    {
      href: '/portal/sessions',
      active: pathname?.startsWith('/portal/sessions'),
      icon: History,
      label: isId ? 'Riwayat Sesi & Cetak' : 'Sessions & Prints',
    },
    {
      href: '/portal/transactions',
      active: pathname?.startsWith('/portal/transactions'),
      icon: CreditCard,
      label: isId ? 'Pembayaran' : 'Payments',
    },
    {
      href: '/portal/users',
      active: pathname?.startsWith('/portal/users'),
      icon: Users,
      label: isId ? 'Pengguna & Role' : 'Users & Roles',
    },
    {
      href: '/portal/faces',
      active: pathname?.startsWith('/portal/faces'),
      icon: ScanFace,
      label: isId ? 'Indeks Wajah & Laporan' : 'Face Index & Report',
    },
    {
      href: '/portal/analytics',
      active: pathname?.startsWith('/portal/analytics'),
      icon: BarChart3,
      label: isId ? 'Analitik Galeri & View' : 'Gallery Analytics',
    },
    {
      href: '/portal/settings',
      active: pathname?.startsWith('/portal/settings'),
      icon: Settings,
      label: isId ? 'Pengaturan & Kamera' : 'Settings & Camera',
    },
  ];

  return (
    <div className="pp-admin-workspace min-h-screen bg-[#FAF7F0] dark:bg-[#131314] text-[#2B2B2B] dark:text-[#E3E3E3] flex flex-col md:flex-row font-sans transition-colors duration-200">
      {sidebarOpen && (
        <button
          type="button"
          aria-label={isId ? 'Tutup navigasi' : 'Close navigation'}
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-[#121C30]/55 backdrop-blur-xs z-40 md:hidden"
        />
      )}

      {/* Sleek Royal Indigo Operator Sidebar */}
      <aside
        ref={sidebarRef}
        data-open={sidebarOpen}
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen || undefined}
        aria-label={isId ? 'Navigasi admin' : 'Admin navigation'}
        className={`fixed md:sticky top-0 h-screen w-72 shrink-0 bg-[#192642] text-white z-50 flex flex-col justify-between transition-transform duration-200 border-r border-white/10 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="overflow-y-auto flex-1">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-5 border-b border-white/10 flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2.5 min-w-0">
              <img
                src="/event/powerplay-logo.png"
                alt="PowerPlay 3.0"
                className="h-9 w-auto object-contain shrink-0"
              />
              <div className="min-w-0 pl-2 border-l border-white/15">
                <span className="inline-block font-mono text-[9px] font-bold tracking-widest bg-[#D12730] px-1.5 py-0.5 rounded text-white uppercase">
                  ADMIN
                </span>
                <p className="text-[11px] text-white/70 font-medium truncate mt-0.5">CAM. Operator</p>
              </div>
            </Link>
            <button
              type="button"
              aria-label={isId ? 'Tutup navigasi' : 'Close navigation'}
              onClick={() => setSidebarOpen(false)}
              className="cam-icon-button md:hidden text-white/70 hover:text-white p-1.5 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 pt-5 pb-2">
            <span className="text-[10px] font-bold tracking-[0.12em] text-white/45 uppercase">
              {isId ? 'Menu Operator' : 'Operator Menu'}
            </span>
          </div>

          <nav className="px-3 space-y-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-colors ${
                    item.active
                      ? 'bg-[#FFD100] text-[#192642] font-bold shadow-xs'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="px-5 pt-6 pb-2">
            <span className="text-[10px] font-bold tracking-[0.12em] text-white/45 uppercase">
              {isId ? 'Aplikasi Terkait' : 'Workspaces'}
            </span>
          </div>

          <div className="px-3 space-y-1">
            <Link
              href="/photobooth"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-white/75 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Camera className="w-4 h-4 shrink-0 text-[#FFD100]" />
              <span>{isId ? 'Buka Bilik Foto' : 'Launch Photobooth'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 ml-auto opacity-60" />
            </Link>
            <Link
              href="/organizer"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-white/75 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Images className="w-4 h-4 shrink-0 text-[#7CA0E6]" />
              <span>{isId ? 'Studio Dokumentasi' : 'Event Documentation'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 ml-auto opacity-60" />
            </Link>
          </div>
        </div>

        {/* Bottom User Profile & Sign Out */}
        <div className="p-4 border-t border-white/10 bg-[#131E35] space-y-2.5">
          <Link
            href="/profile"
            className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/10 text-white transition-colors group"
          >
            <div className="w-9 h-9 rounded-xl bg-[#425D9A] text-white font-bold flex items-center justify-center text-sm overflow-hidden shrink-0">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                user.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate group-hover:text-[#FFD100] transition-colors">
                {user.name}
              </p>
              <p className="text-[10px] text-white/55 font-mono truncate">{user.role}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-white/45 group-hover:translate-x-0.5 transition-transform" />
          </Link>

          <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs text-white/65">
            <Link href="/" className="hover:text-white flex items-center gap-1 font-medium">
              <span>Website</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logoutUser();
                window.location.href = '/login';
              }}
              className="hover:text-red-300 flex items-center gap-1 font-medium cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>{isId ? 'Keluar' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#1B1C1F]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="min-h-16 px-4 sm:px-8 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label={isId ? 'Buka navigasi admin' : 'Open admin navigation'}
                onClick={() => setSidebarOpen(true)}
                className="cam-icon-button md:hidden !min-w-[38px] !min-h-[38px] w-[38px] h-[38px] rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] tracking-tight truncate">
                  {isId ? titleId : titleEn}
                </h1>
                {(subtitleId || subtitleEn) && (
                  <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] truncate hidden sm:block">
                    {isId ? subtitleId : subtitleEn}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {settings && (
                <Link
                  href="/portal/settings"
                  className="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#2B2B2B]/10 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#F3EDE2] dark:hover:bg-[#33363C] text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] transition-colors"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      settings.isPaid ? 'bg-[#3EC600]' : 'bg-[#425D9A]'
                    }`}
                  />
                  <span>
                    {settings.isPaid
                      ? `Berbayar · Rp ${(settings.price || 25000).toLocaleString('id-ID')}`
                      : isId ? 'Mode Gratis' : 'Free Mode'}
                  </span>
                </Link>
              )}

              <ThemeToggleButton />
              <LanguageSwitcher />

              {onRefresh && (
                <button
                  type="button"
                  onClick={() => void onRefresh()}
                  disabled={refreshing}
                  aria-label={isId ? 'Muat ulang data' : 'Refresh data'}
                  className="cam-icon-button !min-w-[38px] !min-h-[38px] w-[38px] h-[38px] rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#2B2B2B] dark:text-[#E3E3E3] transition-colors cursor-pointer disabled:opacity-50"
                  title={isId ? 'Muat Ulang Data' : 'Refresh Data'}
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              )}

              <Link
                href="/photobooth"
                className="px-3.5 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <span className="hidden xs:inline">{isId ? 'Buka Booth' : 'Open Booth'}</span>
                <span className="xs:hidden">Booth</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Mobile Quick Route Pill Bar */}
          <div className="md:hidden px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  item.active
                    ? 'bg-[#425D9A] text-white'
                    : 'bg-[#FAF7F0] text-[#2B2B2B]'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </header>

        <main id="main-content" className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {children({ user, settings, setSettings, isId })}
        </main>
      </div>
    </div>
  );
}

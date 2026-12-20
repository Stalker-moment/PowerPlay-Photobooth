'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  LogOut,
  QrCode,
  AlertCircle,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import PowerPlayBrandLogo from '../../components/PowerPlayBrandLogo';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import StudioLoader, { ButtonLoader } from '../../components/StudioLoader';
import {
  loginUser,
  forgotPassword,
  resetPassword,
  getCurrentUser,
  logoutUser,
  createSsoTicket,
  User,
} from '../../lib/api';

function LoginForm() {
  const { t, language } = useLanguage();
  const isId = language === 'id';
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedRedirect = searchParams.get('redirect');
  const urlResetToken = searchParams.get('resetToken') || searchParams.get('token');

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [activeUser, setActiveUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const safeRedirect =
    requestedRedirect && requestedRedirect.startsWith('/') && !requestedRedirect.startsWith('//')
      ? requestedRedirect
      : null;

  const registerHref = `/register${safeRedirect ? `?redirect=${encodeURIComponent(safeRedirect)}` : ''}`;

  React.useEffect(() => {
    if (urlResetToken) {
      router.replace(`/reset-password?token=${encodeURIComponent(urlResetToken)}`);
      return;
    }
    getCurrentUser()
      .then((user) => {
        if (user) {
          if (safeRedirect) {
            router.replace(safeRedirect);
            return;
          }
          setActiveUser(user);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, [safeRedirect, router, urlResetToken]);

  const destination = (user: User) => {
    if (safeRedirect) return safeRedirect;
    if (user.role === 'ADMIN' || user.role === 'ORGANIZER') return '/portal';
    return '/events';
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError(null);

    try {
      const auth = await loginUser(email, password);
      router.push(destination(auth.user));
    } catch (err: any) {
      setError(err.message || (isId ? 'Gagal masuk. Periksa kembali email dan sandi Anda.' : 'Sign in failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await forgotPassword(email);
      setSuccessMsg(res.message);
      if (res.debugToken) {
        router.push(`/reset-password?token=${encodeURIComponent(res.debugToken)}`);
      }
    } catch (err: any) {
      setError(err.message || (isId ? 'Gagal mengirim tautan pemulihan.' : 'Failed to request reset link.'));
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    'w-full h-12 bg-[#fffdf6] border-[1.5px] border-[#b49c74] rounded-lg text-[15px] font-medium text-[#17352f] placeholder-[#6b7a6e] transition-all focus:border-[#84254f] focus:ring-4 focus:ring-[#84254f]/15 focus:outline-none';

  return (
    <div className="min-h-screen bg-[#fff3d1] text-[#17352f] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Column: PowerPlay 3.0 Screenprint Showcase */}
      <aside className="hidden lg:flex lg:col-span-5 relative flex-col justify-between pp-teal-band !p-0 !border-0 text-[#fff5d1] overflow-hidden">
        <div className="pp-palette-bar shrink-0" aria-hidden="true" />

        <img
          src="/event/confetti-1.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute top-16 right-8 w-16 h-auto opacity-35"
        />
        <img
          src="/event/bunga.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -bottom-10 -right-10 w-48 h-auto opacity-[0.14]"
        />
        <img
          src="/event/frame-bawah.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute bottom-16 -left-8 w-56 h-auto opacity-20"
        />

        <div className="relative z-10 px-10 pt-8 flex items-center justify-between">
          <PowerPlayBrandLogo href="/" darkText={false} />
        </div>

        {/* Archival Photostrip Centerpiece */}
        <div className="relative z-10 px-10 py-8 flex flex-col items-center justify-center flex-1">
          <div className="w-[244px] bg-[#fffaf0] p-3 pb-4 rounded-lg border-[1.5px] border-[#4c4033] shadow-[7px_8px_0_rgba(14,51,50,0.65)] -rotate-1">
            <div className="pp-palette-bar rounded-t-[3px] mb-2.5" aria-hidden="true" />
            <div className="space-y-2">
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img
                  src="/photos/studio/gathering.jpg?v=20261217"
                  alt={isId ? 'Foto bersama angkatan Teknik Elektro UNS' : 'Teknik Elektro UNS cohort group photo'}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img
                  src="/photos/studio/friends.jpg?v=20261217"
                  alt={isId ? 'Foto bersama Divisi Humas PowerPlay 3.0' : 'PowerPlay 3.0 PR division group photo'}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img
                  src="/photos/studio/portrait.jpg?v=20261217"
                  alt={isId ? 'Foto bersama Divisi Fundraising PowerPlay 3.0' : 'PowerPlay 3.0 Fundraising division group photo'}
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
            <div className="mt-3 pt-2.5 border-t border-[#c4b18a] flex items-center justify-between text-[#17352f]">
              <span className="font-mono text-[9px] font-bold tracking-[0.14em] uppercase">
                POWERPLAY 3.0
              </span>
              <span className="font-mono text-[9px] text-[#84254f] font-bold">ELEKTRO UNS</span>
            </div>
          </div>

          <div className="mt-7 max-w-xs text-center">
            <p className="font-display text-2xl tracking-tight text-[#fff6d1] leading-snug">
              {isId
                ? 'Satu Irama. Satu Suara. Satu Warna.'
                : 'One Rhythm. One Voice. One Color.'}
            </p>
            <p className="text-xs text-[#dff0e6] mt-2 leading-relaxed">
              {isId
                ? 'Semua jepretan bilik foto dan dokumentasi acara, tersimpan rapi di satu akun.'
                : 'Every photobooth strip and event moment, neatly archived under one account.'}
            </p>
          </div>
        </div>

        <div className="relative z-10 px-10 pb-8 flex items-center justify-between text-[11px] text-[#cfe4d8] border-t border-[#fff5d1]/15 pt-5">
          <span>© 2026 PowerPlay 3.0 · CAM.</span>
          <span>Teknik Elektro UNS</span>
        </div>
      </aside>

      {/* Right Column: Dedicated Auth Workspace */}
      <div className="lg:col-span-7 flex flex-col min-h-screen">
        <div className="lg:hidden pp-palette-bar shrink-0" aria-hidden="true" />

        {/* Top Utility Bar */}
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-8 pt-5 pb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <PowerPlayBrandLogo href="/" compact />
            </div>
            <Link
              href="/"
              className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold text-[#48625a] hover:text-[#17352f] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isId ? 'Kembali ke beranda' : 'Back to home'}</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link
              href="/c"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-[1.5px] border-[#b49c74] bg-[#fffaf0] hover:bg-[#f7e7bf] text-xs font-bold text-[#17352f] transition-colors"
            >
              <QrCode className="w-3.5 h-3.5 text-[#84254f]" />
              <span>{isId ? 'Klaim QR' : 'Claim QR'}</span>
            </Link>
            <LanguageSwitcher />
          </div>
        </header>

        {/* Centered Form Card */}
        <main id="main-content" className="flex-1 flex items-center justify-center px-4 sm:px-8 py-6 sm:py-10">
          <div className="w-full max-w-[448px]">
            {checkingAuth ? (
              <StudioLoader
                variant="section"
                label={isId ? 'Memeriksa sesi akun…' : 'Checking your session…'}
                caption="PowerPlay 3.0 · CAM."
              />
            ) : activeUser ? (
              <div className="bg-[#fffaf0] rounded-2xl border-[1.5px] border-[#b49c74] p-6 sm:p-8 shadow-[0_8px_0_rgba(148,124,84,0.16)]">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#84254f]">
                  {isId ? 'Sesi Aktif' : 'Active Session'}
                </p>
                <h1 className="font-display text-2xl sm:text-[28px] text-[#17352f] tracking-tight mt-1.5">
                  {isId ? 'Anda sudah masuk' : 'Already signed in'}
                </h1>
                <p className="text-sm text-[#48625a] mt-1.5 leading-relaxed">
                  {isId
                    ? 'Akun Anda aktif di perangkat ini. Pilih tujuan di bawah untuk melanjutkan.'
                    : 'Your account is already signed in on this device.'}
                </p>

                <div className="my-6 p-4 rounded-xl bg-[#fff3d1] border border-[#c7b089] flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-full bg-[#174c48] text-[#fff6d1] flex items-center justify-center font-bold text-base overflow-hidden shrink-0">
                    {activeUser.avatarUrl ? (
                      <img src={activeUser.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      activeUser.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-[#17352f] truncate">{activeUser.name}</h2>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase bg-[#fffaf0] border border-[#b49c74] text-[#48625a] shrink-0">
                        {activeUser.role}
                      </span>
                    </div>
                    <p className="text-xs text-[#48625a] truncate mt-0.5">{activeUser.email}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Link
                    href="/profile"
                    className="pp-primary w-full h-11 px-4 !justify-between text-sm"
                  >
                    <span>{isId ? 'Buka Profil & Klaim Saya' : 'Open Profile & Claims'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <Link
                    href="/c"
                    className="w-full h-11 px-4 bg-[#fffdf6] hover:bg-[#f7e7bf] text-[#17352f] border-[1.5px] border-[#b49c74] rounded-lg text-sm font-bold flex items-center justify-between transition-colors"
                  >
                    <span>{isId ? 'Klaim Foto Photobooth' : 'Claim Photobooth Photos'}</span>
                    <QrCode className="w-4 h-4 text-[#84254f]" />
                  </Link>

                  <button
                    type="button"
                    onClick={async () => {
                      setLoading(true);
                      try {
                        const sso = await createSsoTicket('powerplay');
                        window.location.href = sso.ssoUrl;
                      } catch {
                        setError(isId ? 'Gagal menyambungkan SSO ke Web Utama.' : 'Failed to launch PowerPlay SSO.');
                        setLoading(false);
                      }
                    }}
                    disabled={loading}
                    className="w-full h-11 px-4 bg-[#fffdf6] hover:bg-[#f7e7bf] text-[#17352f] border-[1.5px] border-[#b49c74] rounded-lg text-sm font-bold flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span>{isId ? 'Buka Web PowerPlay' : 'Open PowerPlay Web'}</span>
                    <ArrowRight className="w-4 h-4 text-[#84254f]" />
                  </button>

                  {(activeUser.role === 'ADMIN' || activeUser.role === 'ORGANIZER') && (
                    <Link
                      href="/portal"
                      className="w-full h-11 px-4 bg-[#fffdf6] hover:bg-[#f7e7bf] text-[#17352f] border-[1.5px] border-[#b49c74] rounded-lg text-sm font-bold flex items-center justify-between transition-colors"
                    >
                      <span>{isId ? 'Buka Portal Pengelola' : 'Open Staff Portal'}</span>
                      <ArrowRight className="w-4 h-4 text-[#48625a]" />
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      setLoading(true);
                      try {
                        await logoutUser();
                        setActiveUser(null);
                      } catch {} finally {
                        setLoading(false);
                      }
                    }}
                    disabled={loading}
                    className="w-full h-11 px-4 mt-2 bg-transparent hover:bg-[#fbe7eb] text-[#84254f] border-[1.5px] border-[#d385a3] rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {loading ? <ButtonLoader /> : <LogOut className="w-3.5 h-3.5" />}
                    <span>{isId ? 'Keluar / Ganti Akun' : 'Sign Out / Switch Account'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[#fffaf0] rounded-2xl border-[1.5px] border-[#b49c74] shadow-[0_8px_0_rgba(148,124,84,0.16)] overflow-hidden">
                <div className="pp-palette-bar" aria-hidden="true" />
                <div className="p-6 sm:p-8">
                  {safeRedirect && safeRedirect.startsWith('/c') && (
                    <div className="mb-5 p-3.5 rounded-xl bg-[#fff3d1] border border-[#c7b089] flex items-start gap-3 text-xs text-[#17352f]">
                      <QrCode className="w-4 h-4 text-[#84254f] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">
                        {isId
                          ? 'Sesi klaim photobooth Anda sudah siap. Masuk untuk langsung membuka galeri foto & video.'
                          : 'Your photobooth claim session is ready. Sign in to unlock your photos and clips.'}
                      </span>
                    </div>
                  )}

                  {/* Editorial Heading */}
                  <div className="mb-6">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#84254f]">
                      {mode === 'forgot'
                        ? (isId ? 'Pemulihan Akun' : 'Account Recovery')
                        : 'PowerPlay 3.0 · CAM.'}
                    </p>
                    <h1 className="font-display text-[28px] sm:text-[32px] text-[#17352f] tracking-tight leading-[1.14] mt-1">
                      {mode === 'forgot'
                        ? (isId ? 'Lupa kata sandi?' : 'Forgot your password?')
                        : (isId ? 'Masuk ke akun Anda' : 'Sign in to your account')}
                    </h1>
                    <p className="text-sm text-[#48625a] mt-1.5 leading-relaxed">
                      {mode === 'forgot'
                        ? (isId
                            ? 'Masukkan email terdaftar untuk menerima tautan pemulihan kata sandi di kotak masuk Anda.'
                            : 'Enter your registered email to receive a password recovery link in your inbox.')
                        : (isId
                            ? 'Masuk 1 klik dengan akun Google untuk langsung pakai Cari Foto Wajah AI, atau gunakan akun PowerPlay Anda.'
                            : 'Sign in in 1 click with Google to use AI Face Photo Search, or use your PowerPlay account.')}
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="mb-5 p-3.5 rounded-xl bg-[#fbe7eb] border border-[#d385a3] text-[#84254f] text-xs font-semibold flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-[#84254f] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{t(error)}</span>
                    </div>
                  )}

                  {successMsg && (
                    <div
                      role="status"
                      className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{successMsg}</span>
                    </div>
                  )}

                  {mode === 'login' && (
                    <>
                      <GoogleAuthButton
                        onSuccess={(auth) => router.push(destination(auth.user))}
                        onError={(msg) => setError(msg)}
                        text={isId ? 'Masuk / Daftar Otomatis dengan Google' : 'Continue with Google'}
                      />
                      <p className="mt-2 text-[11.5px] text-center text-[#48625a] leading-snug">
                        {isId
                          ? 'Belum punya akun PowerPlay? Langsung pakai Google — otomatis terdaftar untuk deteksi wajah & unduh foto.'
                          : 'New here? Sign in directly with Google — auto-registered for AI face search & downloads.'}
                      </p>

                      <div className="relative my-5 text-center">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-[#c7b089]/70" />
                        </div>
                        <span className="relative px-3 bg-[#fffaf0] text-xs font-semibold text-[#5a6d65]">
                          {isId ? 'atau dengan email' : 'or continue with email'}
                        </span>
                      </div>

                      <form onSubmit={handleLoginSubmit} className="space-y-4">
                        <div>
                          <label htmlFor="email" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                            {isId ? 'Alamat email' : 'Email address'}
                          </label>
                          <div className="relative">
                            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#5a6d65] pointer-events-none" />
                            <input
                              id="email"
                              type="email"
                              required
                              autoComplete="email"
                              placeholder="nama@email.com"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              className={`${inputBase} pl-10 pr-4`}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label htmlFor="password" className="text-[13px] font-bold text-[#17352f]">
                              {isId ? 'Kata sandi' : 'Password'}
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setSuccessMsg(null);
                                setMode('forgot');
                              }}
                              className="text-xs font-bold text-[#84254f] hover:underline transition-colors cursor-pointer"
                            >
                              {isId ? 'Lupa sandi?' : 'Forgot password?'}
                            </button>
                          </div>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#5a6d65] pointer-events-none" />
                            <input
                              id="password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              autoComplete="current-password"
                              placeholder="••••••••"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className={`${inputBase} pl-10 pr-12`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="cam-icon-button absolute right-1.5 top-1/2 -translate-y-1/2 text-[#48625a] hover:text-[#17352f] cam-password-toggle"
                              aria-label={t(showPassword ? 'Hide password' : 'Show password')}
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="pp-primary w-full h-12 mt-2 disabled:opacity-50 cursor-pointer"
                        >
                          {loading ? (
                            <>
                              <ButtonLoader className="text-[#f7c65b]" />
                              <span>{isId ? 'Memverifikasi…' : 'Signing in…'}</span>
                            </>
                          ) : (
                            <>
                              <span>{isId ? 'Masuk' : 'Sign in'}</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </form>
                    </>
                  )}

                  {mode === 'forgot' && (
                    <form onSubmit={handleForgotSubmit} className="space-y-4">
                      <div>
                        <label htmlFor="forgot-email" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                          {isId ? 'Email terdaftar' : 'Registered email'}
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#5a6d65] pointer-events-none" />
                          <input
                            id="forgot-email"
                            type="email"
                            required
                            placeholder="nama@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={`${inputBase} pl-10 pr-4`}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || !email}
                        className="pp-primary w-full h-12 disabled:opacity-50 cursor-pointer"
                      >
                        {loading ? (
                          <ButtonLoader className="text-[#f7c65b]" />
                        ) : (
                          <span>{isId ? 'Kirim instruksi pemulihan' : 'Send recovery instructions'}</span>
                        )}
                      </button>

                      <div className="pt-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setSuccessMsg(null);
                            setMode('login');
                          }}
                          className="text-xs font-bold text-[#48625a] hover:text-[#17352f] hover:underline cursor-pointer"
                        >
                          {isId ? 'Kembali ke halaman masuk' : 'Back to sign in'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Legal Footer */}
        <footer className="w-full max-w-2xl mx-auto px-5 sm:px-8 pb-6 pt-2 text-center text-xs text-[#48625a]">
          <span>{isId ? 'Dengan masuk, Anda menyetujui ' : 'By continuing, you agree to our '}</span>
          <Link href="/terms" className="underline font-semibold hover:text-[#84254f]">
            {isId ? 'Ketentuan Layanan' : 'Terms'}
          </Link>
          <span>{isId ? ' dan ' : ' and '}</span>
          <Link href="/privacy" className="underline font-semibold hover:text-[#84254f]">
            {isId ? 'Kebijakan Privasi' : 'Privacy Policy'}
          </Link>
          <span>.</span>
        </footer>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <StudioLoader
          variant="fullscreen"
          label="PowerPlay 3.0 · CAM."
          caption="Menyiapkan halaman masuk…"
        />
      }
    >
      <LoginForm />
    </Suspense>
  );
}

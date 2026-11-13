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
  Loader2,
  KeyRound,
  Sparkles,
  Camera,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { loginUser, forgotPassword, resetPassword, User } from '../../lib/api';

function LoginForm() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedRedirect = searchParams.get('redirect');

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const destination = (user: User) => {
    if (requestedRedirect && requestedRedirect.startsWith('/') && !requestedRedirect.startsWith('//')) {
      return requestedRedirect;
    }
    if (user.role === 'ADMIN' || user.role === 'ORGANIZER') {
      return '/portal';
    }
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
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError(null);

    try {
      const res = await forgotPassword(email);
      setSuccessMsg(res.message);
      if (res.debugToken) {
        setResetToken(res.debugToken);
        setMode('reset');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to request reset token');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken || !newPassword) return;
    setLoading(true);
    setError(null);

    try {
      const res = await resetPassword(resetToken, newPassword);
      setSuccessMsg(res.message);
      setTimeout(() => {
        setMode('login');
        setSuccessMsg(null);
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cam-auth-page min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col justify-between">
      {/* Powerplay Branded Header */}
      <header className="h-14 shrink-0 px-4 sm:px-6 flex items-center justify-between border-b-2 border-[#233958] bg-[#FFCF36] shadow-xs sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="CAM. home" className="flex items-center gap-2 group">
            <span className="w-8 h-8 rounded-lg bg-[#233958] text-[#FFCF36] font-mono text-sm font-black flex items-center justify-center tracking-tighter shadow-[1px_1px_0_#233958]">
              CAM.
            </span>
            <span className="text-xs sm:text-sm font-black tracking-tight uppercase text-[#233958]">
              Powerplay 3.0 · Auth
            </span>
          </Link>
        </div>
        <div className="flex items-center gap-4">
          <LanguageSwitcher />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFFDF7] text-xs font-bold transition-all shadow-[2px_2px_0_#233958]"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#233958]" />
            <span>{language === 'id' ? 'Beranda' : 'Home'}</span>
          </Link>
        </div>
      </header>

      {/* Main Container - Studio Ticket Layout */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 py-10 sm:py-16">
        <div className="relative w-full max-w-4xl bg-[#FFFAF0] rounded-3xl shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          
          {/* Left Column: Interactive Form */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between">
            <div>
              {/* Header Titles */}
              <div className="mb-6">
                <span className="text-[10px] font-mono tracking-widest text-[#233958] bg-[#FFCF36] border border-[#233958] px-2.5 py-0.5 rounded-full uppercase font-black">
                  {mode === 'forgot'
                    ? (language === 'id' ? 'PEMULIHAN AKUN' : 'ACCOUNT RECOVERY')
                    : mode === 'reset'
                    ? (language === 'id' ? 'ATUR ULANG KATA SANDI' : 'RESET PASSWORD')
                    : (language === 'id' ? 'MASUK KE PLATFORM' : 'WELCOME BACK')}
                </span>
                <h1 className="text-2xl sm:text-3xl font-black text-[#233958] tracking-tight mt-2.5">
                  {mode === 'forgot'
                    ? (language === 'id' ? 'Lupa Kata Sandi?' : 'Forgot Password?')
                    : mode === 'reset'
                    ? (language === 'id' ? 'Masukkan Sandi Baru' : 'Create New Password')
                    : (language === 'id' ? 'Masuk ke Akun CAM.' : 'Sign in to CAM.')}
                </h1>
                <p className="text-xs font-bold text-[#233958]/70 mt-1.5 leading-relaxed">
                  {mode === 'forgot'
                    ? (language === 'id' ? 'Masukkan email terdaftar Anda untuk menerima instruksi pemulihan.' : 'Enter your registered email to receive reset instructions.')
                    : mode === 'reset'
                    ? (language === 'id' ? 'Buat kata sandi baru untuk mengamankan akun Anda.' : 'Set a new secure password for your account.')
                    : (language === 'id' ? 'Gunakan Google OAuth atau email & kata sandi Anda.' : 'Sign in with verified Google OAuth or your email credentials.')}
                </p>
              </div>

              {error && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold shadow-2xs">
                  {t(error)}
                </div>
              )}

              {successMsg && (
                <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-500 text-emerald-800 text-xs font-bold shadow-2xs">
                  {successMsg}
                </div>
              )}

              {mode === 'login' && (
                <>
                  {/* Google Sign In Button */}
                  <div className="mb-5">
                    <GoogleAuthButton
                      onSuccess={(auth) => router.push(destination(auth.user))}
                      onError={(msg) => setError(msg)}
                      text={language === 'id' ? 'Masuk Cepat dengan Google' : 'Sign in with Google'}
                    />
                  </div>

                  <div className="relative my-6 text-center">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t-2 border-[#233958]/15" />
                    </div>
                    <span className="relative px-3 bg-[#FFFAF0] text-[11px] font-mono text-[#233958]/70 uppercase tracking-wider font-bold">
                      {language === 'id' ? 'atau dengan email' : 'or with email'}
                    </span>
                  </div>

                  {/* Email + Password Form */}
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="email" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                        {language === 'id' ? 'Alamat Email' : 'Email Address'}
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                        <input
                          id="email"
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="nama@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="password" className="text-xs font-black text-[#233958] uppercase tracking-wide">
                          {language === 'id' ? 'Kata Sandi' : 'Password'}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setSuccessMsg(null);
                            setMode('forgot');
                          }}
                          className="text-[11px] font-bold text-[#233958] hover:underline transition-colors"
                        >
                          {language === 'id' ? 'Lupa kata sandi?' : 'Forgot password?'}
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                        <input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#233958]/50 hover:text-[#233958] p-0.5"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || !email || !password}
                      className="w-full mt-2 py-3.5 px-4 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all border-2 border-[#233958] shadow-[3px_3px_0_#233958] active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#FFCF36]" />
                          <span>{language === 'id' ? 'Memverifikasi…' : 'Signing in…'}</span>
                        </>
                      ) : (
                        <>
                          <span>{language === 'id' ? 'Masuk ke Akun' : 'Sign In'}</span>
                          <ArrowRight className="w-4 h-4 text-[#FFCF36]" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Switch to Register */}
                  <div className="mt-6 pt-5 border-t-2 border-[#233958]/15 text-center">
                    <p className="text-xs font-bold text-[#233958]/80">
                      {language === 'id' ? 'Belum punya akun CAM.?' : "Don't have a CAM. account yet?"}{' '}
                      <Link
                        href={`/register?redirect=${encodeURIComponent(requestedRedirect?.startsWith('/') && !requestedRedirect.startsWith('//') ? requestedRedirect : '/')}`}
                        className="font-black text-[#233958] underline ml-1"
                      >
                        {language === 'id' ? 'Daftar sekarang' : 'Register now'}
                      </Link>
                    </p>
                  </div>
                </>
              )}

              {mode === 'forgot' && (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Email Akun Terdaftar' : 'Registered Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        placeholder="nama@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !email}
                    className="w-full py-3.5 px-4 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-[3px_3px_0_#233958] disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin text-[#FFCF36]" /> : <span>{language === 'id' ? 'Kirim Token Pemulihan' : 'Send Reset Token'}</span>}
                  </button>

                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setSuccessMsg(null);
                        setMode('login');
                      }}
                      className="text-xs font-bold text-[#233958] underline"
                    >
                      {language === 'id' ? 'Kembali ke halaman masuk' : 'Back to sign in'}
                    </button>
                  </div>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="reset-token" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Token Pemulihan (64 karakter)' : 'Reset Token'}
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="reset-token"
                        type="text"
                        required
                        placeholder="Paste token di sini"
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs text-[#233958] font-mono placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-pw" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Kata Sandi Baru' : 'New Password'}
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="new-pw"
                        type="password"
                        required
                        minLength={6}
                        placeholder="Minimal 6 karakter"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !resetToken || !newPassword}
                    className="w-full py-3.5 px-4 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-[3px_3px_0_#233958] disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin text-[#FFCF36]" /> : <span>{language === 'id' ? 'Simpan Sandi Baru' : 'Save New Password'}</span>}
                  </button>

                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setSuccessMsg(null);
                        setMode('login');
                      }}
                      className="text-xs font-bold text-[#233958] underline"
                    >
                      {language === 'id' ? 'Batal dan kembali' : 'Cancel and back'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Privacy & Terms Note */}
            <div className="mt-8 pt-4 border-t-2 border-[#233958]/15 text-center">
              <p className="text-[11px] font-bold text-[#233958]/70">
                {language === 'id' ? 'Dengan masuk, Anda menyetujui' : 'By signing in, you agree to our'}{' '}
                <Link href="/terms" className="underline hover:text-[#233958]">
                  {language === 'id' ? 'Ketentuan Layanan' : 'Terms'}
                </Link>{' '}
                {language === 'id' ? 'dan' : 'and'}{' '}
                <Link href="/privacy" className="underline hover:text-[#233958]">
                  {language === 'id' ? 'Kebijakan Privasi' : 'Privacy Policy'}
                </Link>.
              </p>
            </div>
          </div>

          {/* Right Column: Studio Art & Feature Showcase */}
          <div className="lg:col-span-5 bg-[#47A4A6] border-t-2 lg:border-t-0 lg:border-l-2 border-dashed border-[#233958] p-6 sm:p-8 flex flex-col items-center justify-between relative overflow-hidden">
            {/* Sticker Badge */}
            <div className="self-end mb-4">
              <span className="inline-block bg-[#FFCF36] text-[#233958] border-2 border-[#233958] rounded-full px-3.5 py-1 font-mono font-black text-xs rotate-6 shadow-[2px_2px_0_#233958]">
                JEPRET! ✦
              </span>
            </div>

            {/* Retro 3-Cut Photo Strip Graphic */}
            <div className="w-full max-w-[200px] bg-[#FFCF36] p-2.5 rounded-xl border-2 border-[#233958] shadow-[6px_6px_0_#233958] rotate-2 flex flex-col gap-2 my-auto">
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/studio/gathering.jpg" alt="Gathering" className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/studio/friends.jpg" alt="Friends" className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/studio/portrait.jpg" alt="Portrait" className="w-full h-full object-cover" />
              </div>
              <div className="pt-1 text-center border-t border-[#233958]/30">
                <span className="block font-mono text-[9px] font-black text-[#233958] tracking-widest uppercase">
                  CAM. PHOTO CLUB
                </span>
              </div>
            </div>

            {/* Feature Perks Highlights */}
            <div className="w-full mt-6 bg-[#FFFAF0] p-4 rounded-2xl border-2 border-[#233958] shadow-[3px_3px_0_#233958] text-xs text-[#233958] space-y-2">
              <div className="flex items-center gap-2 font-black">
                <Camera className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Photobooth Digital & Fisik' : 'Digital & Print Photobooth'}</span>
              </div>
              <div className="flex items-center gap-2 font-black">
                <Sparkles className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Pencarian Wajah Cerdas (AI)' : 'Smart AI Face Photo Matching'}</span>
              </div>
              <div className="flex items-center gap-2 font-black">
                <ShieldCheck className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Privasi Terlindungi & Aman' : 'Data Privacy & Security'}</span>
              </div>
            </div>

            {/* Studio Note */}
            <span className="font-mono text-[10px] font-black text-[#233958] tracking-widest uppercase mt-4">
              POWERPLAY 3.0 · BY CAM.
            </span>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="py-6 text-center text-xs font-mono font-bold text-[#233958] border-t-2 border-[#233958] bg-[#FFF5DC]">
        <p>CAM. · POWERPLAY 3.0 · AUTHENTICATION PLATFORM</p>
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FFF5DC] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#233958]" /></div>}>
      <LoginForm />
    </Suspense>
  );
}

'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, Loader2, KeyRound } from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { loginUser, forgotPassword, resetPassword, User as UserType } from '../../lib/api';

function LoginForm() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedRedirect = searchParams.get('redirect');
  const destination = (user: UserType) => requestedRedirect?.startsWith('/') && !requestedRedirect.startsWith('//') && !requestedRedirect.includes('\\')
    ? requestedRedirect : ['ADMIN', 'ORGANIZER'].includes(user.role || '') ? '/portal' : '/';

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Password reset state
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    setLoading(true);
    setError(null);

    try {
      const auth = await loginUser(email, password);
      router.push(destination(auth.user));
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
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
        setResetToken(res.debugToken);
      }
      setMode('reset');
    } catch (err: any) {
      setError(err.message || 'Failed to request reset instructions');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken || !newPassword) return;

    setLoading(true);
    setError(null);
    setSuccessMsg(null);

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
    <div className="cam-auth-page min-h-screen bg-[#F3F7FC] text-[#223751] flex flex-col justify-between">
      {/* Top Header */}
      <header className="border-b border-[#223751]/10 bg-white/80 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" aria-label="CAM. home" className="flex items-baseline gap-2 text-[#223751] font-bold text-xl tracking-tight">
            <span>CAM.</span>
            <span className="text-xs font-normal text-gray-500 hidden sm:inline">Capture at moment</span>
          </Link>
          <div className="flex items-center gap-4">
            <LanguageSwitcher />
            <Link
              href="/"
              className="text-xs font-semibold text-[#5076AE] hover:text-[#223751] flex items-center gap-1.5 transition-colors px-3 py-1.5 rounded-full hover:bg-gray-100"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Kembali ke Beranda' : 'Back to Home'}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 py-12">
        <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#223751]/10 overflow-hidden">
          {/* Top Vermilion Accent Stripe */}
          <div className="h-1.5 w-full bg-[#D6705B]" />

          <div className="p-6 sm:p-8">
            {/* Header Titles */}
            <div className="mb-6">
              <span className="text-[10px] font-mono tracking-widest text-[#D6705B] uppercase font-bold">
                {mode === 'forgot'
                  ? (language === 'id' ? 'PEMULIHAN AKUN' : 'ACCOUNT RECOVERY')
                  : mode === 'reset'
                  ? (language === 'id' ? 'ATUR ULANG KATA SANDI' : 'RESET PASSWORD')
                  : (language === 'id' ? 'MASUK KE PLATFORM' : 'WELCOME BACK')}
              </span>
              <h1 className="text-2xl font-serif font-bold text-[#223751] tracking-tight mt-1">
                {mode === 'forgot'
                  ? (language === 'id' ? 'Lupa Kata Sandi?' : 'Forgot Password?')
                  : mode === 'reset'
                  ? (language === 'id' ? 'Masukkan Sandi Baru' : 'Create New Password')
                  : (language === 'id' ? 'Masuk ke Akun CAM.' : 'Sign in to CAM.')}
              </h1>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                {mode === 'forgot'
                  ? (language === 'id' ? 'Masukkan email terdaftar Anda untuk menerima instruksi pemulihan.' : 'Enter your registered email to receive reset instructions.')
                  : mode === 'reset'
                  ? (language === 'id' ? 'Buat kata sandi baru untuk mengamankan akun Anda.' : 'Set a new secure password for your account.')
                  : (language === 'id' ? 'Gunakan Google OAuth atau email & kata sandi Anda.' : 'Sign in with verified Google OAuth or your email credentials.')}
              </p>
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {t(error)}
              </div>
            )}

            {successMsg && (
              <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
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
                    text={language === 'id' ? 'Masuk dengan Google' : 'Sign in with Google'}
                  />
                </div>

                <div className="relative my-6 text-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-200" />
                  </div>
                  <span className="relative px-3 bg-white text-[11px] font-mono text-gray-400 uppercase tracking-wider">
                    {language === 'id' ? 'atau dengan email' : 'or with email'}
                  </span>
                </div>

                {/* Email + Password Form */}
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="email" className="block text-xs font-bold text-[#223751] mb-1.5">
                      {language === 'id' ? 'Alamat Email' : 'Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        id="email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="nama@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="password" className="text-xs font-bold text-[#223751]">
                        {language === 'id' ? 'Kata Sandi' : 'Password'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setSuccessMsg(null);
                          setMode('forgot');
                        }}
                        className="text-[11px] text-[#5076AE] hover:text-[#223751] hover:underline transition-colors"
                      >
                        {language === 'id' ? 'Lupa kata sandi?' : 'Forgot password?'}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !email || !password}
                    className="w-full mt-2 py-3 px-4 bg-[#223751] hover:bg-[#5076AE] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{language === 'id' ? 'Memverifikasi…' : 'Signing in…'}</span>
                      </>
                    ) : (
                      <>
                        <span>{language === 'id' ? 'Masuk ke Akun' : 'Sign In'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {/* Switch to Register */}
                <div className="mt-6 pt-5 border-t border-gray-100 text-center">
                  <p className="text-xs text-gray-600">
                    {language === 'id' ? 'Belum punya akun CAM.?' : "Don't have a CAM. account yet?"}{' '}
                    <Link
                      href={`/register?redirect=${encodeURIComponent(requestedRedirect?.startsWith('/') && !requestedRedirect.startsWith('//') ? requestedRedirect : '/')}`}
                      className="font-bold text-[#5076AE] hover:text-[#223751] underline ml-1"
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
                  <label htmlFor="forgot-email" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Email Akun Terdaftar' : 'Registered Email Address'}
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      placeholder="nama@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !email}
                  className="w-full py-3 px-4 bg-[#D6705B] hover:bg-[#c35c47] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>{language === 'id' ? 'Kirim Token Pemulihan' : 'Send Reset Token'}</span>}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMsg(null);
                      setMode('login');
                    }}
                    className="text-xs text-gray-500 hover:text-[#223751] underline"
                  >
                    {language === 'id' ? 'Kembali ke halaman masuk' : 'Back to sign in'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reset-token" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Token Pemulihan (64 karakter)' : 'Reset Token'}
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="reset-token"
                      type="text"
                      required
                      placeholder="Paste token di sini"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] font-mono placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="new-pw" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Kata Sandi Baru' : 'New Password'}
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="new-pw"
                      type="password"
                      required
                      minLength={6}
                      placeholder="Minimal 6 karakter"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !resetToken || !newPassword}
                  className="w-full py-3 px-4 bg-[#223751] hover:bg-[#5076AE] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>{language === 'id' ? 'Simpan Sandi Baru' : 'Save New Password'}</span>}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccessMsg(null);
                      setMode('login');
                    }}
                    className="text-xs text-gray-500 hover:text-[#223751] underline"
                  >
                    {language === 'id' ? 'Batal dan kembali' : 'Cancel and back'}
                  </button>
                </div>
              </form>
            )}

            {/* Privacy & Terms Note */}
            <div className="mt-6 pt-4 border-t border-gray-100 text-center">
              <p className="text-[11px] text-gray-500">
                {language === 'id' ? 'Dengan masuk, Anda menyetujui' : 'By signing in, you agree to our'}{' '}
                <Link href="/terms" className="underline hover:text-[#223751]">
                  {language === 'id' ? 'Ketentuan Layanan' : 'Terms'}
                </Link>{' '}
                {language === 'id' ? 'dan' : 'and'}{' '}
                <Link href="/privacy" className="underline hover:text-[#223751]">
                  {language === 'id' ? 'Kebijakan Privasi' : 'Privacy Policy'}
                </Link>.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-6 text-center text-xs text-gray-500 border-t border-[#223751]/10 bg-white/50">
        <p>© 2026 CAM. — Capture at Moment. Mahasiswa Teknik Elektro UNS.</p>
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F3F7FC] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#5076AE]" /></div>}>
      <LoginForm />
    </Suspense>
  );
}

'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  User as UserIcon,
  Phone,
  Calendar,
  ArrowRight,
  ArrowLeft,
  QrCode,
  LogOut,
  AlertCircle,
  ChevronDown,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import PowerPlayBrandLogo from '../../components/PowerPlayBrandLogo';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import StudioLoader, { ButtonLoader } from '../../components/StudioLoader';
import { registerUser, getCurrentUser, logoutUser, User } from '../../lib/api';

function RegisterForm() {
  const { t, language } = useLanguage();
  const isId = language === 'id';
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get('redirect');
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : null;
  const redirectUrl = safeRedirect || '/events';
  const loginHref = `/login${safeRedirect ? `?redirect=${encodeURIComponent(safeRedirect)}` : ''}`;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER' | 'UNDISCLOSED'>('UNDISCLOSED');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bio, setBio] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [showOptional, setShowOptional] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeUser, setActiveUser] = useState<User | null>(null);

  React.useEffect(() => {
    getCurrentUser()
      .then((u) => {
        if (u) setActiveUser(u);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) return;

    if (!agreeTerms) {
      setError(
        isId
          ? 'Harap setujui Ketentuan Penggunaan dan Kebijakan Privasi.'
          : 'Please accept the Terms of Use and Privacy Policy.'
      );
      return;
    }

    if (password.length < 6) {
      setError(isId ? 'Kata sandi minimal 6 karakter.' : 'Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError(isId ? 'Konfirmasi kata sandi tidak cocok.' : 'Passwords do not match.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await registerUser(name, email, password, {
        phoneNumber: phoneNumber || null,
        gender: gender !== 'UNDISCLOSED' ? gender : null,
        dateOfBirth: dateOfBirth || null,
        bio: bio || null,
        role: 'ATTENDEE',
      });
      router.push(redirectUrl);
    } catch (err: any) {
      setError(err.message || (isId ? 'Pendaftaran gagal. Silakan coba lagi.' : 'Registration failed.'));
    } finally {
      setLoading(false);
    }
  };

  const inputBase =
    'w-full h-11 bg-[#fffdf6] border-[1.5px] border-[#b49c74] rounded-lg text-[15px] font-medium text-[#17352f] placeholder-[#6b7a6e] transition-all focus:border-[#84254f] focus:ring-4 focus:ring-[#84254f]/15 focus:outline-none';

  return (
    <div className="min-h-screen bg-[#fff3d1] text-[#17352f] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Column: PowerPlay 3.0 Screenprint Showcase */}
      <aside className="hidden lg:flex lg:col-span-5 relative flex-col justify-between pp-teal-band !p-0 !border-0 text-[#fff5d1] overflow-hidden">
        <div className="pp-palette-bar shrink-0" aria-hidden="true" />
        <img
          src="/event/confetti-2.png"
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
          src="/event/frame-atas.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute bottom-16 -left-8 w-56 h-auto opacity-20"
        />

        <div className="relative z-10 px-10 pt-8">
          <PowerPlayBrandLogo href="/" darkText={false} />
        </div>

        <div className="relative z-10 px-10 py-8 flex flex-col items-center justify-center flex-1">
          <div className="w-[244px] bg-[#fffaf0] p-3 pb-4 rounded-lg border-[1.5px] border-[#4c4033] shadow-[7px_8px_0_rgba(14,51,50,0.65)] rotate-1">
            <div className="pp-palette-bar rounded-t-[3px] mb-2.5" aria-hidden="true" />
            <div className="space-y-2">
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img src="/photos/studio/night.jpg?v=20261217" alt={isId ? 'Foto bersama The Performers PowerPlay 3.0' : 'PowerPlay 3.0 The Performers group photo'} className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img src="/photos/studio/friends.jpg?v=20261217" alt={isId ? 'Foto bersama Divisi Humas PowerPlay 3.0' : 'PowerPlay 3.0 PR division group photo'} className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[16/10] rounded-[4px] overflow-hidden bg-[#f5e8c2]">
                <img src="/photos/studio/gathering.jpg?v=20261217" alt={isId ? 'Foto bersama angkatan Teknik Elektro UNS' : 'Teknik Elektro UNS cohort group photo'} className="w-full h-full object-cover" />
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
                ? 'Satu akun untuk semua momen Anda.'
                : 'One account for every moment.'}
            </p>
            <p className="text-xs text-[#dff0e6] mt-2 leading-relaxed">
              {isId
                ? 'Buka galeri dokumentasi acara, temukan foto wajahmu lewat swafoto, dan klaim hasil photobooth.'
                : 'Unlock event galleries, find your photos with a selfie, and keep your booth prints.'}
            </p>
          </div>
        </div>

        <div className="relative z-10 px-10 pb-8 flex items-center justify-between text-[11px] text-[#cfe4d8] border-t border-[#fff5d1]/15 pt-5">
          <span>© 2026 PowerPlay 3.0 · CAM.</span>
          <span>Teknik Elektro UNS</span>
        </div>
      </aside>

      {/* Right Column: Dedicated Registration Workspace */}
      <div className="lg:col-span-7 flex flex-col min-h-screen">
        <div className="lg:hidden pp-palette-bar shrink-0" aria-hidden="true" />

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

        <main id="main-content" className="flex-1 flex items-center justify-center px-4 sm:px-8 py-6 sm:py-10">
          <div className="w-full max-w-[512px]">
            {activeUser && (
              <div className="mb-5 p-4 rounded-xl bg-[#fffaf0] border-[1.5px] border-[#b49c74] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#84254f]">
                    {isId ? 'Anda sedang masuk sebagai' : 'Signed in as'}
                  </p>
                  <p className="text-sm font-bold text-[#17352f] truncate">
                    {activeUser.name} ({activeUser.email})
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={redirectUrl.startsWith('/c') ? redirectUrl : '/profile'}
                    className="px-3.5 py-2 rounded-lg bg-[#84254f] text-[#fff8dd] text-xs font-bold"
                  >
                    {redirectUrl.startsWith('/c')
                      ? (isId ? 'Lanjut klaim' : 'Continue')
                      : (isId ? 'Buka profil' : 'Open profile')}
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      await logoutUser();
                      setActiveUser(null);
                    }}
                    className="p-2 rounded-lg border border-[#d385a3] bg-[#fbe7eb] text-[#84254f] hover:bg-[#f5d0da] cursor-pointer"
                    title={isId ? 'Keluar untuk mendaftar akun baru' : 'Sign out to register a new account'}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="bg-[#fffaf0] rounded-2xl border-[1.5px] border-[#b49c74] shadow-[0_8px_0_rgba(148,124,84,0.16)] overflow-hidden">
              <div className="pp-palette-bar" aria-hidden="true" />
              <div className="p-6 sm:p-8">
                {/* Dedicated Page Switcher: Masuk | Daftar */}
                <div className="grid grid-cols-2 gap-1.5 p-1 mb-6 rounded-xl bg-[#f3e6c2] border border-[#c7b089]">
                  <Link
                    href={loginHref}
                    className="h-9 rounded-lg text-[#48625a] hover:text-[#17352f] hover:bg-[#fffaf0]/70 text-xs font-bold flex items-center justify-center transition-colors"
                  >
                    {isId ? 'Masuk' : 'Sign in'}
                  </Link>
                  <span
                    aria-current="page"
                    className="h-9 rounded-lg bg-[#84254f] text-[#fff8dd] text-xs font-bold flex items-center justify-center shadow-xs"
                  >
                    {isId ? 'Daftar Akun' : 'Create account'}
                  </span>
                </div>

                {redirectUrl.startsWith('/c') && (
                  <div className="mb-5 p-3.5 rounded-xl bg-[#fff3d1] border border-[#c7b089] flex items-start gap-3 text-xs text-[#17352f]">
                    <QrCode className="w-4 h-4 text-[#84254f] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {isId
                        ? 'Buat akun sekali untuk langsung menyimpan foto & video sesi photobooth Anda.'
                        : 'Create an account to unlock and save your photobooth session media.'}
                    </span>
                  </div>
                )}

                <div className="mb-6">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#84254f]">
                    {isId ? 'Pendaftaran Akun · PowerPlay 3.0' : 'Create Account · PowerPlay 3.0'}
                  </p>
                  <h1 className="font-display text-[28px] sm:text-[32px] text-[#17352f] tracking-tight leading-[1.14] mt-1">
                    {isId ? 'Buat akun baru' : 'Join PowerPlay 3.0'}
                  </h1>
                  <p className="text-sm text-[#48625a] mt-1.5 leading-relaxed">
                    {isId
                      ? 'Akses galeri dokumentasi acara, temukan foto wajahmu, dan simpan hasil photobooth.'
                      : 'Browse official event galleries, find your photos with a selfie, and keep your booth prints.'}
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

                <GoogleAuthButton
                  onSuccess={() => router.push(redirectUrl)}
                  onError={(msg) => setError(msg)}
                  text={isId ? 'Daftar Cepat dengan Google' : 'Sign up with Google'}
                />

                <div className="relative my-5 text-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#c7b089]/70" />
                  </div>
                  <span className="relative px-3 bg-[#fffaf0] text-xs font-semibold text-[#5a6d65]">
                    {isId ? 'atau daftar dengan email' : 'or register with email'}
                  </span>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="reg-name" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                        {isId ? 'Nama lengkap' : 'Full name'} <span className="text-[#84254f]">*</span>
                      </label>
                      <div className="relative">
                        <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                        <input
                          id="reg-name"
                          type="text"
                          required
                          placeholder={isId ? 'Nama lengkap Anda' : 'Jane Doe'}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className={`${inputBase} pl-10 pr-3.5`}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-email" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                        {isId ? 'Alamat email' : 'Email address'} <span className="text-[#84254f]">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                        <input
                          id="reg-email"
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="nama@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className={`${inputBase} pl-10 pr-3.5`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Passwords */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="reg-password" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                        {isId ? 'Kata sandi' : 'Password'} <span className="text-[#84254f]">*</span>
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                        <input
                          id="reg-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          placeholder={isId ? 'Min. 6 karakter' : 'Min. 6 chars'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className={`${inputBase} pl-10 pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="cam-icon-button absolute right-1 top-1/2 -translate-y-1/2 text-[#48625a] hover:text-[#17352f] cam-password-toggle"
                          aria-label={t(showPassword ? 'Hide password' : 'Show password')}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-confirm" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                        {isId ? 'Konfirmasi sandi' : 'Confirm password'} <span className="text-[#84254f]">*</span>
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                        <input
                          id="reg-confirm"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          placeholder={isId ? 'Ketik ulang sandi' : 'Repeat password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className={`${inputBase} pl-10 pr-3.5`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Progressive Disclosure for Optional Profile Fields */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowOptional((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#48625a] hover:text-[#84254f] transition-colors cursor-pointer"
                    >
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showOptional ? 'rotate-180' : ''}`} />
                      <span>
                        {isId
                          ? 'Lengkapi detail profil opsional (WhatsApp, tanggal lahir, bio)'
                          : 'Add optional profile details (phone, date of birth, bio)'}
                      </span>
                    </button>

                    {showOptional && (
                      <div className="mt-3 p-4 rounded-xl bg-[#fff3d1]/65 border border-[#c7b089] space-y-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label htmlFor="reg-phone" className="block text-xs font-bold text-[#17352f] mb-1">
                              {isId ? 'WhatsApp / Telepon' : 'Phone / WhatsApp'}
                            </label>
                            <div className="relative">
                              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                              <input
                                id="reg-phone"
                                type="tel"
                                placeholder="+62 812-3456-7890"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                className={`${inputBase} pl-9 pr-3`}
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="reg-gender" className="block text-xs font-bold text-[#17352f] mb-1">
                              {isId ? 'Jenis kelamin' : 'Gender'}
                            </label>
                            <select
                              id="reg-gender"
                              value={gender}
                              onChange={(e) => setGender(e.target.value as any)}
                              className={`${inputBase} px-3`}
                            >
                              <option value="UNDISCLOSED">{isId ? 'Tidak menyebutkan' : 'Prefer not to say'}</option>
                              <option value="MALE">{isId ? 'Laki-laki' : 'Male'}</option>
                              <option value="FEMALE">{isId ? 'Perempuan' : 'Female'}</option>
                              <option value="OTHER">{isId ? 'Lainnya' : 'Other'}</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="reg-dob" className="block text-xs font-bold text-[#17352f] mb-1">
                            {isId ? 'Tanggal lahir' : 'Date of birth'}
                          </label>
                          <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5a6d65] pointer-events-none" />
                            <input
                              id="reg-dob"
                              type="date"
                              value={dateOfBirth}
                              onChange={(e) => setDateOfBirth(e.target.value)}
                              className={`${inputBase} pl-9 pr-3`}
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="reg-bio" className="block text-xs font-bold text-[#17352f] mb-1">
                            {isId ? 'Catatan singkat' : 'Short bio'}
                          </label>
                          <textarea
                            id="reg-bio"
                            rows={2}
                            placeholder={isId ? 'Tulis catatan singkat (opsional)...' : 'Optional short bio...'}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            className="w-full px-3.5 py-2.5 bg-[#fffdf6] border-[1.5px] border-[#b49c74] rounded-lg text-sm text-[#17352f] placeholder-[#6b7a6e] focus:border-[#84254f] focus:ring-4 focus:ring-[#84254f]/15 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Terms Checkbox */}
                  <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreeTerms}
                      onChange={(e) => setAgreeTerms(e.target.checked)}
                      className="mt-1 w-4 h-4 rounded border-[#b49c74] accent-[#84254f]"
                    />
                    <span className="text-xs text-[#48625a] leading-relaxed">
                      {isId ? (
                        <>
                          Saya menyetujui{' '}
                          <Link href="/terms" target="_blank" className="text-[#17352f] font-bold underline hover:text-[#84254f]">
                            Ketentuan Penggunaan
                          </Link>{' '}
                          dan{' '}
                          <Link href="/privacy" target="_blank" className="text-[#17352f] font-bold underline hover:text-[#84254f]">
                            Kebijakan Privasi &amp; Hak Hapus Data
                          </Link>
                          .
                        </>
                      ) : (
                        <>
                          I accept the{' '}
                          <Link href="/terms" target="_blank" className="text-[#17352f] font-bold underline hover:text-[#84254f]">
                            Terms of Use
                          </Link>{' '}
                          and{' '}
                          <Link href="/privacy" target="_blank" className="text-[#17352f] font-bold underline hover:text-[#84254f]">
                            Privacy Policy
                          </Link>
                          .
                        </>
                      )}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading || !name || !email || !password || !confirmPassword || !agreeTerms}
                    className="pp-primary w-full h-12 mt-2 disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <ButtonLoader className="text-[#f7c65b]" />
                        <span>{isId ? 'Membuat akun…' : 'Creating account…'}</span>
                      </>
                    ) : (
                      <>
                        <span>{isId ? 'Buat akun' : 'Create account'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                <p className="mt-6 text-center text-sm text-[#48625a]">
                  {isId ? 'Sudah memiliki akun?' : 'Already have an account?'}{' '}
                  <Link href={loginHref} className="font-bold text-[#84254f] hover:underline">
                    {isId ? 'Masuk di sini' : 'Sign in'}
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <StudioLoader
          variant="fullscreen"
          label="PowerPlay 3.0 · CAM."
          caption="Menyiapkan halaman pendaftaran…"
        />
      }
    >
      <RegisterForm />
    </Suspense>
  );
}

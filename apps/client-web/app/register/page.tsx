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
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Camera,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import { registerUser } from '../../lib/api';

function RegisterForm() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect') || '/events';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER' | 'UNDISCLOSED'>('UNDISCLOSED');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [role, setRole] = useState<'ATTENDEE' | 'ORGANIZER'>('ATTENDEE');
  const [bio, setBio] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) return;

    if (!agreeTerms) {
      setError(
        language === 'id'
          ? 'Harap setujui Ketentuan Penggunaan dan Kebijakan Privasi.'
          : 'Please accept Terms of Use and Privacy Policy.'
      );
      return;
    }

    if (password.length < 6) {
      setError(
        language === 'id'
          ? 'Kata sandi harus minimal 6 karakter.'
          : 'Password must be at least 6 characters.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setError(
        language === 'id'
          ? 'Konfirmasi kata sandi tidak cocok.'
          : 'Passwords do not match.'
      );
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
        role,
      });
      router.push(redirectUrl);
    } catch (err: any) {
      setError(err.message || 'Registration failed');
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
              Powerplay 3.0 · Register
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
        <div className="relative w-full max-w-5xl bg-[#FFFAF0] rounded-3xl shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          
          {/* Left Column: Interactive Form */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between">
            <div>
              {/* Header Titles */}
              <div className="mb-6">
                <span className="text-[10px] font-mono tracking-widest text-[#233958] bg-[#FFCF36] border border-[#233958] px-2.5 py-0.5 rounded-full uppercase font-black">
                  {language === 'id' ? 'PENDAFTARAN PENGGUNA' : 'ACCOUNT REGISTRATION'}
                </span>
                <h1 className="text-2xl sm:text-3xl font-black text-[#233958] tracking-tight mt-2.5">
                  {language === 'id' ? 'Buat Akun CAM. Anda' : 'Create your CAM. Account'}
                </h1>
                <p className="text-xs font-bold text-[#233958]/70 mt-1.5 leading-relaxed">
                  {language === 'id'
                    ? 'Daftar sekali untuk mengakses galeri momen acara, pencarian wajah cerdas, dan photobooth digital.'
                    : 'Register once to access event galleries, smart face photo search, and digital photobooths.'}
                </p>
              </div>

              {error && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold shadow-2xs">
                  {t(error)}
                </div>
              )}

              {/* Fast Google Registration */}
              <div className="mb-5">
                <GoogleAuthButton
                  onSuccess={() => router.push(redirectUrl)}
                  onError={(msg) => setError(msg)}
                  text={language === 'id' ? 'Daftar Cepat dengan Google' : 'Sign up with Google'}
                />
              </div>

              <div className="relative my-6 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t-2 border-[#233958]/15" />
                </div>
                <span className="relative px-3 bg-[#FFFAF0] text-[11px] font-mono font-bold text-[#233958]/70 uppercase tracking-wider">
                  {language === 'id' ? 'atau isi profil lengkap' : 'or fill in full profile'}
                </span>
              </div>

              {/* Registration Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Name */}
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                    {language === 'id' ? 'Nama Lengkap' : 'Full Name'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                    <input
                      id="reg-name"
                      type="text"
                      required
                      placeholder={language === 'id' ? 'mis. Citra Lestari' : 'e.g. Jane Doe'}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                    {language === 'id' ? 'Alamat Email' : 'Email Address'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                    <input
                      id="reg-email"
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

                {/* Phone Number & Gender (2 Columns) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Nomor Telepon / WhatsApp' : 'Phone / WhatsApp'}
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="reg-phone"
                        type="tel"
                        placeholder="+62 812-3456-7890"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-gender" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Jenis Kelamin' : 'Gender'}
                    </label>
                    <select
                      id="reg-gender"
                      value={gender}
                      onChange={(e) => setGender(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                    >
                      <option value="UNDISCLOSED">{language === 'id' ? 'Memilih Tidak Menyebutkan' : 'Prefer not to say'}</option>
                      <option value="MALE">{language === 'id' ? 'Laki-laki' : 'Male'}</option>
                      <option value="FEMALE">{language === 'id' ? 'Perempuan' : 'Female'}</option>
                      <option value="OTHER">{language === 'id' ? 'Lainnya' : 'Other'}</option>
                    </select>
                  </div>
                </div>

                {/* Date of Birth & Role Selection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-dob" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Tanggal Lahir' : 'Date of Birth'}
                    </label>
                    <div className="relative">
                      <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="reg-dob"
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Tipe Akun Utama' : 'Account Role'}
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('ATTENDEE')}
                        className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black border-2 transition-all cursor-pointer ${
                          role === 'ATTENDEE'
                            ? 'bg-[#233958] text-[#FFCF36] border-[#233958] shadow-[2px_2px_0_#233958]'
                            : 'bg-white text-[#233958] border-[#233958]/30 hover:border-[#233958]'
                        }`}
                      >
                        {language === 'id' ? 'Tamu Acara' : 'Attendee'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('ORGANIZER')}
                        className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black border-2 transition-all cursor-pointer ${
                          role === 'ORGANIZER'
                            ? 'bg-[#233958] text-[#FFCF36] border-[#233958] shadow-[2px_2px_0_#233958]'
                            : 'bg-white text-[#233958] border-[#233958]/30 hover:border-[#233958]'
                        }`}
                      >
                        {language === 'id' ? 'Penyelenggara' : 'Organizer'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bio / About */}
                <div>
                  <label htmlFor="reg-bio" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                    {language === 'id' ? 'Bio Singkat (Opsional)' : 'Short Bio (Optional)'}
                  </label>
                  <textarea
                    id="reg-bio"
                    rows={2}
                    placeholder={language === 'id' ? 'Ceritakan sedikit tentang Anda atau antusiasme momen acara...' : 'A brief note about your interest in event moments...'}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3.5 py-2 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                  />
                </div>

                {/* Passwords (2 Columns) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Kata Sandi' : 'Password'} <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Min. 6 karakter"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#233958]/40 hover:text-[#233958] p-0.5"
                        aria-label="Toggle password"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Ulangi Kata Sandi' : 'Confirm Password'} <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/40" />
                      <input
                        id="reg-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Ketik ulang sandi"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border-2 border-[#233958] rounded-xl text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Agree Terms Checkbox */}
                <div className="pt-2">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreeTerms}
                      onChange={(e) => setAgreeTerms(e.target.checked)}
                      className="mt-0.5 rounded border-2 border-[#233958] text-[#233958] focus:ring-[#FFCF36]"
                    />
                    <span className="text-xs font-bold text-[#233958]/80 leading-relaxed">
                      {language === 'id' ? (
                        <>
                          Saya menyetujui{' '}
                          <Link href="/terms" target="_blank" className="text-[#233958] font-black underline">
                            Ketentuan Penggunaan
                          </Link>{' '}
                          dan memahami{' '}
                          <Link href="/privacy" target="_blank" className="text-[#233958] font-black underline">
                            Kebijakan Privasi & Hak Hapus Data
                          </Link>{' '}
                          pada platform CAM.
                        </>
                      ) : (
                        <>
                          I accept the{' '}
                          <Link href="/terms" target="_blank" className="text-[#233958] font-black underline">
                            Terms of Use
                          </Link>{' '}
                          and understand the{' '}
                          <Link href="/privacy" target="_blank" className="text-[#233958] font-black underline">
                            Privacy Policy
                          </Link>{' '}
                          of CAM.
                        </>
                      )}
                    </span>
                  </label>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading || !name || !email || !password || !confirmPassword || !agreeTerms}
                  className="w-full mt-3 py-3.5 px-4 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-[3px_3px_0_#233958] hover:shadow-[4px_4px_0_#233958] active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#FFCF36]" />
                      <span>{language === 'id' ? 'Membuat Akun…' : 'Creating Account…'}</span>
                    </>
                  ) : (
                    <>
                      <span>{language === 'id' ? 'Daftar Akun Sekarang' : 'Create Account'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Switch to Login */}
              <div className="mt-6 pt-5 border-t-2 border-[#233958]/15 text-center">
                <p className="text-xs font-bold text-[#233958]/80">
                  {language === 'id' ? 'Sudah memiliki akun CAM.?' : 'Already have a CAM. account?'}{' '}
                  <Link
                    href={`/login?redirect=${encodeURIComponent(redirectUrl)}`}
                    className="font-black text-[#233958] underline ml-1"
                  >
                    {language === 'id' ? 'Masuk di sini' : 'Sign in here'}
                  </Link>
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Studio Art & Feature Showcase */}
          <div className="lg:col-span-5 bg-[#47A4A6] border-t-2 lg:border-t-0 lg:border-l-2 border-dashed border-[#233958] p-6 sm:p-8 flex flex-col items-center justify-between relative overflow-hidden">
            {/* Sticker Badge */}
            <div className="self-end mb-4">
              <span className="inline-block bg-[#FFCF36] text-[#233958] border-2 border-[#233958] rounded-full px-3.5 py-1 font-mono font-black text-xs -rotate-6 shadow-[2px_2px_0_#233958]">
                DAFTAR! ✦
              </span>
            </div>

            {/* Retro 3-Cut Photo Strip Graphic */}
            <div className="w-full max-w-[200px] bg-[#FFCF36] p-2.5 rounded-xl border-2 border-[#233958] shadow-[6px_6px_0_#233958] -rotate-2 flex flex-col gap-2 my-auto">
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/strip-1.jpg" alt="Strip 1" className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/strip-2.jpg" alt="Strip 2" className="w-full h-full object-cover" />
              </div>
              <div className="aspect-[4/3] rounded bg-white overflow-hidden border border-[#233958]">
                <img src="/photos/strip-3.jpg" alt="Strip 3" className="w-full h-full object-cover" />
              </div>
              <div className="pt-1 text-center border-t border-[#233958]/30">
                <span className="block font-mono text-[9px] font-black text-[#233958] tracking-widest uppercase">
                  CAM. STUDIO PASS
                </span>
              </div>
            </div>

            {/* Feature Perks Highlights */}
            <div className="w-full mt-6 bg-[#FFFAF0] p-4 rounded-2xl border-2 border-[#233958] shadow-[3px_3px_0_#233958] text-xs text-[#233958] space-y-2">
              <div className="flex items-center gap-2 font-black">
                <Camera className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Satu Akun untuk Semua Acara' : 'One Account for All Events'}</span>
              </div>
              <div className="flex items-center gap-2 font-black">
                <Sparkles className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Pencarian Otomatis dengan Selfie' : 'Instant Face Photo Matching'}</span>
              </div>
              <div className="flex items-center gap-2 font-black">
                <ShieldCheck className="w-3.5 h-3.5 text-[#AD294F] shrink-0" />
                <span>{language === 'id' ? 'Kontrol Penuh Hak Hapus Data' : 'Full Privacy & Data Control'}</span>
              </div>
            </div>

            {/* Studio Note */}
            <span className="font-mono text-[10px] font-black text-[#233958] tracking-widest uppercase mt-4">
              POWERPLAY 3.0 · PASS PARTICIPANT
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

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FFF5DC] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#233958]" /></div>}>
      <RegisterForm />
    </Suspense>
  );
}

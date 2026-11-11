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
  CheckCircle2,
  ShieldCheck,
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
        <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-xl border border-[#223751]/10 overflow-hidden">
          {/* Top Vermilion Accent Stripe */}
          <div className="h-1.5 w-full bg-[#D6705B]" />

          <div className="p-6 sm:p-10">
            {/* Header Titles */}
            <div className="mb-6">
              <span className="text-[10px] font-mono tracking-widest text-[#D6705B] uppercase font-bold">
                {language === 'id' ? 'PENDAFTARAN PENGGUNA' : 'ACCOUNT REGISTRATION'}
              </span>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#223751] tracking-tight mt-1">
                {language === 'id' ? 'Buat Akun CAM. Anda' : 'Create your CAM. Account'}
              </h1>
              <p className="text-xs text-gray-600 mt-1.5 leading-relaxed">
                {language === 'id'
                  ? 'Daftar sekali untuk mengakses galeri momen acara, pencarian wajah cerdas, dan photobooth digital.'
                  : 'Register once to access event galleries, smart face photo search, and digital photobooths.'}
              </p>
            </div>

            {error && (
              <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {t(error)}
              </div>
            )}

            {/* Fast Google Registration */}
            <div className="mb-6">
              <GoogleAuthButton
                onSuccess={() => router.push(redirectUrl)}
                onError={(msg) => setError(msg)}
                text={language === 'id' ? 'Daftar Cepat dengan Google' : 'Sign up with Google'}
              />
            </div>

            <div className="relative my-7 text-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200" />
              </div>
              <span className="relative px-3 bg-white text-[11px] font-mono text-gray-400 uppercase tracking-wider">
                {language === 'id' ? 'atau isi profil lengkap' : 'or fill in full profile'}
              </span>
            </div>

            {/* Registration Form */}
            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
              {/* Name */}
              <div>
                <label htmlFor="reg-name" className="block text-xs font-bold text-[#223751] mb-1.5">
                  {language === 'id' ? 'Nama Lengkap' : 'Full Name'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    id="reg-name"
                    type="text"
                    required
                    placeholder={language === 'id' ? 'mis. Citra Lestari' : 'e.g. Jane Doe'}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label htmlFor="reg-email" className="block text-xs font-bold text-[#223751] mb-1.5">
                  {language === 'id' ? 'Alamat Email' : 'Email Address'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    id="reg-email"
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

              {/* Phone Number & Gender (2 Columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Nomor Telepon / WhatsApp' : 'Phone / WhatsApp'}
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="reg-phone"
                      type="tel"
                      placeholder="+62 812-3456-7890"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-gender" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Jenis Kelamin' : 'Gender'}
                  </label>
                  <select
                    id="reg-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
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
                  <label htmlFor="reg-dob" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Tanggal Lahir' : 'Date of Birth'}
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="reg-dob"
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Tipe Akun Utama' : 'Account Role'}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setRole('ATTENDEE')}
                      className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-bold border text-center transition-all cursor-pointer ${
                        role === 'ATTENDEE'
                          ? 'bg-[#223751] text-white border-[#223751] shadow-sm'
                          : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {language === 'id' ? 'Tamu Acara' : 'Attendee'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('ORGANIZER')}
                      className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-bold border text-center transition-all cursor-pointer ${
                        role === 'ORGANIZER'
                          ? 'bg-[#223751] text-white border-[#223751] shadow-sm'
                          : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {language === 'id' ? 'Penyelenggara' : 'Organizer'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Bio / About */}
              <div>
                <label htmlFor="reg-bio" className="block text-xs font-bold text-[#223751] mb-1.5">
                  {language === 'id' ? 'Bio Singkat (Opsional)' : 'Short Bio (Optional)'}
                </label>
                <textarea
                  id="reg-bio"
                  rows={2}
                  placeholder={language === 'id' ? 'Ceritakan sedikit tentang Anda atau antusiasme momen acara...' : 'A brief note about your interest in event moments...'}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                />
              </div>

              {/* Passwords (2 Columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Kata Sandi' : 'Password'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Min. 6 karakter"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-10 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
                      aria-label="Toggle password"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-confirm" className="block text-xs font-bold text-[#223751] mb-1.5">
                    {language === 'id' ? 'Ulangi Kata Sandi' : 'Confirm Password'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Ketik ulang sandi"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:bg-white transition-all shadow-sm"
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
                    className="mt-0.5 rounded border-gray-300 text-[#5076AE] focus:ring-[#5076AE]"
                  />
                  <span className="text-xs text-gray-600 leading-relaxed">
                    {language === 'id' ? (
                      <>
                        Saya menyetujui{' '}
                        <Link href="/terms" target="_blank" className="text-[#5076AE] font-semibold underline">
                          Ketentuan Penggunaan
                        </Link>{' '}
                        dan memahami{' '}
                        <Link href="/privacy" target="_blank" className="text-[#5076AE] font-semibold underline">
                          Kebijakan Privasi & Hak Hapus Data
                        </Link>{' '}
                        pada platform CAM.
                      </>
                    ) : (
                      <>
                        I accept the{' '}
                        <Link href="/terms" target="_blank" className="text-[#5076AE] font-semibold underline">
                          Terms of Use
                        </Link>{' '}
                        and understand the{' '}
                        <Link href="/privacy" target="_blank" className="text-[#5076AE] font-semibold underline">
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
                className="w-full mt-3 py-3.5 px-4 bg-[#223751] hover:bg-[#5076AE] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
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
            <div className="mt-8 pt-6 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-600">
                {language === 'id' ? 'Sudah memiliki akun CAM.?' : 'Already have a CAM. account?'}{' '}
                <Link
                  href={`/login?redirect=${encodeURIComponent(redirectUrl)}`}
                  className="font-bold text-[#5076AE] hover:text-[#223751] underline ml-1"
                >
                  {language === 'id' ? 'Masuk di sini' : 'Sign in here'}
                </Link>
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

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F3F7FC] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#5076AE]" /></div>}>
      <RegisterForm />
    </Suspense>
  );
}

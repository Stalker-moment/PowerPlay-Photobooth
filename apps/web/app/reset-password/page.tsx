'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import PowerPlayBrandLogo from '../../components/PowerPlayBrandLogo';
import StudioLoader, { ButtonLoader } from '../../components/StudioLoader';
import { resetPassword, verifyResetPasswordToken } from '../../lib/api';

function ResetPasswordWorkspace() {
  const { language } = useLanguage();
  const isId = language === 'id';
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = (searchParams.get('token') || searchParams.get('resetToken') || '').trim();

  const [stage, setStage] = useState<'verifying' | 'invalid' | 'valid' | 'success'>('verifying');
  const [invalidMessage, setInvalidMessage] = useState<string>('');
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [redirectSeconds, setRedirectSeconds] = useState<number>(3);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // 1. Pre-validate reset token before displaying form
  useEffect(() => {
    let active = true;

    if (!token) {
      setInvalidMessage(
        isId
          ? 'Tautan reset kata sandi tidak ditemukan atau tidak valid.'
          : 'Password reset link is missing or invalid.'
      );
      setStage('invalid');
      return;
    }

    setStage('verifying');
    verifyResetPasswordToken(token)
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setMaskedEmail(res.maskedEmail || null);
          setStage('valid');
        } else {
          setInvalidMessage(
            res.error ||
              (isId
                ? 'Tautan pemulihan tidak valid atau sudah kedaluwarsa.'
                : 'Reset link is invalid or has expired.')
          );
          setStage('invalid');
        }
      })
      .catch(() => {
        if (!active) return;
        setInvalidMessage(
          isId
            ? 'Gagal memverifikasi tautan pemulihan. Silakan coba lagi.'
            : 'Could not verify the reset link. Please try again.'
        );
        setStage('invalid');
      });

    return () => {
      active = false;
    };
  }, [token, isId]);

  // 2. Auto-redirect to /login in 3 seconds when token is invalid OR after reset succeeds
  useEffect(() => {
    if (stage !== 'invalid' && stage !== 'success') return;
    setRedirectSeconds(3);

    const interval = window.setInterval(() => {
      setRedirectSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          router.replace('/login');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [stage, router]);

  // 3. Ideal password criteria evaluation
  const checks = useMemo(() => {
    const minLength = newPassword.length >= 8;
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);
    const passwordsMatch = newPassword.length > 0 && confirmPassword.length > 0 && newPassword === confirmPassword;

    const requiredPassed = [minLength, hasUpper, hasLower, hasNumber].filter(Boolean).length;
    const strengthScore = requiredPassed + (hasSpecial && newPassword.length >= 10 ? 1 : 0);

    let strengthLabel = isId ? 'Belum diisi' : 'Not set';
    let strengthColor = 'bg-[#d8cbb0]';
    if (newPassword.length > 0) {
      if (strengthScore <= 2) {
        strengthLabel = isId ? 'Lemah' : 'Weak';
        strengthColor = 'bg-[#d12730]';
      } else if (strengthScore === 3) {
        strengthLabel = isId ? 'Cukup' : 'Fair';
        strengthColor = 'bg-[#e59a1a]';
      } else if (strengthScore === 4) {
        strengthLabel = isId ? 'Kuat' : 'Strong';
        strengthColor = 'bg-[#1a7f5a]';
      } else {
        strengthLabel = isId ? 'Sangat Kuat' : 'Very Strong';
        strengthColor = 'bg-[#126b4b]';
      }
    }

    const allRequiredValid = minLength && hasUpper && hasLower && hasNumber;
    const canSubmit = allRequiredValid && passwordsMatch;

    return {
      minLength,
      hasUpper,
      hasLower,
      hasNumber,
      hasSpecial,
      passwordsMatch,
      strengthScore,
      strengthLabel,
      strengthColor,
      allRequiredValid,
      canSubmit,
    };
  }, [newPassword, confirmPassword, isId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checks.canSubmit || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      await resetPassword(token, newPassword);
      setStage('success');
    } catch (err: any) {
      const msg = err?.message || (isId ? 'Gagal memperbarui kata sandi.' : 'Failed to update password.');
      setSubmitError(msg);
      if (/kedaluwarsa|sudah pernah digunakan|expired|already been used|tidak valid|invalid/i.test(msg)) {
        setInvalidMessage(msg);
        setStage('invalid');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase =
    'w-full h-12 bg-[#fffdf6] border-[1.5px] border-[#b49c74] rounded-lg text-[15px] font-medium text-[#17352f] placeholder-[#6b7a6e] transition-all focus:border-[#84254f] focus:ring-4 focus:ring-[#84254f]/15 focus:outline-none';

  return (
    <div className="min-h-screen bg-[#fff3d1] text-[#17352f] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Column: PowerPlay 3.0 Showcase */}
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
              {isId ? 'Satu Irama. Satu Suara. Satu Warna.' : 'One Rhythm. One Voice. One Color.'}
            </p>
            <p className="text-xs text-[#dff0e6] mt-2 leading-relaxed">
              {isId
                ? 'Keamanan akun Anda dijaga dengan tautan pemulihan sekali pakai.'
                : 'Your account security is protected with a single-use recovery link.'}
            </p>
          </div>
        </div>

        <div className="relative z-10 px-10 pb-8 flex items-center justify-between text-[11px] text-[#cfe4d8] border-t border-[#fff5d1]/15 pt-5">
          <span>© 2026 PowerPlay 3.0 · CAM.</span>
          <span>Teknik Elektro UNS</span>
        </div>
      </aside>

      {/* Right Column: Dedicated Reset Password Workspace */}
      <div className="lg:col-span-7 flex flex-col min-h-screen">
        <div className="lg:hidden pp-palette-bar shrink-0" aria-hidden="true" />

        <header className="w-full max-w-2xl mx-auto px-4 sm:px-8 pt-5 pb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <PowerPlayBrandLogo href="/" compact />
            </div>
            <Link
              href="/login"
              className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold text-[#48625a] hover:text-[#17352f] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isId ? 'Kembali ke halaman masuk' : 'Back to sign in'}</span>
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
          <div className="w-full max-w-[460px]">
            <div className="bg-[#fffaf0] rounded-2xl border-[1.5px] border-[#b49c74] overflow-hidden shadow-[0_8px_0_rgba(148,124,84,0.16)]">
              <div className="pp-palette-bar" aria-hidden="true" />

              <div className="p-6 sm:p-8">
                {/* STAGE 1: VERIFYING */}
                {stage === 'verifying' && (
                  <div className="py-8">
                    <StudioLoader
                      variant="section"
                      label={isId ? 'Memverifikasi tautan pemulihan…' : 'Verifying recovery link…'}
                      caption="PowerPlay 3.0 · CAM."
                    />
                  </div>
                )}

                {/* STAGE 2: INVALID / EXPIRED TOKEN -> 3s AUTO REDIRECT */}
                {stage === 'invalid' && (
                  <div className="text-center py-4 space-y-5">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[#fdecec] border border-[#e6a4a7] text-[#a32028] flex items-center justify-center">
                      <ShieldAlert className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#a32028]">
                        {isId ? 'Tautan Tidak Valid' : 'Invalid Link'}
                      </p>
                      <h1 className="font-display text-2xl text-[#17352f] tracking-tight mt-1">
                        {isId ? 'Pemulihan tidak dapat dilanjutkan' : 'Unable to reset password'}
                      </h1>
                      <p className="text-sm text-[#48625a] mt-2 leading-relaxed">
                        {invalidMessage}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#fff3d1] border border-[#c7b089] text-xs font-bold text-[#17352f]">
                      {isId
                        ? `Mengalihkan otomatis ke halaman masuk dalam ${redirectSeconds} detik…`
                        : `Redirecting automatically to sign in in ${redirectSeconds} seconds…`}
                    </div>

                    <Link
                      href="/login"
                      className="pp-primary w-full h-11 inline-flex items-center justify-center gap-2 text-sm"
                    >
                      <span>{isId ? 'Kembali ke Halaman Masuk' : 'Back to Sign In'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                )}

                {/* STAGE 3: VALID TOKEN -> 2 PASSWORD INPUTS + CRITERIA CHECKLIST */}
                {stage === 'valid' && (
                  <div>
                    <div className="mb-5">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#84254f]">
                        {isId ? 'Atur Ulang Kata Sandi' : 'Reset Password'}
                      </p>
                      <h1 className="font-display text-2xl sm:text-[28px] text-[#17352f] tracking-tight mt-1">
                        {isId ? 'Buat kata sandi baru' : 'Create a new password'}
                      </h1>
                      <p className="text-sm text-[#48625a] mt-1 leading-relaxed">
                        {isId
                          ? 'Pastikan kata sandi baru memenuhi semua kriteria keamanan di bawah ini.'
                          : 'Make sure your new password meets all security requirements below.'}
                      </p>
                      {maskedEmail && (
                        <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e9f5ef] border border-[#9fd4bc] text-[11px] font-bold text-[#135c42]">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isId ? 'Akun terverifikasi:' : 'Verified account:'} {maskedEmail}
                          </span>
                        </div>
                      )}
                    </div>

                    {submitError && (
                      <div
                        role="alert"
                        className="mb-4 p-3.5 rounded-xl bg-[#fdecec] border border-[#e6a4a7] text-[#8f1d24] text-xs font-semibold flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c62828]" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                      {/* New Password */}
                      <div>
                        <label htmlFor="new-password" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                          {isId ? 'Kata sandi baru' : 'New password'}
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#5a6d65] pointer-events-none" />
                          <input
                            id="new-password"
                            type={showNewPwd ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            placeholder={isId ? 'Masukkan kata sandi baru' : 'Enter new password'}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className={`${inputBase} pl-10 pr-11`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPwd((v) => !v)}
                            aria-label={showNewPwd ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md text-[#5a6d65] hover:text-[#17352f] hover:bg-[#f5e8c2] flex items-center justify-center cursor-pointer"
                          >
                            {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Password Strength Meter & Ideal Criteria Checklist */}
                      <div className="p-3.5 rounded-xl bg-[#fff5db] border border-[#d6c29b] space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[#48625a]">
                            {isId ? 'Kekuatan kata sandi' : 'Password strength'}
                          </span>
                          <span className="text-[#17352f]">{checks.strengthLabel}</span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((lvl) => (
                            <div
                              key={lvl}
                              className={`h-1.5 rounded-full transition-colors ${
                                newPassword.length > 0 && checks.strengthScore >= lvl
                                  ? checks.strengthColor
                                  : 'bg-[#e5d6b5]'
                              }`}
                            />
                          ))}
                        </div>
                        <ul className="space-y-1.5 pt-1 text-xs">
                          {[
                            {
                              ok: checks.minLength,
                              label: isId ? 'Minimal 8 karakter' : 'At least 8 characters',
                              required: true,
                            },
                            {
                              ok: checks.hasUpper,
                              label: isId ? 'Minimal 1 huruf besar (A–Z)' : 'At least 1 uppercase letter (A–Z)',
                              required: true,
                            },
                            {
                              ok: checks.hasLower,
                              label: isId ? 'Minimal 1 huruf kecil (a–z)' : 'At least 1 lowercase letter (a–z)',
                              required: true,
                            },
                            {
                              ok: checks.hasNumber,
                              label: isId ? 'Minimal 1 angka (0–9)' : 'At least 1 number (0–9)',
                              required: true,
                            },
                            {
                              ok: checks.hasSpecial,
                              label: isId
                                ? 'Simbol khusus (!@#$%…) — opsional, lebih kuat'
                                : 'Special character (!@#$%…) — optional, stronger',
                              required: false,
                            },
                          ].map((rule, idx) => (
                            <li
                              key={idx}
                              className={`flex items-center gap-2 font-medium ${
                                rule.ok
                                  ? 'text-[#136c4b]'
                                  : rule.required
                                  ? 'text-[#5b695e]'
                                  : 'text-[#7b8478]'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                  rule.ok
                                    ? 'bg-[#1a7f5a] text-white'
                                    : 'bg-[#e8dcc0] text-[#7c745f]'
                                }`}
                              >
                                {rule.ok ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                              </span>
                              <span>{rule.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Confirm Password */}
                      <div>
                        <label htmlFor="confirm-password" className="block text-[13px] font-bold text-[#17352f] mb-1.5">
                          {isId ? 'Konfirmasi kata sandi baru' : 'Confirm new password'}
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#5a6d65] pointer-events-none" />
                          <input
                            id="confirm-password"
                            type={showConfirmPwd ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            placeholder={isId ? 'Ketik ulang kata sandi baru' : 'Re-enter new password'}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className={`${inputBase} pl-10 pr-11`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPwd((v) => !v)}
                            aria-label={showConfirmPwd ? 'Sembunyikan konfirmasi sandi' : 'Tampilkan konfirmasi sandi'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md text-[#5a6d65] hover:text-[#17352f] hover:bg-[#f5e8c2] flex items-center justify-center cursor-pointer"
                          >
                            {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        {confirmPassword.length > 0 && (
                          <p
                            className={`mt-1.5 text-xs font-semibold flex items-center gap-1.5 ${
                              checks.passwordsMatch ? 'text-[#136c4b]' : 'text-[#b52128]'
                            }`}
                          >
                            {checks.passwordsMatch ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>{isId ? 'Konfirmasi kata sandi cocok' : 'Passwords match'}</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{isId ? 'Konfirmasi kata sandi belum cocok' : 'Passwords do not match'}</span>
                              </>
                            )}
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || !checks.canSubmit}
                        className="pp-primary w-full h-12 disabled:opacity-45 cursor-pointer"
                      >
                        {submitting ? (
                          <ButtonLoader className="text-[#f7c65b]" />
                        ) : (
                          <span>{isId ? 'Simpan kata sandi baru' : 'Save new password'}</span>
                        )}
                      </button>
                    </form>
                  </div>
                )}

                {/* STAGE 4: SUCCESS -> 3s AUTO REDIRECT */}
                {stage === 'success' && (
                  <div className="text-center py-4 space-y-5">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[#e9f5ef] border border-[#9fd4bc] text-[#136c4b] flex items-center justify-center">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#136c4b]">
                        {isId ? 'Kata Sandi Diperbarui' : 'Password Updated'}
                      </p>
                      <h1 className="font-display text-2xl text-[#17352f] tracking-tight mt-1">
                        {isId ? 'Kata sandi baru berhasil disimpan!' : 'Your new password is saved!'}
                      </h1>
                      <p className="text-sm text-[#48625a] mt-2 leading-relaxed">
                        {isId
                          ? 'Silakan masuk menggunakan kata sandi baru Anda.'
                          : 'You can now sign in with your new password.'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#fff3d1] border border-[#c7b089] text-xs font-bold text-[#17352f]">
                      {isId
                        ? `Mengalihkan otomatis ke halaman masuk dalam ${redirectSeconds} detik…`
                        : `Redirecting automatically to sign in in ${redirectSeconds} seconds…`}
                    </div>

                    <Link
                      href="/login"
                      className="pp-primary w-full h-11 inline-flex items-center justify-center gap-2 text-sm"
                    >
                      <span>{isId ? 'Masuk Sekarang' : 'Sign In Now'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <StudioLoader variant="fullscreen" label="Memverifikasi tautan…" caption="PowerPlay 3.0 · CAM." />
      }
    >
      <ResetPasswordWorkspace />
    </Suspense>
  );
}

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  UserRound,
  Mail,
  Phone,
  Calendar,
  Lock,
  ShieldCheck,
  CheckCircle2,
  Camera,
  History,
  KeyRound,
  LogOut,
  Save,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Layers,
  QrCode,
  FolderHeart,
  Trash2,
  Eye,
  EyeOff,
  Smartphone,
} from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import Navbar from '../../components/Navbar';
import StudioLoader from '../../components/StudioLoader';
import { useConfirmation } from '../../components/ConfirmationDialog';
import {
  getSavedClaimedSessions,
  removeSavedClaimedSession,
  SavedClaimedSession,
} from '../../lib/photobooth/claimedSessionsStore';
import {
  getCurrentUser,
  updateUserProfile,
  changeUserPassword,
  logoutUser,
  User,
} from '../../lib/api';

type TabKey = 'claims' | 'profile' | 'security' | 'activity';

export default function ProfilePage() {
  const { language } = useLanguage();
  const id = language === 'id';
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('claims');

  // Quick Claim & Saved Sessions State
  const [claimCodeInput, setClaimCodeInput] = useState('');
  const [claimCodeError, setClaimCodeError] = useState<string | null>(null);
  const [claimedSessions, setClaimedSessions] = useState<SavedClaimedSession[]>([]);

  // Profile Form States
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bio, setBio] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Password Form States
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Logout State
  const [loggingOut, setLoggingOut] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const u = await getCurrentUser();
      setUser(u);
      setName(u.name || '');
      setPhoneNumber(u.phoneNumber || '');
      setGender(u.gender || '');
      setBio(u.bio || '');
      if (u.dateOfBirth) {
        setDateOfBirth(new Date(u.dateOfBirth).toISOString().split('T')[0]);
      }
    } catch {
      router.push('/login?redirect=/profile');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    setClaimedSessions(getSavedClaimedSessions());
    loadProfile();
  }, [loadProfile]);

  const handleQuickClaimSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setClaimCodeError(null);
    let cleaned = claimCodeInput.trim();
    if (!cleaned) {
      setClaimCodeError(
        id ? 'Masukkan kode sesi atau tempel tautan QR photobooth.' : 'Please enter a session code or QR link.'
      );
      return;
    }
    if (cleaned.includes('/c/')) {
      const parts = cleaned.split('/c/');
      cleaned = parts[parts.length - 1].split(/[?#]/)[0].trim();
    }
    if (cleaned.length < 4) {
      setClaimCodeError(id ? 'Kode klaim tidak valid.' : 'Invalid claim code.');
      return;
    }
    router.push(`/c/${encodeURIComponent(cleaned)}`);
  };

  const handleRemoveSavedSession = (token: string) => {
    const next = removeSavedClaimedSession(token);
    setClaimedSessions(next);
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const updated = await updateUserProfile({
        name,
        phoneNumber,
        gender,
        bio,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth).toISOString() : null,
      });
      setUser(updated);
      setProfileMsg({ text: id ? 'Profil berhasil diperbarui!' : 'Profile updated successfully!' });
      setTimeout(() => setProfileMsg(null), 4000);
    } catch (err: any) {
      setProfileMsg({
        text: err.message || (id ? 'Gagal memperbarui profil' : 'Failed to update profile'),
        error: true,
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);

    if (newPassword.length < 6) {
      setPwMsg({
        text: id ? 'Kata sandi baru minimal 6 karakter.' : 'New password must be at least 6 characters.',
        error: true,
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwMsg({
        text: id ? 'Konfirmasi kata sandi tidak cocok.' : 'Passwords do not match.',
        error: true,
      });
      return;
    }

    setPwSaving(true);
    try {
      const res = await changeUserPassword(currentPassword, newPassword);
      setPwMsg({ text: res.message || (id ? 'Kata sandi berhasil diubah!' : 'Password updated successfully!') });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPwMsg(null), 4000);
    } catch (err: any) {
      setPwMsg({
        text: err.message || (id ? 'Gagal mengubah kata sandi.' : 'Failed to update password.'),
        error: true,
      });
    } finally {
      setPwSaving(false);
    }
  };

  const { confirm: confirmModal } = useConfirmation();

  const handleLogout = async () => {
    const ok = await confirmModal({
      title: id ? 'Keluar dari Akun' : 'Sign Out',
      description: id
        ? 'Apakah Anda yakin ingin keluar dari akun ini? Sesi login aktif Anda akan ditutup.'
        : 'Are you sure you want to sign out? Your active session will be closed.',
      confirmLabel: id ? 'Ya, Keluar' : 'Sign Out',
      cancelLabel: id ? 'Batal' : 'Cancel',
      danger: true,
    });
    if (!ok) return;

    setLoggingOut(true);
    try {
      await logoutUser();
      router.push('/login');
    } catch {
      router.push('/login');
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <StudioLoader
        variant="fullscreen"
        label={id ? 'Memuat profil akun…' : 'Loading account profile…'}
        caption={id ? 'Menyiapkan data akun & riwayat klaim' : 'Preparing account details & claim history'}
      />
    );
  }

  if (!user) return null;

  const isStaff = user.role === 'ADMIN' || user.role === 'ORGANIZER';

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col">
      <Navbar user={user} />

      <main id="main-content" className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {/* Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C6573]">
          <div className="flex items-center gap-2">
            <Link href="/" className="hover:text-[#425D9A] font-medium transition-colors">
              {id ? 'Beranda' : 'Home'}
            </Link>
            <span>/</span>
            <Link href="/c" className="hover:text-[#425D9A] font-medium transition-colors">
              {id ? 'Klaim Foto' : 'Claim Portal'}
            </Link>
            <span>/</span>
            <span className="text-[#1E2D4D] font-semibold">
              {id ? 'Akun & Profil Saya' : 'My Account & Profile'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#5C6573]">
            ID: {user.id.slice(0, 8).toUpperCase()}
          </span>
        </div>

        {/* Identity Banner Card */}
        <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] overflow-hidden">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#1E2D4D] via-[#425D9A] to-[#5B2C6F] text-[#FFD100] flex items-center justify-center font-display font-extrabold text-3xl overflow-hidden shrink-0 shadow-sm">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  user.name.charAt(0).toUpperCase()
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#1E2D4D] tracking-tight truncate">
                    {user.name}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#425D9A]/10 text-[#425D9A]">
                    {user.role}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C6573]">
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#D12730]" />
                    <span>{user.email}</span>
                  </span>
                  {user.phoneNumber && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#425D9A]" />
                      <span>{user.phoneNumber}</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full border border-emerald-200 font-semibold">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>{id ? 'Akun Aktif' : 'Verified & Active'}</span>
                  </span>
                  <span className="bg-[#FAF7F0] text-[#5C6573] px-2.5 py-0.5 rounded-full border border-[#2B2B2B]/8 font-medium">
                    {id
                      ? `${claimedSessions.length} sesi photobooth tersimpan`
                      : `${claimedSessions.length} saved booth sessions`}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap md:flex-col gap-2 shrink-0">
              {isStaff && (
                <Link
                  href="/portal"
                  className="px-4 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                >
                  <ShieldCheck className="w-4 h-4 text-[#FFD100]" />
                  <span>{id ? 'Portal Panitia' : 'Staff Portal'}</span>
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[#D12730] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{id ? 'Keluar Akun' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean 4-Tab Bar */}
        <div className="inline-flex items-center gap-1 p-1 bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-2xs overflow-x-auto max-w-full">
          {[
            { key: 'claims' as TabKey, icon: QrCode, label: id ? 'Klaim & Sesi Foto' : 'My Photo Claims', badge: claimedSessions.length },
            { key: 'profile' as TabKey, icon: UserRound, label: id ? 'Edit Profil' : 'Edit Profile' },
            { key: 'security' as TabKey, icon: Lock, label: id ? 'Keamanan & Sandi' : 'Security & Password' },
            { key: 'activity' as TabKey, icon: Sparkles, label: id ? 'Akses & Fitur' : 'Features & Access' },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-[13px] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#425D9A] text-white shadow-xs'
                    : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-[#FAF7F0]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                    active ? 'bg-[#FFD100] text-[#1E2D4D]' : 'bg-[#FAF7F0] text-[#1E2D4D]'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: KLAIM & SESI FOTO PHOTOBOOTH */}
        {activeTab === 'claims' && (
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
              <div className="mb-5 space-y-1.5">
                <span className="inline-block px-2.5 py-1 rounded-full bg-[#425D9A]/10 text-[#425D9A] text-[11px] font-bold uppercase tracking-[0.08em]">
                  {id ? 'Akses Instan Photobooth' : 'Instant Photobooth Claim'}
                </span>
                <h2 className="font-display text-xl font-extrabold text-[#1E2D4D]">
                  {id ? 'Buka Sesi Foto & Studio IG Story 9:16' : 'Unlock Session & 9:16 IG Story Studio'}
                </h2>
                <p className="text-xs sm:text-sm text-[#5C6573] leading-relaxed">
                  {id
                    ? 'Masukkan kode sesi dari layar bilik foto atau tempel tautan QR untuk mengunduh strip, video 30 FPS, dan tema IG Story.'
                    : 'Enter the session code from the booth screen or paste your QR link to download strips, 30 FPS videos, and IG Story themes.'}
                </p>
              </div>

              <form onSubmit={handleQuickClaimSubmit} className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <QrCode className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={claimCodeInput}
                    onChange={(e) => setClaimCodeInput(e.target.value)}
                    placeholder={
                      id
                        ? 'Ketik kode sesi (mis. camsess_...) atau tempel URL klaim…'
                        : 'Enter session code (e.g. camsess_...) or paste claim URL…'
                    }
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/60 focus:bg-white text-sm font-mono text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  />
                </div>
                <button
                  type="submit"
                  className="h-11 px-6 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-semibold shadow-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
                >
                  <span>{id ? 'Buka Galeri Sesi' : 'Open Session'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {claimCodeError && (
                <p className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {claimCodeError}
                </p>
              )}
            </div>

            {/* Saved Photobooth Sessions History */}
            <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1E2D4D]">
                    {id ? 'Riwayat Sesi Photobooth Saya' : 'My Photobooth Session History'}
                  </h3>
                  <p className="text-xs text-[#5C6573]">
                    {id
                      ? 'Daftar sesi photobooth yang pernah Anda buka di perangkat ini.'
                      : 'Photobooth sessions you have unlocked or visited on this device.'}
                  </p>
                </div>
              </div>

              {claimedSessions.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-[#2B2B2B]/15 bg-[#FAF7F0]/60 text-center">
                  <Camera className="w-9 h-9 text-[#5C6573]/45 mx-auto mb-2.5" />
                  <h4 className="font-display text-base font-bold text-[#1E2D4D]">
                    {id ? 'Belum Ada Riwayat Sesi Photobooth' : 'No Saved Photobooth Sessions Yet'}
                  </h4>
                  <p className="text-xs text-[#5C6573] max-w-md mx-auto mt-1 leading-relaxed">
                    {id
                      ? 'Setiap kali Anda memindai QR atau membuka tautan klaim foto, sesi Anda akan otomatis tersimpan di sini agar mudah dibuka kembali.'
                      : 'Whenever you scan a booth QR code or open a claim link, your session will automatically appear here for easy access.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {claimedSessions.map((item) => (
                    <div
                      key={item.token}
                      className="p-4 rounded-2xl border border-[#2B2B2B]/10 bg-[#FAF7F0]/60 hover:bg-[#FAF7F0] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              {item.isUnlocked ? (id ? 'Siap Unduh' : 'Unlocked') : (id ? 'Tersimpan' : 'Saved')}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono text-[#5C6573]">
                            {new Date(item.savedAt).toLocaleDateString(id ? 'id-ID' : 'en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-[#1E2D4D] truncate">{item.eventTitle}</h4>
                        <p className="text-[11px] font-mono text-[#5C6573] truncate mt-0.5">
                          Token: {item.token.slice(0, 18)}…
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          href={`/c/${encodeURIComponent(item.token)}`}
                          className="px-3.5 py-2 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <span>{id ? 'Buka' : 'Open'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedSession(item.token)}
                          className="p-2 rounded-xl border border-[#2B2B2B]/10 bg-white hover:border-red-300 text-[#5C6573] hover:text-[#D12730] transition-colors cursor-pointer"
                          title={id ? 'Hapus dari daftar' : 'Remove from list'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: EDIT PROFIL SAYA */}
        {activeTab === 'profile' && (
          <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
            <h2 className="font-display text-xl font-extrabold text-[#1E2D4D] mb-1">
              {id ? 'Perbarui Informasi Profil' : 'Edit Profile Information'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C6573] mb-6">
              {id
                ? 'Data nama, email, dan nomor WhatsApp Anda digunakan untuk mengisi otomatis formulir klaim sesi photobooth.'
                : 'Your name, email, and WhatsApp number are used to auto-fill photobooth session claim forms.'}
            </p>

            {profileMsg && (
              <div
                className={`mb-6 p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 ${
                  profileMsg.error
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {profileMsg.error ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleProfileSubmit} className="space-y-5 max-w-xl">
              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Nama Lengkap' : 'Full Name'}
                </label>
                <div className="relative">
                  <UserRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-11 pl-10 pr-4 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Alamat Email' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/60" />
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full h-11 pl-10 pr-28 bg-[#FAF7F0] border border-[#2B2B2B]/10 rounded-xl text-sm text-[#5C6573] cursor-not-allowed"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    {id ? 'Terverifikasi' : 'Verified'}
                  </span>
                </div>
                <span className="text-[11px] text-[#5C6573] mt-1.5 block">
                  {id
                    ? 'Email akun dikunci untuk menjaga keamanan sesi dan kepemilikan galeri foto.'
                    : 'Email is locked to protect session security and photo ownership.'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                    {id ? 'Nomor WhatsApp / HP' : 'Phone / WhatsApp'}
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                    <input
                      type="tel"
                      placeholder="08123456789"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      className="w-full h-11 pl-10 pr-4 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                    {id ? 'Jenis Kelamin' : 'Gender'}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full h-11 px-3.5 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  >
                    <option value="">{id ? 'Pilih…' : 'Select…'}</option>
                    <option value="MALE">{id ? 'Laki-laki' : 'Male'}</option>
                    <option value="FEMALE">{id ? 'Perempuan' : 'Female'}</option>
                    <option value="OTHER">{id ? 'Lainnya' : 'Other'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                    {id ? 'Tanggal Lahir' : 'Date of Birth'}
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full h-11 pl-10 pr-3 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Bio / Catatan' : 'Bio / Short Note'}
                </label>
                <textarea
                  rows={3}
                  placeholder={id ? 'Tulis catatan singkat atau status Anda…' : 'A short note or quote…'}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full p-3.5 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={profileSaving}
                className="h-11 px-6 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white font-semibold text-sm shadow-xs flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {profileSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{id ? 'Simpan Perubahan Profil' : 'Save Profile Changes'}</span>
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: KEAMANAN & SANDI */}
        {activeTab === 'security' && (
          <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
            <h2 className="font-display text-xl font-extrabold text-[#1E2D4D] mb-1">
              {id ? 'Ubah Kata Sandi' : 'Change Password'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C6573] mb-6">
              {id
                ? 'Gunakan kata sandi yang kuat minimal 6 karakter untuk melindungi akun dan galeri foto Anda.'
                : 'Choose a strong password of at least 6 characters to protect your account and photo vault.'}
            </p>

            {pwMsg && (
              <div
                className={`mb-6 p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 ${
                  pwMsg.error
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {pwMsg.error ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{pwMsg.text}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-5 max-w-md">
              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Kata Sandi Saat Ini' : 'Current Password'}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full h-11 pl-10 pr-12 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="cam-icon-button absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6573] hover:text-[#1E2D4D] cam-password-toggle"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Kata Sandi Baru (Min. 6 Karakter)' : 'New Password (Min. 6 Characters)'}
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-11 pl-10 pr-4 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                  {id ? 'Konfirmasi Kata Sandi Baru' : 'Confirm New Password'}
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-11 pl-10 pr-4 bg-[#FAF7F0]/50 focus:bg-white border border-[#2B2B2B]/15 rounded-xl text-sm text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={pwSaving}
                className="h-11 px-6 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white font-semibold text-sm shadow-xs flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {pwSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>{id ? 'Perbarui Kata Sandi' : 'Update Password'}</span>
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: HAK AKSES & FITUR */}
        {activeTab === 'activity' && (
          <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
            <h2 className="font-display text-xl font-extrabold text-[#1E2D4D] mb-1">
              {id ? 'Navigasi Cepat & Fitur Akun' : 'Quick Navigation & Features'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C6573] mb-6">
              {id
                ? 'Jelajahi seluruh layanan PowerPlay 3.0 × CAM. yang terhubung dengan akun Anda.'
                : 'Explore all PowerPlay 3.0 × CAM. services connected to your account.'}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  href: '/c',
                  icon: QrCode,
                  accent: 'bg-[#D12730]/10 text-[#D12730]',
                  title: id ? 'Portal Klaim Photobooth & Story 9:16' : 'Photobooth Claim & 9:16 Story',
                  desc: id
                    ? 'Ambil foto strip, video animasi 30 FPS, dan buat kolase Instagram Story 9:16.'
                    : 'Retrieve photo strips, 30 FPS videos, and generate 9:16 Instagram Stories.',
                  cta: id ? 'Buka Portal Klaim' : 'Open Claim Portal',
                },
                {
                  href: '/events',
                  icon: Layers,
                  accent: 'bg-[#425D9A]/10 text-[#425D9A]',
                  title: id ? 'Galeri Acara & Pencarian Wajah' : 'Event Gallery & Face Search',
                  desc: id
                    ? 'Temukan foto dokumentasi acara Anda secara cepat menggunakan pencarian swafoto.'
                    : 'Find official event documentation photos quickly using selfie search.',
                  cta: id ? 'Lihat Galeri Acara' : 'Browse Event Gallery',
                },
                {
                  href: '/albums',
                  icon: History,
                  accent: 'bg-[#5B2C6F]/10 text-[#5B2C6F]',
                  title: id ? 'Album Bersama' : 'Shared Albums',
                  desc: id
                    ? 'Koleksi album kolaboratif bersama teman dan peserta acara lainnya.'
                    : 'Collaborative photo albums with event participants and friends.',
                  cta: id ? 'Buka Album Bersama' : 'Open Shared Albums',
                },
                user?.role === 'ADMIN'
                  ? {
                      href: '/portal',
                      icon: Sparkles,
                      accent: 'bg-[#FFD100]/25 text-[#1E2D4D]',
                      title: id ? 'Portal Panitia / Admin' : 'Staff / Admin Portal',
                      desc: id
                        ? 'Pengelolaan bilik foto, riwayat sesi, rekap pembayaran QRIS, dan perangkat.'
                        : 'Manage photobooths, session logs, QRIS payment records, and hardware.',
                      cta: id ? 'Buka Portal Pengelola' : 'Open Staff Portal',
                    }
                  : {
                      href: '/privacy',
                      icon: ShieldCheck,
                      accent: 'bg-[#174C48]/12 text-[#174C48]',
                      title: id ? 'Pusat Privasi & Data Wajah' : 'Privacy & Face Data Centre',
                      desc: id
                        ? 'Kelola persetujuan pencarian wajah AI, riwayat akses, dan pengaturan privasi akun Anda.'
                        : 'Manage AI face search consent, access settings, and your account privacy.',
                      cta: id ? 'Buka Pusat Privasi' : 'Open Privacy Centre',
                    },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.href}
                    href={card.href}
                    className="p-5 rounded-2xl border border-[#2B2B2B]/10 bg-[#FAF7F0]/55 hover:bg-white hover:border-[#425D9A]/30 hover:shadow-sm transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3.5 ${card.accent}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="font-display text-base font-bold text-[#1E2D4D] mb-1">
                        {card.title}
                      </h3>
                      <p className="text-xs text-[#5C6573] leading-relaxed">{card.desc}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-[#2B2B2B]/8 flex items-center justify-between text-xs font-semibold text-[#425D9A]">
                      <span>{card.cta}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

'use client';

import { useLanguage } from '../../components/LanguageProvider';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Camera, Layers, Sliders, CheckCircle2, QrCode, Sparkles,
  ArrowRight, ShieldCheck, Palette, Download, Film, Eye, Scan,
  ChevronRight, ArrowLeft
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import UserAuthModal from '../../components/UserAuthModal';
import CamBoothModal from '../../components/CamBoothModal';
import { User } from '../../lib/api';

interface UIScreenStep {
  step: string;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  previewType: 'welcome' | 'frames' | 'auth' | 'filters' | 'capture' | 'confirm' | 'design' | 'qr';
}

const UI_STEPS: UIScreenStep[] = [
  {
    step: '01',
    title: 'Main Screen',
    subtitle: 'Touch-to-Start Kiosk Hero',
    description: 'High-impact greeting display optimized for event photo booth kiosks. Welcomes guests and launches the session with a single tap.',
    badge: 'Welcome Hero',
    previewType: 'welcome',
  },
  {
    step: '02',
    title: 'Choose Frame',
    subtitle: 'Layout & Multi-Shot Selection',
    description: 'Participants select their preferred layout: Classic 4-Cut Strip, Wide 2-Cut Card, or Single-Take Polaroid snapshot.',
    badge: 'Layout Engine',
    previewType: 'frames',
  },
  {
    step: '03',
    title: 'Participant Check-in',
    subtitle: 'One-Tap Session Binding',
    description: 'Swift identity check using attendee name and email. Immediately sets up the user profile for ArcFace 512-d facial indexing.',
    badge: 'pgvector Auth',
    previewType: 'auth',
  },
  {
    step: '04',
    title: 'Choose Filters',
    subtitle: 'Real-Time Studio Tone Adjustments',
    description: 'Live studio color grading: K-Glow bright skin tone, Seoul Noir high-contrast monochrome, or Warm 90s analog film.',
    badge: 'Live Color Grading',
    previewType: 'filters',
  },
  {
    step: '05',
    title: 'Photo Capture',
    subtitle: '3-Second Shutter Countdown & Flash',
    description: 'Synchronized visual countdown (3, 2, 1, CAM.!) paired with soft screen flash and multi-take capture sequencing.',
    badge: 'Camera Shutter',
    previewType: 'capture',
  },
  {
    step: '06',
    title: 'Confirm Takes',
    subtitle: 'Shot Review & Sequence Selection',
    description: 'Guests inspect every captured frame, picking their favorite takes or triggering a quick retake before printing.',
    badge: 'Frame Review',
    previewType: 'confirm',
  },
  {
    step: '07',
    title: 'Design Frame',
    subtitle: 'Custom Borders & Event Stamps',
    description: 'Choose from Studio Black, CAM. Blue, Paper White, or Sky Blue frame borders with auto-generated date and branding stamps.',
    badge: 'Frame Customizer',
    previewType: 'design',
  },
  {
    step: '08',
    title: 'QR Code & AI Match',
    subtitle: 'High-Res Strip & Gallery Unlock',
    description: 'Instant QR code on screen for immediate photo strip download, while the 512-d face vector unlocks personal event photos in real time.',
    badge: 'Selfie-to-Find',
    previewType: 'qr',
  },
];

export default function CamUIPage() {
  const { t, language } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isBoothOpen, setIsBoothOpen] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  useEffect(() => {
    const saved = localStorage.getItem('event_user');
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  const activeStep = UI_STEPS[activeStepIndex];

  const handleOpenBooth = () => {
    if (!user) setIsAuthOpen(true);
    else setIsBoothOpen(true);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#f8fafc]">
      <Navbar
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSelfie={handleOpenBooth}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full">
        {/* Breadcrumbs */}
        <div className="flex items-center gap-2 text-[12px] text-slate-500 mb-8">
          <Link href="/" className="hover:text-blue-600 transition-colors">{t("Home")}</Link>
          <span>/</span>
          <span className="text-slate-800 font-medium">{t("UI Architecture")}</span>
        </div>

        {/* Hero Section: Clean White & Cobalt Blue */}
        <div className="max-w-3xl mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-xs font-semibold text-blue-700 mb-4 shadow-2xs">
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            <span>{t("Interactive Kiosk Architecture")}</span>
          </div>

          <h1 className="text-heading text-slate-900 text-3xl sm:text-5xl font-black tracking-tight">
            {t("Photo Booth User Journey")}</h1>

          <p className="mt-4 text-[15px] text-slate-600 leading-relaxed">
            {t("A comprehensive, screen-by-screen breakdown of the touchscreen kiosk experience. Every stage is engineered for frictionless self-service, custom event branding, and instant ArcFace 512-d biometric indexing.")}</p>

          <div className="mt-6 flex flex-wrap items-center gap-3.5">
            <button
              onClick={handleOpenBooth}
              className="btn-blue text-[13px]"
            >
              <Camera className="w-4 h-4" />
              <span>{t("Launch Live Photo Booth")}</span>
            </button>
            <Link
              href="/gallery"
              className="btn-ghost text-[13px]"
            >
              <span>{t("Explore Gallery")}</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </Link>
          </div>
        </div>

        {/* 8-Step Interactive Grid */}
        <section className="mb-14">
          <div className="flex items-center justify-between mb-5">
            <div>
              <span className="section-label">{t("Screen Sequence")}</span>
              <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                {t("8-Stage Walkthrough")}</h2>
            </div>
            <span className="text-[12px] text-slate-500 hidden sm:inline">
              {t("Select any stage below to inspect specifications")}</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {UI_STEPS.map((stepItem, idx) => {
              const isSelected = activeStepIndex === idx;
              return (
                <div
                  key={stepItem.step}
                  onClick={() => setActiveStepIndex(idx)}
                  className={`card p-3.5 cursor-pointer transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40 shadow-blue-sm ring-2 ring-blue-500/20'
                      : 'hover:border-slate-300'
                  }`}
                >
                  {/* Clean Visual Preview Card */}
                  <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 flex items-center justify-center p-3 select-none">
                    {stepItem.previewType === 'welcome' && (
                      <div className="w-full h-full rounded-lg bg-blue-600 text-white flex flex-col items-center justify-center p-2 text-center shadow-xs">
                        <span className="text-[10px] font-black uppercase tracking-wider">CAM.</span>
                        <span className="text-[8px] opacity-80 mt-0.5">{t("TOUCH TO START")}</span>
                      </div>
                    )}

                    {stepItem.previewType === 'frames' && (
                      <div className="flex items-center gap-2 justify-center">
                        <div className="w-6 h-14 rounded bg-white border border-blue-200 flex flex-col justify-around p-0.5 shadow-2xs">
                          <span className="w-full h-2 bg-blue-100 rounded-[2px]" />
                          <span className="w-full h-2 bg-blue-100 rounded-[2px]" />
                          <span className="w-full h-2 bg-blue-100 rounded-[2px]" />
                          <span className="w-full h-2 bg-blue-100 rounded-[2px]" />
                        </div>
                        <div className="w-9 h-12 rounded bg-white border border-blue-200 flex flex-col justify-around p-0.5 shadow-2xs">
                          <span className="w-full h-4 bg-blue-100 rounded-[2px]" />
                          <span className="w-full h-4 bg-blue-100 rounded-[2px]" />
                        </div>
                      </div>
                    )}

                    {stepItem.previewType === 'auth' && (
                      <div className="w-full flex flex-col gap-1 items-center justify-center">
                        <div className="w-16 h-2.5 rounded bg-slate-200" />
                        <div className="w-20 h-4 rounded bg-blue-600 text-white flex items-center justify-center text-[7px] font-bold shadow-2xs">
                          {t("SIGN IN")}</div>
                        <div className="w-12 h-2 rounded bg-emerald-100 border border-emerald-200" />
                      </div>
                    )}

                    {stepItem.previewType === 'filters' && (
                      <div className="flex gap-1.5 items-center">
                        <div className="w-7 h-9 rounded bg-sky-50 border border-sky-200" />
                        <div className="w-7 h-9 rounded bg-blue-600 border border-blue-700 shadow-2xs" />
                        <div className="w-7 h-9 rounded bg-slate-800 border border-slate-900" />
                      </div>
                    )}

                    {stepItem.previewType === 'capture' && (
                      <div className="relative w-full h-full rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-xs">
                        <Camera className="w-5 h-5 text-sky-400" />
                        <span className="absolute bottom-1 font-mono text-[9px] font-bold text-sky-300">03s</span>
                      </div>
                    )}

                    {stepItem.previewType === 'confirm' && (
                      <div className="grid grid-cols-2 gap-1 w-20">
                        <div className="h-6 rounded bg-white border border-emerald-500 flex items-center justify-center shadow-2xs">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        </div>
                        <div className="h-6 rounded bg-white border border-slate-200" />
                        <div className="h-6 rounded bg-white border border-slate-200" />
                        <div className="h-6 rounded bg-white border border-slate-200" />
                      </div>
                    )}

                    {stepItem.previewType === 'design' && (
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="flex gap-1.5">
                          <span className="w-3.5 h-3.5 rounded-full bg-slate-900 border border-black" />
                          <span className="w-3.5 h-3.5 rounded-full bg-blue-600 border border-blue-700" />
                          <span className="w-3.5 h-3.5 rounded-full bg-white border border-slate-300" />
                        </div>
                        <span className="text-[8px] font-mono text-slate-500 font-bold">{t("FRAME THEMES")}</span>
                      </div>
                    )}

                    {stepItem.previewType === 'qr' && (
                      <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200 shadow-2xs">
                        <QrCode className="w-6 h-6 text-slate-900" />
                        <div className="flex flex-col text-[7px] font-bold text-slate-500">
                          <span className="text-emerald-600">{t("READY")}</span>
                          <span>{t("SCAN ME")}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Title & Badge */}
                  <div className="mt-3 flex items-center gap-2 px-0.5">
                    <span className={isSelected ? 'step-badge' : 'step-badge-outline'}>
                      {stepItem.step}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-[13px] font-bold text-slate-900 truncate">
                        {stepItem.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 truncate">
                        {stepItem.badge}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Detailed Inspector Card */}
        <section className="card p-6 sm:p-8 mb-14 border border-slate-200">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="step-badge">{activeStep.step}</span>
                <span className="text-[11px] font-bold uppercase tracking-widest text-blue-600">
                  {t("Stage Details")}</span>
              </div>

              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {t(activeStep.title)} — {t(activeStep.subtitle)}
              </h3>

              <p className="text-[13px] text-slate-600 mt-2.5 leading-relaxed">
                {t(activeStep.description)}
              </p>

              <div className="mt-6 space-y-2.5 text-[13px] text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t("Customizable layout, colors, stickers, and event branding.")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t("Ultra-responsive web camera rendering with zero lag.")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t("Direct vector extraction via ArcFace buffalo_s ONNX engine.")}</span>
                </div>
              </div>

              <div className="mt-8 flex items-center gap-3">
                <button
                  onClick={handleOpenBooth}
                  className="btn-blue text-[13px]"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t("Test in Photo Booth")}</span>
                </button>

                <button
                  onClick={() => setActiveStepIndex((prev) => (prev + 1) % UI_STEPS.length)}
                  className="btn-ghost text-[13px]"
                >
                  <span>{t("Next Stage")}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>

            {/* Simulated Display Mockup in Midnight Navy */}
            <div className="md:col-span-7 bg-[#0a192f] text-white rounded-2xl p-6 border border-slate-800 shadow-xl">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800 text-[12px] text-slate-400 font-mono">
                <span className="text-sky-400">{t("CAM. KIOSK OS • SCREEN")}{" "}{activeStep.step}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                  {t("ACTIVE PREVIEW")}</span>
              </div>

              <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-slate-900/80 border border-slate-700 flex flex-col p-6 items-center justify-center text-center shadow-inner">
                <span className="step-badge w-10 h-10 text-sm mb-3 shadow-lg shadow-blue-500/30">
                  {activeStep.step}
                </span>
                <h4 className="text-xl font-black text-white mb-1">
                  {t(activeStep.title)}
                </h4>
                <p className="text-[13px] text-slate-300 max-w-sm mb-4">
                  {t(activeStep.subtitle)}
                </p>
                <div className="px-3.5 py-1.5 rounded-xl bg-blue-600/30 border border-blue-500/40 text-[12px] text-sky-300 font-semibold">
                  {t("Mode:")}{t(activeStep.badge)}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Frame Format Showcase */}
        <section className="mb-14">
          <div className="text-center max-w-xl mx-auto mb-8">
            <span className="section-label">{t("Print & Digital Specs")}</span>
            <h2 className="text-heading text-slate-900 mt-1">{t("Available Print Layouts")}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="card p-6">
              <span className="step-badge mb-4">01</span>
              <h3 className="text-base font-bold text-slate-900 mb-1.5">{t("Classic 4-Cut Strip")}</h3>
              <p className="text-[13px] text-slate-600 mb-4 leading-relaxed">
                {t("Vertical 2x6 inch photo strip featuring 4 sequential photo frames, custom event header, and date stamp.")}</p>
              <div className="p-3 rounded-xl bg-slate-50 text-[12px] font-mono text-slate-700 border border-slate-200">
                {t("Canvas: 1200 × 3600 px (300 DPI)")}</div>
            </div>

            <div className="card p-6">
              <span className="step-badge mb-4">02</span>
              <h3 className="text-base font-bold text-slate-900 mb-1.5">{t("Wide 2-Cut Card")}</h3>
              <p className="text-[13px] text-slate-600 mb-4 leading-relaxed">
                {t("Horizontal 4x6 inch postcard layout designed for group photos, speakers, and keynote stage snaps.")}</p>
              <div className="p-3 rounded-xl bg-slate-50 text-[12px] font-mono text-slate-700 border border-slate-200">
                {t("Canvas: 1800 × 2400 px (300 DPI)")}</div>
            </div>

            <div className="card p-6">
              <span className="step-badge mb-4">03</span>
              <h3 className="text-base font-bold text-slate-900 mb-1.5">{t("ArcFace Selfie Pass")}</h3>
              <p className="text-[13px] text-slate-600 mb-4 leading-relaxed">
                {t("Single-frame polaroid with biometric facial landmark verification for instant pgvector gallery matching.")}</p>
              <div className="p-3 rounded-xl bg-slate-50 text-[12px] font-mono text-slate-700 border border-slate-200">
                {t("Vector: 512-d ArcFace • HNSW Cosine Index")}</div>
            </div>
          </div>
        </section>
      </main>

      {/* Modals */}
      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentUser={user}
        onUserSelected={(u) => setUser(u)}
      />

      {user && (
        <CamBoothModal
          isOpen={isBoothOpen}
          onClose={() => setIsBoothOpen(false)}
          user={user}
          onSuccess={() => {
            const updated = { ...user, hasScannedFace: true };
            setUser(updated);
            localStorage.setItem('event_user', JSON.stringify(updated));
          }}
        />
      )}
    </div>
  );
}

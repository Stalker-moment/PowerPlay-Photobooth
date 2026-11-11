'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, Scan, Sparkles, Film, ArrowRight, Play, CheckCircle2 } from 'lucide-react';

interface ScrollStorySequenceProps {
  onOpenSelfie: () => void;
}

export default function ScrollStorySequence({ onOpenSelfie }: ScrollStorySequenceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Scene elements
  const slotRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const faceFrameRef = useRef<HTMLDivElement | null>(null);
  const contactSheetRef = useRef<HTMLDivElement | null>(null);
  const galleryPreviewRef = useRef<HTMLDivElement | null>(null);

  // Copy indicators
  const copyScene1Ref = useRef<HTMLDivElement | null>(null);
  const copyScene2Ref = useRef<HTMLDivElement | null>(null);
  const copyScene3Ref = useRef<HTMLDivElement | null>(null);
  const copyScene4Ref = useRef<HTMLDivElement | null>(null);
  const copyScene5Ref = useRef<HTMLDivElement | null>(null);

  const [isReducedMotion, setIsReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setIsReducedMotion(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    // Only initialize GSAP on desktop when reduced motion is not requested
    if (isReducedMotion || window.innerWidth < 1024) return;

    let ctx: any;

    const initGSAP = async () => {
      try {
        const { gsap } = await import('gsap');
        const { ScrollTrigger } = await import('gsap/ScrollTrigger');
        gsap.registerPlugin(ScrollTrigger);

        if (!containerRef.current || !stageRef.current) return;

        ctx = gsap.context(() => {
          // Master timeline scrubbed by ScrollTrigger
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: containerRef.current,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 1,
              pin: stageRef.current,
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });

          // ── Initial State setup ──
          gsap.set(slotRef.current, { y: 0, opacity: 1 });
          gsap.set(stripRef.current, {
            y: -260,
            scale: 0.85,
            rotation: -2,
            opacity: 0.95,
          });
          gsap.set(contactSheetRef.current, { opacity: 0, scale: 0.9, y: 80 });
          gsap.set(galleryPreviewRef.current, { opacity: 0, y: 60 });

          // ── SCENE 1 (0.00 - 0.20): "Start with a moment." ──
          // Strip emerges from the photobooth slot
          tl.to(
            stripRef.current,
            {
              y: 20,
              rotation: -1,
              opacity: 1,
              duration: 0.2,
              ease: 'power1.out',
            },
            0
          );

          tl.to(copyScene1Ref.current, { opacity: 1, y: 0, duration: 0.08 }, 0.02);
          tl.to(copyScene1Ref.current, { opacity: 0, y: -20, duration: 0.06 }, 0.18);

          // ── SCENE 2 (0.20 - 0.40): "Four frames. One good memory." ──
          // Slot moves up and exits, strip centers and scales up
          tl.to(slotRef.current, { y: -180, opacity: 0, duration: 0.12 }, 0.2);
          tl.to(
            stripRef.current,
            {
              y: 80,
              scale: 1.08,
              rotation: 0,
              duration: 0.2,
              ease: 'power2.inOut',
            },
            0.2
          );

          tl.to(copyScene2Ref.current, { opacity: 1, y: 0, duration: 0.08 }, 0.22);
          tl.to(copyScene2Ref.current, { opacity: 0, y: -20, duration: 0.06 }, 0.38);

          // ── SCENE 3 (0.40 - 0.60): "Connect your selfie." ──
          // Strip moves to the left, Frame 02 is emphasized with viewfinder outline
          tl.to(
            stripRef.current,
            {
              x: -240,
              y: 70,
              scale: 0.92,
              rotation: -2,
              duration: 0.2,
              ease: 'power2.inOut',
            },
            0.4
          );

          tl.to(
            faceFrameRef.current,
            {
              scale: 1.06,
              boxShadow: '0 0 0 2px #E64B32',
              duration: 0.14,
            },
            0.44
          );

          tl.to(copyScene3Ref.current, { opacity: 1, y: 0, duration: 0.08 }, 0.42);
          tl.to(copyScene3Ref.current, { opacity: 0, y: -20, duration: 0.06 }, 0.58);

          // ── SCENE 4 (0.60 - 0.82): "Find the moments you’re part of." ──
          // Contact sheet of event photos appears in depth behind the strip
          tl.to(
            stripRef.current,
            {
              x: -360,
              y: 60,
              scale: 0.78,
              opacity: 0.85,
              duration: 0.18,
            },
            0.6
          );

          tl.to(
            contactSheetRef.current,
            {
              opacity: 1,
              scale: 1,
              y: 0,
              duration: 0.2,
              ease: 'power2.out',
            },
            0.6
          );

          tl.to(copyScene4Ref.current, { opacity: 1, y: 0, duration: 0.08 }, 0.62);
          tl.to(copyScene4Ref.current, { opacity: 0, y: -20, duration: 0.06 }, 0.8);

          // ── SCENE 5 (0.82 - 1.00): "Your moments, together." ──
          // Contact sheet transitions into unified personal gallery preview
          tl.to(contactSheetRef.current, { opacity: 0.15, scale: 0.95, duration: 0.14 }, 0.82);
          tl.to(stripRef.current, { opacity: 0.3, duration: 0.12 }, 0.82);

          tl.to(
            galleryPreviewRef.current,
            {
              opacity: 1,
              y: 0,
              duration: 0.18,
              ease: 'power2.out',
            },
            0.82
          );

          tl.to(copyScene5Ref.current, { opacity: 1, y: 0, duration: 0.08 }, 0.84);
        }, containerRef);
      } catch (err) {
        console.warn('GSAP ScrollTrigger notice:', err);
      }
    };

    initGSAP();

    return () => {
      if (ctx) ctx.revert();
    };
  }, [isReducedMotion]);

  return (
    <section
      ref={containerRef}
      className={`relative w-full ${
        isReducedMotion ? 'min-h-auto py-16' : 'lg:h-[420vh]'
      }`}
      aria-label="Photo booth from moment to memory storytelling sequence"
    >
      {/* ── Desktop Pinned Stage (1 Viewport) ── */}
      <div
        ref={stageRef}
        className={`w-full bg-paper overflow-hidden ${
          isReducedMotion
            ? 'relative'
            : 'hidden lg:flex lg:h-screen lg:flex-col lg:justify-between lg:py-10'
        }`}
      >
        <div className="max-w-7xl mx-auto w-full px-6 sm:px-10 lg:px-12 flex-1 flex flex-col justify-between relative">
          {/* Top Story Timeline Tracker */}
          <div className="w-full flex items-center justify-between border-b border-divider pb-3 z-30">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rounded-full bg-vermilion" />
              <span className="editorial-caption text-ink font-bold">
                From Moment to Memory • Visual Sequence
              </span>
            </div>
            <div className="editorial-caption text-ink-muted">
              CAM. PHOTO BOOTH & EVENT GALLERY
            </div>
          </div>

          {/* Center Stage Arena */}
          <div className="relative w-full flex-1 flex items-center justify-center my-4 overflow-hidden">
            {/* Photobooth Aperture Slot (Anchor for Scene 1) */}
            <div
              ref={slotRef}
              className="absolute top-0 z-20 flex flex-col items-center pointer-events-none"
            >
              <div className="aperture-slot flex items-center justify-center">
                <span className="w-20 h-1 rounded-xs bg-divider/30" />
              </div>
              <span className="editorial-caption text-[9px] mt-1 text-ink-muted tracking-widest">
                PHOTOBOOTH DISPENSE TRAY
              </span>
            </div>

            {/* The Main 4-Cut Photobooth Strip (Connecting Object) */}
            <div
              ref={stripRef}
              className="physical-strip w-[250px] z-20 transition-shadow select-none"
              style={{ willChange: 'transform, opacity' }}
            >
              {/* Header on strip */}
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-divider">
                <span className="font-mono text-[9px] font-bold text-ink tracking-tight">CAM.</span>
                <span className="font-mono text-[8px] text-ink-muted">SEOUL 2026</span>
              </div>

              {/* 4 sequential frames */}
              <div className="space-y-2">
                {/* Frame 1 */}
                <div className="strip-frame aspect-[3/2]">
                  <img
                    src="/photos/strip-1.jpg"
                    alt="Photobooth take 01"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 font-mono text-[8px] font-bold text-white/80 bg-ink/60 px-1 py-0.2 rounded-xs">
                    01
                  </span>
                </div>

                {/* Frame 2: The Face ID Highlight Frame */}
                <div
                  ref={faceFrameRef}
                  className="strip-frame aspect-[3/2] transition-all"
                >
                  <img
                    src="/photos/strip-2.jpg"
                    alt="Photobooth take 02 selfie frame"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 font-mono text-[8px] font-bold text-white bg-vermilion px-1 py-0.2 rounded-xs">
                    02 • FACE KEY
                  </span>
                </div>

                {/* Frame 3 */}
                <div className="strip-frame aspect-[3/2]">
                  <img
                    src="/photos/strip-3.jpg"
                    alt="Photobooth take 03"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 font-mono text-[8px] font-bold text-white/80 bg-ink/60 px-1 py-0.2 rounded-xs">
                    03
                  </span>
                </div>

                {/* Frame 4 */}
                <div className="strip-frame aspect-[3/2]">
                  <img
                    src="/photos/strip-4.jpg"
                    alt="Photobooth take 04"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 font-mono text-[8px] font-bold text-white/80 bg-ink/60 px-1 py-0.2 rounded-xs">
                    04
                  </span>
                </div>
              </div>

              {/* Strip Footer Branding */}
              <div className="pt-3 mt-2 border-t border-divider text-center">
                <span className="font-mono text-[8px] font-bold tracking-widest text-ink block">
                  CAM. — CAPTURE AT MOMENT
                </span>
                <span className="font-mono text-[7px] text-ink-muted">
                  PHOTO LINKED
                </span>
              </div>
            </div>

            {/* Contact Sheet (Scene 4: Moments in the background) */}
            <div
              ref={contactSheetRef}
              className="absolute right-4 top-6 max-w-2xl w-full grid grid-cols-3 gap-3.5 z-10 pointer-events-none"
              style={{ willChange: 'transform, opacity' }}
            >
              {[
                { src: '/photos/event-1.jpg', label: 'FRAME 08A • STAGE', ratio: 'aspect-[4/3]' },
                { src: '/photos/event-2.jpg', label: 'FRAME 14B • LOUNGE', ratio: 'aspect-[4/3]' },
                { src: '/photos/event-3.jpg', label: 'FRAME 19A • TOAST', ratio: 'aspect-[4/3]' },
                { src: '/photos/event-4.jpg', label: 'FRAME 27C • DJ SET', ratio: 'aspect-[4/3]' },
                { src: '/photos/event-5.jpg', label: 'FRAME 31A • TERRACE', ratio: 'aspect-[4/3]' },
                { src: '/photos/event-6.jpg', label: 'INDEX MASTER • 36 EXP', ratio: 'aspect-[4/3]' },
              ].map((item, idx) => (
                <div key={idx} className="contact-frame">
                  <div className={`relative ${item.ratio} overflow-hidden bg-ink`}>
                    <img
                      src={item.src}
                      alt={item.label}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-1 right-1 px-1 py-0.5 rounded-xs bg-ink/75 font-mono text-[7px] font-bold text-white">
                      MATCH
                    </div>
                  </div>
                  <span className="editorial-caption text-[8px] block mt-1 truncate">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Personal Gallery Preview (Scene 5: Unified Result) */}
            <div
              ref={galleryPreviewRef}
              className="absolute max-w-xl w-full bg-paper-pure p-6 rounded-md border border-divider shadow-photo-lift z-30"
              style={{ willChange: 'transform, opacity' }}
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-divider">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <span className="editorial-caption text-ink font-bold">
                    PERSONAL EVENT GALLERY UNLOCKED
                  </span>
                </div>
                <span className="editorial-caption text-vermilion font-bold">6 MOMENTS DETECTED</span>
              </div>

              {/* Grid of matched moments */}
              <div className="grid grid-cols-3 gap-2.5 mb-4">
                <div className="relative aspect-[4/3] rounded-xs overflow-hidden bg-ink">
                  <img src="/photos/event-1.jpg" alt="Match 1" className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 text-[8px] font-mono font-bold text-white bg-ink/80 px-1 py-0.2 rounded-xs">
                    98% MATCH
                  </span>
                </div>

                <div className="relative aspect-[4/3] rounded-xs overflow-hidden bg-ink">
                  <img src="/photos/event-2.jpg" alt="Match 2" className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 text-[8px] font-mono font-bold text-white bg-ink/80 px-1 py-0.2 rounded-xs">
                    96% MATCH
                  </span>
                </div>

                {/* Video Card with Timestamp Seek Illustration */}
                <div className="relative aspect-[4/3] rounded-xs overflow-hidden bg-ink">
                  <img src="/photos/event-4.jpg" alt="Video moment" className="w-full h-full object-cover opacity-80" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="w-7 h-7 rounded-full bg-vermilion text-white flex items-center justify-center shadow-md">
                      <Play className="w-3.5 h-3.5 ml-0.5 fill-current" />
                    </span>
                  </div>
                  <span className="absolute bottom-1 left-1 text-[8px] font-mono font-bold text-white bg-ink/90 px-1 py-0.2 rounded-xs flex items-center gap-1">
                    <Film className="w-2.5 h-2.5 text-vermilion" /> 00:12
                  </span>
                </div>
              </div>

              {/* Direct CTA */}
              <div className="flex items-center justify-between pt-2">
                <span className="editorial-caption text-[10px]">
                  All high-res photos & video appearances
                </span>
                <Link
                  href="/gallery?tab=my"
                  className="btn-vermilion text-xs py-2 px-3.5 font-bold uppercase tracking-wider"
                >
                  <span>Open My Gallery</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>

          {/* Bottom Stage Copy Narrative Area (Fixed Safe Area) */}
          <div className="w-full min-h-[90px] relative border-t border-divider pt-4 z-30">
            {/* Copy 1 */}
            <div
              ref={copyScene1Ref}
              className="absolute inset-0 flex flex-col justify-start"
              style={{ opacity: 1 }}
            >
              <span className="editorial-caption text-vermilion font-bold">01 / CAPTURE</span>
              <h3 className="headline-section text-ink mt-0.5">Start with a moment.</h3>
              <p className="text-xs text-ink-muted mt-1 max-w-lg">
                Step into the photobooth kiosk. Select your frame layout and capture your 4-cut physical strip.
              </p>
            </div>

            {/* Copy 2 */}
            <div
              ref={copyScene2Ref}
              className="absolute inset-0 flex flex-col justify-start"
              style={{ opacity: 0 }}
            >
              <span className="editorial-caption text-vermilion font-bold">02 / THE STRIP</span>
              <h3 className="headline-section text-ink mt-0.5">Four frames. One good memory.</h3>
              <p className="text-xs text-ink-muted mt-1 max-w-lg">
                Your high-resolution photo strip is instantly rendered with studio color toning and event branding.
              </p>
            </div>

            {/* Copy 3 */}
            <div
              ref={copyScene3Ref}
              className="absolute inset-0 flex flex-col justify-start"
              style={{ opacity: 0 }}
            >
              <span className="editorial-caption text-vermilion font-bold">03 / CONNECT</span>
              <h3 className="headline-section text-ink mt-0.5">Connect your selfie.</h3>
              <p className="text-xs text-ink-muted mt-1 max-w-lg">
                One frame links your face. ArcFace creates a permanent 512-dimensional vector key — no passwords needed.
              </p>
            </div>

            {/* Copy 4 */}
            <div
              ref={copyScene4Ref}
              className="absolute inset-0 flex flex-col justify-start"
              style={{ opacity: 0 }}
            >
              <span className="editorial-caption text-vermilion font-bold">04 / DISCOVER</span>
              <h3 className="headline-section text-ink mt-0.5">Find the moments you’re part of.</h3>
              <p className="text-xs text-ink-muted mt-1 max-w-lg">
                Our smart gallery scans event photos and video frames, automatically locating you across the venue.
              </p>
            </div>

            {/* Copy 5 */}
            <div
              ref={copyScene5Ref}
              className="absolute inset-0 flex flex-col justify-start"
              style={{ opacity: 0 }}
            >
              <span className="editorial-caption text-vermilion font-bold">05 / YOUR GALLERY</span>
              <h3 className="headline-section text-ink mt-0.5">Your moments, together.</h3>
              <p className="text-xs text-ink-muted mt-1 max-w-lg">
                Every photo you appear in is aggregated into your private gallery, complete with video timestamp jump links.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Mobile / Reduced Motion Vertical Narrative View ── */}
      <div className={`w-full px-6 py-12 ${isReducedMotion ? 'block' : 'lg:hidden'}`}>
        <div className="max-w-xl mx-auto space-y-12">
          <div className="border-b border-divider pb-4">
            <span className="editorial-caption text-vermilion font-bold">The CAM. Journey</span>
            <h2 className="headline-section text-ink mt-1">From Moment to Memory</h2>
            <p className="text-xs text-ink-muted mt-2 leading-relaxed">
              How a single photobooth strip unlocks every event photograph and video you appear in.
            </p>
          </div>

          {/* Stage 1: Capture */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-ink text-paper text-[10px] font-bold flex items-center justify-center">
                1
              </span>
              <h3 className="text-lg font-bold text-ink uppercase tracking-tight">
                Start with a moment.
              </h3>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Step up to the self-service booth, pose for 4 sequential takes with live studio filters, and print your strip.
            </p>
            <div className="physical-strip w-[220px] mx-auto">
              <div className="grid grid-cols-2 gap-1.5">
                <img src="/photos/strip-1.jpg" alt="Pose 1" className="aspect-[3/2] object-cover rounded-xs" />
                <img src="/photos/strip-2.jpg" alt="Pose 2" className="aspect-[3/2] object-cover rounded-xs" />
                <img src="/photos/strip-3.jpg" alt="Pose 3" className="aspect-[3/2] object-cover rounded-xs" />
                <img src="/photos/strip-4.jpg" alt="Pose 4" className="aspect-[3/2] object-cover rounded-xs" />
              </div>
            </div>
          </div>

          {/* Stage 2: Connect */}
          <div className="space-y-4 pt-6 border-t border-divider">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-vermilion text-white text-[10px] font-bold flex items-center justify-center">
                2
              </span>
              <h3 className="text-lg font-bold text-ink uppercase tracking-tight">
                Connect your selfie.
              </h3>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Your booth photo or a quick selfie connects your profile. No complicated account setup required.
            </p>
            <div className="card p-4 max-w-sm mx-auto bg-paper-pure border border-vermilion/30">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xs overflow-hidden border border-vermilion">
                  <img src="/photos/strip-2.jpg" alt="Face Key" className="w-full h-full object-cover" />
                </div>
                <div>
                  <span className="editorial-caption text-vermilion font-bold">FACE VERIFIED</span>
                  <div className="text-xs font-bold text-ink">Photo Match Ready</div>
                </div>
              </div>
            </div>
          </div>

          {/* Stage 3: Discover & Gallery */}
          <div className="space-y-4 pt-6 border-t border-divider">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-ink text-paper text-[10px] font-bold flex items-center justify-center">
                3
              </span>
              <h3 className="text-lg font-bold text-ink uppercase tracking-tight">
                Your moments, together.
              </h3>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              All your event photos and video moments appear in your personal gallery, ready to view and download anytime.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="contact-frame">
                <img src="/photos/event-1.jpg" alt="Event 1" className="aspect-[4/3] object-cover rounded-xs" />
                <span className="editorial-caption text-[8px] mt-1 block">STAGE MOMENT • 98%</span>
              </div>
              <div className="contact-frame">
                <img src="/photos/event-2.jpg" alt="Event 2" className="aspect-[4/3] object-cover rounded-xs" />
                <span className="editorial-caption text-[8px] mt-1 block">LOUNGE • 96%</span>
              </div>
            </div>

            <div className="pt-2">
              <Link
                href="/gallery"
                className="btn-vermilion w-full py-3 text-xs uppercase tracking-wider font-bold"
              >
                <span>Browse Gallery</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

'use client';

import { RefObject, useEffect } from 'react';

export function useStudioMotion(root: RefObject<HTMLDivElement | null>, paused: boolean) {
  useEffect(() => {
    if (paused || !root.current) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    async function setup() {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
      if (disposed || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        const context = gsap.context(() => {
          // Keep essential hero content visible immediately; animate only secondary cards.
          gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((element) => {
            gsap.from(element, { opacity: 0, y: 32, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: element, start: 'top 92%', once: true } });
          });
        }, root.current!);
        return () => context.revert();
      });
      media.add('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
        const cleanups: (() => void)[] = [];
        const context = gsap.context(() => {
          root.current!.querySelectorAll<HTMLElement>('.moment-image').forEach((card) => {
            const rotateX = gsap.quickTo(card, 'rotationX', { duration: 0.65, ease: 'power3.out' });
            const rotateY = gsap.quickTo(card, 'rotationY', { duration: 0.65, ease: 'power3.out' });
            gsap.set(card, { transformPerspective: 900 });
            const move = (event: PointerEvent) => {
              const bounds = card.getBoundingClientRect();
              rotateX(-((event.clientY - bounds.top) / bounds.height - 0.5) * 6);
              rotateY(((event.clientX - bounds.left) / bounds.width - 0.5) * 6);
            };
            const reset = () => { rotateX(0); rotateY(0); };
            card.addEventListener('pointermove', move);
            card.addEventListener('pointerleave', reset);
            cleanups.push(() => { card.removeEventListener('pointermove', move); card.removeEventListener('pointerleave', reset); });
          });
        }, root.current!);
        return () => { cleanups.forEach((dispose) => dispose()); context.revert(); };
      });
      cleanup = () => media.revert();
    }
    setup().catch(() => cleanup?.());
    return () => { disposed = true; cleanup?.(); };
  }, [root, paused]);
}

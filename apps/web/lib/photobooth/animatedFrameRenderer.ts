/**
 * Client-Side Animated Photo Strip & Frame Composite Generator
 * Assembles an animated live photo strip (GIF & WebM) where all photo slots
 * play their respective 1.5s live clips in a synchronized loop.
 * 100% Client-side execution in the browser.
 */

import {
  BoothLayout,
  BoothStyleId,
  FramePalette,
  getBoothLayout,
  getBoothStyle,
  getPhotoWindows,
} from './designs';
import { drawDecoration, PhotoCropAdjustment, StripSticker } from './render';
import { GifEncoder, GifFrameInput } from './gifEncoder';

export interface AnimatedFrameSlot {
  frames: string[]; // Sequence of sampled frame data URLs (10-12 frames)
  stillUrl: string; // Still photo fallback
  crop?: PhotoCropAdjustment;
}

export interface AnimatedFrameOptions {
  slots: AnimatedFrameSlot[];
  layout: BoothLayout;
  style: BoothStyleId;
  palette?: FramePalette;
  filter?: string;
  title?: string;
  date?: string;
  name?: string;
  stickers?: StripSticker[];
  overlayUrl?: string;
  logoUrl?: string;
  fps?: number; // Default 10 fps
  scale?: number; // Default 0.4 for efficient GIF encoding
}

const loadImg = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load frame image.'));
    img.src = src;
  });

function drawFittedTextLocal(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  initialFontSize: number,
  fontFamily: string,
  fontStyle = 'normal'
) {
  let size = initialFontSize;
  ctx.font = `${fontStyle} ${size}px ${fontFamily}`;
  let measured = ctx.measureText(text).width;
  while (measured > maxWidth && size > 11) {
    size -= 1;
    ctx.font = `${fontStyle} ${size}px ${fontFamily}`;
    measured = ctx.measureText(text).width;
  }
  if (measured > maxWidth) {
    while (text.length > 4 && ctx.measureText(text + '…').width > maxWidth) {
      text = text.slice(0, -1);
    }
    text = text + '…';
  }
  ctx.fillText(text, x, y, maxWidth);
}

/**
 * Pre-render a single frame of the entire photobooth strip at time step `frameStep`
 */
function drawSingleStripComposite(
  ctx: CanvasRenderingContext2D,
  loadedSlots: HTMLImageElement[][],
  frameStep: number,
  options: AnimatedFrameOptions,
  logoImg: HTMLImageElement | null,
  overlayImg: HTMLImageElement | null
) {
  const layout = getBoothLayout(options.layout);
  const style = getBoothStyle(options.style);
  const palette = options.palette ?? style.palette;
  const { width, height } = layout;
  const horizontal = options.layout === 'wide-3';

  // 1. Background & ornaments
  drawDecoration(ctx, options.style, width, height, palette);

  // 2. Photo Windows with live motion
  const windows = getPhotoWindows(options.layout);
  for (let i = 0; i < windows.length; i++) {
    const box = windows[i];
    const slotFrames = loadedSlots[i];
    const photo = slotFrames && slotFrames.length > 0 ? slotFrames[frameStep % slotFrames.length] : null;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(
      box.x,
      box.y,
      box.width,
      box.height,
      options.style === 'ribbon' ? width * 0.035 : options.style === 'signature' ? width * 0.012 : 0
    );
    ctx.clip();

    if (photo) {
      ctx.filter = options.filter || 'none';
      const crop = options.slots[i]?.crop || { zoom: 1, offsetX: 0, offsetY: 0 };
      const zoom = Math.max(1, Math.min(3, crop.zoom || 1));
      const cover = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight) * zoom;
      const sw = box.width / cover;
      const sh = box.height / cover;

      const maxShiftX = Math.max(0, (photo.naturalWidth - sw) / 2);
      const maxShiftY = Math.max(0, (photo.naturalHeight - sh) / 2);
      const sx = Math.max(
        0,
        Math.min(photo.naturalWidth - sw, (photo.naturalWidth - sw) / 2 + Math.max(-1, Math.min(1, crop.offsetX || 0)) * maxShiftX)
      );
      const sy = Math.max(
        0,
        Math.min(photo.naturalHeight - sh, (photo.naturalHeight - sh) / 2 + Math.max(-1, Math.min(1, crop.offsetY || 0)) * maxShiftY)
      );

      ctx.drawImage(photo, sx, sy, sw, sh, box.x, box.y, box.width, box.height);
    } else {
      ctx.fillStyle = palette.border;
      ctx.fillRect(box.x, box.y, box.width, box.height);
    }
    ctx.restore();

    if (options.style === 'film') {
      ctx.save();
      ctx.fillStyle = palette.text;
      ctx.font = `${width * 0.016}px monospace`;
      ctx.fillText(`CAM ${String(i + 1).padStart(2, '0')} ▸`, box.x, box.y + box.height + width * 0.024);
      ctx.restore();
    }
  }

  // 3. Optional Logo & Overlay
  if (logoImg) {
    const logoMaxH = width * (horizontal ? 0.05 : 0.07);
    const logoMaxW = width * 0.35;
    const logoScale = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight, 1);
    const lw = logoImg.naturalWidth * logoScale;
    const lh = logoImg.naturalHeight * logoScale;
    const lx = width / 2 - lw / 2;
    const ly = horizontal ? height * 0.03 : width * 0.035;
    ctx.drawImage(logoImg, lx, ly, lw, lh);
  }

  if (overlayImg) {
    ctx.drawImage(overlayImg, 0, 0, width, height);
  }

  // 4. Typography
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.text;

  const titleY = horizontal ? height * 0.09 : width * 0.11;
  const masthead =
    options.style === 'journal'
      ? 'THE DAILY CAM.'
      : options.style === 'ticket'
      ? 'ADMIT US / CAM.'
      : options.style === 'ribbon'
      ? ''
      : 'CAM. / CAPTURE AT MOMENT';

  if (masthead && !logoImg) {
    ctx.font = `${options.style === 'journal' ? 'bold' : '600'} ${width * (horizontal ? 0.027 : 0.038)}px ${
      options.style === 'journal' ? 'Georgia' : 'Arial'
    }, sans-serif`;
    ctx.fillText(masthead, width / 2, titleY, width * 0.8);
  }

  const footerY = height - (horizontal ? height * 0.16 : width * 0.22);
  const titleFontFamily = options.style === 'journal' || options.style === 'ribbon' ? 'Georgia' : 'Arial, sans-serif';
  const titleStyle = options.style === 'ribbon' ? 'italic' : '500';
  const titleBaseSize = width * (horizontal ? 0.028 : 0.042);

  drawFittedTextLocal(
    ctx,
    options.title?.trim() || 'Capture at moment',
    width / 2,
    footerY,
    width * 0.85,
    titleBaseSize,
    titleFontFamily,
    titleStyle
  );

  if (options.date) {
    ctx.font = `${width * (horizontal ? 0.014 : 0.025)}px monospace`;
    ctx.fillText(options.date, width / 2, footerY + width * 0.05, width * 0.85);
  }

  if (options.name) {
    drawFittedTextLocal(
      ctx,
      options.name,
      width / 2,
      footerY + width * 0.09,
      width * 0.85,
      width * (horizontal ? 0.012 : 0.02),
      'Arial, sans-serif',
      'normal'
    );
  }

  ctx.font = `${width * (horizontal ? 0.01 : 0.018)}px monospace`;
  ctx.fillText('CAM.', width / 2, height - (horizontal ? height * 0.025 : width * 0.035), width * 0.5);

  // 5. Stickers
  for (const sticker of options.stickers ?? []) {
    ctx.save();
    ctx.translate((sticker.x / 100) * width, (sticker.y / 100) * height);
    ctx.rotate((sticker.rotation * Math.PI) / 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = (width / 440) * (sticker.type === 'emoji' ? 36 : 12) * sticker.scale;
    ctx.font = `${sticker.type === 'badge' ? 'bold ' : ''}${size}px ${
      sticker.type === 'emoji' ? '"Segoe UI Emoji", "Apple Color Emoji",' : 'Arial,'
    } sans-serif`;

    if (sticker.type === 'badge') {
      ctx.fillStyle = sticker.color || palette.text;
      const w = ctx.measureText(sticker.content).width + (width / 440) * 18;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -size / 2 - (width / 440) * 6, w, size + (width / 440) * 12, (width / 440) * 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
    }
    ctx.fillText(sticker.content, 0, 0);
    ctx.restore();
  }
}

/**
 * Render and encode an animated GIF composite of the photo strip client-side
 */
export async function renderAnimatedStripGif(options: AnimatedFrameOptions): Promise<Blob> {
  const layout = getBoothLayout(options.layout);
  const scale = options.scale || 0.35; // Scale down for fast client-side encoding & small file size
  const targetWidth = Math.round(layout.width * scale);
  const targetHeight = Math.round(layout.height * scale);
  const fps = options.fps || 10;
  const delayMs = Math.round(1000 / fps);

  // 1. Determine total animation steps
  let maxFrames = 1;
  for (const slot of options.slots) {
    if (slot.frames && slot.frames.length > maxFrames) {
      maxFrames = slot.frames.length;
    }
  }
  const totalSteps = Math.min(15, Math.max(8, maxFrames));

  // 2. Pre-load all slot images
  const loadedSlots: HTMLImageElement[][] = [];
  for (const slot of options.slots) {
    const frameUrls = slot.frames && slot.frames.length > 0 ? slot.frames : [slot.stillUrl];
    const imgs = await Promise.all(frameUrls.map(loadImg));
    loadedSlots.push(imgs);
  }

  // 3. Pre-load optional logo and overlay
  let logoImg: HTMLImageElement | null = null;
  let overlayImg: HTMLImageElement | null = null;
  if (options.logoUrl) {
    try {
      logoImg = await loadImg(options.logoUrl);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  // 4. Initialize Canvas & GIF Encoder
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not initialize canvas for GIF export.');

  const encoder = new GifEncoder({
    width: targetWidth,
    height: targetHeight,
    loop: 0, // infinite loop
  });

  // 5. Render and encode each frame step
  for (let step = 0; step < totalSteps; step++) {
    ctx.save();
    ctx.scale(scale, scale);
    drawSingleStripComposite(ctx, loadedSlots, step, options, logoImg, overlayImg);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    encoder.addFrame({
      data: imgData.data,
      width: targetWidth,
      height: targetHeight,
      delayMs,
    });
  }

  const gifBytes = encoder.finish();
  return new Blob([gifBytes as unknown as BlobPart], { type: 'image/gif' });
}

/**
 * Render and encode an animated WebM video composite of the photo strip client-side
 */
export async function renderAnimatedStripWebm(
  options: AnimatedFrameOptions,
  durationMs = 3000
): Promise<Blob> {
  const layout = getBoothLayout(options.layout);
  const scale = options.scale || 0.5;
  const targetWidth = Math.round(layout.width * scale);
  const targetHeight = Math.round(layout.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas for WebM export.');

  // Pre-load all slot images
  const loadedSlots: HTMLImageElement[][] = [];
  for (const slot of options.slots) {
    const frameUrls = slot.frames && slot.frames.length > 0 ? slot.frames : [slot.stillUrl];
    const imgs = await Promise.all(frameUrls.map(loadImg));
    loadedSlots.push(imgs);
  }

  let logoImg: HTMLImageElement | null = null;
  let overlayImg: HTMLImageElement | null = null;
  if (options.logoUrl) {
    try {
      logoImg = await loadImg(options.logoUrl);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  // Draw initial frame
  ctx.save();
  ctx.scale(scale, scale);
  drawSingleStripComposite(ctx, loadedSlots, 0, options, logoImg, overlayImg);
  ctx.restore();

  const stream = (canvas as any).captureStream ? (canvas as any).captureStream(30) : null;
  if (!stream || typeof MediaRecorder === 'undefined') {
    // Fallback: render GIF if captureStream is unsupported
    return renderAnimatedStripGif(options);
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
    ? 'video/webm;codecs=vp8'
    : 'video/webm';

  return new Promise<Blob>((resolve, reject) => {
    try {
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType }));
      };

      recorder.onerror = (e) => reject(e);

      recorder.start(100);

      let animRunning = true;
      let frame = 0;
      const interval = setInterval(() => {
        if (!animRunning) return;
        frame++;
        ctx.save();
        ctx.scale(scale, scale);
        drawSingleStripComposite(ctx, loadedSlots, frame, options, logoImg, overlayImg);
        ctx.restore();
      }, 100);

      setTimeout(() => {
        animRunning = false;
        clearInterval(interval);
        if (recorder.state === 'recording') {
          recorder.stop();
        }
      }, durationMs);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Controller for interactive live animated playback on an HTML5 canvas element
 */
export async function createAnimatedStripPlayer(
  canvas: HTMLCanvasElement,
  options: AnimatedFrameOptions
): Promise<{ stop: () => void; isPlaying: () => boolean }> {
  const layout = getBoothLayout(options.layout);
  const scale = canvas.width / layout.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { stop: () => {}, isPlaying: () => false };

  const loadedSlots: HTMLImageElement[][] = [];
  for (const slot of options.slots) {
    const frameUrls = slot.frames && slot.frames.length > 0 ? slot.frames : [slot.stillUrl];
    const imgs = await Promise.all(frameUrls.map(loadImg));
    loadedSlots.push(imgs);
  }

  let logoImg: HTMLImageElement | null = null;
  let overlayImg: HTMLImageElement | null = null;
  if (options.logoUrl) {
    try {
      logoImg = await loadImg(options.logoUrl);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  let playing = true;
  let currentStep = 0;
  let lastTime = performance.now();
  const fps = options.fps || 10;
  const frameInterval = 1000 / fps;
  let reqId: number;

  const loop = (now: number) => {
    if (!playing) return;
    if (now - lastTime >= frameInterval) {
      lastTime = now;
      currentStep++;
      ctx.save();
      ctx.scale(scale, scale);
      drawSingleStripComposite(ctx, loadedSlots, currentStep, options, logoImg, overlayImg);
      ctx.restore();
    }
    reqId = requestAnimationFrame(loop);
  };

  reqId = requestAnimationFrame(loop);

  return {
    stop: () => {
      playing = false;
      cancelAnimationFrame(reqId);
    },
    isPlaying: () => playing,
  };
}

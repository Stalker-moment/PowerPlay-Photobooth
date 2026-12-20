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
  getEventLogo,
  isA5Layout,
  resolveFilterCss,
} from './designs';
import {
  clipPhotoWindowPath,
  drawA5CollageExtras,
  drawDecoration,
  drawPhotoWindowAccent,
  PhotoCropAdjustment,
  StripSticker,
} from './render';
import { GifEncoder, GifFrameInput, buildAdaptivePalette } from './gifEncoder';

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
  fps?: number; // Default 30 fps for video, 12 for GIF
  scale?: number; // Default 1.0 for Full Native HD video
  durationMs?: number; // Live clip duration in ms (default 5000ms)
  playbackSpeed?: number; // Default 1.0x natural human speed
  loopMode?: 'natural' | 'boomerang'; // Default 'natural'
}

export type FrameStepInput =
  | number
  | { progress: number; loopMode?: 'natural' | 'boomerang' };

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
 * Pre-filter loaded slot frames onto offscreen canvas buffers.
 * This bakes the CSS tone filter directly into raw image pixel data,
 * 100% immune to browser context clipping bugs or captureStream drops.
 */
export function preFilterSlotImages(
  slots: (HTMLImageElement | HTMLCanvasElement)[][],
  filterCss?: string
): (HTMLImageElement | HTMLCanvasElement)[][] {
  if (!filterCss || filterCss === 'none') return slots;
  return slots.map((slotImgs) =>
    slotImgs.map((img) => {
      const w = (img as any).naturalWidth || (img as any).width || 1280;
      const h = (img as any).naturalHeight || (img as any).height || 720;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cCtx = c.getContext('2d');
      if (!cCtx) return img;
      cCtx.imageSmoothingEnabled = true;
      cCtx.imageSmoothingQuality = 'high';
      try {
        cCtx.filter = filterCss;
      } catch {}
      cCtx.drawImage(img, 0, 0, w, h);
      return c;
    })
  );
}

/**
 * Pre-render a single frame of the entire photobooth strip at time step `frameStep`
 */
function drawSingleStripComposite(
  ctx: CanvasRenderingContext2D,
  loadedSlots: (HTMLImageElement | HTMLCanvasElement)[][],
  frameStep: FrameStepInput,
  options: AnimatedFrameOptions,
  logoImg: HTMLImageElement | null,
  overlayImg: HTMLImageElement | null
) {
  const layout = getBoothLayout(options.layout);
  const style = getBoothStyle(options.style);
  const palette = options.palette ?? style.palette;
  const { width, height } = layout;
  const horizontal = options.layout === 'wide-3';
  const isA5 = isA5Layout(options.layout);

  // 1. Background, ornaments & A5 soft white-edge fade
  drawDecoration(ctx, options.style, width, height, palette, options.layout);

  // 2. Photo Windows with natural 1.0x live motion
  const windows = getPhotoWindows(options.layout);
  for (let i = 0; i < windows.length; i++) {
    const box = windows[i];
    const slotFrames = loadedSlots[i];
    let photo: HTMLImageElement | HTMLCanvasElement | null = null;

    if (slotFrames && slotFrames.length > 0) {
      if (typeof frameStep === 'number') {
        photo = slotFrames[frameStep % slotFrames.length];
      } else {
        const { progress, loopMode } = frameStep;
        const count = slotFrames.length;
        if (loopMode === 'boomerang') {
          // Smooth Boomerang loop (0 -> 1 -> 0)
          const pingPong = progress <= 0.5 ? progress * 2 : (1 - progress) * 2;
          const idx = Math.min(count - 1, Math.max(0, Math.floor(pingPong * count)));
          photo = slotFrames[idx];
        } else {
          // Natural 1.0x real-time forward motion synchronized to elapsed time
          const idx = Math.min(count - 1, Math.max(0, Math.floor(progress * count)));
          photo = slotFrames[idx];
        }
      }
    }

    ctx.save();
    clipPhotoWindowPath(ctx, options.style, box, i, width);
    ctx.clip();

    if (photo) {
      const filterCss = resolveFilterCss(options.filter);
      if (filterCss && filterCss !== 'none') {
        try {
          ctx.filter = filterCss;
        } catch {}
      }
      const crop = options.slots[i]?.crop || { zoom: 1, offsetX: 0, offsetY: 0 };
      const zoom = Math.max(1, Math.min(3, crop.zoom || 1));
      const photoW = (photo as any).naturalWidth || (photo as any).width || 1280;
      const photoH = (photo as any).naturalHeight || (photo as any).height || 720;
      const cover = Math.max(box.width / photoW, box.height / photoH) * zoom;
      const sw = box.width / cover;
      const sh = box.height / cover;

      const maxShiftX = Math.max(0, (photoW - sw) / 2);
      const maxShiftY = Math.max(0, (photoH - sh) / 2);
      const sx = Math.max(
        0,
        Math.min(photoW - sw, (photoW - sw) / 2 + Math.max(-1, Math.min(1, crop.offsetX || 0)) * maxShiftX)
      );
      const sy = Math.max(
        0,
        Math.min(photoH - sh, (photoH - sh) / 2 + Math.max(-1, Math.min(1, crop.offsetY || 0)) * maxShiftY)
      );

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photo, sx, sy, sw, sh, box.x, box.y, box.width, box.height);
    } else {
      ctx.fillStyle = palette.border;
      ctx.fillRect(box.x, box.y, box.width, box.height);
    }
    ctx.restore();

    drawPhotoWindowAccent(ctx, options.style, box, i, width, palette);
  }

  if (isA5) {
    drawA5CollageExtras(ctx, options.style, width, height, palette, windows, options.layout);
  }

  // 3. Optional Logo & Overlay
  if (logoImg) {
    const logoMaxH = isA5 ? height * 0.094 : horizontal ? height * 0.12 : width * 0.13;
    const logoMaxW = isA5 ? width * 0.41 : width * 0.35;
    const logoScale = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight, 1);
    const lw = logoImg.naturalWidth * logoScale;
    const lh = logoImg.naturalHeight * logoScale;
    const lx = width / 2 - lw / 2;
    const ly = isA5 ? height * 0.05 : horizontal ? height * 0.03 : width * 0.035;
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

  const hasA5SubMeta = Boolean(options.date || options.name);
  const footerY = isA5 ? (hasA5SubMeta ? height * 0.861 : height * 0.865) : height - (horizontal ? height * 0.16 : width * 0.22);
  const titleFontFamily =
    isA5 || options.style.startsWith('powerplay-a5-')
      ? 'Berkshire, Georgia, serif'
      : options.style === 'journal' || options.style === 'ribbon'
      ? 'Georgia'
      : 'Arial, sans-serif';
  const titleStyle =
    isA5 || options.style.startsWith('powerplay-a5-')
      ? '400'
      : options.style === 'ribbon'
      ? 'italic'
      : '500';
  const titleBaseSize = width * (isA5 ? 0.036 : horizontal ? 0.028 : 0.042);

  drawFittedTextLocal(
    ctx,
    options.title?.trim() || (isA5 ? 'PowerPlay 3.0' : 'Capture at moment'),
    width / 2,
    footerY,
    width * (isA5 ? 0.78 : 0.85),
    titleBaseSize,
    titleFontFamily,
    titleStyle
  );

  if (options.date) {
    ctx.font = `${width * (isA5 ? 0.0165 : horizontal ? 0.014 : 0.025)}px monospace`;
    ctx.fillText(options.date, width / 2, footerY + width * (isA5 ? 0.033 : 0.05), width * 0.85);
  }

  if (options.name) {
    drawFittedTextLocal(
      ctx,
      options.name,
      width / 2,
      footerY + width * (isA5 ? (options.date ? 0.06 : 0.034) : 0.09),
      width * 0.85,
      width * (isA5 ? 0.016 : horizontal ? 0.012 : 0.02),
      'Arial, sans-serif',
      'normal'
    );
  }

  ctx.font = `700 ${width * (isA5 ? 0.0148 : horizontal ? 0.01 : 0.018)}px Barlow, monospace`;
  ctx.fillText(
    isA5 ? '@POWERPLAY_3.0  ·  TEKNIK ELEKTRO UNS  ·  2026' : 'POWERPLAY 3.0 · CAM.',
    width / 2,
    isA5
      ? options.date && options.name
        ? height * 0.916
        : hasA5SubMeta
        ? height * 0.907
        : height * 0.896
      : height - (horizontal ? height * 0.025 : width * 0.035),
    width * 0.78
  );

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
  // Higher scale for crisp, photorealistic details without posterization
  const scale = options.scale || 0.60;
  const targetWidth = Math.round(layout.width * scale);
  const targetHeight = Math.round(layout.height * scale);

  // 1. Determine total animation steps to cover the full 3.2s live sequence
  let maxFrames = 1;
  for (const slot of options.slots) {
    if (slot.frames && slot.frames.length > maxFrames) {
      maxFrames = slot.frames.length;
    }
  }
  const totalSteps = Math.min(24, Math.max(16, maxFrames));
  const delayMs = options.fps ? Math.round(1000 / options.fps) : Math.max(65, Math.round(3200 / totalSteps));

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
  if (options.logoUrl || getEventLogo(options.style)) {
    try {
      logoImg = await loadImg((options.logoUrl || getEventLogo(options.style))!);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  // Pre-filter slot frames if a filter is active to guarantee 100% baked color tone
  const filterCss = resolveFilterCss(options.filter);
  const slotsToDraw = filterCss && filterCss !== 'none'
    ? preFilterSlotImages(loadedSlots, filterCss)
    : loadedSlots;

  // 4. Initialize Canvas
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not initialize canvas for GIF export.');

  // Pre-render frame 0 to extract representative colors for the adaptive palette
  ctx.save();
  ctx.scale(scale, scale);
  drawSingleStripComposite(ctx, slotsToDraw, 0, options, logoImg, overlayImg);
  ctx.restore();

  const previewData = ctx.getImageData(0, 0, targetWidth, targetHeight).data;
  const adaptivePalette = buildAdaptivePalette(previewData, 256);

  // Initialize GIF Encoder with our custom photo-tailored palette
  const encoder = new GifEncoder({
    width: targetWidth,
    height: targetHeight,
    loop: 0, // infinite loop
    palette: adaptivePalette,
  });

  // 5. Render and encode each frame step
  for (let step = 0; step < totalSteps; step++) {
    const progress = step / totalSteps;
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.save();
    ctx.scale(scale, scale);
    drawSingleStripComposite(
      ctx,
      slotsToDraw,
      { progress, loopMode: options.loopMode || 'natural' },
      options,
      logoImg,
      overlayImg
    );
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
 * Render and encode a buttery-smooth 30fps Video Composite (MP4 / WebM) of the photo strip client-side
 */
export async function renderAnimatedStripVideo(
  options: AnimatedFrameOptions,
  durationMs?: number
): Promise<{ blob: Blob; dataUrl: string; mimeType: string }> {
  const layout = getBoothLayout(options.layout);
  // Full HD studio quality (Scale 0.75 for lightning-fast encoding and silky 30 FPS playback)
  const scale = options.scale || 0.75;
  const targetWidth = Math.round((layout.width * scale) / 8) * 8;
  const targetHeight = Math.round((layout.height * scale) / 8) * 8;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not initialize canvas for Video export.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Pre-load all slot images
  const loadedSlots: HTMLImageElement[][] = [];
  for (const slot of options.slots) {
    const frameUrls = slot.frames && slot.frames.length > 0 ? slot.frames : [slot.stillUrl];
    const imgs = await Promise.all(frameUrls.map(loadImg));
    loadedSlots.push(imgs);
  }

  let logoImg: HTMLImageElement | null = null;
  let overlayImg: HTMLImageElement | null = null;
  if (options.logoUrl || getEventLogo(options.style)) {
    try {
      logoImg = await loadImg((options.logoUrl || getEventLogo(options.style))!);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  // Pre-filter slot frames onto offscreen canvas buffers to guarantee 100% baked color tone
  const filterCss = resolveFilterCss(options.filter);
  const slotsToDraw = filterCss && filterCss !== 'none'
    ? preFilterSlotImages(loadedSlots, filterCss)
    : loadedSlots;

  // Draw initial frame
  ctx.save();
  ctx.scale(scale, scale);
  drawSingleStripComposite(
    ctx,
    slotsToDraw,
    { progress: 0, loopMode: options.loopMode || 'natural' },
    options,
    logoImg,
    overlayImg
  );
  ctx.restore();

  const stream = (canvas as any).captureStream ? (canvas as any).captureStream(30) : null;
  if (!stream || typeof MediaRecorder === 'undefined') {
    // Fallback: render GIF if captureStream or MediaRecorder is unsupported
    const gifBlob = await renderAnimatedStripGif(options);
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(gifBlob);
    });
    return { blob: gifBlob, dataUrl, mimeType: 'image/gif' };
  }

  // Determine video-only codecs (NO audio codec parameters since canvas has no audio track)
  const candidateTypes = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  let chosenMime = 'video/webm';
  for (const t of candidateTypes) {
    if (MediaRecorder.isTypeSupported(t)) {
      chosenMime = t;
      break;
    }
  }

  return new Promise<{ blob: Blob; dataUrl: string; mimeType: string }>((resolve, reject) => {
    try {
      const recorder = new MediaRecorder(stream, {
        mimeType: chosenMime,
        videoBitsPerSecond: 3_500_000, // Studio bit rate: crisp HD motion without payload bloat
      });
      const chunks: Blob[] = [];

      let isStopped = false;
      const safeStop = () => {
        if (isStopped) return;
        isStopped = true;
        try {
          if (recorder.state === 'recording') recorder.stop();
        } catch {}
      };

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const totalSize = chunks.reduce((acc, c) => acc + c.size, 0);
        if (totalSize < 500) {
          console.warn('[renderAnimatedStripVideo] Video chunks empty or <500 bytes, falling back to GIF');
          renderAnimatedStripGif(options)
            .then((gifBlob) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                resolve({
                  blob: gifBlob,
                  dataUrl: (reader.result as string) || '',
                  mimeType: 'image/gif',
                });
              };
              reader.readAsDataURL(gifBlob);
            })
            .catch(reject);
          return;
        }

        const blob = new Blob(chunks, { type: chosenMime });
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve({
            blob,
            dataUrl: (reader.result as string) || '',
            mimeType: chosenMime,
          });
        };
        reader.onerror = () => reject(new Error('Failed to read recorded video blob'));
        reader.readAsDataURL(blob);
      };

      recorder.onerror = (e) => {
        safeStop();
        reject(e);
      };

      recorder.start(100);

      const targetFps = 30;
      const frameIntervalMs = 1000 / targetFps;
      const targetDuration = Math.min(10000, Math.max(1500, durationMs || options.durationMs || 5000));
      const totalFrames = Math.round((targetDuration / 1000) * targetFps);
      const startTime = performance.now();
      let animRunning = true;
      let recordedCount = 0;
      const videoTrack = stream.getVideoTracks()[0] as any;

      const interval = setInterval(() => {
        if (!animRunning || isStopped) {
          clearInterval(interval);
          return;
        }
        const elapsed = performance.now() - startTime;
        if (elapsed >= targetDuration || recordedCount >= totalFrames) {
          animRunning = false;
          clearInterval(interval);
          safeStop();
          return;
        }

        const progress = Math.min(1, elapsed / targetDuration);

        ctx.clearRect(0, 0, targetWidth, targetHeight);
        ctx.save();
        ctx.scale(scale, scale);
        // Step dynamically at 1.0x natural speed synchronized to elapsed time
        drawSingleStripComposite(
          ctx,
          slotsToDraw,
          { progress, loopMode: options.loopMode || 'natural' },
          options,
          logoImg,
          overlayImg
        );
        ctx.restore();

        // Notify stream track that frame is ready
        videoTrack?.requestFrame?.();

        recordedCount++;
      }, frameIntervalMs);

      // Hard safety fallback timeout
      setTimeout(() => {
        if (!isStopped) {
          animRunning = false;
          clearInterval(interval);
          safeStop();
        }
      }, targetDuration + 300);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Backward-compatible wrapper for WebM video composite
 */
export async function renderAnimatedStripWebm(
  options: AnimatedFrameOptions,
  durationMs = 3200
): Promise<Blob> {
  const result = await renderAnimatedStripVideo(options, durationMs);
  return result.blob;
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
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const loadedSlots: HTMLImageElement[][] = [];
  for (const slot of options.slots) {
    const frameUrls = slot.frames && slot.frames.length > 0 ? slot.frames : [slot.stillUrl];
    const imgs = await Promise.all(frameUrls.map(loadImg));
    loadedSlots.push(imgs);
  }

  let logoImg: HTMLImageElement | null = null;
  let overlayImg: HTMLImageElement | null = null;
  if (options.logoUrl || getEventLogo(options.style)) {
    try {
      logoImg = await loadImg((options.logoUrl || getEventLogo(options.style))!);
    } catch {}
  }
  if (options.overlayUrl) {
    try {
      overlayImg = await loadImg(options.overlayUrl);
    } catch {}
  }

  let playing = true;
  const startTime = performance.now();
  const durationMs = Math.min(10000, Math.max(1500, options.durationMs || 5000));
  let reqId: number;

  const loop = (now: number) => {
    if (!playing) return;
    const elapsed = (now - startTime) % durationMs;
    const progress = elapsed / durationMs;
    ctx.save();
    ctx.scale(scale, scale);
    drawSingleStripComposite(
      ctx,
      loadedSlots,
      { progress, loopMode: options.loopMode || 'natural' },
      options,
      logoImg,
      overlayImg
    );
    ctx.restore();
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

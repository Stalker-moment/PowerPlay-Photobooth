import {
  BoothLayout,
  BoothStyleId,
  FramePalette,
  getBoothLayout,
  getBoothStyle,
  getPhotoWindows,
  resolveFilterCss,
} from './designs';

export interface StripSticker {
  content: string;
  type: 'emoji' | 'badge';
  color?: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface PhotoCropAdjustment {
  zoom?: number; // 1.0 to 3.0
  offsetX?: number; // -1.0 to 1.0 relative shift
  offsetY?: number; // -1.0 to 1.0 relative shift
}

export interface StripOptions {
  shots: string[];
  layout: BoothLayout;
  style: BoothStyleId;
  palette?: FramePalette;
  filter?: string;
  title?: string;
  date?: string;
  name?: string;
  stickers?: StripSticker[];
  preview?: boolean;
  // CAM-P2-01 enhancements:
  cropAdjustments?: PhotoCropAdjustment[];
  shotOrder?: number[];
  overlayUrl?: string;
  logoUrl?: string;
}

const loadPhoto = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load a photo. Please try again.'));
    img.src = src;
  });

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const n = i % 2 === 0 ? r : r * 0.26;
    ctx.lineTo(x + Math.cos(a) * n, y + Math.sin(a) * n);
  }
  ctx.closePath();
  ctx.fill();
}

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.55, r * 0.8, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.fillStyle = '#D5B665';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawDecoration(
  ctx: CanvasRenderingContext2D,
  style: BoothStyleId,
  width: number,
  height: number,
  palette: FramePalette
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  const horizontal = width > height;
  const unit = Math.min(width / 1200, height / 1500);
  ctx.strokeStyle = palette.border;
  ctx.fillStyle = palette.border;
  ctx.lineWidth = 3 * unit;

  if (style === 'powerplay-arcade') {
    // Bold neo-brutalist inner border
    ctx.lineWidth = 6 * unit;
    ctx.strokeStyle = '#233958';
    ctx.strokeRect(18 * unit, 18 * unit, width - 36 * unit, height - 36 * unit);
    // Retro stars in top and bottom corners
    ctx.fillStyle = '#233958';
    star(ctx, 42 * unit, 42 * unit, 14 * unit);
    star(ctx, width - 42 * unit, 42 * unit, 14 * unit);
    star(ctx, 42 * unit, height - 42 * unit, 14 * unit);
    star(ctx, width - 42 * unit, height - 42 * unit, 14 * unit);
    // Subtle arcade side dots
    for (let y = 140 * unit; y < height - 120 * unit; y += 180 * unit) {
      ctx.beginPath();
      ctx.arc(28 * unit, y, 4 * unit, 0, Math.PI * 2);
      ctx.arc(width - 28 * unit, y, 4 * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'powerplay-cream') {
    // Elegant double frame with vintage corner brackets
    ctx.lineWidth = 4 * unit;
    ctx.strokeStyle = '#233958';
    ctx.strokeRect(20 * unit, 20 * unit, width - 40 * unit, height - 40 * unit);
    ctx.lineWidth = 1.5 * unit;
    ctx.strokeRect(28 * unit, 28 * unit, width - 56 * unit, height - 56 * unit);
    ctx.fillStyle = '#233958';
    // Corner accent diamonds
    for (const [cx, cy] of [
      [24 * unit, 24 * unit],
      [width - 24 * unit, 24 * unit],
      [24 * unit, height - 24 * unit],
      [width - 24 * unit, height - 24 * unit]
    ]) {
      ctx.fillRect(cx - 3 * unit, cy - 3 * unit, 6 * unit, 6 * unit);
    }
  } else if (style === 'gingham') {
    ctx.save();
    ctx.globalAlpha = 0.48;
    for (let x = 0; x < width; x += 92 * unit) ctx.fillRect(x, 0, 46 * unit, height);
    for (let y = 0; y < height; y += 92 * unit) ctx.fillRect(0, y, width, 46 * unit);
    ctx.restore();
  } else if (style === 'film') {
    for (let y = 40 * unit; y < height - 35 * unit; y += 85 * unit) {
      for (const x of [20 * unit, width - 55 * unit]) {
        ctx.beginPath();
        ctx.roundRect(x, y, 35 * unit, 48 * unit, 6 * unit);
        ctx.fill();
      }
    }
  } else if (style === 'garden') {
    ctx.fillStyle = '#A4B193';
    for (let y = 110 * unit; y < height; y += 270 * unit) {
      flower(ctx, 43 * unit, y, 22 * unit);
      flower(ctx, width - 43 * unit, y + 95 * unit, 18 * unit);
    }
  } else if (style === 'cherry') {
    for (let y = 120 * unit; y < height; y += 330 * unit) {
      for (const x of [42 * unit, width - 58 * unit]) {
        ctx.strokeStyle = '#6E8B69';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 26 * unit, y - 52 * unit, x + 35 * unit, y + 8 * unit);
        ctx.stroke();
        ctx.fillStyle = '#BC5E6B';
        for (const [dx, dy] of [
          [0, 0],
          [34, 10],
        ]) {
          ctx.beginPath();
          ctx.arc(x + dx * unit, y + dy * unit, 14 * unit, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (style === 'ribbon') {
    ctx.strokeStyle = palette.text;
    ctx.lineWidth = 5 * unit;
    const x = width / 2;
    const y = horizontal ? height * 0.1 : width * 0.12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 150 * unit, y - 110 * unit, x - 160 * unit, y + 60 * unit, x, y);
    ctx.bezierCurveTo(x + 160 * unit, y + 60 * unit, x + 150 * unit, y - 110 * unit, x, y);
    ctx.lineTo(x - 40 * unit, y + 65 * unit);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 40 * unit, y + 65 * unit);
    ctx.stroke();
  } else if (style === 'ticket') {
    ctx.setLineDash([13 * unit, 12 * unit]);
    ctx.strokeRect(27 * unit, 27 * unit, width - 54 * unit, height - 54 * unit);
    ctx.setLineDash([]);
    for (let i = 0; i < 48; i++) {
      const bar = i % 3 === 0 ? 7 : 3;
      ctx.fillRect(
        width * 0.34 + i * width * 0.007,
        height - (horizontal ? height * 0.06 : width * 0.085),
        bar * unit,
        horizontal ? height * 0.035 : width * 0.035
      );
    }
  } else if (style === 'journal') {
    for (const y of [
      horizontal ? height * 0.15 : width * 0.165,
      height - (horizontal ? height * 0.22 : width * 0.28),
    ]) {
      ctx.beginPath();
      ctx.moveTo(width * 0.065, y);
      ctx.lineTo(width * 0.935, y);
      ctx.stroke();
    }
  } else {
    // Signature Soft Blue style
    star(ctx, width * 0.065, width * 0.105, 22 * unit);
    star(ctx, width * 0.935, height - width * 0.17, 29 * unit);
    ctx.strokeRect(25 * unit, 25 * unit, width - 50 * unit, height - 50 * unit);
  }
}

/** Draws text fitted gracefully within maxWidth without extreme horizontal distortion */
function drawFittedText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  x: number,
  y: number,
  maxWidth: number,
  baseFontSize: number,
  fontFamily: string,
  weightOrStyle: string = '500'
) {
  let text = rawText.trim();
  let size = baseFontSize;
  ctx.font = `${weightOrStyle} ${size}px ${fontFamily}`;
  let measured = ctx.measureText(text).width;

  if (measured > maxWidth) {
    // Reduce font size proportionally down to 65%
    size = Math.max(baseFontSize * 0.65, baseFontSize * (maxWidth / measured));
    ctx.font = `${weightOrStyle} ${size}px ${fontFamily}`;
    measured = ctx.measureText(text).width;

    // If still exceeds, gracefully truncate with ellipsis
    if (measured > maxWidth) {
      while (text.length > 4 && ctx.measureText(text + '…').width > maxWidth) {
        text = text.slice(0, -1);
      }
      text = text + '…';
    }
  }
  ctx.fillText(text, x, y, maxWidth);
}

/** One renderer for the studio sample, camera output, and downloadable PNG. */
export async function renderPhotoStrip(options: StripOptions) {
  const layout = getBoothLayout(options.layout);
  const style = getBoothStyle(options.style);
  const palette = options.palette ?? style.palette;
  const canvas = document.createElement('canvas');
  const scale = options.preview ? Math.min(1, 650 / layout.width) : 1;
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create your photo strip.');

  ctx.scale(scale, scale);
  const { width, height } = layout;
  const horizontal = options.layout === 'wide-3';

  // 1. Draw frame theme background and vector ornaments
  drawDecoration(ctx, options.style, width, height, palette);

  // 2. Resolve shot ordering if specified
  const orderedShots =
    options.shotOrder && options.shotOrder.length === options.shots.length
      ? options.shotOrder.map((idx) => options.shots[idx])
      : options.shots;

  // 3. Load all photos
  const images = await Promise.all(orderedShots.map(loadPhoto));
  const windows = getPhotoWindows(options.layout);

  // 4. Render photo windows with per-photo crop/zoom adjustments
  for (let i = 0; i < windows.length; i++) {
    const box = windows[i];
    const photo = images[i];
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
      ctx.filter = resolveFilterCss(options.filter);
      const crop = options.cropAdjustments?.[i] || { zoom: 1, offsetX: 0, offsetY: 0 };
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

  // 5. Draw Optional Logo (if provided by custom event template)
  if (options.logoUrl) {
    try {
      const logo = await loadPhoto(options.logoUrl);
      const logoMaxH = width * (horizontal ? 0.05 : 0.07);
      const logoMaxW = width * 0.35;
      const logoScale = Math.min(logoMaxW / logo.naturalWidth, logoMaxH / logo.naturalHeight, 1);
      const lw = logo.naturalWidth * logoScale;
      const lh = logo.naturalHeight * logoScale;
      const lx = width / 2 - lw / 2;
      const ly = horizontal ? height * 0.03 : width * 0.035;
      ctx.drawImage(logo, lx, ly, lw, lh);
    } catch {
      // Gracefully continue without logo if asset fails to load
    }
  }

  // 6. Draw Optional Transparent PNG Overlay (if provided by custom event template)
  if (options.overlayUrl) {
    try {
      const overlay = await loadPhoto(options.overlayUrl);
      ctx.drawImage(overlay, 0, 0, width, height);
    } catch {
      // Gracefully continue without overlay
    }
  }

  // 7. Typography (Masthead, Title, Date, Name, Branding)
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

  if (masthead && !options.logoUrl) {
    ctx.font = `${options.style === 'journal' ? 'bold' : '600'} ${width * (horizontal ? 0.027 : 0.038)}px ${
      options.style === 'journal' ? 'Georgia' : 'Arial'
    }, sans-serif`;
    ctx.fillText(masthead, width / 2, titleY, width * 0.8);
  }

  const footerY = height - (horizontal ? height * 0.16 : width * 0.22);
  const titleFontFamily = options.style === 'journal' || options.style === 'ribbon' ? 'Georgia' : 'Arial, sans-serif';
  const titleStyle = options.style === 'ribbon' ? 'italic' : '500';
  const titleBaseSize = width * (horizontal ? 0.028 : 0.042);

  // Render fitted title with graceful truncation for long captions
  drawFittedText(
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
    drawFittedText(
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

  const baseDataUrl = canvas.toDataURL('image/png');

  // 8. Draw Stickers with exact rotation, positioning, and responsive scale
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

  return {
    dataUrl: canvas.toDataURL('image/png'),
    baseDataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}

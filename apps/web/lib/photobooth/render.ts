import {
  BoothLayout,
  BoothStyleId,
  FramePalette,
  PhotoWindow,
  getA5QuoteZones,
  getBoothLayout,
  getBoothStyle,
  getPhotoWindows,
  getEventLogo,
  isA5Layout,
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
  previewWidth?: number;
  repeatSamples?: boolean;
  activeSlotIndex?: number;
  cropAdjustments?: PhotoCropAdjustment[];
  shotOrder?: number[];
  overlayUrl?: string;
  logoUrl?: string;
}

const DRIVE_PALETTE = ['#D12730', '#E85B28', '#FFD100', '#3EC600', '#425D9A', '#5B2C6F'];

const loadPhoto = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load a photo. Please try again.'));
    img.src = src;
  });

let canvasFontsPromise: Promise<void> | null = null;
function ensureCanvasFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) {
    return Promise.resolve();
  }
  if (!canvasFontsPromise) {
    canvasFontsPromise = Promise.race([
      Promise.allSettled([
        document.fonts.load('400 48px Berkshire'),
        document.fonts.load('700 24px Barlow'),
        document.fonts.load('600 24px Space'),
        document.fonts.ready,
      ]).then(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
  }
  return canvasFontsPromise;
}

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

function sparkle4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const n = i % 2 === 0 ? r : r * 0.22;
    const px = x + Math.cos(a) * n;
    const py = y + Math.sin(a) * n;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, centerColor = '#FFD100') {
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.48, r * 0.78, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKembangKelapa(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, colors: string[]) {
  ctx.save();
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const angle = (i * Math.PI * 2) / rays;
    const color = colors[i % colors.length];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2, radius * 0.085);
    ctx.lineCap = 'round';
    const ex = cx + Math.cos(angle) * radius;
    const ey = cy + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * radius * 0.24, cy + Math.sin(angle) * radius * 0.24);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex, ey, radius * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FFD100';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGigiBalangRow(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  trimHeight: number,
  colors: string[],
  pointUp = false
) {
  const pitch = trimHeight * 1.55;
  for (let x = 0, i = 0; x < width + pitch; x += pitch, i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    if (pointUp) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + pitch, y);
      ctx.lineTo(x + pitch / 2, y - trimHeight);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + pitch, y);
      ctx.lineTo(x + pitch / 2, y + trimHeight);
    }
    ctx.closePath();
    ctx.fill();
  }
}

function drawPucukRebungBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  h: number,
  primary: string,
  secondary: string,
  flip = false
) {
  const pitch = h * 1.3;
  ctx.save();
  for (let x = 0; x < width + pitch; x += pitch) {
    const dir = flip ? -1 : 1;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + pitch, y);
    ctx.lineTo(x + pitch / 2, y + dir * h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(x + pitch * 0.24, y);
    ctx.lineTo(x + pitch * 0.76, y);
    ctx.lineTo(x + pitch / 2, y + dir * h * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(x + pitch / 2, y + dir * (h + h * 0.18), h * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCornerFiligree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  sx: number,
  sy: number,
  color: string,
  lineWidth: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(0, 0);
  ctx.lineTo(size, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(size * 0.18, size * 0.72);
  ctx.lineTo(size * 0.18, size * 0.18);
  ctx.lineTo(size * 0.72, size * 0.18);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(size * 0.34, size * 0.34, size * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPixelHeart(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, color: string) {
  const grid = [
    '01100110',
    '11111111',
    '11111111',
    '01111110',
    '00111100',
    '00011000',
  ];
  ctx.save();
  ctx.fillStyle = color;
  grid.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '1') ctx.fillRect(x + (c - 4) * px, y + (r - 3) * px, px + 0.5, px + 0.5);
    }
  });
  ctx.restore();
}

function drawPixelStar(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, color: string) {
  const grid = [
    '0001000',
    '0011100',
    '1111111',
    '0111110',
    '0011100',
    '0110110',
  ];
  ctx.save();
  ctx.fillStyle = color;
  grid.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '1') ctx.fillRect(x + (c - 3.5) * px, y + (r - 3) * px, px + 0.5, px + 0.5);
    }
  });
  ctx.restore();
}

function drawPixelCrown(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, color: string) {
  const grid = [
    '1001001',
    '1101011',
    '1111111',
    '1111111',
  ];
  ctx.save();
  ctx.fillStyle = color;
  grid.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '1') ctx.fillRect(x + (c - 3.5) * px, y + (r - 2) * px, px + 0.5, px + 0.5);
    }
  });
  ctx.restore();
}

function drawMegaMendungBand(ctx: CanvasRenderingContext2D, width: number, baseY: number, bandH: number, flip = false) {
  const layers = [
    { color: '#273E74', scaleY: 1.0 },
    { color: '#425D9A', scaleY: 0.72 },
    { color: '#789BD9', scaleY: 0.45 },
    { color: '#FFD100', scaleY: 0.2 },
  ];
  const waveW = width / 4;
  ctx.save();
  for (const layer of layers) {
    const h = bandH * layer.scaleY * (flip ? -1 : 1);
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let i = 0; i < 4; i++) {
      const x0 = i * waveW;
      ctx.bezierCurveTo(
        x0 + waveW * 0.2,
        baseY + h * 1.15,
        x0 + waveW * 0.8,
        baseY + h * 1.15,
        x0 + waveW,
        baseY + h * 0.35
      );
    }
    ctx.lineTo(width, baseY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function buildScallopRectPath(ctx: CanvasRenderingContext2D, box: PhotoWindow, bumpRadius: number) {
  const { x, y, width: w, height: h } = box;
  const r = Math.min(bumpRadius, w * 0.08, h * 0.08);
  const topCount = Math.max(4, Math.round(w / (r * 2.2)));
  const sideCount = Math.max(3, Math.round(h / (r * 2.2)));
  const stepX = w / topCount;
  const stepY = h / sideCount;

  ctx.beginPath();
  ctx.moveTo(x + r * 0.5, y + r * 0.5);
  // Top edge waves
  for (let i = 0; i < topCount; i++) {
    const cx = x + (i + 0.5) * stepX;
    const ex = x + (i + 1) * stepX;
    ctx.quadraticCurveTo(cx, y - r * 0.38, ex, y + r * 0.35);
  }
  // Right edge waves
  for (let i = 0; i < sideCount; i++) {
    const cy = y + (i + 0.5) * stepY;
    const ey = y + (i + 1) * stepY;
    ctx.quadraticCurveTo(x + w + r * 0.38, cy, x + w - r * 0.35, ey);
  }
  // Bottom edge waves
  for (let i = topCount - 1; i >= 0; i--) {
    const cx = x + (i + 0.5) * stepX;
    const ex = x + i * stepX;
    ctx.quadraticCurveTo(cx, y + h + r * 0.38, ex, y + h - r * 0.35);
  }
  // Left edge waves
  for (let i = sideCount - 1; i >= 0; i--) {
    const cy = y + (i + 0.5) * stepY;
    const ey = y + i * stepY;
    ctx.quadraticCurveTo(x - r * 0.38, cy, x + r * 0.35, ey);
  }
  ctx.closePath();
}

export function getPhotoWindowRadius(style: BoothStyleId, width: number): number {
  if (style.startsWith('powerplay-a5-')) return width * 0.014;
  if (style === 'ribbon' || style === 'spotify-player' || style === 'arch-sunset') return width * 0.032;
  if (
    style === 'cinema-ticket' ||
    style === 'pixel-arcade' ||
    style === 'y2k-chrome' ||
    style === 'holo-photocard' ||
    style === 'coquette-bow'
  ) {
    return width * 0.022;
  }
  if (
    style === 'signature' ||
    style === 'powerplay-kembang' ||
    style === 'powerplay-tanjidor' ||
    style === 'matcha-cafe' ||
    style === 'cherry-diner'
  ) {
    return width * 0.016;
  }
  if (
    style === 'powerplay-lenong' ||
    style === 'powerplay-pasar-malam' ||
    style === 'powerplay-monas' ||
    style === 'botanical-night' ||
    style === 'boarding-pass' ||
    style === 'vinyl-groove'
  ) {
    return width * 0.012;
  }
  if (
    style === 'powerplay-galeri' ||
    style === 'powerplay-batik' ||
    style === 'mega-mendung' ||
    style === 'kodak-35mm' ||
    style === 'elektro-blueprint' ||
    style === 'midnight-deco'
  ) {
    return width * 0.006;
  }
  return 0;
}

/** Shared clipping path for both static PNG prints and 30 FPS animated strips */
export function clipPhotoWindowPath(
  ctx: CanvasRenderingContext2D,
  style: BoothStyleId,
  box: PhotoWindow,
  index: number,
  width: number
) {
  if (style === 'scallop-pastel') {
    buildScallopRectPath(ctx, box, width * 0.042);
    return;
  }
  if (style === 'arch-sunset' && index === 0) {
    // Architectural domed arch on the lead photo window!
    const archR = Math.min(box.width * 0.48, box.height * 0.45);
    const botR = width * 0.024;
    ctx.beginPath();
    ctx.moveTo(box.x, box.y + archR);
    ctx.quadraticCurveTo(box.x, box.y, box.x + box.width / 2, box.y);
    ctx.quadraticCurveTo(box.x + box.width, box.y, box.x + box.width, box.y + archR);
    ctx.lineTo(box.x + box.width, box.y + box.height - botR);
    ctx.quadraticCurveTo(box.x + box.width, box.y + box.height, box.x + box.width - botR, box.y + box.height);
    ctx.lineTo(box.x + botR, box.y + box.height);
    ctx.quadraticCurveTo(box.x, box.y + box.height, box.x, box.y + box.height - botR);
    ctx.closePath();
    return;
  }
  const r = getPhotoWindowRadius(style, width);
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, r);
}

export function drawPhotoWindowAccent(
  ctx: CanvasRenderingContext2D,
  style: BoothStyleId,
  box: PhotoWindow,
  index: number,
  width: number,
  palette: FramePalette
) {
  const r = getPhotoWindowRadius(style, width);
  ctx.save();
  if (style.startsWith('powerplay-a5-')) {
    if (style === 'powerplay-a5-performers') {
      // Golden stage frame border for Spotlight Stage A5
      ctx.strokeStyle = '#F7C65B';
      ctx.lineWidth = Math.max(5, width * 0.0068);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, r);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 248, 220, 0.72)';
      ctx.lineWidth = Math.max(1.8, width * 0.002);
      ctx.beginPath();
      ctx.roundRect(box.x - width * 0.005, box.y - width * 0.005, box.width + width * 0.01, box.height + width * 0.01, r + width * 0.004);
      ctx.stroke();
    } else if (style === 'powerplay-a5-retro-cream') {
      // Editorial ink-saving mat frame with crisp berry hairline
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(5.5, width * 0.0075);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, r);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(132, 37, 79, 0.42)';
      ctx.lineWidth = Math.max(2, width * 0.0022);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, r);
      ctx.stroke();
    } else {
      // Crisp warm-cream photo mat border + delicate theme hairline so every photo pops cleanly
      ctx.strokeStyle = '#FFFDF5';
      ctx.lineWidth = Math.max(6, width * 0.0082);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, r);
      ctx.stroke();

      ctx.strokeStyle =
        style === 'powerplay-a5-meadow' || style === 'powerplay-a5-humas'
          ? 'rgba(23, 76, 72, 0.34)'
          : style === 'powerplay-a5-logistik'
          ? 'rgba(20, 52, 78, 0.34)'
          : style === 'powerplay-a5-bendahara'
          ? 'rgba(65, 43, 91, 0.34)'
          : style === 'powerplay-a5-sunburst'
          ? 'rgba(23, 53, 47, 0.28)'
          : 'rgba(132, 37, 79, 0.30)';
      ctx.lineWidth = Math.max(1.8, width * 0.0018);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, r);
      ctx.stroke();
    }
  } else if (style === 'film') {
    ctx.fillStyle = palette.text;
    ctx.font = `${width * 0.016}px monospace`;
    ctx.fillText(`CAM ${String(index + 1).padStart(2, '0')} ▸`, box.x, box.y + box.height + width * 0.024);
  } else if (style === 'baroque-gold') {
    // Ornate multi-layer gilded museum frame around every pose!
    const pad = width * 0.011;
    const goldGrad = ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y + box.height);
    goldGrad.addColorStop(0, '#F7E09E');
    goldGrad.addColorStop(0.35, '#C8963E');
    goldGrad.addColorStop(0.65, '#FFF0BA');
    goldGrad.addColorStop(1, '#9E6E23');

    ctx.strokeStyle = goldGrad;
    ctx.lineWidth = Math.max(5, width * 0.012);
    ctx.strokeRect(box.x - pad * 0.5, box.y - pad * 0.5, box.width + pad, box.height + pad);

    ctx.strokeStyle = '#6A4712';
    ctx.lineWidth = Math.max(2, width * 0.0025);
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    ctx.strokeRect(box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2);

    // Ornate gilded corner medallions
    const med = width * 0.014;
    ctx.fillStyle = '#FFE89E';
    for (const [cx, cy] of [
      [box.x - pad * 0.5, box.y - pad * 0.5],
      [box.x + box.width + pad * 0.5, box.y - pad * 0.5],
      [box.x - pad * 0.5, box.y + box.height + pad * 0.5],
      [box.x + box.width + pad * 0.5, box.y + box.height + pad * 0.5],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, med, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7A5216';
      ctx.lineWidth = Math.max(1.5, width * 0.002);
      ctx.stroke();
    }
  } else if (style === 'scallop-pastel') {
    // Crisp white scalloped rim + dashed indigo inner stitch
    buildScallopRectPath(ctx, box, width * 0.042);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(5, width * 0.01);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(66, 93, 154, 0.55)';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    ctx.setLineDash([width * 0.01, width * 0.008]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (style === 'arch-sunset') {
    clipPhotoWindowPath(ctx, style, box, index, width);
    ctx.strokeStyle = 'rgba(255, 249, 240, 0.92)';
    ctx.lineWidth = Math.max(4, width * 0.006);
    ctx.stroke();
  } else if (style === 'cinema-ticket') {
    ctx.strokeStyle = '#FFF6E8';
    ctx.lineWidth = Math.max(4, width * 0.006);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'spotify-player') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(3, width * 0.004);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'denim-checker') {
    ctx.strokeStyle = 'rgba(255, 247, 232, 0.88)';
    ctx.lineWidth = Math.max(3, width * 0.004);
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    // Playful Y2K magazine-cutout story label badge per frame!
    const words = ['PASANG', 'GAYA', 'BIKIN', 'CERITA'];
    const word = words[index % words.length];
    const tagW = width * 0.19;
    const tagH = width * 0.044;
    const tx = index % 2 === 0 ? box.x + width * 0.025 : box.x + box.width - tagW - width * 0.025;
    const ty = box.y + box.height - tagH - width * 0.022;
    ctx.save();
    ctx.translate(tx + tagW / 2, ty + tagH / 2);
    ctx.rotate(index % 2 === 0 ? -0.04 : 0.04);
    ctx.fillStyle = index % 2 === 0 ? '#FFD100' : '#D12730';
    ctx.beginPath();
    ctx.roundRect(-tagW / 2, -tagH / 2, tagW, tagH, width * 0.01);
    ctx.fill();
    ctx.fillStyle = index % 2 === 0 ? '#1E2D4D' : '#FFFFFF';
    ctx.font = `900 ${width * 0.024}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(word, 0, 1);
    ctx.restore();
  } else if (style === 'pixel-arcade') {
    ctx.strokeStyle = '#4B2361';
    ctx.lineWidth = Math.max(3.5, width * 0.0045);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'espresso-luxe' || style === 'botanical-night') {
    ctx.strokeStyle = 'rgba(244, 241, 222, 0.55)';
    ctx.lineWidth = Math.max(2, width * 0.0026);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'powerplay-lenong' || style === 'powerplay-ungu') {
    ctx.strokeStyle = 'rgba(255, 209, 0, 0.78)';
    ctx.lineWidth = Math.max(2.5, width * 0.0032);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'powerplay-ondel' || style === 'powerplay-monas' || style === 'powerplay-indigo') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(3, width * 0.0042);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'powerplay-pasar-malam') {
    ctx.strokeStyle = 'rgba(255, 209, 0, 0.55)';
    ctx.lineWidth = Math.max(2, width * 0.0028);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'powerplay-tanjidor' || style === 'powerplay-batik' || style === 'mega-mendung') {
    ctx.strokeStyle = 'rgba(30, 45, 77, 0.18)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
  } else if (style === 'powerplay-galeri') {
    ctx.strokeStyle = 'rgba(30, 45, 77, 0.14)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.fillStyle = '#425D9A';
    ctx.font = `700 ${width * 0.015}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`0${index + 1}`, box.x + box.width, box.y + box.height + width * 0.021);
  } else if (style === 'y2k-chrome') {
    const cg = ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y + box.height);
    cg.addColorStop(0, '#FFFFFF');
    cg.addColorStop(0.3, '#A5B4FC');
    cg.addColorStop(0.65, '#F8FAFC');
    cg.addColorStop(1, '#6366F1');
    ctx.strokeStyle = cg;
    ctx.lineWidth = Math.max(4.5, width * 0.0065);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30, 27, 75, 0.45)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.stroke();
  } else if (style === 'holo-photocard') {
    const hg = ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y + box.height);
    hg.addColorStop(0, '#FF99C8');
    hg.addColorStop(0.33, '#A9DEF9');
    hg.addColorStop(0.66, '#E4C1F9');
    hg.addColorStop(1, '#FCF6BD');
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(6, width * 0.0085);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = hg;
    ctx.lineWidth = Math.max(3, width * 0.004);
    ctx.stroke();
  } else if (style === 'coquette-bow') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(5.5, width * 0.0075);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(217, 123, 147, 0.65)';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    ctx.setLineDash([width * 0.005, width * 0.007]);
    ctx.beginPath();
    ctx.roundRect(box.x - width * 0.005, box.y - width * 0.005, box.width + width * 0.01, box.height + width * 0.01, r + width * 0.004);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (style === 'matcha-cafe') {
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = Math.max(6, width * 0.008);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(107, 142, 91, 0.55)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.stroke();
  } else if (style === 'kodak-35mm') {
    ctx.strokeStyle = 'rgba(244, 185, 66, 0.65)';
    ctx.lineWidth = Math.max(2.2, width * 0.0028);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.fillStyle = '#F4B942';
    ctx.font = `700 ${width * 0.013}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`▸ ${34 + index}A`, box.x + width * 0.004, box.y - width * 0.006);
  } else if (style === 'elektro-blueprint') {
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = Math.max(2.6, width * 0.0032);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    const tick = width * 0.012;
    ctx.strokeStyle = '#E0F7FA';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    for (const [cx, cy, dx, dy] of [
      [box.x, box.y, 1, 1],
      [box.x + box.width, box.y, -1, 1],
      [box.x, box.y + box.height, 1, -1],
      [box.x + box.width, box.y + box.height, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }
    ctx.fillStyle = '#7DD3FC';
    ctx.font = `700 ${width * 0.012}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`FIG.0${index + 1}`, box.x + box.width, box.y - width * 0.006);
  } else if (style === 'vintage-gazette') {
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = Math.max(3, width * 0.0038);
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.35)';
    ctx.lineWidth = Math.max(1.2, width * 0.0014);
    ctx.strokeRect(box.x - width * 0.004, box.y - width * 0.004, box.width + width * 0.008, box.height + width * 0.008);
  } else if (style === 'vinyl-groove') {
    ctx.strokeStyle = '#F6E8D5';
    ctx.lineWidth = Math.max(3.5, width * 0.0045);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.fillStyle = '#D94F3D';
    ctx.font = `700 ${width * 0.0125}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`TRACK 0${index + 1}`, box.x + width * 0.006, box.y - width * 0.006);
  } else if (style === 'comic-pop') {
    // Crisp black ink comic frame + offset solid shadow edge
    const off = width * 0.007;
    ctx.fillStyle = '#141414';
    ctx.fillRect(box.x + off, box.y + box.height, box.width, off);
    ctx.fillRect(box.x + box.width, box.y + off, off, box.height);
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(4.5, width * 0.0055);
    ctx.strokeRect(box.x, box.y, box.width, box.height);
  } else if (style === 'boarding-pass') {
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = Math.max(2.6, width * 0.0032);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.fillStyle = '#1E40AF';
    ctx.font = `700 ${width * 0.012}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`GATE 0${index + 1}`, box.x + width * 0.006, box.y - width * 0.006);
  } else if (style === 'cherry-diner') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(6, width * 0.008);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = Math.max(2.6, width * 0.0032);
    ctx.stroke();
  } else if (style === 'midnight-deco') {
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = Math.max(3, width * 0.0038);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, r);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 227, 179, 0.55)';
    ctx.lineWidth = Math.max(1.4, width * 0.0016);
    ctx.beginPath();
    ctx.roundRect(box.x - width * 0.005, box.y - width * 0.005, box.width + width * 0.01, box.height + width * 0.01, r + width * 0.003);
    ctx.stroke();
  }
  ctx.restore();
}

/* ========================================================================= */
/* POWERPLAY 3.0 A5 ARTWORK HELPERS (@powerplay_3.0 IG + Soft White Edge)    */
/* ========================================================================= */
function drawSunburstRays(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  rayCount: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const step = (Math.PI * 2) / rayCount;
  for (let i = 0; i < rayCount; i += 2) {
    const a0 = i * step - 0.14;
    const a1 = a0 + step * 0.92;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBotanicalLineFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  strokeColor: string,
  lineWidth: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const petals = 6;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.18);
    ctx.bezierCurveTo(
      radius * 0.42,
      -radius * 0.48,
      radius * 0.44,
      -radius * 0.96,
      0,
      -radius
    );
    ctx.bezierCurveTo(
      -radius * 0.44,
      -radius * 0.96,
      -radius * 0.42,
      -radius * 0.48,
      0,
      -radius * 0.18
    );
    ctx.stroke();
    // Delicate inner petal vein
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.24);
    ctx.lineTo(0, -radius * 0.68);
    ctx.stroke();
    ctx.restore();
  }

  // Center rosette ring
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBokehPetalFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  petalColor: string,
  centerColor: string,
  alpha = 0.62,
  rotation = 0.25
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;

  // Soft outer glow halo
  const halo = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.45);
  halo.addColorStop(0, petalColor);
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Signature 4-petal PowerPlay bloom
  ctx.fillStyle = petalColor;
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.56, radius * 0.36, radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBetawiLaceBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.8, h * 0.065);

  // Top & bottom double rails
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();

  // Diamond lattice motif inspired by @powerplay_3.0 Meet the Team lace trim
  const cell = h * 0.95;
  const count = Math.max(6, Math.floor(w / cell));
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const cx = x + (i + 0.5) * step;
    const cy = y + h * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, y + h * 0.12);
    ctx.lineTo(cx + step * 0.42, cy);
    ctx.lineTo(cx, y + h * 0.88);
    ctx.lineTo(cx - step * 0.42, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, h * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHalftonePatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dotColor: string,
  spacing: number
) {
  ctx.save();
  ctx.fillStyle = dotColor;
  const cols = Math.floor(w / spacing);
  const rows = Math.floor(h / spacing);
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const dx = (c - cols / 2) / Math.max(1, cols / 2);
      const dy = (r - rows / 2) / Math.max(1, rows / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > 1) continue;
      const rad = spacing * 0.24 * (1 - dist * 0.72);
      ctx.beginPath();
      ctx.arc(x + c * spacing, y + r * spacing, Math.max(0.8, rad), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function isHexColorLight(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance >= 140;
}

/**
 * Refined 4-edge feathered fade to pure #FFFFFF white so non-borderless A5
 * desktop printers blend the PowerPlay artwork organically into the white paper
 * WITHOUT washing out the central artwork & rich border colors.
 */
export function drawWhiteEdgeFade(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.save();
  const fadeX = width * 0.062;
  const fadeY = height * 0.048;

  // Top edge -> pure white only on outer ~1.3% (printer unprintable margin), feathering softly
  const topG = ctx.createLinearGradient(0, 0, 0, fadeY);
  topG.addColorStop(0, 'rgba(255, 255, 255, 1)');
  topG.addColorStop(0.22, 'rgba(255, 255, 255, 0.96)');
  topG.addColorStop(0.48, 'rgba(255, 255, 255, 0.48)');
  topG.addColorStop(0.76, 'rgba(255, 255, 255, 0.12)');
  topG.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topG;
  ctx.fillRect(0, 0, width, fadeY);

  // Bottom edge
  const botG = ctx.createLinearGradient(0, height, 0, height - fadeY);
  botG.addColorStop(0, 'rgba(255, 255, 255, 1)');
  botG.addColorStop(0.22, 'rgba(255, 255, 255, 0.96)');
  botG.addColorStop(0.48, 'rgba(255, 255, 255, 0.48)');
  botG.addColorStop(0.76, 'rgba(255, 255, 255, 0.12)');
  botG.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = botG;
  ctx.fillRect(0, height - fadeY, width, fadeY);

  // Left edge
  const leftG = ctx.createLinearGradient(0, 0, fadeX, 0);
  leftG.addColorStop(0, 'rgba(255, 255, 255, 1)');
  leftG.addColorStop(0.22, 'rgba(255, 255, 255, 0.96)');
  leftG.addColorStop(0.48, 'rgba(255, 255, 255, 0.48)');
  leftG.addColorStop(0.76, 'rgba(255, 255, 255, 0.12)');
  leftG.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = leftG;
  ctx.fillRect(0, 0, fadeX, height);

  // Right edge
  const rightG = ctx.createLinearGradient(width, 0, width - fadeX, 0);
  rightG.addColorStop(0, 'rgba(255, 255, 255, 1)');
  rightG.addColorStop(0.22, 'rgba(255, 255, 255, 0.96)');
  rightG.addColorStop(0.48, 'rgba(255, 255, 255, 0.48)');
  rightG.addColorStop(0.76, 'rgba(255, 255, 255, 0.12)');
  rightG.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rightG;
  ctx.fillRect(width - fadeX, 0, fadeX, height);

  // Gentle corner softening so corners remain crisp yet organic
  const cornerR = width * 0.088;
  for (const [cx, cy] of [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]) {
    const cg = ctx.createRadialGradient(cx, cy, cornerR * 0.12, cx, cy, cornerR);
    cg.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    cg.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)');
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(cx - cornerR, cy - cornerR, cornerR * 2, cornerR * 2);
  }
  ctx.restore();
}

function drawPlayfulCrossStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  alpha = 0.72,
  rotation = 0.18
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(4, size * 0.32);
  ctx.lineCap = 'round';
  const arm = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(-arm, -arm);
  ctx.lineTo(arm, arm);
  ctx.moveTo(arm, -arm);
  ctx.lineTo(-arm, arm);
  ctx.stroke();
  ctx.restore();
}

function drawHangingBetawiFringe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const count = 14;
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const lx = x + i * step;
    const cx = lx + step * 0.5;
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(lx + step, y);
    ctx.quadraticCurveTo(lx + step * 0.78, y + h * 0.62, cx, y + h);
    ctx.quadraticCurveTo(lx + step * 0.22, y + h * 0.62, lx, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Editorial collage accents for A5 Poster Collage & A5 Classic 4-Grid:
 * - Subtitle tagline under the PowerPlay 3.0 logo
 * - Staggered left & right Berkshire Swash slogan quotes (on a5-collage)
 * - Playful corner florals & sparkles perched around the photo windows
 */
export function drawA5CollageExtras(
  ctx: CanvasRenderingContext2D,
  style: BoothStyleId,
  width: number,
  height: number,
  palette: FramePalette,
  windows: PhotoWindow[],
  layout: BoothLayout = 'a5-collage'
) {
  const [leftZone, rightZone] = getA5QuoteZones(width, height);
  const isLightTheme = isHexColorLight(palette.bg);

  const primaryInk = style === 'powerplay-a5-meadow' ? '#17352F' : isLightTheme ? palette.text : '#FFF8DD';
  const accentInk = style === 'powerplay-a5-meadow' ? '#84254F' : isLightTheme ? palette.border : '#F7C65B';
  const haloColor = isLightTheme ? 'rgba(255, 252, 240, 0.94)' : 'rgba(18, 22, 38, 0.78)';

  ctx.save();

  // 1. Subtitle pill / tagline between PowerPlay logo and top photo row
  const subY = height * 0.165;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${width * 0.0205}px Barlow, "Space Grotesk", Arial, sans-serif`;
  ctx.lineWidth = Math.max(4, width * 0.0045);
  ctx.strokeStyle = haloColor;
  ctx.lineJoin = 'round';
  const subText = 'SATU IRAMA  ·  SATU SUARA  ·  SATU WARNA';
  ctx.strokeText(subText, width / 2, subY);
  ctx.fillStyle = accentInk;
  ctx.fillText(subText, width / 2, subY);

  // Flanking 4-point sparkles beside subtitle
  const subHalf = Math.min(width * 0.36, ctx.measureText(subText).width / 2 + width * 0.028);
  ctx.fillStyle = '#F7C65B';
  sparkle4(ctx, width / 2 - subHalf, subY, width * 0.013);
  sparkle4(ctx, width / 2 + subHalf, subY, width * 0.013);

  // 2. Staggered Left & Right Quotes (exclusively for 5-photo asymmetric A5 Poster Collage)
  if (layout === 'a5-collage') {
    const drawEditorialQuote = (
      zone: { x: number; y: number; width: number; height: number; align: 'left' | 'right' },
      lines: string[],
      badge: string,
      textColor: string,
      sparkColor: string
    ) => {
      const cx = zone.x + zone.width / 2;
      const cy = zone.y + zone.height / 2;
      const fontSize = Math.min(zone.width * 0.175, zone.height * 0.185);

      ctx.save();
      const qGrad = ctx.createRadialGradient(cx, cy, zone.width * 0.08, cx, cy, zone.width * 0.68);
      qGrad.addColorStop(0, isLightTheme ? 'rgba(255, 250, 236, 0.72)' : 'rgba(23, 53, 47, 0.42)');
      qGrad.addColorStop(1, 'rgba(255, 250, 236, 0)');
      ctx.fillStyle = qGrad;
      ctx.fillRect(zone.x - 10, zone.y - 10, zone.width + 20, zone.height + 20);

      ctx.fillStyle = sparkColor;
      sparkle4(ctx, cx, cy - fontSize * 1.65, width * 0.014);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `400 ${fontSize}px Berkshire, Georgia, serif`;
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = Math.max(4, width * 0.005);
      ctx.lineJoin = 'round';

      const lineGap = fontSize * 1.18;
      const startY = cy - ((lines.length - 1) * lineGap) / 2 - fontSize * 0.08;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineGap;
        ctx.strokeText(line, cx, ly, zone.width * 0.94);
        ctx.fillStyle = textColor;
        ctx.fillText(line, cx, ly, zone.width * 0.94);
      });

      const badgeY = startY + lines.length * lineGap + fontSize * 0.25;
      ctx.font = `700 ${width * 0.0145}px Barlow, "Space Grotesk", Arial, sans-serif`;
      ctx.strokeStyle = haloColor;
      ctx.lineWidth = Math.max(3.5, width * 0.004);
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.96;
      ctx.strokeText(badge, cx, badgeY, zone.width * 0.94);
      ctx.fillStyle = accentInk;
      ctx.fillText(badge, cx, badgeY, zone.width * 0.94);
      ctx.restore();
    };

    drawEditorialQuote(leftZone, ['Satu Irama,', 'Satu Suara.'], 'POWERPLAY 3.0', primaryInk, '#F7C65B');
    drawEditorialQuote(rightZone, ['Satu Warna,', 'Elektro UNS.'], 'EDITION · 2026', accentInk, '#E98B9D');
  }

  // 3. Playful mini corner floral & sparkle accents tucked gently on frame corners
  if (layout === 'a5-collage' && windows.length >= 5) {
    const hero = windows[0];
    const p3 = windows[2];
    const p4 = windows[3];
    drawBokehPetalFlower(
      ctx,
      hero.x + width * 0.012,
      hero.y + hero.height - width * 0.006,
      width * 0.026,
      '#F7C65B',
      '#84254F',
      0.92,
      -0.3
    );
    ctx.fillStyle = '#FFF5BD';
    sparkle4(ctx, hero.x + hero.width - width * 0.012, hero.y + width * 0.012, width * 0.02);
    drawBokehPetalFlower(
      ctx,
      p3.x + p3.width - width * 0.005,
      p3.y + p3.height - width * 0.005,
      width * 0.021,
      '#E98B9D',
      '#FFF3C5',
      0.92,
      0.4
    );
    drawBokehPetalFlower(
      ctx,
      p4.x + width * 0.006,
      p4.y + width * 0.006,
      width * 0.02,
      '#89D9C0',
      '#FFF3C5',
      0.9,
      0.2
    );
  } else if (layout === 'a5-grid-4' && windows.length >= 4) {
    const w0 = windows[0];
    const w1 = windows[1];
    const w2 = windows[2];
    const w3 = windows[3];
    drawBokehPetalFlower(ctx, w0.x + width * 0.008, w0.y + width * 0.008, width * 0.024, '#F7C65B', '#84254F', 0.92, -0.25);
    ctx.fillStyle = '#FFF5BD';
    sparkle4(ctx, w1.x + w1.width - width * 0.008, w1.y + width * 0.008, width * 0.018);
    drawBokehPetalFlower(ctx, w2.x + width * 0.008, w2.y + w2.height - width * 0.008, width * 0.021, '#89D9C0', '#FFF3C5', 0.9, 0.3);
    drawBokehPetalFlower(ctx, w3.x + w3.width - width * 0.008, w3.y + w3.height - width * 0.008, width * 0.022, '#E98B9D', '#FFF3C5', 0.92, -0.2);
  }

  ctx.restore();
}

export function drawDecoration(
  ctx: CanvasRenderingContext2D,
  style: BoothStyleId,
  width: number,
  height: number,
  palette: FramePalette,
  layout?: BoothLayout
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  const horizontal = width > height;
  const unit = Math.min(width / 1200, height / 1500);
  ctx.strokeStyle = palette.border;
  ctx.fillStyle = palette.border;
  ctx.lineWidth = 3 * unit;

  // =========================================================================
  // OFFICIAL POWERPLAY 3.0 A5 PRINT-READY COLLECTION (@powerplay_3.0 IG)
  // Soft watercolor/sunburst artwork engineered with white edge fade
  // =========================================================================
  if (style === 'powerplay-a5-sunburst') {
    // Logo Reveal IG Aesthetic: Turquoise -> Mint -> Sky Blue + Radial Sunburst + White Botanical Line-Art
    const baseGrad = ctx.createLinearGradient(0, 0, width, height);
    baseGrad.addColorStop(0, '#7CEFD9');
    baseGrad.addColorStop(0.46, '#62D8CB');
    baseGrad.addColorStop(1, '#68B4E2');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    // Warm sunlit cream aura behind center collage
    const aura = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      width * 0.05,
      width * 0.5,
      height * 0.44,
      width * 0.72
    );
    aura.addColorStop(0, 'rgba(255, 249, 214, 0.72)');
    aura.addColorStop(0.55, 'rgba(232, 255, 224, 0.28)');
    aura.addColorStop(1, 'rgba(104, 180, 226, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    // Signature radial sunburst rays
    drawSunburstRays(ctx, width * 0.52, height * 0.36, Math.max(width, height) * 0.95, 28, 'rgba(246, 255, 228, 0.34)');

    // Delicate white botanical line-art flowers (exact Logo Reveal corner accent!)
    drawBotanicalLineFlower(ctx, width * 0.14, height * 0.14, width * 0.13, 'rgba(255, 255, 255, 0.58)', Math.max(2, width * 0.0022));
    drawBotanicalLineFlower(ctx, width * 0.87, height * 0.15, width * 0.14, 'rgba(255, 255, 255, 0.58)', Math.max(2, width * 0.0022));
    drawBotanicalLineFlower(ctx, width * 0.13, height * 0.84, width * 0.12, 'rgba(255, 255, 255, 0.52)', Math.max(2, width * 0.002));
    drawBotanicalLineFlower(ctx, width * 0.88, height * 0.85, width * 0.13, 'rgba(255, 255, 255, 0.52)', Math.max(2, width * 0.002));

    // Screenprint halftone patches + glowing bokeh 4-petal flowers
    drawHalftonePatch(ctx, width * 0.72, height * 0.09, width * 0.2, height * 0.12, 'rgba(23, 106, 107, 0.15)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.08, height * 0.77, width * 0.22, height * 0.12, 'rgba(23, 106, 107, 0.14)', width * 0.011);
    drawBokehPetalFlower(ctx, width * 0.14, height * 0.49, width * 0.055, '#F7C65B', '#A63F68', 0.45, -0.35);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.52, width * 0.052, '#E98B9D', '#FFF0B9', 0.48, 0.28);

    // Subtle sparkles
    ctx.fillStyle = '#FFF7CF';
    sparkle4(ctx, width * 0.18, height * 0.11, width * 0.016);
    sparkle4(ctx, width * 0.83, height * 0.12, width * 0.018);
    sparkle4(ctx, width * 0.84, height * 0.88, width * 0.015);
  } else if (style === 'powerplay-a5-pastel') {
    // Meet the Team Center Post Aesthetic: Warm Cream -> Peach -> Sakura Rose -> Lavender + Cream Lace Bands + Bokeh Flowers
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFF4CE');
    grad.addColorStop(0.32, '#F7C99E');
    grad.addColorStop(0.68, '#F09EB7');
    grad.addColorStop(1, '#CAA0DB');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.5, height * 0.45, Math.max(width, height) * 0.9, 24, 'rgba(255, 248, 224, 0.30)');

    // Signature Meet the Team decorative cream geometric lattice trim bands (zero logo/colophon collision!)
    if (isA5Layout(layout)) {
      // Top split wings flanking the centered PowerPlay 3.0 logo cleanly
      drawBetawiLaceBand(ctx, width * 0.085, height * 0.088, width * 0.225, height * 0.021, 'rgba(255, 250, 234, 0.88)');
      drawBetawiLaceBand(ctx, width * 0.690, height * 0.088, width * 0.225, height * 0.021, 'rgba(255, 250, 234, 0.88)');
      // Bottom lattice ribbon tucked cleanly beneath the @POWERPLAY_3.0 colophon
      drawBetawiLaceBand(ctx, width * 0.115, height * 0.924, width * 0.77, height * 0.019, 'rgba(255, 250, 234, 0.88)');
    } else {
      const insetX = width * 0.085;
      drawBetawiLaceBand(ctx, insetX, height * 0.026, width - insetX * 2, height * 0.024, 'rgba(255, 250, 234, 0.84)');
      drawBetawiLaceBand(ctx, insetX, height * 0.942, width - insetX * 2, height * 0.024, 'rgba(255, 250, 234, 0.84)');
    }

    // Dreamy floating translucent bokeh 4-petal flowers
    drawBokehPetalFlower(ctx, width * 0.15, height * 0.16, width * 0.062, '#F9D373', '#D96B8C', 0.55, 0.22);
    drawBokehPetalFlower(ctx, width * 0.86, height * 0.17, width * 0.058, '#F19BB4', '#FFF2C2', 0.55, -0.3);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.53, width * 0.052, '#92DFC8', '#FFF2C2', 0.5, 0.4);
    drawBokehPetalFlower(ctx, width * 0.88, height * 0.58, width * 0.056, '#A8C8EC', '#FFF2C2', 0.52, -0.22);
    drawBokehPetalFlower(ctx, width * 0.16, height * 0.85, width * 0.054, '#F7C65B', '#84254F', 0.48, 0.18);
    drawBokehPetalFlower(ctx, width * 0.84, height * 0.86, width * 0.056, '#D9A7E6', '#FFF4CE', 0.5, -0.35);

    drawHalftonePatch(ctx, width * 0.72, height * 0.76, width * 0.2, height * 0.12, 'rgba(132, 37, 79, 0.12)', width * 0.011);
  } else if (style === 'powerplay-a5-berry') {
    // Ketua Pelaksana & Divisi Acara IG Aesthetic: Warm Sunlit Cream -> Coral Rose -> Raspberry Berry + Glowing Cream Bokeh
    const grad = ctx.createLinearGradient(0, 0, width * 0.85, height);
    grad.addColorStop(0, '#FFF1CA');
    grad.addColorStop(0.36, '#F4A6B8');
    grad.addColorStop(0.75, '#D46A8E');
    grad.addColorStop(1, '#9E3762');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.35, height * 0.32, Math.max(width, height) * 0.92, 26, 'rgba(255, 245, 209, 0.24)');

    // Soft warm center highlight behind photos
    const centerGlow = ctx.createRadialGradient(width * 0.5, height * 0.48, width * 0.05, width * 0.5, height * 0.48, width * 0.62);
    centerGlow.addColorStop(0, 'rgba(255, 246, 222, 0.65)');
    centerGlow.addColorStop(1, 'rgba(255, 246, 222, 0)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, width, height);

    // Signature soft glowing golden-cream bokeh 4-petal flowers (exact Ketua Pelaksana IG accent!)
    drawBokehPetalFlower(ctx, width * 0.14, height * 0.15, width * 0.072, '#FFF3C4', '#F7C65B', 0.7, -0.2);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.16, width * 0.06, '#F7C65B', '#FFF5D1', 0.62, 0.32);
    drawBokehPetalFlower(ctx, width * 0.88, height * 0.52, width * 0.064, '#FFF2C0', '#E98B9D', 0.56, -0.4);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.84, width * 0.064, '#FFF3C4', '#E98B9D', 0.6, 0.25);
    drawBokehPetalFlower(ctx, width * 0.86, height * 0.86, width * 0.058, '#F7C65B', '#84254F', 0.52, -0.25);

    drawHalftonePatch(ctx, width * 0.09, height * 0.09, width * 0.22, height * 0.11, 'rgba(132, 37, 79, 0.14)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.72, height * 0.78, width * 0.2, height * 0.12, 'rgba(255, 244, 204, 0.22)', width * 0.011);
  } else if (style === 'powerplay-a5-meadow') {
    // Sekretaris, Fundraising & Logistik IG Aesthetic: Sunlit Cream -> Fresh Meadow Lime -> Mint -> Sky Blue
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFF7D2');
    grad.addColorStop(0.32, '#CFE592');
    grad.addColorStop(0.68, '#87DAC2');
    grad.addColorStop(1, '#7DB8E2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.55, height * 0.42, Math.max(width, height) * 0.92, 26, 'rgba(255, 252, 228, 0.34)');

    drawBotanicalLineFlower(ctx, width * 0.14, height * 0.15, width * 0.12, 'rgba(255, 255, 255, 0.62)', Math.max(2, width * 0.002));
    drawBotanicalLineFlower(ctx, width * 0.87, height * 0.84, width * 0.13, 'rgba(255, 255, 255, 0.58)', Math.max(2, width * 0.002));

    drawBokehPetalFlower(ctx, width * 0.86, height * 0.15, width * 0.06, '#F7C65B', '#287A6B', 0.52, 0.26);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.54, width * 0.054, '#FFF2BE', '#697532', 0.58, -0.32);
    drawBokehPetalFlower(ctx, width * 0.88, height * 0.56, width * 0.056, '#9BC8EC', '#174C48', 0.48, 0.35);
    drawBokehPetalFlower(ctx, width * 0.15, height * 0.85, width * 0.058, '#F7C65B', '#84254F', 0.48, -0.18);

    drawHalftonePatch(ctx, width * 0.72, height * 0.09, width * 0.2, height * 0.11, 'rgba(23, 76, 72, 0.13)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.08, height * 0.77, width * 0.2, height * 0.11, 'rgba(23, 76, 72, 0.13)', width * 0.011);
  } else if (style === 'powerplay-a5-bendahara') {
    // Divisi Bendahara IG Aesthetic: Warm Cream -> Soft Lavender -> Royal Orchid Purple + Lilac Bokeh + Halftone
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#F5E9FB');
    grad.addColorStop(0.38, '#D7B3E9');
    grad.addColorStop(0.74, '#B585D4');
    grad.addColorStop(1, '#8459B2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.5, height * 0.42, Math.max(width, height) * 0.9, 24, 'rgba(255, 248, 230, 0.24)');

    const aura = ctx.createRadialGradient(width * 0.5, height * 0.48, width * 0.04, width * 0.5, height * 0.48, width * 0.62);
    aura.addColorStop(0, 'rgba(255, 251, 238, 0.65)');
    aura.addColorStop(1, 'rgba(255, 251, 238, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    drawBokehPetalFlower(ctx, width * 0.84, height * 0.14, width * 0.082, '#C772D0', '#FFF2C2', 0.62, 0.22);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.46, width * 0.064, '#E89AD8', '#FFF2C2', 0.58, -0.35);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.62, width * 0.068, '#FFF0BF', '#6B4296', 0.56, 0.3);
    drawBokehPetalFlower(ctx, width * 0.16, height * 0.86, width * 0.062, '#F7C65B', '#412B5B', 0.52, -0.2);

    drawHalftonePatch(ctx, width * 0.72, height * 0.74, width * 0.22, height * 0.16, 'rgba(255, 246, 224, 0.34)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.06, height * 0.08, width * 0.22, height * 0.14, 'rgba(65, 43, 91, 0.14)', width * 0.011);
    drawCornerFiligree(ctx, width * 0.072, height * 0.068, width * 0.052, 1, 1, 'rgba(65, 43, 91, 0.36)', Math.max(2, width * 0.0022));
    drawCornerFiligree(ctx, width * 0.928, height * 0.068, width * 0.052, -1, 1, 'rgba(65, 43, 91, 0.36)', Math.max(2, width * 0.0022));
    drawCornerFiligree(ctx, width * 0.072, height * 0.932, width * 0.052, 1, -1, 'rgba(255, 245, 206, 0.62)', Math.max(2, width * 0.0022));
    drawCornerFiligree(ctx, width * 0.928, height * 0.932, width * 0.052, -1, -1, 'rgba(255, 245, 206, 0.62)', Math.max(2, width * 0.0022));
  } else if (style === 'powerplay-a5-logistik') {
    // Divisi Logistik IG Aesthetic: Crisp Sky -> Stage Cobalt -> Deep Steel Blue + Bright Yellow Bokeh Flowers
    const grad = ctx.createLinearGradient(0, 0, width * 0.7, height);
    grad.addColorStop(0, '#9DD4EC');
    grad.addColorStop(0.42, '#5F9CD0');
    grad.addColorStop(0.78, '#3B74AE');
    grad.addColorStop(1, '#265387');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.5, height * 0.34, Math.max(width, height) * 0.92, 26, 'rgba(230, 247, 255, 0.22)');

    const centerLift = ctx.createRadialGradient(width * 0.5, height * 0.5, width * 0.05, width * 0.5, height * 0.5, width * 0.64);
    centerLift.addColorStop(0, 'rgba(244, 251, 255, 0.62)');
    centerLift.addColorStop(1, 'rgba(244, 251, 255, 0)');
    ctx.fillStyle = centerLift;
    ctx.fillRect(0, 0, width, height);

    // Signature bright golden-yellow 4-petal flowers from Divisi Logistik IG!
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.14, width * 0.08, '#FFE36E', '#E89B2C', 0.76, -0.18);
    drawBokehPetalFlower(ctx, width * 0.88, height * 0.17, width * 0.058, '#FFF4B8', '#1E4E79', 0.62, 0.35);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.84, width * 0.074, '#FFE36E', '#1E4E79', 0.72, 0.25);
    drawBokehPetalFlower(ctx, width * 0.14, height * 0.85, width * 0.056, '#9DD4EC', '#FFF4B8', 0.58, -0.3);

    drawHalftonePatch(ctx, width * 0.06, height * 0.72, width * 0.24, height * 0.18, 'rgba(255, 245, 200, 0.28)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.72, height * 0.08, width * 0.22, height * 0.13, 'rgba(19, 49, 75, 0.16)', width * 0.011);

    ctx.fillStyle = '#FFF5C2';
    sparkle4(ctx, width * 0.22, height * 0.11, width * 0.016);
    sparkle4(ctx, width * 0.82, height * 0.12, width * 0.019);
    sparkle4(ctx, width * 0.18, height * 0.90, width * 0.015);
  } else if (style === 'powerplay-a5-media') {
    // Divisi Media IG Aesthetic: Warm Blush -> Electric Coral -> Hot Raspberry + Signature Pop 'X' Stamps!
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFD6DC');
    grad.addColorStop(0.38, '#F69EB1');
    grad.addColorStop(0.75, '#E36B8B');
    grad.addColorStop(1, '#BE3D68');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSunburstRays(ctx, width * 0.65, height * 0.35, Math.max(width, height) * 0.9, 22, 'rgba(255, 245, 232, 0.24)');

    // Signature hot-pink playful X pattern cluster inspired directly by Divisi Media IG!
    drawPlayfulCrossStamp(ctx, width * 0.12, height * 0.10, width * 0.044, '#FF3E78', 0.68, 0.15);
    drawPlayfulCrossStamp(ctx, width * 0.19, height * 0.12, width * 0.040, '#FF3E78', 0.58, -0.1);
    drawPlayfulCrossStamp(ctx, width * 0.84, height * 0.11, width * 0.042, '#FF3E78', 0.65, 0.22);
    drawPlayfulCrossStamp(ctx, width * 0.90, height * 0.16, width * 0.036, '#FFF2C8', 0.68, -0.2);
    drawPlayfulCrossStamp(ctx, width * 0.11, height * 0.86, width * 0.038, '#FFF2C8', 0.62, 0.12);
    drawPlayfulCrossStamp(ctx, width * 0.87, height * 0.85, width * 0.044, '#FFE38A', 0.64, -0.18);

    drawBotanicalLineFlower(ctx, width * 0.88, height * 0.50, width * 0.11, 'rgba(255, 255, 255, 0.5)', Math.max(2, width * 0.002));
    drawBotanicalLineFlower(ctx, width * 0.12, height * 0.52, width * 0.10, 'rgba(255, 255, 255, 0.48)', Math.max(2, width * 0.002));

    drawHalftonePatch(ctx, width * 0.72, height * 0.76, width * 0.22, height * 0.14, 'rgba(255, 248, 228, 0.28)', width * 0.011);
  } else if (style === 'powerplay-a5-humas') {
    // Divisi Humas IG Aesthetic: Soft Cream -> Seafoam Mint -> Emerald Teal + Organic Waves & Warm Lime-Gold Blooms
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#E8F7E4');
    grad.addColorStop(0.36, '#96D8C0');
    grad.addColorStop(0.72, '#4BA697');
    grad.addColorStop(1, '#26786D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Sweeping translucent organic ribbon waves across background
    ctx.save();
    ctx.fillStyle = 'rgba(255, 248, 214, 0.26)';
    ctx.beginPath();
    ctx.moveTo(0, height * 0.22);
    ctx.bezierCurveTo(width * 0.35, height * 0.12, width * 0.65, height * 0.34, width, height * 0.2);
    ctx.lineTo(width, height * 0.36);
    ctx.bezierCurveTo(width * 0.65, height * 0.48, width * 0.35, height * 0.26, 0, height * 0.38);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.bezierCurveTo(width * 0.35, height * 0.62, width * 0.65, height * 0.84, width, height * 0.7);
    ctx.lineTo(width, height * 0.86);
    ctx.bezierCurveTo(width * 0.65, height * 0.96, width * 0.35, height * 0.76, 0, height * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    drawBokehPetalFlower(ctx, width * 0.86, height * 0.14, width * 0.075, '#D7E87A', '#1F6C5D', 0.68, 0.25);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.16, width * 0.06, '#FFF4C2', '#26786D', 0.62, -0.2);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.84, width * 0.07, '#F7C65B', '#133B34', 0.64, 0.3);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.85, width * 0.062, '#A7EBDA', '#FFF4C2', 0.58, -0.35);

    drawHalftonePatch(ctx, width * 0.07, height * 0.44, width * 0.18, height * 0.14, 'rgba(19, 59, 52, 0.13)', width * 0.011);
    drawHalftonePatch(ctx, width * 0.75, height * 0.48, width * 0.18, height * 0.14, 'rgba(255, 248, 214, 0.24)', width * 0.011);
  } else if (style === 'powerplay-a5-performers') {
    // The Performers Panoramic IG Aesthetic: Royal Plum -> Velvet Stage Purple -> Emerald Glow + Hanging Betawi Fringe!
    const grad = ctx.createLinearGradient(0, 0, width * 0.5, height);
    grad.addColorStop(0, '#5E2B68');
    grad.addColorStop(0.45, '#46265E');
    grad.addColorStop(0.8, '#284C54');
    grad.addColorStop(1, '#1E5B52');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Warm stage spotlight rays from top center
    drawSunburstRays(ctx, width * 0.5, height * 0.08, Math.max(width, height) * 0.95, 22, 'rgba(247, 198, 91, 0.12)');

    // Hanging lime-gold Betawi ornamental stage fringe along top edge (directly inspired by The Performers IG!)
    drawHangingBetawiFringe(ctx, width * 0.06, height * 0.032, width * 0.88, height * 0.038, 'rgba(196, 228, 114, 0.42)');

    // Glowing festive stage bokeh blooms
    drawBokehPetalFlower(ctx, width * 0.14, height * 0.15, width * 0.062, '#F7C65B', '#84254F', 0.52, -0.2);
    drawBokehPetalFlower(ctx, width * 0.86, height * 0.16, width * 0.06, '#A8E68C', '#FFF5C2', 0.48, 0.3);
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.85, width * 0.064, '#E98B9D', '#FFF5C2', 0.48, 0.22);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.85, width * 0.068, '#F7C65B', '#284C54', 0.54, -0.28);

    // Stage sparkle stars
    ctx.fillStyle = '#FFE89A';
    for (const [sx, sy, sr] of [
      [0.18, 0.11, 0.018],
      [0.82, 0.12, 0.017],
      [0.09, 0.52, 0.015],
      [0.91, 0.54, 0.016],
      [0.20, 0.90, 0.016],
      [0.80, 0.90, 0.018],
    ]) {
      sparkle4(ctx, width * sx, height * sy, width * sr);
    }
  } else if (style === 'powerplay-a5-retro-cream') {
    // Ink-Saving Editorial PowerPlay Cream Poster A5: Warm Ivory Paper + Delicate Corner Accents + Colorful Mini Blooms
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFFDF5');
    grad.addColorStop(0.5, '#FFF7E0');
    grad.addColorStop(1, '#FFFBF0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Soft pastel watercolor corner washes (very light ink coverage!)
    const washTL = ctx.createRadialGradient(width * 0.14, height * 0.12, 10, width * 0.14, height * 0.12, width * 0.36);
    washTL.addColorStop(0, 'rgba(139, 235, 211, 0.36)');
    washTL.addColorStop(1, 'rgba(139, 235, 211, 0)');
    ctx.fillStyle = washTL;
    ctx.fillRect(0, 0, width, height);

    const washBR = ctx.createRadialGradient(width * 0.86, height * 0.86, 10, width * 0.86, height * 0.86, width * 0.38);
    washBR.addColorStop(0, 'rgba(233, 139, 157, 0.30)');
    washBR.addColorStop(1, 'rgba(233, 139, 157, 0)');
    ctx.fillStyle = washBR;
    ctx.fillRect(0, 0, width, height);

    // Delicate inner editorial double-rule inset well inside printer safe margins
    ctx.save();
    ctx.strokeStyle = 'rgba(132, 37, 79, 0.24)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.beginPath();
    ctx.roundRect(width * 0.068, height * 0.044, width * 0.864, height * 0.912, width * 0.02);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(40, 122, 107, 0.18)';
    ctx.setLineDash([width * 0.012, width * 0.01]);
    ctx.beginPath();
    ctx.roundRect(width * 0.076, height * 0.050, width * 0.848, height * 0.900, width * 0.016);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Mini colorful PowerPlay palette bar tucked neatly beneath colophon
    const barW = width * 0.42;
    const barX = (width - barW) / 2;
    const barY = height * 0.928;
    const barH = Math.max(5, height * 0.005);
    const ppCols = ['#84254F', '#E98B9D', '#F7C65B', '#67D8CC', '#174C48'];
    ppCols.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.fillRect(barX + idx * (barW / ppCols.length), barY, barW / ppCols.length + 1, barH);
    });

    // Playful scattered mini blooms & sparkles
    drawBokehPetalFlower(ctx, width * 0.13, height * 0.11, width * 0.046, '#F7C65B', '#84254F', 0.65, 0.2);
    drawBokehPetalFlower(ctx, width * 0.87, height * 0.12, width * 0.044, '#67D8CC', '#17352F', 0.62, -0.3);
    drawBokehPetalFlower(ctx, width * 0.12, height * 0.88, width * 0.044, '#E98B9D', '#FFF3C5', 0.62, -0.15);
    drawBokehPetalFlower(ctx, width * 0.88, height * 0.88, width * 0.046, '#C9A8E2', '#643661', 0.6, 0.25);

    ctx.fillStyle = '#84254F';
    sparkle4(ctx, width * 0.22, height * 0.09, width * 0.012);
    ctx.fillStyle = '#287A6B';
    sparkle4(ctx, width * 0.78, height * 0.09, width * 0.012);

  // =========================================================================
  // OFFICIAL POWERPLAY 3.0 & BETAWI STUDIO COLLECTION (12 DESIGNS)
  // =========================================================================
  } else if (style === 'powerplay-arcade' || style === 'powerplay-cream') {
    const trim = Math.min(width * 0.036, height * 0.036);
    drawGigiBalangRow(ctx, width, 0, trim, DRIVE_PALETTE, false);
    const segW = width / DRIVE_PALETTE.length;
    DRIVE_PALETTE.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * segW, height - trim * 0.42, segW + 1, trim * 0.42);
    });
    for (let y = width * 0.3; y < height - width * 0.32; y += width * 0.36) {
      const idx = Math.floor(y / (width * 0.36));
      ctx.fillStyle = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
      flower(ctx, width * 0.036, y, width * 0.012);
      ctx.fillStyle = DRIVE_PALETTE[(idx + 2) % DRIVE_PALETTE.length];
      flower(ctx, width * 0.964, y + width * 0.14, width * 0.012);
    }
    ctx.strokeStyle = style === 'powerplay-arcade' ? 'rgba(30,45,77,0.22)' : 'rgba(66,93,154,0.22)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.strokeRect(width * 0.014, height * 0.008, width * 0.972, height * 0.984);
  } else if (style === 'powerplay-lenong') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1B284B');
    grad.addColorStop(0.52, '#2F467A');
    grad.addColorStop(1, '#5B2C6F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const spot = ctx.createRadialGradient(width / 2, width * 0.08, width * 0.02, width / 2, width * 0.12, width * 0.6);
    spot.addColorStop(0, 'rgba(255, 209, 0, 0.22)');
    spot.addColorStop(0.55, 'rgba(232, 91, 40, 0.08)');
    spot.addColorStop(1, 'rgba(27, 40, 75, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height * 0.45);

    const trim = Math.min(width * 0.032, height * 0.032);
    drawGigiBalangRow(ctx, width, 0, trim, DRIVE_PALETTE, false);
    drawGigiBalangRow(ctx, width, height, trim * 0.85, DRIVE_PALETTE, true);

    ctx.strokeStyle = 'rgba(255, 209, 0, 0.45)';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    ctx.strokeRect(width * 0.022, height * 0.015, width * 0.956, height * 0.97);

    ctx.fillStyle = 'rgba(255, 209, 0, 0.85)';
    for (let y = width * 0.28; y < height - width * 0.28; y += width * 0.34) {
      star(ctx, width * 0.044, y, width * 0.013);
      star(ctx, width * 0.956, y + width * 0.16, width * 0.013);
    }
  } else if (style === 'powerplay-ondel') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#D12730');
    grad.addColorStop(0.55, '#B81D26');
    grad.addColorStop(1, '#8F131D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const bandH = Math.min(width * 0.034, height * 0.034);
    drawPucukRebungBand(ctx, width, 0, bandH, '#FFD100', '#FAF7F0', false);
    drawPucukRebungBand(ctx, width, height, bandH, '#FFD100', '#FAF7F0', true);

    const burstColors = ['#FFD100', '#FAF7F0', '#3EC600', '#FF8E1F'];
    for (let y = width * 0.26; y < height - width * 0.28; y += width * 0.44) {
      drawKembangKelapa(ctx, width * 0.036, y, width * 0.022, burstColors);
      drawKembangKelapa(ctx, width * 0.964, y + width * 0.22, width * 0.022, burstColors);
    }

    ctx.strokeStyle = 'rgba(255, 209, 0, 0.6)';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    ctx.strokeRect(width * 0.018, height * 0.016, width * 0.964, height * 0.968);
  } else if (style === 'powerplay-indigo') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#4A67A8');
    grad.addColorStop(0.6, '#39528C');
    grad.addColorStop(1, '#263968');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    const step = width * 0.09;
    for (let d = -height; d < width + height; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + height * 0.35, height);
      ctx.stroke();
    }
    ctx.restore();

    const bandH = Math.min(width * 0.03, height * 0.03);
    drawPucukRebungBand(ctx, width, 0, bandH, '#FFD100', '#FFFFFF', false);
    drawPucukRebungBand(ctx, width, height, bandH, '#FFD100', '#FFFFFF', true);

    const cSize = width * 0.052;
    const pad = width * 0.026;
    drawCornerFiligree(ctx, pad, bandH * 1.45, cSize, 1, 1, 'rgba(255,209,0,0.75)', width * 0.0025);
    drawCornerFiligree(ctx, width - pad, bandH * 1.45, cSize, -1, 1, 'rgba(255,209,0,0.75)', width * 0.0025);
    drawCornerFiligree(ctx, pad, height - bandH * 1.45, cSize, 1, -1, 'rgba(255,209,0,0.75)', width * 0.0025);
    drawCornerFiligree(ctx, width - pad, height - bandH * 1.45, cSize, -1, -1, 'rgba(255,209,0,0.75)', width * 0.0025);
  } else if (style === 'powerplay-tanjidor') {
    ctx.fillStyle = '#FAF7F0';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(232, 91, 40, 0.06)';
    for (let x = width * 0.03; x < width; x += width * 0.05) {
      for (let y = width * 0.04; y < height; y += width * 0.05) {
        ctx.beginPath();
        ctx.arc(x, y, width * 0.0025, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#E85B28';
    ctx.lineWidth = width * 0.016;
    ctx.beginPath();
    ctx.moveTo(-width * 0.02, width * 0.055);
    ctx.quadraticCurveTo(width * 0.25, -width * 0.01, width * 0.44, width * 0.045);
    ctx.stroke();

    ctx.strokeStyle = '#FFD100';
    ctx.lineWidth = width * 0.011;
    ctx.beginPath();
    ctx.moveTo(width * 0.56, width * 0.045);
    ctx.quadraticCurveTo(width * 0.78, -width * 0.008, width * 1.02, width * 0.055);
    ctx.stroke();

    ctx.strokeStyle = '#425D9A';
    ctx.lineWidth = width * 0.014;
    ctx.beginPath();
    ctx.moveTo(-width * 0.02, height - width * 0.04);
    ctx.quadraticCurveTo(width * 0.5, height - width * 0.08, width * 1.02, height - width * 0.035);
    ctx.stroke();

    ctx.strokeStyle = '#D12730';
    ctx.lineWidth = width * 0.008;
    ctx.beginPath();
    ctx.moveTo(width * 0.12, height - width * 0.022);
    ctx.quadraticCurveTo(width * 0.5, height - width * 0.055, width * 0.88, height - width * 0.022);
    ctx.stroke();
    ctx.restore();

    for (let y = width * 0.24, idx = 0; y < height - width * 0.25; y += width * 0.26, idx++) {
      ctx.save();
      ctx.translate(width * 0.038, y);
      ctx.rotate((idx % 2 === 0 ? 1 : -1) * 0.45);
      ctx.fillStyle = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
      ctx.beginPath();
      ctx.roundRect(-width * 0.011, -width * 0.004, width * 0.022, width * 0.008, width * 0.004);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(width * 0.962, y + width * 0.12);
      ctx.rotate((idx % 2 === 0 ? -1 : 1) * 0.5);
      ctx.fillStyle = DRIVE_PALETTE[(idx + 3) % DRIVE_PALETTE.length];
      ctx.beginPath();
      ctx.roundRect(-width * 0.011, -width * 0.004, width * 0.022, width * 0.008, width * 0.004);
      ctx.fill();
      ctx.restore();
    }
  } else if (style === 'powerplay-pasar-malam') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0E1426');
    grad.addColorStop(0.5, '#17213B');
    grad.addColorStop(1, '#11182C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.beginPath();
    ctx.moveTo(0, width * 0.028);
    ctx.quadraticCurveTo(width * 0.5, width * 0.095, width, width * 0.028);
    ctx.stroke();

    const bulbs = 11;
    for (let i = 1; i <= bulbs; i++) {
      const t = i / (bulbs + 1);
      const bx = t * width;
      const by = (1 - t) * (1 - t) * (width * 0.028) + 2 * (1 - t) * t * (width * 0.095) + t * t * (width * 0.028);
      const col = DRIVE_PALETTE[i % DRIVE_PALETTE.length];
      const halo = ctx.createRadialGradient(bx, by, 1, bx, by, width * 0.032);
      halo.addColorStop(0, col);
      halo.addColorStop(0.35, col + '66');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bx, by, width * 0.032, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bx, by, width * 0.0055, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let y = width * 0.3, idx = 0; y < height - width * 0.25; y += width * 0.36, idx++) {
      for (const [lx, shift] of [
        [width * 0.036, 0],
        [width * 0.964, width * 0.17],
      ]) {
        const ly = y + shift;
        const col = DRIVE_PALETTE[(idx + (lx > width / 2 ? 2 : 0)) % DRIVE_PALETTE.length];
        const halo = ctx.createRadialGradient(lx, ly, 1, lx, ly, width * 0.028);
        halo.addColorStop(0, col);
        halo.addColorStop(0.4, col + '55');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lx, ly, width * 0.028, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.arc(lx, ly, width * 0.0048, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 209, 0, 0.32)';
    ctx.fillRect(width * 0.085, height - width * 0.055, width * 0.83, Math.max(2, width * 0.002));
  } else if (style === 'powerplay-batik') {
    ctx.fillStyle = '#FCF9F1';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(66, 93, 154, 0.065)';
    ctx.lineWidth = Math.max(1.2, width * 0.0014);
    const cell = width * 0.065;
    for (let x = 0; x < width + cell; x += cell) {
      for (let y = 0; y < height + cell; y += cell) {
        ctx.beginPath();
        ctx.moveTo(x, y - cell * 0.35);
        ctx.lineTo(x + cell * 0.35, y);
        ctx.lineTo(x, y + cell * 0.35);
        ctx.lineTo(x - cell * 0.35, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.restore();

    const bandH = Math.min(width * 0.028, height * 0.028);
    drawPucukRebungBand(ctx, width, 0, bandH, '#E85B28', '#425D9A', false);
    drawPucukRebungBand(ctx, width, height, bandH, '#425D9A', '#E85B28', true);

    ctx.strokeStyle = 'rgba(232, 91, 40, 0.32)';
    ctx.lineWidth = Math.max(2, width * 0.002);
    ctx.strokeRect(width * 0.02, bandH * 1.4, width * 0.96, height - bandH * 2.8);
  } else if (style === 'powerplay-monas') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#E85B28');
    grad.addColorStop(0.45, '#C42942');
    grad.addColorStop(1, '#4C2462');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const sun = ctx.createRadialGradient(width / 2, width * 0.09, width * 0.01, width / 2, width * 0.09, width * 0.45);
    sun.addColorStop(0, 'rgba(255, 209, 0, 0.42)');
    sun.addColorStop(0.5, 'rgba(255, 209, 0, 0.12)');
    sun.addColorStop(1, 'rgba(232, 91, 40, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, width, height * 0.35);

    ctx.save();
    ctx.fillStyle = 'rgba(20, 18, 42, 0.34)';
    const baseY = height;
    const hUnit = horizontal ? height * 0.08 : width * 0.065;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(0, baseY - hUnit * 0.45);
    ctx.lineTo(width * 0.14, baseY - hUnit * 0.45);
    ctx.lineTo(width * 0.14, baseY - hUnit * 0.8);
    ctx.lineTo(width * 0.24, baseY - hUnit * 0.8);
    ctx.lineTo(width * 0.24, baseY - hUnit * 0.55);
    ctx.lineTo(width * 0.46, baseY - hUnit * 0.55);
    ctx.lineTo(width * 0.485, baseY - hUnit * 1.45);
    ctx.lineTo(width * 0.5, baseY - hUnit * 1.75);
    ctx.lineTo(width * 0.515, baseY - hUnit * 1.45);
    ctx.lineTo(width * 0.54, baseY - hUnit * 0.55);
    ctx.lineTo(width * 0.74, baseY - hUnit * 0.55);
    ctx.lineTo(width * 0.74, baseY - hUnit * 0.9);
    ctx.lineTo(width * 0.86, baseY - hUnit * 0.9);
    ctx.lineTo(width * 0.86, baseY - hUnit * 0.5);
    ctx.lineTo(width, baseY - hUnit * 0.5);
    ctx.lineTo(width, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = Math.max(2, width * 0.002);
    ctx.strokeRect(width * 0.022, height * 0.012, width * 0.956, height * 0.976);
  } else if (style === 'powerplay-kembang') {
    ctx.fillStyle = '#F4FAF2';
    ctx.fillRect(0, 0, width, height);

    const barH = Math.max(6, Math.min(width, height) * 0.011);
    ctx.fillStyle = '#3EC600';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillStyle = '#FFD100';
    ctx.fillRect(0, barH, width, barH * 0.65);

    ctx.fillStyle = '#FFD100';
    ctx.fillRect(0, height - barH * 1.65, width, barH * 0.65);
    ctx.fillStyle = '#3EC600';
    ctx.fillRect(0, height - barH, width, barH);

    drawKembangKelapa(ctx, width * 0.075, width * 0.085, width * 0.048, DRIVE_PALETTE);
    drawKembangKelapa(ctx, width * 0.925, width * 0.085, width * 0.048, DRIVE_PALETTE);
    drawKembangKelapa(ctx, width * 0.075, height - width * 0.085, width * 0.044, DRIVE_PALETTE);
    drawKembangKelapa(ctx, width * 0.925, height - width * 0.085, width * 0.044, DRIVE_PALETTE);

    for (let y = width * 0.34, idx = 0; y < height - width * 0.32; y += width * 0.38, idx++) {
      ctx.fillStyle = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
      flower(ctx, width * 0.036, y, width * 0.011);
      ctx.fillStyle = DRIVE_PALETTE[(idx + 2) % DRIVE_PALETTE.length];
      flower(ctx, width * 0.964, y + width * 0.16, width * 0.011);
    }
  } else if (style === 'powerplay-galeri') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const barH = Math.max(6, Math.min(width, height) * 0.009);
    const segW = width / DRIVE_PALETTE.length;
    DRIVE_PALETTE.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * segW, 0, segW + 1, barH);
      ctx.fillRect(i * segW, height - barH, segW + 1, barH);
    });

    ctx.strokeStyle = 'rgba(30, 45, 77, 0.10)';
    ctx.lineWidth = Math.max(1.5, width * 0.0016);
    ctx.strokeRect(width * 0.025, barH + width * 0.015, width * 0.95, height - (barH + width * 0.015) * 2);
  } else if (style === 'powerplay-ungu') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#5B2C6F');
    grad.addColorStop(0.55, '#462059');
    grad.addColorStop(1, '#2D143E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 209, 0, 0.58)';
    ctx.lineWidth = Math.max(2, width * 0.0024);
    ctx.strokeRect(width * 0.02, height * 0.012, width * 0.96, height * 0.976);
    ctx.strokeStyle = 'rgba(255, 209, 0, 0.24)';
    ctx.lineWidth = Math.max(1.5, width * 0.0016);
    ctx.strokeRect(width * 0.032, height * 0.018, width * 0.936, height * 0.964);

    const fSize = width * 0.068;
    const fx = width * 0.036;
    const fy = height * 0.022;
    drawCornerFiligree(ctx, fx, fy, fSize, 1, 1, '#FFD100', width * 0.0028);
    drawCornerFiligree(ctx, width - fx, fy, fSize, -1, 1, '#FFD100', width * 0.0028);
    drawCornerFiligree(ctx, fx, height - fy, fSize, 1, -1, '#FFD100', width * 0.0028);
    drawCornerFiligree(ctx, width - fx, height - fy, fSize, -1, -1, '#FFD100', width * 0.0028);

    ctx.fillStyle = 'rgba(255, 209, 0, 0.7)';
    for (let y = width * 0.34; y < height - width * 0.34; y += width * 0.42) {
      star(ctx, width * 0.044, y, width * 0.01);
      star(ctx, width * 0.956, y, width * 0.01);
    }

  // =========================================================================
  // KOLEKSI ART & VIRAL STUDIO (10 NEW PORTAPIC-INSPIRED DESIGNS)
  // =========================================================================
  } else if (style === 'spotify-player') {
    // Dreamy Twilight Sky Gradient + Soft Cloud Arcs + Scrubber Music Player Footer
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#36528C');
    grad.addColorStop(0.42, '#5F84C4');
    grad.addColorStop(0.78, '#8FB0E3');
    grad.addColorStop(1, '#31497D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Soft floating pastel cloud puffs
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (const [cx, cy, r] of [
      [width * 0.12, width * 0.14, width * 0.14],
      [width * 0.88, width * 0.22, width * 0.16],
      [width * 0.08, height * 0.56, width * 0.18],
      [width * 0.92, height * 0.68, width * 0.15],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.65, cy + r * 0.18, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    for (let y = width * 0.12; y < height * 0.82; y += width * 0.42) {
      sparkle4(ctx, width * 0.042, y, width * 0.014);
      sparkle4(ctx, width * 0.958, y + width * 0.2, width * 0.012);
    }
    ctx.restore();

    // Music Player Controls at Bottom (below title/caption area)
    if (!horizontal) {
      const barY = height - width * 0.115;
      const barX = width * 0.12;
      const barW = width * 0.76;
      // Scrubber track
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, width * 0.008, width * 0.004);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * 0.42, width * 0.008, width * 0.004);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(barX + barW * 0.42, barY + width * 0.004, width * 0.014, 0, Math.PI * 2);
      ctx.fill();

      // Timestamps
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.font = `600 ${width * 0.018}px monospace`;
      ctx.textAlign = 'left';
      ctx.fillText('01:24', barX, barY + width * 0.036);
      ctx.textAlign = 'right';
      ctx.fillText('03:58', barX + barW, barY + width * 0.036);

      // Center play/pause circle & prev/next triangles
      const ctrlY = barY + width * 0.068;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(width / 2, ctrlY, width * 0.028, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#31497D';
      ctx.fillRect(width / 2 - width * 0.009, ctrlY - width * 0.012, width * 0.006, width * 0.024);
      ctx.fillRect(width / 2 + width * 0.003, ctrlY - width * 0.012, width * 0.006, width * 0.024);

      // Prev & Next icons
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      const drawTri = (cx: number, dir: number) => {
        ctx.beginPath();
        ctx.moveTo(cx + dir * width * 0.016, ctrlY);
        ctx.lineTo(cx - dir * width * 0.012, ctrlY - width * 0.015);
        ctx.lineTo(cx - dir * width * 0.012, ctrlY + width * 0.015);
        ctx.closePath();
        ctx.fill();
      };
      drawTri(width * 0.34, -1);
      drawTri(width * 0.66, 1);
    }
  } else if (style === 'cinema-ticket') {
    // Deep Theatrical Crimson Ticket Stub
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#991B24');
    grad.addColorStop(0.5, '#82151E');
    grad.addColorStop(1, '#5D0E15');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Cream vintage cinema ticket header card (inside top margin)
    const stubH = horizontal ? height * 0.13 : width * 0.145;
    const stubY = horizontal ? height * 0.028 : width * 0.028;
    ctx.save();
    ctx.fillStyle = '#FFF6E8';
    ctx.beginPath();
    ctx.roundRect(width * 0.085, stubY, width * 0.83, stubH, width * 0.014);
    ctx.fill();

    // Ticket header metadata grid
    ctx.strokeStyle = 'rgba(130, 21, 30, 0.35)';
    ctx.lineWidth = Math.max(1.5, width * 0.002);
    const lineY = stubY + stubH * 0.56;
    ctx.beginPath();
    ctx.moveTo(width * 0.11, lineY);
    ctx.lineTo(width * 0.89, lineY);
    ctx.stroke();

    ctx.fillStyle = '#82151E';
    ctx.textAlign = 'center';
    ctx.font = `900 ${stubH * 0.34}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText('POWERPLAY CINEMA', width / 2, stubY + stubH * 0.42, width * 0.78);

    ctx.font = `700 ${stubH * 0.19}px monospace`;
    ctx.fillText('ADMIT ONE   |   ROW 05   |   SEAT 26', width / 2, stubY + stubH * 0.84, width * 0.78);
    ctx.restore();

    // Subtle circular ticket punch notches on left & right sides
    ctx.fillStyle = '#5D0E15';
    for (const ny of [height * 0.25, height * 0.75]) {
      ctx.beginPath();
      ctx.arc(0, ny, width * 0.024, 0, Math.PI * 2);
      ctx.arc(width, ny, width * 0.024, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(242, 201, 125, 0.45)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.strokeRect(width * 0.025, height * 0.012, width * 0.95, height * 0.976);
  } else if (style === 'baroque-gold') {
    // Rich Emerald Botanical Velvet + Ornate Gold Border
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1B5636');
    grad.addColorStop(0.5, '#133F27');
    grad.addColorStop(1, '#0D2C1B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(244, 213, 141, 0.52)';
    ctx.lineWidth = Math.max(2.5, width * 0.0028);
    ctx.strokeRect(width * 0.024, height * 0.014, width * 0.952, height * 0.972);

    const cSize = width * 0.065;
    drawCornerFiligree(ctx, width * 0.036, height * 0.02, cSize, 1, 1, '#F4D58D', width * 0.0025);
    drawCornerFiligree(ctx, width * 0.964, height * 0.02, cSize, -1, 1, '#F4D58D', width * 0.0025);
    drawCornerFiligree(ctx, width * 0.036, height * 0.98, cSize, 1, -1, '#F4D58D', width * 0.0025);
    drawCornerFiligree(ctx, width * 0.964, height * 0.98, cSize, -1, -1, '#F4D58D', width * 0.0025);
  } else if (style === 'pixel-arcade') {
    // Pastel Lilac-Pink 8-bit Pixel Arcade
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#F7E7FB');
    grad.addColorStop(0.5, '#EFE0FA');
    grad.addColorStop(1, '#FCE7F3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Pixel grid dots in background
    ctx.fillStyle = 'rgba(91, 44, 111, 0.08)';
    const step = width * 0.04;
    for (let x = step / 2; x < width; x += step) {
      for (let y = step / 2; y < height; y += step) {
        ctx.fillRect(x, y, width * 0.004, width * 0.004);
      }
    }

    // 8-bit Pixel Stickers along margins & corners
    const px = Math.max(3, width * 0.0055);
    drawPixelCrown(ctx, width * 0.12, width * 0.095, px, '#FFD100');
    drawPixelStar(ctx, width * 0.88, width * 0.095, px, '#425D9A');
    drawPixelHeart(ctx, width * 0.042, height * 0.36, px * 0.85, '#D12730');
    drawPixelStar(ctx, width * 0.958, height * 0.52, px * 0.85, '#E85B28');
    drawPixelHeart(ctx, width * 0.042, height * 0.68, px * 0.85, '#5B2C6F');
    drawPixelCrown(ctx, width * 0.91, height - width * 0.12, px, '#FFD100');

    // Stepped double retro arcade frame
    ctx.strokeStyle = '#5B2C6F';
    ctx.lineWidth = Math.max(3, width * 0.004);
    ctx.strokeRect(width * 0.02, height * 0.012, width * 0.96, height * 0.976);
  } else if (style === 'denim-checker') {
    // Deep Stitched Indigo Denim + Crimson/White Racing Checker Top & Bottom
    ctx.fillStyle = '#203457';
    ctx.fillRect(0, 0, width, height);

    // Diagonal denim twill lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    for (let d = -height; d < width + height; d += width * 0.028) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + height * 0.45, height);
      ctx.stroke();
    }
    ctx.restore();

    // Checkered borders top & bottom (2 rows)
    const sq = Math.min(width * 0.04, height * 0.032);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col * sq < width + sq; col++) {
        const isRed = (row + col) % 2 === 0;
        ctx.fillStyle = isRed ? '#D12730' : '#FFF7E8';
        ctx.fillRect(col * sq, row * sq, sq, sq);
        ctx.fillRect(col * sq, height - (row + 1) * sq, sq, sq);
      }
    }

    // Golden denim top-stitch seam along left & right edges
    ctx.save();
    ctx.strokeStyle = '#FFD100';
    ctx.lineWidth = Math.max(2, width * 0.003);
    ctx.setLineDash([width * 0.018, width * 0.012]);
    ctx.beginPath();
    ctx.moveTo(width * 0.034, sq * 2.4);
    ctx.lineTo(width * 0.034, height - sq * 2.4);
    ctx.moveTo(width * 0.966, sq * 2.4);
    ctx.lineTo(width * 0.966, height - sq * 2.4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (style === 'scallop-pastel') {
    // Fresh Mint-to-Sky Pastel Gradient + Playful Flowers
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#E3F7F0');
    grad.addColorStop(0.5, '#E4F1FB');
    grad.addColorStop(1, '#FBF3E8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    for (let y = width * 0.28, idx = 0; y < height - width * 0.25; y += width * 0.42, idx++) {
      ctx.fillStyle = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
      flower(ctx, width * 0.036, y, width * 0.012, '#FFFFFF');
      ctx.fillStyle = DRIVE_PALETTE[(idx + 3) % DRIVE_PALETTE.length];
      flower(ctx, width * 0.964, y + width * 0.18, width * 0.012, '#FFFFFF');
    }
  } else if (style === 'arch-sunset') {
    // Warm Coral-Tangerine-Rose Sunset Gradient
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#FF9A44');
    grad.addColorStop(0.5, '#EC5937');
    grad.addColorStop(1, '#B8294B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(255, 249, 240, 0.85)';
    for (let y = width * 0.14; y < height - width * 0.18; y += width * 0.36) {
      sparkle4(ctx, width * 0.044, y, width * 0.014);
      sparkle4(ctx, width * 0.956, y + width * 0.18, width * 0.014);
    }
  } else if (style === 'mega-mendung') {
    // Heritage Parchment + Layered Nusantara Mega Mendung Cloud Bands
    ctx.fillStyle = '#FAF4E4';
    ctx.fillRect(0, 0, width, height);

    const bandH = horizontal ? height * 0.095 : width * 0.08;
    drawMegaMendungBand(ctx, width, 0, bandH, false);
    drawMegaMendungBand(ctx, width, height, bandH, true);

    ctx.strokeStyle = 'rgba(66, 93, 154, 0.32)';
    ctx.lineWidth = Math.max(2, width * 0.0022);
    ctx.strokeRect(width * 0.025, bandH * 0.95, width * 0.95, height - bandH * 1.9);
  } else if (style === 'espresso-luxe') {
    // Velvet Espresso Minimalist with Double Cream Hairline & Micro Sparkles
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#443125');
    grad.addColorStop(0.5, '#37261C');
    grad.addColorStop(1, '#291B13');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(247, 239, 226, 0.42)';
    ctx.lineWidth = Math.max(2, width * 0.002);
    ctx.strokeRect(width * 0.026, height * 0.014, width * 0.948, height * 0.972);
    ctx.strokeStyle = 'rgba(217, 188, 140, 0.22)';
    ctx.lineWidth = Math.max(1.2, width * 0.0014);
    ctx.strokeRect(width * 0.038, height * 0.02, width * 0.924, height * 0.96);

    ctx.fillStyle = '#E8CE9C';
    for (const [sx, sy, sr] of [
      [width * 0.1, width * 0.09, width * 0.016],
      [width * 0.9, width * 0.09, width * 0.016],
      [width * 0.1, height - width * 0.11, width * 0.014],
      [width * 0.9, height - width * 0.11, width * 0.014],
    ]) {
      sparkle4(ctx, sx, sy, sr);
    }
  } else if (style === 'botanical-night') {
    // Enchanted Midnight Forest with Glowing Firefly Orbs
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0C1C1D');
    grad.addColorStop(0.5, '#132D2E');
    grad.addColorStop(1, '#0B1A1B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Glowing firefly orbs around margins
    const fireflies = [
      [0.06, 0.08, 0.032], [0.92, 0.12, 0.028], [0.04, 0.34, 0.024],
      [0.95, 0.46, 0.032], [0.05, 0.65, 0.028], [0.94, 0.78, 0.026],
      [0.14, 0.92, 0.034], [0.86, 0.94, 0.03],
    ];
    for (const [fx, fy, fr] of fireflies) {
      const cx = width * fx;
      const cy = height * fy;
      const rad = width * fr;
      const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      halo.addColorStop(0, '#FFF4B8');
      halo.addColorStop(0.3, 'rgba(233, 196, 106, 0.65)');
      halo.addColorStop(1, 'rgba(233, 196, 106, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle botanical leaf sprigs along bottom corners
    ctx.save();
    ctx.fillStyle = 'rgba(116, 185, 146, 0.35)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(width * (0.06 + i * 0.045), height - width * (0.05 + i * 0.015), width * 0.03, width * 0.012, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(width * (0.94 - i * 0.045), height - width * (0.05 + i * 0.015), width * 0.03, width * 0.012, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style === 'y2k-chrome') {
    // Iridescent metallic lavender-silver Y2K chrome backdrop
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#E0E7FF');
    grad.addColorStop(0.28, '#F5D0FE');
    grad.addColorStop(0.55, '#C7D2FE');
    grad.addColorStop(0.82, '#E0F2FE');
    grad.addColorStop(1, '#DDD6FE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cyber coordinate grid
    ctx.save();
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.13)';
    ctx.lineWidth = Math.max(1.2, width * 0.0014);
    const step = width * 0.055;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();

    // Tilted metallic orbital rings in upper & lower corners
    ctx.save();
    for (const [ox, oy, rx, ry, rot] of [
      [width * 0.14, height * 0.095, width * 0.14, width * 0.042, -0.32],
      [width * 0.87, height * 0.11, width * 0.13, width * 0.038, 0.28],
      [width * 0.16, height * 0.89, width * 0.15, width * 0.044, 0.24],
      [width * 0.85, height * 0.88, width * 0.15, width * 0.042, -0.26],
    ]) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = Math.max(4, width * 0.0055);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#6366F1';
      ctx.lineWidth = Math.max(1.6, width * 0.002);
      ctx.stroke();
      ctx.restore();
    }

    // Glossy 4-point chrome stars
    for (const [sx, sy, sr] of [
      [width * 0.1, height * 0.13, width * 0.034],
      [width * 0.9, height * 0.14, width * 0.03],
      [width * 0.08, height * 0.54, width * 0.022],
      [width * 0.92, height * 0.6, width * 0.024],
      [width * 0.14, height * 0.86, width * 0.03],
      [width * 0.88, height * 0.85, width * 0.032],
    ]) {
      ctx.save();
      const sg = ctx.createLinearGradient(sx - sr, sy - sr, sx + sr, sy + sr);
      sg.addColorStop(0, '#FFFFFF');
      sg.addColorStop(0.5, '#818CF8');
      sg.addColorStop(1, '#312E81');
      ctx.fillStyle = sg;
      star(ctx, sx, sy, sr);
      ctx.restore();
    }

    // Outer chrome pill frame
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.45)';
    ctx.lineWidth = Math.max(3, width * 0.0038);
    ctx.beginPath();
    ctx.roundRect(width * 0.045, height * 0.035, width * 0.91, height * 0.93, width * 0.035);
    ctx.stroke();
    ctx.restore();
  } else if (style === 'holo-photocard') {
    // Dreamy holographic rainbow K-Pop photocard gradient
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFD6EC');
    grad.addColorStop(0.24, '#E8D5FF');
    grad.addColorStop(0.48, '#C8F4FF');
    grad.addColorStop(0.72, '#FFF3B0');
    grad.addColorStop(1, '#FFC8DD');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Diagonal prism light-beam foil sheen
    ctx.save();
    for (let i = -2; i < 6; i++) {
      const x0 = i * width * 0.28;
      const beam = ctx.createLinearGradient(x0, 0, x0 + width * 0.18, height * 0.4);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, 'rgba(255,255,255,0.34)');
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + width * 0.11, 0);
      ctx.lineTo(x0 - width * 0.22, height);
      ctx.lineTo(x0 - width * 0.33, height);
      ctx.closePath();
      ctx.fill();
    }

    // Shimmering holo diamond glints
    for (const [sx, sy, sr, col] of [
      [width * 0.12, height * 0.09, width * 0.026, '#FFFFFF'],
      [width * 0.88, height * 0.1, width * 0.028, '#FFFFFF'],
      [width * 0.22, height * 0.14, width * 0.015, '#9B5DE5'],
      [width * 0.78, height * 0.15, width * 0.016, '#F15BB5'],
      [width * 0.09, height * 0.87, width * 0.024, '#FFFFFF'],
      [width * 0.9, height * 0.88, width * 0.028, '#FFFFFF'],
      [width * 0.25, height * 0.9, width * 0.016, '#00BBF9'],
      [width * 0.75, height * 0.91, width * 0.015, '#9B5DE5'],
    ] as const) {
      ctx.fillStyle = col;
      star(ctx, sx, sy, sr);
    }

    // Collector border with glossy white & lilac double line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = Math.max(5, width * 0.006);
    ctx.beginPath();
    ctx.roundRect(width * 0.048, height * 0.036, width * 0.904, height * 0.928, width * 0.032);
    ctx.stroke();
    ctx.restore();
  } else if (style === 'coquette-bow') {
    // Creamy blush satin backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#FFF6F8');
    grad.addColorStop(0.5, '#FFE8EE');
    grad.addColorStop(1, '#FFF4F7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Soft vertical pastel stripes
    ctx.save();
    ctx.fillStyle = 'rgba(235, 165, 186, 0.12)';
    const stripeW = width * 0.045;
    for (let x = 0; x < width; x += stripeW * 2) {
      ctx.fillRect(x, 0, stripeW, height);
    }

    // Pearl bead outer frame
    const padX = width * 0.048;
    const padY = height * 0.038;
    const pearlR = width * 0.0065;
    const pearlGap = width * 0.026;
    const drawPearl = (px: number, py: number) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px, py, pearlR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 123, 147, 0.45)';
      ctx.lineWidth = Math.max(1, width * 0.0012);
      ctx.stroke();
    };
    for (let x = padX; x <= width - padX; x += pearlGap) {
      drawPearl(x, padY);
      drawPearl(x, height - padY);
    }
    for (let y = padY + pearlGap; y <= height - padY - pearlGap; y += pearlGap) {
      drawPearl(padX, y);
      drawPearl(width - padX, y);
    }

    // Dainty satin ribbon bows at top-left, top-right, bottom-left, bottom-right
    const drawCoquetteBow = (bx: number, by: number, s: number, rot: number) => {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);
      ctx.strokeStyle = '#C95D7A';
      ctx.fillStyle = 'rgba(244, 174, 194, 0.85)';
      ctx.lineWidth = Math.max(2.5, s * 0.08);
      ctx.lineJoin = 'round';
      // Left & right ribbon loops
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(dir * s * 0.9, -s * 0.72, dir * s * 1.05, s * 0.45, 0, s * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Flowing ribbon tail
        ctx.beginPath();
        ctx.moveTo(dir * s * 0.08, s * 0.08);
        ctx.quadraticCurveTo(dir * s * 0.38, s * 0.52, dir * s * 0.56, s * 0.92);
        ctx.stroke();
      }
      ctx.fillStyle = '#B84566';
      ctx.beginPath();
      ctx.arc(0, s * 0.04, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawCoquetteBow(width * 0.13, height * 0.09, width * 0.052, -0.22);
    drawCoquetteBow(width * 0.87, height * 0.09, width * 0.052, 0.22);
    drawCoquetteBow(width * 0.13, height * 0.895, width * 0.048, 0.18);
    drawCoquetteBow(width * 0.87, height * 0.895, width * 0.048, -0.18);
    ctx.restore();
  } else if (style === 'matcha-cafe') {
    // Creamy oat-milk paper + soft matcha top/bottom gingham band
    ctx.fillStyle = '#F5F2E6';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const bandH = height * 0.045;
    const sq = width * 0.028;
    ctx.fillStyle = 'rgba(135, 169, 118, 0.28)';
    for (let x = 0; x < width; x += sq * 2) {
      ctx.fillRect(x, 0, sq, bandH);
      ctx.fillRect(x + sq, bandH * 0.5, sq, bandH * 0.5);
      ctx.fillRect(x, height - bandH, sq, bandH);
      ctx.fillRect(x + sq, height - bandH * 0.5, sq, bandH * 0.5);
    }

    // Minimalist botanical matcha leaves in corners
    const drawLeaf = (lx: number, ly: number, r: number, rot: number, color: string) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.65, -r * 0.2, 0, r);
      ctx.quadraticCurveTo(-r * 0.65, -r * 0.2, 0, -r);
      ctx.fill();
      ctx.strokeStyle = '#F5F2E6';
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.72);
      ctx.lineTo(0, r * 0.82);
      ctx.stroke();
      ctx.restore();
    };
    drawLeaf(width * 0.1, height * 0.11, width * 0.042, -0.5, '#7EA16B');
    drawLeaf(width * 0.14, height * 0.125, width * 0.032, 0.25, '#A7C492');
    drawLeaf(width * 0.9, height * 0.11, width * 0.042, 0.5, '#7EA16B');
    drawLeaf(width * 0.86, height * 0.125, width * 0.032, -0.25, '#A7C492');
    drawLeaf(width * 0.12, height * 0.89, width * 0.038, -0.7, '#89AB76');
    drawLeaf(width * 0.88, height * 0.89, width * 0.038, 0.7, '#89AB76');

    // Clean sage editorial inner border
    ctx.strokeStyle = 'rgba(71, 102, 65, 0.35)';
    ctx.lineWidth = Math.max(2.2, width * 0.0026);
    ctx.strokeRect(width * 0.046, height * 0.052, width * 0.908, height * 0.896);
    ctx.restore();
  } else if (style === 'kodak-35mm') {
    // Rich warm analog black-charcoal film stock
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1B1815');
    grad.addColorStop(0.5, '#12100E');
    grad.addColorStop(1, '#1E1914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Authentic 35mm film sprocket holes along both left & right edges
    ctx.save();
    const holeW = width * 0.032;
    const holeH = height * 0.022;
    const holeGap = height * 0.044;
    ctx.fillStyle = '#F7F1E3';
    for (let y = height * 0.055; y < height * 0.94; y += holeGap) {
      ctx.beginPath();
      ctx.roundRect(width * 0.026, y, holeW, holeH, width * 0.005);
      ctx.roundRect(width - width * 0.026 - holeW, y, holeW, holeH, width * 0.005);
      ctx.fill();
    }

    // Glowing amber analog film edge markings
    ctx.fillStyle = 'rgba(244, 185, 66, 0.78)';
    ctx.font = `700 ${width * 0.014}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('KODAK GOLD 200   ·   POWERPLAY 35MM   ·   ISO 200', width / 2, height * 0.036);
    ctx.fillText('SAFETY FILM 5063   ·   2026   ·   DX 35MM', width / 2, height * 0.972);
    ctx.restore();
  } else if (style === 'elektro-blueprint') {
    // Deep Teknik Elektro UNS engineering blueprint background
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0C2340');
    grad.addColorStop(0.5, '#10315B');
    grad.addColorStop(1, '#081A32');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    // Fine engineering millimeter grid + major grid lines
    const minor = width * 0.025;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = Math.max(0.8, width * 0.0009);
    for (let x = minor; x < width; x += minor) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = minor; y < height; y += minor) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = Math.max(1.5, width * 0.0016);
    for (let x = minor * 4; x < width; x += minor * 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = minor * 4; y < height; y += minor * 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Glowing PCB circuit traces & solder pads in corners
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)';
    ctx.fillStyle = '#7DD3FC';
    ctx.lineWidth = Math.max(2.4, width * 0.0028);
    const drawTrace = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
      const [ex, ey] = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(ex, ey, width * 0.0065, 0, Math.PI * 2);
      ctx.fill();
    };
    drawTrace([[width * 0.05, height * 0.08], [width * 0.15, height * 0.08], [width * 0.19, height * 0.115]]);
    drawTrace([[width * 0.05, height * 0.115], [width * 0.12, height * 0.115], [width * 0.15, height * 0.145]]);
    drawTrace([[width * 0.95, height * 0.08], [width * 0.85, height * 0.08], [width * 0.81, height * 0.115]]);
    drawTrace([[width * 0.95, height * 0.115], [width * 0.88, height * 0.115], [width * 0.85, height * 0.145]]);

    // Oscilloscope sine wave along bottom margin
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = Math.max(2.2, width * 0.0026);
    ctx.beginPath();
    const waveY = height * 0.932;
    for (let i = 0; i <= 90; i++) {
      const u = i / 90;
      const x = width * (0.08 + u * 0.84);
      const y = waveY + Math.sin(u * Math.PI * 10) * height * 0.011;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Blueprint outer double frame
    ctx.strokeStyle = 'rgba(224, 247, 250, 0.72)';
    ctx.lineWidth = Math.max(2.6, width * 0.003);
    ctx.strokeRect(width * 0.042, height * 0.032, width * 0.916, height * 0.936);
    ctx.restore();
  } else if (style === 'vintage-gazette') {
    // Authentic warm archival newspaper front page
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#F3ECE0');
    grad.addColorStop(0.5, '#EAE0CE');
    grad.addColorStop(1, '#E6D9C3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    // Classic editorial double-rule masthead bars
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = Math.max(4.5, width * 0.0055);
    ctx.beginPath();
    ctx.moveTo(width * 0.06, height * 0.042);
    ctx.lineTo(width * 0.94, height * 0.042);
    ctx.moveTo(width * 0.06, height * 0.158);
    ctx.lineTo(width * 0.94, height * 0.158);
    ctx.moveTo(width * 0.06, height * 0.822);
    ctx.lineTo(width * 0.94, height * 0.822);
    ctx.moveTo(width * 0.06, height * 0.955);
    ctx.lineTo(width * 0.94, height * 0.955);
    ctx.stroke();

    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.beginPath();
    ctx.moveTo(width * 0.06, height * 0.05);
    ctx.lineTo(width * 0.94, height * 0.05);
    ctx.moveTo(width * 0.06, height * 0.165);
    ctx.lineTo(width * 0.94, height * 0.165);
    ctx.stroke();

    // Sub-masthead newspaper dateline
    ctx.fillStyle = '#292524';
    ctx.font = `700 ${width * 0.0135}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('VOL. 03 · EDISI SPESIAL', width * 0.065, height * 0.15);
    ctx.textAlign = 'right';
    ctx.fillText('SURAKARTA · TEKNIK ELEKTRO UNS', width * 0.935, height * 0.15);
    ctx.restore();
  } else if (style === 'vinyl-groove') {
    // Audiophile matte charcoal sleeve + warm vinyl discs peeking from top corners
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#221E1B');
    grad.addColorStop(0.6, '#171412');
    grad.addColorStop(1, '#271E19');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const drawVinylDisc = (vx: number, vy: number, vr: number) => {
      ctx.save();
      ctx.fillStyle = '#0D0C0B';
      ctx.beginPath();
      ctx.arc(vx, vy, vr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 232, 213, 0.16)';
      ctx.lineWidth = Math.max(1.2, vr * 0.014);
      for (let r = vr * 0.44; r < vr * 0.94; r += vr * 0.075) {
        ctx.beginPath();
        ctx.arc(vx, vy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Red/gold center vinyl label
      ctx.fillStyle = '#D94F3D';
      ctx.beginPath();
      ctx.arc(vx, vy, vr * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F7C65B';
      ctx.lineWidth = Math.max(2, vr * 0.025);
      ctx.stroke();
      ctx.fillStyle = '#171412';
      ctx.beginPath();
      ctx.arc(vx, vy, vr * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawVinylDisc(width * 0.08, height * 0.09, width * 0.13);
    drawVinylDisc(width * 0.92, height * 0.9, width * 0.14);

    // Warm cream audiophile frame + RPM tag
    ctx.strokeStyle = 'rgba(246, 232, 213, 0.45)';
    ctx.lineWidth = Math.max(2.5, width * 0.003);
    ctx.strokeRect(width * 0.048, height * 0.036, width * 0.904, height * 0.928);

    ctx.fillStyle = '#F7C65B';
    ctx.font = `700 ${width * 0.014}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText('33⅓ RPM · HI-FI STEREO', width * 0.92, height * 0.068);
    ctx.restore();
  } else if (style === 'comic-pop') {
    // Vibrant Pop Art Comic yellow-cyan-magenta poster
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFF176');
    grad.addColorStop(0.5, '#FFE03B');
    grad.addColorStop(1, '#FFD54F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Halftone pop-art dot clusters
    ctx.save();
    ctx.fillStyle = 'rgba(229, 57, 53, 0.22)';
    const step = width * 0.028;
    for (let y = step; y < height; y += step) {
      for (let x = step; x < width; x += step) {
        const edgeDist = Math.min(x / width, 1 - x / width, y / height, 1 - y / height);
        if (edgeDist < 0.16) {
          ctx.beginPath();
          ctx.arc(x, y, width * 0.0062, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Energetic starburst badges in top corners
    const drawBurst = (cx: number, cy: number, outerR: number, innerR: number, fill: string) => {
      ctx.save();
      ctx.beginPath();
      const spikes = 12;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? outerR : innerR;
        const ang = (i * Math.PI) / spikes;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = Math.max(3, width * 0.0038);
      ctx.stroke();
      ctx.restore();
    };
    drawBurst(width * 0.12, height * 0.1, width * 0.068, width * 0.042, '#00BCD4');
    drawBurst(width * 0.88, height * 0.1, width * 0.065, width * 0.04, '#E53935');
    drawBurst(width * 0.11, height * 0.9, width * 0.056, width * 0.034, '#E53935');
    drawBurst(width * 0.89, height * 0.89, width * 0.06, width * 0.036, '#00BCD4');

    // Bold black comic border
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(6, width * 0.0075);
    ctx.strokeRect(width * 0.044, height * 0.034, width * 0.912, height * 0.932);
    ctx.restore();
  } else if (style === 'boarding-pass') {
    // Crisp aviation boarding pass aesthetic
    ctx.fillStyle = '#F7FAFF';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    // Cobalt aviation header bar
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(width * 0.045, height * 0.035, width * 0.91, height * 0.022);

    // Subtle aviation metadata strip
    ctx.fillStyle = '#1E3A8A';
    ctx.font = `700 ${width * 0.015}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('SOC ✈ PP3 · BOARDING PASS', width * 0.065, height * 0.082);
    ctx.textAlign = 'right';
    ctx.fillText('SEAT 26A · CLASS VIP', width * 0.935, height * 0.082);

    // Perforated tear line above footer
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
    ctx.lineWidth = Math.max(2.5, width * 0.003);
    ctx.setLineDash([width * 0.016, width * 0.012]);
    ctx.beginPath();
    ctx.moveTo(width * 0.05, height * 0.818);
    ctx.lineTo(width * 0.95, height * 0.818);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp vector barcode on lower left & right corners
    ctx.fillStyle = '#0F2A56';
    for (let i = 0; i < 34; i++) {
      const bw = i % 3 === 0 ? width * 0.0042 : width * 0.0018;
      ctx.fillRect(width * 0.07 + i * width * 0.0065, height * 0.918, bw, height * 0.034);
    }

    ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
    ctx.lineWidth = Math.max(2.4, width * 0.0028);
    ctx.beginPath();
    ctx.roundRect(width * 0.045, height * 0.035, width * 0.91, height * 0.93, width * 0.024);
    ctx.stroke();
    ctx.restore();
  } else if (style === 'cherry-diner') {
    // Retro 90s milkshake diner with cherry-red checkered borders
    ctx.fillStyle = '#FFF7EC';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const sq = width * 0.032;
    const rows = 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < Math.ceil(width / sq); c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(c * sq, height * 0.02 + r * sq, sq, sq);
          ctx.fillRect(c * sq, height - height * 0.02 - (r + 1) * sq, sq, sq);
        }
      }
    }

    // Playful cherry clusters & retro starbursts
    const drawCherry = (cx: number, cy: number, s: number) => {
      ctx.save();
      ctx.strokeStyle = '#2E7D32';
      ctx.lineWidth = Math.max(3, s * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.55, cy + s * 0.35);
      ctx.quadraticCurveTo(cx - s * 0.1, cy - s * 0.8, cx + s * 0.15, cy - s * 0.85);
      ctx.quadraticCurveTo(cx + s * 0.35, cy - s * 0.25, cx + s * 0.55, cy + s * 0.45);
      ctx.stroke();
      for (const [dx, dy] of [[-s * 0.55, s * 0.45], [s * 0.55, s * 0.55]]) {
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, s * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.arc(cx + dx - s * 0.14, cy + dy - s * 0.14, s * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    drawCherry(width * 0.11, height * 0.12, width * 0.032);
    drawCherry(width * 0.89, height * 0.12, width * 0.032);
    drawCherry(width * 0.11, height * 0.87, width * 0.03);
    drawCherry(width * 0.89, height * 0.87, width * 0.03);
    ctx.restore();
  } else if (style === 'midnight-deco') {
    // Ultra-luxury midnight emerald-obsidian Art Deco Gatsby gala
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0D1E20');
    grad.addColorStop(0.5, '#13292C');
    grad.addColorStop(1, '#091517');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    // Art Deco radiating golden corner fans
    const drawDecoFan = (fx: number, fy: number, r: number, startAng: number, endAng: number) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
      ctx.lineWidth = Math.max(1.8, width * 0.002);
      for (const frac of [0.45, 0.72, 1.0]) {
        ctx.beginPath();
        ctx.arc(fx, fy, r * frac, startAng, endAng);
        ctx.stroke();
      }
      const rays = 8;
      for (let i = 0; i <= rays; i++) {
        const a = startAng + ((endAng - startAng) * i) / rays;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.restore();
    };

    const fanR = width * 0.16;
    drawDecoFan(width * 0.042, height * 0.034, fanR, 0, Math.PI / 2);
    drawDecoFan(width * 0.958, height * 0.034, fanR, Math.PI / 2, Math.PI);
    drawDecoFan(width * 0.042, height * 0.966, fanR, -Math.PI / 2, 0);
    drawDecoFan(width * 0.958, height * 0.966, fanR, Math.PI, Math.PI * 1.5);

    // Double stepped gold outer border
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = Math.max(3, width * 0.0036);
    ctx.strokeRect(width * 0.042, height * 0.034, width * 0.916, height * 0.932);
    ctx.strokeStyle = 'rgba(245, 227, 179, 0.45)';
    ctx.lineWidth = Math.max(1.4, width * 0.0016);
    ctx.strokeRect(width * 0.052, height * 0.042, width * 0.896, height * 0.916);

    // Golden constellation sparkles
    ctx.fillStyle = '#F5E3B3';
    star(ctx, width * 0.22, height * 0.095, width * 0.015);
    star(ctx, width * 0.78, height * 0.095, width * 0.015);
    star(ctx, width * 0.2, height * 0.89, width * 0.016);
    star(ctx, width * 0.8, height * 0.89, width * 0.016);
    ctx.restore();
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
      flower(ctx, 43 * unit, y, 22 * unit, '#D5B665');
      flower(ctx, width - 43 * unit, y + 95 * unit, 18 * unit, '#D5B665');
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
    star(ctx, width * 0.065, width * 0.105, 22 * unit);
    star(ctx, width * 0.935, height - width * 0.17, 29 * unit);
    ctx.strokeRect(25 * unit, 25 * unit, width - 50 * unit, height - 50 * unit);
  }

  // Apply refined 4-edge fade to pure #FFFFFF white for A5 printouts and A5 soft-edge themes
  // so non-borderless desktop printers blend naturally with zero harsh white-margin cutoffs.
  if (isA5Layout(layout) || style.startsWith('powerplay-a5-')) {
    drawWhiteEdgeFade(ctx, width, height);
  }
}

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
    size = Math.max(baseFontSize * 0.65, baseFontSize * (maxWidth / measured));
    ctx.font = `${weightOrStyle} ${size}px ${fontFamily}`;
    measured = ctx.measureText(text).width;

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
  const scale = options.preview
    ? Math.min(1, Math.max(100, Math.min(650, options.previewWidth || 650)) / layout.width)
    : 1;
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create your photo strip.');

  ctx.scale(scale, scale);
  const { width, height } = layout;
  const horizontal = options.layout === 'wide-3';
  const isA5 = isA5Layout(options.layout);

  // 1. Draw frame theme background, vector ornaments, and A5 soft white-edge fade
  drawDecoration(ctx, options.style, width, height, palette, options.layout);

  // 2. Resolve shot ordering if specified
  const orderedShots =
    options.shotOrder && options.shotOrder.length === options.shots.length
      ? options.shotOrder.map((idx) => options.shots[idx])
      : options.shots;

  // 3. Load all photos and ensure local display fonts (Berkshire/Barlow/Space) are ready for canvas text
  const [images] = await Promise.all([
    Promise.all(orderedShots.map((src) => (src ? loadPhoto(src) : Promise.resolve(null)))),
    ensureCanvasFonts(),
  ]);
  const windows = getPhotoWindows(options.layout);
  const filledCount = images.filter(Boolean).length;
  const isDarkBg = (() => {
    const hex = String(palette.bg || '').trim().replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 120;
  })();

  // 4. Render photo windows with bespoke clip shapes & crop/zoom adjustments
  for (let i = 0; i < windows.length; i++) {
    const box = windows[i];
    const photo = images[i] ?? (options.repeatSamples && images.length > 0 ? images[i % images.length] : undefined);
    ctx.save();
    clipPhotoWindowPath(ctx, options.style, box, i, width);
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
        Math.min(
          photo.naturalWidth - sw,
          (photo.naturalWidth - sw) / 2 + Math.max(-1, Math.min(1, crop.offsetX || 0)) * maxShiftX
        )
      );
      const sy = Math.max(
        0,
        Math.min(
          photo.naturalHeight - sh,
          (photo.naturalHeight - sh) / 2 + Math.max(-1, Math.min(1, crop.offsetY || 0)) * maxShiftY
        )
      );

      ctx.drawImage(photo, sx, sy, sw, sh, box.x, box.y, box.width, box.height);
    } else {
      ctx.fillStyle = isDarkBg ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 252, 245, 0.84)';
      ctx.fillRect(box.x, box.y, box.width, box.height);

      const minDim = Math.min(box.width, box.height);
      const isNext = options.activeSlotIndex !== undefined ? options.activeSlotIndex === i : i === filledCount;
      const inset = Math.max(8, minDim * 0.045);

      ctx.save();
      ctx.strokeStyle = isNext
        ? (isDarkBg ? 'rgba(255, 209, 0, 0.72)' : 'rgba(132, 37, 79, 0.52)')
        : (isDarkBg ? 'rgba(255, 255, 255, 0.28)' : 'rgba(30, 45, 77, 0.22)');
      ctx.lineWidth = Math.max(3, minDim * 0.01);
      ctx.setLineDash([inset * 1.4, inset * 1.05]);
      ctx.beginPath();
      ctx.roundRect(
        box.x + inset,
        box.y + inset,
        Math.max(10, box.width - inset * 2),
        Math.max(10, box.height - inset * 2),
        Math.max(6, inset * 0.55)
      );
      ctx.stroke();
      ctx.restore();

      const badgeR = Math.max(26, Math.min(68, minDim * 0.145));
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2 - minDim * 0.04;
      ctx.fillStyle = isNext
        ? (isDarkBg ? '#FFD100' : '#84254f')
        : (isDarkBg ? 'rgba(255, 255, 255, 0.16)' : 'rgba(30, 45, 77, 0.10)');
      ctx.beginPath();
      ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isNext
        ? (isDarkBg ? '#1E2D4D' : '#FFFDF8')
        : (isDarkBg ? 'rgba(255, 255, 255, 0.85)' : 'rgba(30, 45, 77, 0.68)');
      ctx.font = `800 ${Math.round(badgeR * 0.92)}px "Space", "Plus Jakarta Sans", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 2);

      const labelSize = Math.round(Math.max(18, Math.min(40, minDim * 0.068)));
      ctx.font = `700 ${labelSize}px "Barlow", "Plus Jakarta Sans", Arial, sans-serif`;
      ctx.fillStyle = isNext
        ? (isDarkBg ? '#FFD100' : '#84254f')
        : (isDarkBg ? 'rgba(255, 255, 255, 0.58)' : 'rgba(30, 45, 77, 0.46)');
      ctx.fillText(isNext ? `FOTO ${i + 1}` : `SLOT ${i + 1}`, cx, cy + badgeR + labelSize * 1.05);
    }
    ctx.restore();

    drawPhotoWindowAccent(ctx, options.style, box, i, width, palette);
  }

  // 4b. A5 Poster Collage / A5 Classic Grid editorial quotes, subtitle tagline, and corner sparkles
  if (isA5) {
    drawA5CollageExtras(ctx, options.style, width, height, palette, windows, options.layout);
  }

  // 5. Draw Optional Logo (or Official PowerPlay 3.0 Logo)
  const logoUrl = options.logoUrl || getEventLogo(options.style) || (isA5 ? '/event/powerplay-logo.png' : undefined);
  if (logoUrl) {
    try {
      const logo = await loadPhoto(logoUrl);
      const logoMaxH = isA5 ? height * 0.094 : horizontal ? height * 0.125 : width * 0.135;
      const logoMaxW = isA5 ? width * 0.41 : width * 0.36;
      const logoScale = Math.min(logoMaxW / logo.naturalWidth, logoMaxH / logo.naturalHeight, 1);
      const lw = logo.naturalWidth * logoScale;
      const lh = logo.naturalHeight * logoScale;
      const lx = width / 2 - lw / 2;
      const ly = isA5 ? height * 0.05 : horizontal ? height * 0.032 : width * 0.038;
      ctx.drawImage(logo, lx, ly, lw, lh);
    } catch {}
  }

  // 6. Draw Optional Transparent PNG Overlay
  if (options.overlayUrl) {
    try {
      const overlay = await loadPhoto(options.overlayUrl);
      ctx.drawImage(overlay, 0, 0, width, height);
    } catch {}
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
      : options.style === 'spotify-player'
      ? 'NOW PLAYING · POWERPLAY'
      : options.style === 'baroque-gold'
      ? 'GALERI POWERPLAY 3.0'
      : options.style === 'pixel-arcade'
      ? 'LEVEL UP · POWERPLAY'
      : options.style === 'denim-checker'
      ? 'POWERPLAY CLUB'
      : options.style === 'espresso-luxe'
      ? 'ATELIER POWERPLAY'
      : options.style === 'botanical-night'
      ? 'MALAM KENANGAN'
      : options.style === 'ribbon' || options.style === 'cinema-ticket'
      ? ''
      : 'CAM. / CAPTURE AT MOMENT';

  if (masthead && !logoUrl) {
    const isSerif = ['journal', 'baroque-gold', 'espresso-luxe'].includes(options.style);
    ctx.font = `${isSerif ? 'bold' : '700'} ${width * (horizontal ? 0.025 : 0.034)}px ${
      isSerif ? 'Georgia, serif' : '"Plus Jakarta Sans", Arial, sans-serif'
    }`;
    ctx.fillText(masthead, width / 2, titleY, width * 0.8);
  }

  // Keep caption cleanly positioned above Spotify scrubber or inside A5 safe footer zone
  const hasA5SubMeta = Boolean(options.date || options.name);
  const footerY = isA5
    ? hasA5SubMeta
      ? height * 0.861
      : height * 0.865
    : options.style === 'spotify-player' && !horizontal
    ? height - width * 0.22
    : height - (horizontal ? height * 0.155 : width * 0.21);

  const serifStyles: BoothStyleId[] = [
    'journal',
    'ribbon',
    'powerplay-batik',
    'powerplay-ungu',
    'baroque-gold',
    'espresso-luxe',
    'botanical-night',
    'mega-mendung',
  ];
  const isPowerPlayA5Display = isA5 || options.style.startsWith('powerplay-a5-');
  const isDarkA5Theme = !isHexColorLight(palette.bg);
  const titleFontFamily = isPowerPlayA5Display
    ? 'Berkshire, Georgia, serif'
    : serifStyles.includes(options.style)
    ? 'Georgia, serif'
    : 'Space, "Plus Jakarta Sans", Arial, sans-serif';
  const titleStyle = isPowerPlayA5Display
    ? '400'
    : options.style === 'ribbon' || options.style === 'espresso-luxe'
    ? 'italic'
    : '700';
  const titleBaseSize = width * (isA5 ? 0.036 : horizontal ? 0.028 : 0.04);

  if (isA5) {
    ctx.save();
    ctx.lineWidth = Math.max(3.5, width * 0.0044);
    ctx.strokeStyle = isDarkA5Theme ? 'rgba(16, 20, 36, 0.78)' : 'rgba(255, 252, 242, 0.92)';
    ctx.lineJoin = 'round';
    ctx.font = `${titleStyle} ${titleBaseSize}px ${titleFontFamily}`;
    ctx.strokeText(options.title?.trim() || 'PowerPlay 3.0', width / 2, footerY, width * 0.78);
    ctx.restore();
  }

  drawFittedText(
    ctx,
    options.title?.trim() || (isA5 ? 'PowerPlay 3.0' : 'POWERPLAY 3.0'),
    width / 2,
    footerY,
    width * (isA5 ? 0.78 : 0.84),
    titleBaseSize,
    titleFontFamily,
    titleStyle
  );

  if (options.date && options.style !== 'spotify-player') {
    ctx.save();
    ctx.globalAlpha = 0.84;
    ctx.font = `600 ${width * (isA5 ? 0.0165 : horizontal ? 0.014 : 0.023)}px monospace`;
    ctx.fillText(options.date, width / 2, footerY + width * (isA5 ? 0.033 : 0.048), width * 0.78);
    ctx.restore();
  }

  if (options.name && options.style !== 'spotify-player') {
    drawFittedText(
      ctx,
      options.name,
      width / 2,
      footerY + width * (isA5 ? (options.date ? 0.06 : 0.034) : 0.088),
      width * 0.78,
      width * (isA5 ? 0.016 : horizontal ? 0.012 : 0.02),
      'Space, "Plus Jakarta Sans", Arial, sans-serif',
      '600'
    );
  }

  if (options.style !== 'spotify-player') {
    ctx.save();
    const a5ColophonY =
      options.date && options.name
        ? height * 0.916
        : hasA5SubMeta
        ? height * 0.907
        : height * 0.896;
    const colophonText = isA5 ? '@POWERPLAY_3.0  ·  TEKNIK ELEKTRO UNS  ·  2026' : 'POWERPLAY 3.0 · CAM.';
    ctx.font = `700 ${width * (isA5 ? 0.0148 : horizontal ? 0.01 : 0.017)}px Barlow, monospace`;
    if (isA5) {
      ctx.lineWidth = Math.max(3, width * 0.0036);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = isDarkA5Theme ? 'rgba(16, 20, 36, 0.8)' : 'rgba(255, 252, 242, 0.9)';
      ctx.globalAlpha = 0.96;
      ctx.strokeText(colophonText, width / 2, a5ColophonY, width * 0.78);
      ctx.fillStyle = isDarkA5Theme ? '#FFE588' : palette.text;
      ctx.fillText(colophonText, width / 2, a5ColophonY, width * 0.78);
    } else {
      ctx.globalAlpha = 0.76;
      ctx.fillText(
        colophonText,
        width / 2,
        height - (horizontal ? height * 0.032 : width * 0.046),
        width * 0.78
      );
    }
    ctx.restore();
  }

  const baseDataUrl = canvas.toDataURL('image/png');

  // 8. Draw Stickers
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

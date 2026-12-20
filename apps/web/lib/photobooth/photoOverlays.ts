export type PhotoOverlayId =
  | 'none'
  | 'betawi-rame'
  | 'torn-cheese'
  | 'camcorder-rec'
  | 'yellow-sticker'
  | 'pink-hearts';

export interface PhotoOverlayMeta {
  id: PhotoOverlayId;
  nameId: string;
  nameEn: string;
  previewBg: string;
  previewBorder: string;
  previewAccent: string;
}

export const PHOTO_OVERLAYS: PhotoOverlayMeta[] = [
  {
    id: 'none',
    nameId: 'Tidak Ada',
    nameEn: 'None',
    previewBg: '#FAF7F0',
    previewBorder: '#CBD5E1',
    previewAccent: '#64748B',
  },
  {
    id: 'betawi-rame',
    nameId: 'Betawi Rame',
    nameEn: 'Betawi Fest',
    previewBg: '#FAF7F0',
    previewBorder: '#425D9A',
    previewAccent: '#D12730',
  },
  {
    id: 'torn-cheese',
    nameId: 'Kertas Sobek',
    nameEn: 'Scrapbook',
    previewBg: '#E6E9EE',
    previewBorder: '#94A3B8',
    previewAccent: '#1E2D4D',
  },
  {
    id: 'camcorder-rec',
    nameId: 'Camcorder REC',
    nameEn: 'REC Viewfinder',
    previewBg: '#1C2029',
    previewBorder: '#374151',
    previewAccent: '#EF4444',
  },
  {
    id: 'yellow-sticker',
    nameId: 'Stiker Kuning',
    nameEn: 'Yellow Stitch',
    previewBg: '#FFD100',
    previewBorder: '#E85B28',
    previewAccent: '#5B2C6F',
  },
  {
    id: 'pink-hearts',
    nameId: 'Hati Merah',
    nameEn: 'Pink Hearts',
    previewBg: '#FFE8EF',
    previewBorder: '#F43F5E',
    previewAccent: '#E11D48',
  },
];

const DRIVE_COLORS = ['#D12730', '#E85B28', '#FFD100', '#3EC600', '#425D9A', '#5B2C6F'];

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.3);
  ctx.bezierCurveTo(-size * 0.7, -size * 0.35, -size * 0.9, size * 0.55, 0, size);
  ctx.bezierCurveTo(size * 0.9, size * 0.55, size * 0.7, -size * 0.35, 0, size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStickerStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Composites a live Portapic-inspired decorative overlay onto an individual raw photo
 * and returns a crisp data URL ready for live preview & direct download.
 */
export async function renderPhotoWithOverlay(
  photoUrl: string,
  overlayId: PhotoOverlayId,
  filterCss?: string
): Promise<string> {
  if (overlayId === 'none' && (!filterCss || filterCss === 'none')) {
    return photoUrl;
  }

  const [photo, logo, bunga] = await Promise.all([
    loadImg(photoUrl),
    overlayId === 'betawi-rame' ? loadImg('/event/powerplay-logo.png') : Promise.resolve(null),
    overlayId === 'betawi-rame' ? loadImg('/event/bunga.png') : Promise.resolve(null),
  ]);
  if (!photo) return photoUrl;

  const w = Math.min(1600, Math.max(960, photo.naturalWidth || 1200));
  const h = Math.round(w * ((photo.naturalHeight || 900) / (photo.naturalWidth || 1200)));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return photoUrl;

  const border = Math.round(Math.min(w, h) * 0.048);

  if (overlayId === 'none') {
    if (filterCss && filterCss !== 'none') ctx.filter = filterCss;
    ctx.drawImage(photo, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  }

  // Draw Frame Background per Overlay
  if (overlayId === 'betawi-rame') {
    ctx.fillStyle = '#FAF7F0';
    ctx.fillRect(0, 0, w, h);
  } else if (overlayId === 'torn-cheese') {
    ctx.fillStyle = '#E4E7EC';
    ctx.fillRect(0, 0, w, h);
  } else if (overlayId === 'camcorder-rec') {
    ctx.fillStyle = '#14171F';
    ctx.fillRect(0, 0, w, h);
  } else if (overlayId === 'yellow-sticker') {
    ctx.fillStyle = '#FFD100';
    ctx.fillRect(0, 0, w, h);
  } else if (overlayId === 'pink-hearts') {
    ctx.fillStyle = '#FF3B6B';
    ctx.fillRect(0, 0, w, h);
  }

  // Draw Photo inside padded window
  const innerX = border;
  const innerY = border;
  const innerW = w - border * 2;
  const innerH = h - border * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(innerX, innerY, innerW, innerH, Math.round(border * 0.45));
  ctx.clip();
  if (filterCss && filterCss !== 'none') ctx.filter = filterCss;
  ctx.drawImage(photo, innerX, innerY, innerW, innerH);
  ctx.restore();

  // Draw Overlay Decorative Artwork
  if (overlayId === 'betawi-rame') {
    const pitch = border * 1.1;
    for (let x = 0, i = 0; x < w + pitch; x += pitch, i++) {
      ctx.fillStyle = DRIVE_COLORS[i % DRIVE_COLORS.length];
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + pitch, 0);
      ctx.lineTo(x + pitch / 2, border * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x, h - border * 0.35, pitch + 1, border * 0.35);
    }
    if (logo) {
      const lh = border * 1.45;
      const lw = (logo.naturalWidth / logo.naturalHeight) * lh;
      ctx.drawImage(logo, w - lw - border * 1.25, h - lh - border * 1.1, lw, lh);
    }
    if (bunga) {
      ctx.drawImage(bunga, border * 0.4, border * 0.4, border * 1.3, border * 1.3);
    }
  } else if (overlayId === 'torn-cheese') {
    // Scrapbook doodles ("100%", "1 2 3 :)", tilted "cheese!" tape sticker)
    ctx.strokeStyle = '#334155';
    ctx.fillStyle = '#334155';
    ctx.lineWidth = Math.max(2, w * 0.0028);
    ctx.strokeRect(innerX, innerY, innerW, innerH);

    ctx.font = `italic 800 ${Math.round(border * 0.65)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('100%', border * 1.3, h - border * 1.45);
    ctx.fillText('1  2  3  ☺', w - border * 4.4, border * 1.9);

    // Tilted white tape badge reading "cheese!"
    ctx.save();
    ctx.translate(w - border * 3.1, h - border * 1.35);
    ctx.rotate(-0.07);
    ctx.shadowColor = 'rgba(15,23,42,0.22)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-border * 1.9, -border * 0.62, border * 3.8, border * 1.24);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#1E2D4D';
    ctx.font = `italic 800 ${Math.round(border * 0.72)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('cheese!', 0, 1);
    ctx.restore();
  } else if (overlayId === 'camcorder-rec') {
    // Corner L-brackets
    const len = border * 1.2;
    const pad = border * 1.35;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = Math.max(3, w * 0.0032);
    const drawCorner = (x: number, y: number, dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y + dy * len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * len, y);
      ctx.stroke();
    };
    drawCorner(pad, pad, 1, 1);
    drawCorner(w - pad, pad, -1, 1);
    drawCorner(pad, h - pad, 1, -1);
    drawCorner(w - pad, h - pad, -1, -1);

    // Red REC indicator top-left
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(pad + border * 0.75, pad + border * 0.7, border * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(border * 0.56)}px monospace`;
    ctx.textBaseline = 'middle';
    ctx.fillText('REC  00:04:12', pad + border * 1.2, pad + border * 0.72);

    // Battery icon top-right
    const bx = w - pad - border * 1.85;
    const by = pad + border * 0.45;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(2, w * 0.0022);
    ctx.strokeRect(bx, by, border * 1.2, border * 0.52);
    ctx.fillStyle = '#3EC600';
    ctx.fillRect(bx + 4, by + 4, border * 0.9, border * 0.52 - 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx + border * 1.22, by + border * 0.14, border * 0.12, border * 0.24);

    // Bottom timestamp
    ctx.font = `700 ${Math.round(border * 0.48)}px monospace`;
    ctx.fillText('CAM. POWERPLAY 3.0', pad + border * 0.4, h - pad - border * 0.55);
  } else if (overlayId === 'yellow-sticker') {
    // Dashed stitch border
    ctx.strokeStyle = '#1E2D4D';
    ctx.lineWidth = Math.max(3, w * 0.003);
    ctx.setLineDash([border * 0.35, border * 0.25]);
    ctx.beginPath();
    ctx.roundRect(border * 0.45, border * 0.45, w - border * 0.9, h - border * 0.9, border * 0.55);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tilted sticker badges (purple star, orange heart, pink >///<, cream star)
    ctx.save();
    ctx.translate(border * 1.3, border * 1.45);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#5B2C6F';
    ctx.beginPath();
    ctx.roundRect(-border * 0.75, -border * 0.75, border * 1.5, border * 1.5, border * 0.25);
    ctx.fill();
    drawStickerStar(ctx, 0, 0, border * 0.48, '#FFD100');
    ctx.restore();

    ctx.save();
    ctx.translate(w - border * 1.35, border * 1.4);
    ctx.rotate(0.16);
    ctx.fillStyle = '#E85B28';
    ctx.beginPath();
    ctx.roundRect(-border * 0.72, -border * 0.72, border * 1.44, border * 1.44, border * 0.25);
    ctx.fill();
    drawHeart(ctx, 0, -border * 0.38, border * 0.65, '#FFF7E8');
    ctx.restore();

    ctx.save();
    ctx.translate(border * 2.25, h - border * 1.25);
    ctx.rotate(-0.08);
    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.roundRect(-border * 1.4, -border * 0.55, border * 2.8, border * 1.1, border * 0.22);
    ctx.fill();
    ctx.fillStyle = '#1E2D4D';
    ctx.font = `900 ${Math.round(border * 0.62)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>///<', 0, 1);
    ctx.restore();

    ctx.save();
    ctx.translate(w - border * 1.35, h - border * 1.35);
    ctx.rotate(0.12);
    ctx.fillStyle = '#FAF7F0';
    ctx.beginPath();
    ctx.roundRect(-border * 0.72, -border * 0.72, border * 1.44, border * 1.44, border * 0.25);
    ctx.fill();
    drawStickerStar(ctx, 0, 0, border * 0.46, '#425D9A');
    ctx.restore();
  } else if (overlayId === 'pink-hearts') {
    // Soft blush inner outline + heart clusters at top & corners
    ctx.strokeStyle = '#FFE4EC';
    ctx.lineWidth = Math.max(4, w * 0.004);
    ctx.beginPath();
    ctx.roundRect(innerX, innerY, innerW, innerH, Math.round(border * 0.45));
    ctx.stroke();

    // 3 little hearts centered top
    for (const dx of [-border * 0.85, 0, border * 0.85]) {
      drawHeart(ctx, w / 2 + dx, border * 0.22, border * 0.48, '#FFE4EC');
    }
    // Scattered corner hearts
    drawHeart(ctx, border * 1.2, border * 1.1, border * 0.7, '#FF3B6B');
    drawHeart(ctx, border * 1.85, border * 1.55, border * 0.45, '#FFC2D4');
    drawHeart(ctx, w - border * 1.25, h - border * 1.6, border * 0.72, '#FF3B6B');
    drawHeart(ctx, w - border * 1.9, h - border * 1.2, border * 0.48, '#FFC2D4');
  }

  return canvas.toDataURL('image/png');
}

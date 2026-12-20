export type StoryTemplateId =
  | 'torn-paper'
  | 'film-contact'
  | 'powerplay-lenong'
  | 'powerplay-carnival'
  | 'spotify-story'
  | 'newspaper-story'
  | 'bento-scrapbook'
  | 'ticket-pass'
  | 'editorial-zine'
  | 'cinema-stack'
  | 'studio-flatlay'
  | 'minimal-gallery';

export interface StoryTemplateMeta {
  id: StoryTemplateId;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  badgeId: string;
  badgeEn: string;
  accent: string;
  swatches: [string, string, string];
}

const DRIVE_COLORS = ['#D12730', '#E85B28', '#FFD100', '#3EC600', '#425D9A', '#5B2C6F'];

export const STORY_TEMPLATES: StoryTemplateMeta[] = [
  {
    id: 'torn-paper',
    nameId: 'Sobekan Kertas',
    nameEn: 'Torn Paper Collage',
    descId: 'Kolase foto penuh dengan tepi kertas sobek organik.',
    descEn: 'Full-bleed candid shots with organic torn paper edges.',
    badgeId: 'FAVORIT',
    badgeEn: 'TOP PICK',
    accent: '#D12730',
    swatches: ['#FAF7F0', '#D12730', '#1E2D4D'],
  },
  {
    id: 'film-contact',
    nameId: 'Analog 35mm (2×3)',
    nameEn: '35mm Contact Grid',
    descId: 'Grid 6 pose nuansa gelap dengan HUD kamera amber.',
    descEn: 'Moody 6-frame darkroom grid with amber camera HUD.',
    badgeId: 'ANALOG',
    badgeEn: 'ANALOG',
    accent: '#D69652',
    swatches: ['#0C0B0A', '#D69652', '#3B3128'],
  },
  {
    id: 'powerplay-lenong',
    nameId: 'Panggung Betawi',
    nameEn: 'Betawi Royal Stage',
    descId: 'Panggung indigo-ungu resmi Drive dengan strip & pose.',
    descEn: 'Official royal indigo-purple stage with strip & cards.',
    badgeId: 'RESMI PP 3.0',
    badgeEn: 'OFFICIAL',
    accent: '#5B2C6F',
    swatches: ['#1D2B4E', '#5B2C6F', '#FFD100'],
  },
  {
    id: 'powerplay-carnival',
    nameId: 'Krem Festival',
    nameEn: 'Festival Cream',
    descId: 'Kertas krem hangat, 3 kartu polaroid & strip lengkap.',
    descEn: 'Warm cream paper with 3 polaroids & full photo strip.',
    badgeId: 'FESTIVAL',
    badgeEn: 'FESTIVAL',
    accent: '#E85B28',
    swatches: ['#FAF7F0', '#FFD100', '#E85B28'],
  },
  {
    id: 'spotify-story',
    nameId: 'Now Playing 9:16',
    nameEn: 'Now Playing Music',
    descId: 'Gaya pemutar musik album penuh dengan kontrol play & timeline.',
    descEn: 'Full-screen music player card with album art & scrubber bar.',
    badgeId: 'MUSIK',
    badgeEn: 'MUSIC',
    accent: '#425D9A',
    swatches: ['#1E2D4D', '#425D9A', '#FFD100'],
  },
  {
    id: 'newspaper-story',
    nameId: 'Koran Depan 9:16',
    nameEn: 'Front Page News',
    descId: 'Halaman depan koran vintage lengkap headline & kolom cerita.',
    descEn: 'Classic front-page newspaper vertical edition with drop-cap.',
    badgeId: 'KORAN',
    badgeEn: 'PRESS',
    accent: '#1E2D4D',
    swatches: ['#F6F1E4', '#1B1F27', '#D12730'],
  },
  {
    id: 'bento-scrapbook',
    nameId: 'Bento 5-Foto',
    nameEn: '5-Photo Bento',
    descId: 'Grid 5 pose organik asimetris bertabur bunga & konfeti Betawi.',
    descEn: 'Asymmetric 5-photo organic bento grid with Betawi stickers.',
    badgeId: 'BENTO 5',
    badgeEn: 'BENTO 5',
    accent: '#E85B28',
    swatches: ['#FAF4E6', '#E85B28', '#3EC600'],
  },
  {
    id: 'ticket-pass',
    nameId: 'Tiket VIP Panggung',
    nameEn: 'VIP Concert Ticket',
    descId: 'Tiket merah teater berlubang dengan Row, Seat & barcode.',
    descEn: 'Crimson theater VIP ticket stub with notches & barcode.',
    badgeId: 'VIP PASS',
    badgeEn: 'VIP PASS',
    accent: '#8C1922',
    swatches: ['#8C1922', '#FFF6E8', '#FFD100'],
  },
  {
    id: 'editorial-zine',
    nameId: 'Sampul Majalah',
    nameEn: 'Editorial Zine',
    descId: 'Potret sampul besar ala majalah dengan strip & barcode.',
    descEn: 'Bold magazine cover hero with lower contact deck.',
    badgeId: 'MAJALAH',
    badgeEn: 'ZINE',
    accent: '#425D9A',
    swatches: ['#17223B', '#425D9A', '#FFD100'],
  },
  {
    id: 'cinema-stack',
    nameId: 'Sinematik 35mm',
    nameEn: 'Cinema 3-Stack',
    descId: '3 adegan layar lebar 35mm dengan subtitel cerita.',
    descEn: 'Three widescreen 35mm frames with story subtitles.',
    badgeId: 'SINEMA',
    badgeEn: 'CINEMA',
    accent: '#1E2D4D',
    swatches: ['#0D121F', '#FFD100', '#D12730'],
  },
  {
    id: 'studio-flatlay',
    nameId: 'Meja Studio',
    nameEn: 'Studio Flat-Lay',
    descId: 'Tampilan meja arsip linen dengan strip & selotip washi.',
    descEn: 'Warm linen studio desk with taped prints & strip.',
    badgeId: 'FLAT-LAY',
    badgeEn: 'FLAT-LAY',
    accent: '#425D9A',
    swatches: ['#EDE6D8', '#FFFFFF', '#425D9A'],
  },
  {
    id: 'minimal-gallery',
    nameId: 'Galeri Minimalis',
    nameEn: 'Minimal Gallery',
    descId: 'Fokus bersih pada photostrip di atas bingkai museum.',
    descEn: 'Clean museum card keeping your photostrip front & center.',
    badgeId: 'MINIMAL',
    badgeEn: 'MINIMAL',
    accent: '#3EC600',
    swatches: ['#FFFFFF', '#FAF7F0', '#425D9A'],
  },
];

export interface StoryRenderInput {
  templateId: StoryTemplateId;
  stripUrl: string;
  rawStills?: string[];
  eventTitle?: string;
  eventLocation?: string;
  dateStr?: string;
  leadName?: string;
  customTag?: string;
}

type DrawableMedia = HTMLImageElement | HTMLCanvasElement;

interface OfficialAssets {
  logo: HTMLImageElement | null;
  bunga: HTMLImageElement | null;
  confetti: HTMLImageElement | null;
  frameBawah: HTMLImageElement | null;
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function extractFramesFromStrip(stripImg: HTMLImageElement): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  const sw = stripImg.naturalWidth || stripImg.width;
  const sh = stripImg.naturalHeight || stripImg.height;
  if (!sw || !sh) return frames;

  const cropX = Math.round(sw * 0.085);
  const cropW = Math.round(sw * 0.83);
  const startY = Math.round(sh * 0.068);
  const usableH = Math.round(sh * 0.77);
  const slotStep = usableH / 4;
  const cropH = Math.round(slotStep * 0.9);

  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 540;
    const ctx = c.getContext('2d');
    if (ctx) {
      const sy = Math.round(startY + i * slotStep);
      ctx.drawImage(stripImg, cropX, sy, cropW, cropH, 0, 0, c.width, c.height);
      frames.push(c);
    }
  }
  return frames;
}

function getMediaDims(m: DrawableMedia): { w: number; h: number } {
  if (m instanceof HTMLCanvasElement) return { w: m.width, h: m.height };
  return { w: m.naturalWidth || m.width, h: m.naturalHeight || m.height };
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  media: DrawableMedia,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { zoom?: number; panX?: number; panY?: number; radius?: number }
) {
  const { w: iw, h: ih } = getMediaDims(media);
  if (!iw || !ih) return;

  const zoom = opts?.zoom ?? 1;
  const panX = opts?.panX ?? 0;
  const panY = opts?.panY ?? 0;

  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2 + panX * w;
  const dy = y + (h - dh) / 2 + panY * h;

  ctx.save();
  if (opts?.radius) {
    drawRoundedRectPath(ctx, x, y, w, h, opts.radius);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
  ctx.clip();
  ctx.drawImage(media, dx, dy, dw, dh);
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawDrivePaletteBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const segW = w / DRIVE_COLORS.length;
  DRIVE_COLORS.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(x + i * segW, y, segW + 1, h);
  });
}

function drawGigiBalangStrip(ctx: CanvasRenderingContext2D, width: number, y: number, trimH: number) {
  const pitch = trimH * 1.65;
  for (let x = 0, i = 0; x < width + pitch; x += pitch, i++) {
    ctx.fillStyle = DRIVE_COLORS[i % DRIVE_COLORS.length];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + pitch, y);
    ctx.lineTo(x + pitch / 2, y + trimH);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFittedSingleLine(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  x: number,
  y: number,
  maxWidth: number,
  baseSize: number,
  fontFamily: string,
  weight = '700'
) {
  let text = rawText.trim();
  let size = baseSize;
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  let w = ctx.measureText(text).width;
  if (w > maxWidth) {
    size = Math.max(baseSize * 0.62, baseSize * (maxWidth / w));
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    w = ctx.measureText(text).width;
    if (w > maxWidth) {
      while (text.length > 4 && ctx.measureText(text + '…').width > maxWidth) {
        text = text.slice(0, -1);
      }
      text = text + '…';
    }
  }
  ctx.fillText(text, x, y, maxWidth);
}

function buildTornEdgePoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments: number,
  amplitude: number,
  seed: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const bx = x1 + dx * t;
    const by = y1 + dy * t;
    if (i === 0 || i === segments) {
      pts.push({ x: bx, y: by });
    } else {
      const n1 = Math.sin(i * 1.9 + seed) * 0.55;
      const n2 = Math.cos(i * 4.3 + seed * 1.7) * 0.3;
      const n3 = Math.sin(i * 8.7 + seed * 0.6) * 0.15;
      const offset = (n1 + n2 + n3) * amplitude;
      pts.push({ x: bx + nx * offset, y: by + ny * offset });
    }
  }
  return pts;
}

/**
 * TEMPLATE 1: TORN PAPER COLLAGE (Refined Editorial Sobekan Kertas)
 */
function renderTornPaperCollage(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || frames[0] || stripImg;
  const f2 = frames[2] || frames[0] || stripImg;
  const f3 = frames[3] || frames[1] || frames[0] || stripImg;

  // 1. Top Full-Bleed Photo
  drawCover(ctx, f0, 0, 0, 1080, 725, { zoom: 1.02, panY: -0.02 });

  // 2. Middle Full-Bleed Photo with Organic Deckle Torn Lip
  const seam1 = buildTornEdgePoints(0, 686, 1080, 676, 72, 20, 11.4);
  ctx.save();
  ctx.shadowColor = 'rgba(15, 22, 38, 0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = -6;
  ctx.fillStyle = '#F7F3EA';
  ctx.beginPath();
  ctx.moveTo(0, 1420);
  for (const p of seam1) ctx.lineTo(p.x, p.y - 10);
  ctx.lineTo(1080, 1420);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 1420);
  for (const p of seam1) ctx.lineTo(p.x, p.y);
  ctx.lineTo(1080, 1420);
  ctx.closePath();
  ctx.clip();
  drawCover(ctx, f1, 0, 650, 1080, 760, { zoom: 1.02 });
  ctx.restore();

  // 3. Bottom-Left Photo with Torn Edge & Clean Tag Overlay
  const seam2 = buildTornEdgePoints(0, 1362, 650, 1372, 46, 15, 29.8);
  ctx.save();
  ctx.shadowColor = 'rgba(15, 22, 38, 0.42)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = -4;
  ctx.fillStyle = '#F7F3EA';
  ctx.beginPath();
  ctx.moveTo(0, 1920);
  for (const p of seam2) ctx.lineTo(p.x, p.y - 8);
  ctx.lineTo(650, 1920);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 1920);
  for (const p of seam2) ctx.lineTo(p.x, p.y);
  ctx.lineTo(650, 1920);
  ctx.closePath();
  ctx.clip();
  drawCover(ctx, f2, 0, 1340, 620, 580, { zoom: 1.05 });

  const leftGrad = ctx.createLinearGradient(0, 1360, 0, 1920);
  leftGrad.addColorStop(0, 'rgba(18, 28, 48, 0.12)');
  leftGrad.addColorStop(0.5, 'rgba(18, 28, 48, 0.42)');
  leftGrad.addColorStop(1, 'rgba(18, 28, 48, 0.80)');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 1340, 620, 580);
  ctx.restore();

  // Crisp IG-style mention tags
  ctx.save();
  const customClean = input.customTag?.trim();
  const tags = [
    customClean || '@powerplay.fest',
    '@cam.photobooth',
    '#PowerPlay30',
    '#CaptureAtMoment',
  ];
  ctx.font = '700 25px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  tags.forEach((tag, idx) => {
    const ty = 1525 + idx * 44;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(tag, 42, ty);
    const tw = Math.min(390, ctx.measureText(tag).width);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(42, ty + 15, tw, 1.8);
    ctx.restore();
  });

  // Frosted subtle date pill (no chunky brutalist border)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  drawRoundedRectPath(ctx, 42, 1795, 290, 46, 23);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 17px monospace';
  ctx.fillText((input.dateStr || 'POWERPLAY 3.0').toUpperCase(), 62, 1819, 250);
  ctx.restore();

  // 4. Bottom-Right Organic Cream Torn Paper Sheet (Centered Stack — Zero Right-Edge Clipping!)
  const topPaperEdge = buildTornEdgePoints(495, 1368, 1080, 1348, 44, 16, 7.2);
  const leftPaperEdge = buildTornEdgePoints(472, 1920, 495, 1368, 40, 20, 19.5);

  ctx.save();
  ctx.shadowColor = 'rgba(14, 22, 40, 0.5)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetX = -8;
  ctx.shadowOffsetY = -6;
  ctx.fillStyle = '#ECE6DA';
  ctx.beginPath();
  ctx.moveTo(462, 1920);
  for (const p of leftPaperEdge) ctx.lineTo(p.x - 9, p.y - 5);
  for (const p of topPaperEdge) ctx.lineTo(p.x, p.y - 9);
  ctx.lineTo(1080, 1920);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(472, 1920);
  for (const p of leftPaperEdge) ctx.lineTo(p.x, p.y);
  for (const p of topPaperEdge) ctx.lineTo(p.x, p.y);
  ctx.lineTo(1080, 1920);
  ctx.closePath();

  const paperGrad = ctx.createLinearGradient(480, 1350, 1080, 1920);
  paperGrad.addColorStop(0, '#FFFFFF');
  paperGrad.addColorStop(0.55, '#FAF7F0');
  paperGrad.addColorStop(1, '#F1ECE0');
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.clip();

  if (assets.bunga) {
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.drawImage(assets.bunga, 910, 1740, 200, 200);
    ctx.restore();
  }

  // Official 6-color Drive signature bar at bottom of sheet
  drawDrivePaletteBar(ctx, 465, 1906, 620, 14);

  // Cleanly centered stacked official logo + typography (inside x: 520..1040, center=780)
  const centerX = 782;
  if (assets.logo) {
    ctx.save();
    ctx.shadowColor = 'rgba(30, 45, 77, 0.14)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    const lw = 280;
    const lh = (assets.logo.naturalHeight / assets.logo.naturalWidth) * lw;
    ctx.drawImage(assets.logo, centerX - lw / 2, 1500, lw, lh);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#1E2D4D';
  drawFittedSingleLine(
    ctx,
    (input.eventTitle || 'POWERPLAY 3.0').toUpperCase(),
    centerX,
    1738,
    470,
    30,
    '"Plus Jakarta Sans", "Inter", sans-serif',
    '800'
  );
  ctx.fillStyle = '#D12730';
  ctx.font = '700 17px monospace';
  ctx.fillText('EDISI BETAWI · CAM. STUDIO', centerX, 1776);

  if (assets.frameBawah) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    const fw = 320;
    const fh = (assets.frameBawah.naturalHeight / assets.frameBawah.naturalWidth) * fw;
    ctx.drawImage(assets.frameBawah, centerX - fw / 2, 1802, fw, fh);
    ctx.restore();
  }
  ctx.restore();

  // 5. Mini Torn Photo Sticker at Top-Center of Right Paper Sheet
  ctx.save();
  ctx.translate(782, 1362);
  ctx.rotate(-0.025);
  const stickerW = 192;
  const stickerH = 200;
  const stickerTopEdge = buildTornEdgePoints(-stickerW / 2, -stickerH / 2, stickerW / 2, -stickerH / 2, 20, 8, 4.1);

  ctx.save();
  ctx.shadowColor = 'rgba(14, 22, 40, 0.42)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(-stickerW / 2 - 8, stickerH / 2 + 10);
  for (const p of stickerTopEdge) ctx.lineTo(p.x, p.y - 7);
  ctx.lineTo(stickerW / 2 + 8, stickerH / 2 + 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(-stickerW / 2, stickerH / 2);
  for (const p of stickerTopEdge) ctx.lineTo(p.x, p.y);
  ctx.lineTo(stickerW / 2, stickerH / 2);
  ctx.closePath();
  ctx.clip();
  drawCover(ctx, f3, -stickerW / 2, -stickerH / 2, stickerW, stickerH, { zoom: 1.06 });
  ctx.restore();
}

/**
 * TEMPLATE 2: 35MM ANALOG CONTACT SHEET 2×3 (Refined Darkroom Grid)
 */
function renderFilmContactGrid(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  input: StoryRenderInput
) {
  ctx.fillStyle = '#0C0B0A';
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle warm film scan grain
  ctx.fillStyle = 'rgba(214, 150, 82, 0.018)';
  for (let y = 0; y < 1920; y += 6) ctx.fillRect(0, y, 1080, 2);

  // Top Amber Camera HUD (safe below IG top bar)
  const amber = '#D69652';
  ctx.save();
  ctx.fillStyle = amber;
  ctx.shadowColor = 'rgba(214, 150, 82, 0.32)';
  ctx.shadowBlur = 8;
  ctx.font = '700 21px "Courier New", monospace';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText('POWERPLAY 3.0', 36, 134);
  ctx.fillStyle = 'rgba(214, 150, 82, 0.72)';
  ctx.font = '600 17px "Courier New", monospace';
  ctx.fillText(input.customTag?.trim() || 'BETAWI CONTACT SHEET', 36, 164);

  ctx.fillStyle = amber;
  ctx.textAlign = 'center';
  ctx.font = '700 23px "Courier New", monospace';
  ctx.fillText('F/2.8', 540, 148);

  ctx.textAlign = 'right';
  ctx.font = '700 20px "Courier New", monospace';
  ctx.fillText((input.dateStr || 'PORTRA 400').toUpperCase(), 1044, 148);
  ctx.restore();

  // 2×3 Contact Sheet Grid
  const colW = 524;
  const rowH = 456;
  const startY = 228;
  const gapY = 28;
  const count = frames.length;

  for (let idx = 0; idx < 6; idx++) {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col === 0 ? 0 : 1080 - colW;
    const y = startY + row * (rowH + gapY);

    const media = count > 0 ? frames[idx % count] : stripImg;
    const isRepeat = idx >= count && count > 0;
    const zoom = isRepeat ? 1.12 : 1.02;
    const panX = isRepeat ? (idx % 2 === 0 ? -0.03 : 0.03) : 0;

    drawCover(ctx, media, x, y, colW, rowH, { zoom, panX });

    // Warm emulsion tone + delicate edge frame
    ctx.save();
    ctx.fillStyle = 'rgba(230, 175, 105, 0.035)';
    ctx.fillRect(x, y, colW, rowH);
    ctx.strokeStyle = 'rgba(214, 150, 82, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, colW - 1, rowH - 1);

    // Subtle film frame code
    ctx.fillStyle = 'rgba(214, 150, 82, 0.72)';
    ctx.font = '700 15px "Courier New", monospace';
    ctx.textAlign = col === 0 ? 'left' : 'right';
    ctx.fillText(`0${idx + 1}A`, col === 0 ? x + 16 : x + colW - 16, y + rowH - 16);
    ctx.restore();
  }

  // Bottom Amber Camera Viewfinder HUD
  ctx.save();
  ctx.fillStyle = amber;
  ctx.shadowColor = 'rgba(214, 150, 82, 0.32)';
  ctx.shadowBlur = 8;
  ctx.font = '700 21px "Courier New", monospace';
  ctx.textBaseline = 'middle';

  const bottomHudY = 1766;
  ctx.textAlign = 'left';
  ctx.fillText('1/125 SEC', 36, bottomHudY);
  ctx.textAlign = 'center';
  ctx.fillText('CAM. × POWERPLAY 3.0', 540, bottomHudY);
  ctx.textAlign = 'right';
  ctx.fillText('AUTO FOCUS', 1044, bottomHudY);
  ctx.restore();
}

/**
 * TEMPLATE 3: POWERPLAY 3.0 ROYAL BETAWI STAGE (Official Drive Indigo-Purple)
 */
function renderPowerPlayLenong(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  // Royal Indigo -> Betawi Purple Stage Gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, '#1A274A');
  bg.addColorStop(0.5, '#30467C');
  bg.addColorStop(1, '#5B2C6F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle stage spotlight behind top header
  const glow = ctx.createRadialGradient(540, 220, 40, 540, 240, 620);
  glow.addColorStop(0, 'rgba(255, 209, 0, 0.22)');
  glow.addColorStop(0.55, 'rgba(232, 91, 40, 0.07)');
  glow.addColorStop(1, 'rgba(26, 39, 74, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 900);

  // Gigi Balang top frieze
  drawGigiBalangStrip(ctx, 1080, 0, 26);

  // Official Drive Decorative Accents
  if (assets.bunga) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(assets.bunga, 52, 74, 118, 118);
    ctx.globalAlpha = 0.22;
    ctx.drawImage(assets.bunga, 880, 1620, 220, 220);
    ctx.restore();
  }
  if (assets.confetti) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(assets.confetti, 900, 70, 130, 130);
    ctx.restore();
  }

  // Centered Official PowerPlay 3.0 Logo Lockup
  if (assets.logo) {
    const lh = 195;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.save();
    ctx.shadowColor = 'rgba(10, 16, 32, 0.42)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(assets.logo, 540 - lw / 2, 78, lw, lh);
    ctx.restore();
  }

  // Crisp subtle subtitle pill
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  drawRoundedRectPath(ctx, 260, 286, 560, 44, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 18px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PANGGUNG KENANGAN · POWERPLAY 3.0', 540, 308);
  ctx.restore();

  // Left Column: 2 Soft-Shadow Elevated Pose Cards
  const cards = [
    { media: frames[0] || stripImg, x: 64, y: 400, rot: -0.032, num: '01' },
    { media: frames[1] || frames[0] || stripImg, x: 74, y: 950, rot: 0.028, num: '02' },
  ];
  cards.forEach((c) => {
    ctx.save();
    ctx.translate(c.x + 225, c.y + 235);
    ctx.rotate(c.rot);
    ctx.shadowColor = 'rgba(10, 16, 32, 0.5)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, -225, -235, 450, 470, 22);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawCover(ctx, c.media, -203, -213, 406, 368, { zoom: 1.03, radius: 12 });

    ctx.fillStyle = '#1E2D4D';
    ctx.font = '700 18px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`MOMEN #${c.num}`, -198, 198);
    ctx.fillStyle = '#D12730';
    ctx.textAlign = 'right';
    ctx.fillText('POWERPLAY 3.0', 198, 198);
    ctx.restore();
  });

  // Right Column: Elevated Full Photostrip
  ctx.save();
  const stripAspect = (stripImg.naturalWidth || 600) / (stripImg.naturalHeight || 1800);
  const sh = 1220;
  const sw = Math.min(430, sh * stripAspect);
  const finalH = sw / stripAspect;
  ctx.translate(790, 995);
  ctx.rotate(0.022);
  ctx.shadowColor = 'rgba(10, 16, 32, 0.55)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 20;
  ctx.drawImage(stripImg, -sw / 2, -finalH / 2, sw, finalH);
  ctx.restore();

  // Official Drive Lower Swoosh Accent
  if (assets.frameBawah) {
    ctx.save();
    const fw = 520;
    const fh = (assets.frameBawah.naturalHeight / assets.frameBawah.naturalWidth) * fw;
    ctx.globalAlpha = 0.88;
    ctx.drawImage(assets.frameBawah, 540 - fw / 2, 1630, fw, fh);
    ctx.restore();
  }

  // Clean Translucent Glass Footer Card
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  drawRoundedRectPath(ctx, 64, 1732, 952, 118, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  drawFittedSingleLine(
    ctx,
    (input.eventTitle || 'POWERPLAY 3.0 FESTIVAL').toUpperCase(),
    540,
    1782,
    880,
    26,
    '"Plus Jakarta Sans", "Inter", sans-serif',
    '800'
  );
  ctx.fillStyle = '#FFD100';
  ctx.font = '600 18px monospace';
  ctx.fillText(
    `${input.customTag?.trim() || '@powerplay.fest'}  ·  ${input.dateStr || 'CAM. PHOTOBOOTH'}`,
    540,
    1820,
    880
  );
  ctx.restore();
}

/**
 * TEMPLATE 4: FESTIVAL CREAM (Refined Archival Paper — Zero Brutalist Blocks!)
 */
function renderPowerPlayCarnival(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  // Warm Official Drive Cream Background
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle architectural dot matrix
  ctx.fillStyle = 'rgba(66, 93, 154, 0.10)';
  for (let x = 36; x < 1080; x += 36) {
    for (let y = 36; y < 1920; y += 36) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Clean 6-color signature top & bottom strips
  drawDrivePaletteBar(ctx, 0, 0, 1080, 14);
  drawDrivePaletteBar(ctx, 0, 1906, 1080, 14);

  if (assets.bunga) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.drawImage(assets.bunga, 890, 1570, 165, 165);
    ctx.drawImage(assets.bunga, -30, 1580, 150, 150);
    ctx.restore();
  }

  // Crisp Pure-White Elevated Header Card (NO chunky black borders/shadows!)
  ctx.save();
  ctx.shadowColor = 'rgba(30, 45, 77, 0.12)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, 56, 60, 968, 196, 30);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(43, 43, 43, 0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (assets.logo) {
    const lh = 138;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 88, 89, lw, lh);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E2D4D';
  drawFittedSingleLine(
    ctx,
    input.eventTitle || 'POWERPLAY 3.0',
    356,
    134,
    630,
    38,
    '"Plus Jakarta Sans", "Inter", sans-serif',
    '800'
  );
  ctx.fillStyle = '#D12730';
  ctx.font = '700 20px monospace';
  ctx.fillText('EDISI BETAWI LENONG · PHOTOBOOTH', 358, 174);
  ctx.fillStyle = '#5C6573';
  ctx.font = '600 19px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText(input.dateStr || 'Official Moment Archive · CAM.', 358, 212);
  ctx.restore();

  // Left Column: 3 Soft-Shadow Modern Polaroid Cards
  const polaroids = [
    { media: frames[0] || stripImg, x: 64, y: 312, rot: -0.032, label: '01 · PEMANASAN' },
    { media: frames[1] || frames[0] || stripImg, x: 78, y: 760, rot: 0.028, label: '02 · GAYA TERBAIK' },
    { media: frames[2] || frames[0] || stripImg, x: 64, y: 1208, rot: -0.024, label: '03 · SERU BARENG' },
  ];
  polaroids.forEach((p) => {
    ctx.save();
    ctx.translate(p.x + 225, p.y + 205);
    ctx.rotate(p.rot);
    ctx.shadowColor = 'rgba(30, 45, 77, 0.18)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, -225, -205, 450, 410, 20);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(43, 43, 43, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawCover(ctx, p.media, -203, -183, 406, 310, { zoom: 1.03, radius: 10 });

    ctx.fillStyle = '#1E2D4D';
    ctx.font = '700 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, 0, 166);
    ctx.restore();
  });

  // Right Column: Full Photostrip with Soft Ambient Elevation
  ctx.save();
  const stripAspect = (stripImg.naturalWidth || 600) / (stripImg.naturalHeight || 1800);
  const sh = 1280;
  const sw = Math.min(435, sh * stripAspect);
  const finalH = sw / stripAspect;
  ctx.translate(788, 980);
  ctx.rotate(0.02);
  ctx.shadowColor = 'rgba(30, 45, 77, 0.28)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 18;
  ctx.drawImage(stripImg, -sw / 2, -finalH / 2, sw, finalH);
  ctx.restore();

  // Subtle Crimson Accent Tag
  ctx.save();
  ctx.translate(888, 326);
  ctx.rotate(0.09);
  ctx.shadowColor = 'rgba(209, 39, 48, 0.35)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#D12730';
  drawRoundedRectPath(ctx, -104, -30, 208, 60, 30);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JEPRET! ★', 0, 0);
  ctx.restore();

  // Calm Deep Indigo Footer Pill
  ctx.save();
  ctx.fillStyle = '#1E2D4D';
  drawRoundedRectPath(ctx, 56, 1738, 968, 114, 24);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 21px monospace';
  ctx.fillText('PASANG GAYA · BIKIN CERITA · POWERPLAY 3.0', 540, 1784);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '600 18px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText(`${input.customTag?.trim() || '@powerplay.fest'}  ·  #PowerPlay30  ·  CAM.`, 540, 1820);
  ctx.restore();
}

/**
 * TEMPLATE 5: EDITORIAL MAGAZINE ZINE COVER (Clean Crisp Typography)
 */
function renderEditorialZine(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || frames[0] || stripImg;
  const f2 = frames[2] || frames[0] || stripImg;
  const f3 = frames[3] || frames[1] || frames[0] || stripImg;

  // 1. Top Full-Bleed Hero Portrait
  drawCover(ctx, f0, 0, 0, 1080, 1210, { zoom: 1.04 });

  const topGrad = ctx.createLinearGradient(0, 0, 0, 420);
  topGrad.addColorStop(0, 'rgba(18, 28, 50, 0.84)');
  topGrad.addColorStop(0.65, 'rgba(18, 28, 50, 0.38)');
  topGrad.addColorStop(1, 'rgba(18, 28, 50, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, 1080, 420);

  // Editorial Masthead (clean typographic hierarchy, NO heavy outline)
  ctx.save();
  drawDrivePaletteBar(ctx, 0, 0, 1080, 12);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  drawRoundedRectPath(ctx, 52, 54, 976, 44, 22);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 18px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('EDISI KHUSUS // VOL. 03 · POWERPLAY ZINE', 76, 82);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText((input.dateStr || '2026 ISSUE').toUpperCase(), 1004, 82);

  // Crisp Bold White Magazine Title with Soft Depth Shadow
  ctx.shadowColor = 'rgba(10, 16, 32, 0.65)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 138px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText('POWERPLAY', 540, 232);
  ctx.restore();

  // 2. Refined Royal Indigo Lower Deck
  ctx.fillStyle = '#17223B';
  ctx.fillRect(0, 1185, 1080, 735);
  drawDrivePaletteBar(ctx, 0, 1179, 1080, 10);

  // 3 Clean White-Matted Contact Thumbs
  [f1, f2, f3].forEach((m, idx) => {
    const tx = 54 + idx * 332;
    const ty = 1112;
    const tw = 308;
    const th = 368;

    ctx.save();
    ctx.shadowColor = 'rgba(8, 12, 24, 0.52)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, tx - 10, ty - 10, tw + 20, th + 58, 14);
    ctx.fill();
    ctx.restore();

    drawCover(ctx, m, tx, ty, tw, th, { zoom: 1.03, radius: 6 });

    ctx.fillStyle = '#1E2D4D';
    ctx.font = '700 17px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`FIG. 0${idx + 1}`, tx + 6, ty + th + 32);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#425D9A';
    ctx.fillText('CAM. HD', tx + tw - 6, ty + th + 32);
  });

  // Bottom Editorial Credit & Vector Barcode
  ctx.save();
  if (assets.logo) {
    const lh = 132;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 54, 1598, lw, lh);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFD100';
  ctx.font = '800 44px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText('PASANG GAYA.', 312, 1650);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('BIKIN CERITA.', 312, 1702);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 18px monospace';
  drawFittedSingleLine(
    ctx,
    `${(input.eventTitle || 'POWERPLAY 3.0').toUpperCase()} · ${input.customTag?.trim() || 'CAM. STUDIO'}`,
    314,
    1748,
    495,
    18,
    'monospace',
    '600'
  );

  // Clean Archival Barcode Card
  ctx.fillStyle = '#FAF7F0';
  drawRoundedRectPath(ctx, 838, 1598, 188, 154, 16);
  ctx.fill();
  ctx.fillStyle = '#1E2D4D';
  for (let bx = 858; bx < 1008; bx += 7) {
    const bw = (bx * 13) % 5 === 0 ? 4 : 2;
    ctx.fillRect(bx, 1618, bw, 92);
  }
  ctx.font = '700 15px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PP-3.0-CAM', 932, 1732);
  ctx.restore();
}

/**
 * TEMPLATE 6: WIDESCREEN CINEMA 3-STACK (Refined Anamorphic Film Reel)
 */
function renderCinemaStack(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  ctx.fillStyle = '#0D121F';
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle 35mm Sprocket Perforations
  ctx.fillStyle = 'rgba(250, 247, 240, 0.11)';
  for (let y = 44; y < 1880; y += 56) {
    drawRoundedRectPath(ctx, 18, y, 24, 32, 5);
    ctx.fill();
    drawRoundedRectPath(ctx, 1038, y, 24, 32, 5);
    ctx.fill();
  }

  // Top Cinema HUD
  ctx.save();
  ctx.fillStyle = '#D12730';
  ctx.beginPath();
  ctx.arc(88, 112, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = '700 20px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('REC  00:03:24:18', 110, 119);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFD100';
  ctx.fillText('35MM ANAMORPHIC · POWERPLAY 3.0', 1000, 119);
  ctx.restore();

  const scenes = [
    { media: frames[0] || stripImg, caption: '“Satu jepretan, seribu cerita.”' },
    { media: frames[1] || frames[0] || stripImg, caption: '“Tawa paling ramai malam ini.”' },
    { media: frames[2] || frames[3] || frames[0] || stripImg, caption: '“Kenangan resmi di PowerPlay 3.0.”' },
  ];

  scenes.forEach((sc, idx) => {
    const fx = 76;
    const fy = 166 + idx * 492;
    const fw = 928;
    const fh = 452;

    drawCover(ctx, sc.media, fx, fy, fw, fh, { zoom: 1.03, radius: 8 });

    // Subtle Cinematic Bottom Gradient Scrim
    const subGrad = ctx.createLinearGradient(0, fy + fh - 140, 0, fy + fh);
    subGrad.addColorStop(0, 'rgba(0,0,0,0)');
    subGrad.addColorStop(1, 'rgba(8,12,24,0.82)');
    ctx.fillStyle = subGrad;
    ctx.fillRect(fx, fy + fh - 140, fw, 140);

    // Delicate Hairline Frame (no clunky 3px yellow border!)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, fx, fy, fw, fh, 8);
    ctx.stroke();

    // Clean Cinema Subtitle
    ctx.save();
    ctx.fillStyle = '#FFF9E5';
    ctx.font = 'italic 600 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = 10;
    ctx.fillText(sc.caption, 540, fy + fh - 34);
    ctx.restore();
  });

  // Cinema Credit Footer
  if (assets.logo) {
    const lh = 110;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 76, 1696, lw, lh);
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  drawFittedSingleLine(
    ctx,
    input.eventTitle || 'POWERPLAY 3.0 FESTIVAL',
    296,
    1744,
    700,
    30,
    '"Plus Jakarta Sans", "Inter", sans-serif',
    '800'
  );
  ctx.fillStyle = '#FFD100';
  ctx.font = '600 18px monospace';
  ctx.fillText(
    `CAM. STUDIO  ·  ${input.customTag?.trim() || input.dateStr || 'OFFICIAL SELECTION'}`,
    296,
    1784,
    700
  );
}

/**
 * TEMPLATE 7: STUDIO DESK FLAT-LAY (Warm Architectural Linen Desk)
 */
function renderStudioFlatlay(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  // Warm Editorial Linen Desk Background
  const desk = ctx.createLinearGradient(0, 0, 1080, 1920);
  desk.addColorStop(0, '#F3EDE1');
  desk.addColorStop(1, '#E6DEC9');
  ctx.fillStyle = desk;
  ctx.fillRect(0, 0, 1080, 1920);

  // Ultra-subtle architectural measurement grid
  ctx.strokeStyle = 'rgba(66, 93, 154, 0.08)';
  ctx.lineWidth = 1.2;
  for (let x = 60; x < 1080; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1920);
    ctx.stroke();
  }
  for (let y = 60; y < 1920; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1080, y);
    ctx.stroke();
  }

  drawDrivePaletteBar(ctx, 0, 0, 1080, 12);
  drawDrivePaletteBar(ctx, 0, 1908, 1080, 12);

  // Left Side: Full Photo Strip with Soft Ambient Shadow & Translucent Washi Tape
  ctx.save();
  const stripAspect = (stripImg.naturalWidth || 600) / (stripImg.naturalHeight || 1800);
  const sh = 1420;
  const sw = Math.min(460, sh * stripAspect);
  const finalH = sw / stripAspect;
  ctx.translate(300, 960);
  ctx.rotate(-0.048);

  ctx.shadowColor = 'rgba(30, 45, 77, 0.28)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = 14;
  ctx.shadowOffsetY = 22;
  ctx.drawImage(stripImg, -sw / 2, -finalH / 2, sw, finalH);

  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 209, 0, 0.55)';
  ctx.rotate(0.06);
  ctx.fillRect(-88, -finalH / 2 - 22, 176, 42);
  ctx.restore();

  // Right Side: 2 Clean Matted Prints with Washi Tape
  const rightCards = [
    { media: frames[0] || stripImg, x: 560, y: 205, rot: 0.036, tape: 'rgba(66, 93, 154, 0.45)' },
    { media: frames[2] || frames[1] || stripImg, x: 545, y: 745, rot: -0.028, tape: 'rgba(209, 39, 48, 0.42)' },
  ];
  rightCards.forEach((rc) => {
    ctx.save();
    ctx.translate(rc.x + 220, rc.y + 210);
    ctx.rotate(rc.rot);
    ctx.shadowColor = 'rgba(30, 45, 77, 0.22)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, -220, -210, 440, 420, 12);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    drawCover(ctx, rc.media, -198, -188, 396, 336, { zoom: 1.04, radius: 6 });

    ctx.fillStyle = rc.tape;
    ctx.fillRect(-72, -226, 144, 34);
    ctx.restore();
  });

  // Bottom-Right Studio Archive Pass Card
  ctx.save();
  ctx.translate(772, 1510);
  ctx.rotate(0.025);
  ctx.shadowColor = 'rgba(30, 45, 77, 0.20)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, -222, -205, 444, 410, 26);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(43, 43, 43, 0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (assets.logo) {
    const lh = 165;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, -lw / 2, -168, lw, lh);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1E2D4D';
  ctx.font = '800 32px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText('POWERPLAY 3.0', 0, 52);
  ctx.fillStyle = '#425D9A';
  ctx.font = '700 18px monospace';
  ctx.fillText('STUDIO ARCHIVE EDITION', 0, 90);
  ctx.fillStyle = '#5C6573';
  ctx.font = '600 17px "Plus Jakarta Sans", "Inter", sans-serif';
  ctx.fillText(input.customTag?.trim() || input.dateStr || 'CAM. PHOTOBOOTH', 0, 134);
  ctx.restore();

  if (assets.bunga) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(assets.bunga, 485, 1185, 118, 118);
    ctx.restore();
  }
}

/**
 * TEMPLATE 8: MINIMAL GALLERY (Clean Museum Poster Highlighting the Full Strip)
 */
function renderMinimalGallery(
  ctx: CanvasRenderingContext2D,
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 1080, 1920);

  // Elevated Pure-White Gallery Plinth Card
  ctx.save();
  ctx.shadowColor = 'rgba(30, 45, 77, 0.10)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, 72, 92, 936, 1736, 36);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(43, 43, 43, 0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clip palette bar cleanly at card top
  ctx.save();
  drawRoundedRectPath(ctx, 72, 92, 936, 1736, 36);
  ctx.clip();
  drawDrivePaletteBar(ctx, 72, 92, 936, 10);
  if (assets.bunga) {
    ctx.globalAlpha = 0.14;
    ctx.drawImage(assets.bunga, 855, 1665, 185, 185);
  }
  ctx.restore();

  // Top Logo Lockup
  if (assets.logo) {
    const lh = 132;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 540 - lw / 2, 146, lw, lh);
  }

  // Hero Photostrip Centered Cleanly on Soft Tinted Mat
  ctx.fillStyle = '#FAF7F0';
  drawRoundedRectPath(ctx, 136, 314, 808, 1296, 26);
  ctx.fill();

  const stripAspect = (stripImg.naturalWidth || 600) / (stripImg.naturalHeight || 1800);
  const maxH = 1210;
  const maxW = 720;
  let drawH = maxH;
  let drawW = drawH * stripAspect;
  if (drawW > maxW) {
    drawW = maxW;
    drawH = drawW / stripAspect;
  }

  ctx.save();
  ctx.shadowColor = 'rgba(30, 45, 77, 0.24)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 18;
  ctx.drawImage(stripImg, 540 - drawW / 2, 314 + (1296 - drawH) / 2, drawW, drawH);
  ctx.restore();

  // Clean Footer Caption
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1E2D4D';
  drawFittedSingleLine(
    ctx,
    input.eventTitle || 'PowerPlay 3.0 · Edisi Betawi',
    540,
    1688,
    820,
    30,
    '"Plus Jakarta Sans", "Inter", sans-serif',
    '800'
  );
  ctx.fillStyle = '#5C6573';
  ctx.font = '600 20px monospace';
  ctx.fillText(
    `${input.dateStr || 'POWERPLAY 3.0'}  ·  ${input.customTag?.trim() || 'CAM. PHOTOBOOTH'}`,
    540,
    1736,
    820
  );
  ctx.restore();
}

/**
 * TEMPLATE 9: NOW PLAYING MUSIC PLAYER STORY (1080×1920)
 */
function renderSpotifyStory(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;
  const f3 = frames[3] || f1;

  // Ambient Royal Indigo -> Purple Sky Gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, '#182442');
  bg.addColorStop(0.45, '#334C87');
  bg.addColorStop(1, '#5B2C6F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Soft Ambient Warm Halation
  const glow = ctx.createRadialGradient(540, 620, 40, 540, 620, 520);
  glow.addColorStop(0, 'rgba(255, 209, 0, 0.24)');
  glow.addColorStop(0.6, 'rgba(232, 91, 40, 0.08)');
  glow.addColorStop(1, 'rgba(24, 36, 66, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1200);

  // Top Header Label (below IG bar)
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '700 18px monospace';
  ctx.fillText('PLAYING FROM POWERPLAY 3.0', 540, 148);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Edisi Betawi · Live Session', 540, 184);

  // Big Square Album Cover Frame (y: 236..1076)
  ctx.save();
  ctx.shadowColor = 'rgba(8, 14, 28, 0.55)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 24;
  drawCover(ctx, f0, 120, 236, 840, 840, { zoom: 1.03, radius: 32 });
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.5;
  drawRoundedRectPath(ctx, 120, 236, 840, 840, 32);
  ctx.stroke();

  // 3 Mini Memory Thumbnails Strip below Cover
  [f1, f2, f3].forEach((m, i) => {
    const tx = 120 + i * 290;
    drawCover(ctx, m, tx, 1110, 260, 165, { zoom: 1.04, radius: 16 });
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, tx, 1110, 260, 165, 16);
    ctx.stroke();
  });

  // Song Title & Artist Row
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  drawFittedSingleLine(
    ctx,
    input.eventTitle || 'PowerPlay 3.0 — Edisi Betawi',
    120,
    1362,
    720,
    42,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '800'
  );
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 24px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(input.customTag?.trim() || '@powerplay.fest · CAM. Studio', 120, 1408, 720);

  // Favorite Crimson Heart Pill
  ctx.fillStyle = '#D12730';
  ctx.beginPath();
  ctx.arc(924, 1372, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 30px Arial, sans-serif';
  ctx.fillText('♥', 924, 1374);

  // Scrubber Progress Timeline
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  drawRoundedRectPath(ctx, 120, 1472, 840, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  drawRoundedRectPath(ctx, 120, 1472, 390, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(510, 1477, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 19px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('01:24', 120, 1516);
  ctx.textAlign = 'right';
  ctx.fillText('03:58', 960, 1516);

  // Playback Controls Row
  const cy = 1604;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(540, cy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1E2D4D';
  ctx.fillRect(524, cy - 19, 11, 38);
  ctx.fillRect(545, cy - 19, 11, 38);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  const tri = (x: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dir * 24, cy);
    ctx.lineTo(x - dir * 18, cy - 20);
    ctx.lineTo(x - dir * 18, cy + 20);
    ctx.closePath();
    ctx.fill();
  };
  tri(375, -1);
  tri(705, 1);

  if (assets.logo) {
    const lh = 94;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 540 - lw / 2, 1712, lw, lh);
  }
}

/**
 * TEMPLATE 10: VINTAGE FRONT-PAGE NEWSPAPER STORY (1080×1920)
 */
function renderNewspaperStory(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;

  ctx.fillStyle = '#F6F1E4';
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = 'rgba(27, 31, 39, 0.02)';
  for (let y = 0; y < 1920; y += 5) ctx.fillRect(0, y, 1080, 1.5);

  const ink = '#1B1F27';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  // Edition Top Rule (safe below IG top bar)
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 128);
  ctx.lineTo(1024, 128);
  ctx.stroke();
  ctx.font = '700 17px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('THE POWERPLAY EDITION', 60, 158);
  ctx.textAlign = 'right';
  ctx.fillText((input.dateStr || 'VOL. 03 · 2026').toUpperCase(), 1020, 158);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(56, 176);
  ctx.lineTo(1024, 176);
  ctx.stroke();

  // Classic Serif Masthead
  ctx.textAlign = 'center';
  drawFittedSingleLine(
    ctx,
    (input.eventTitle || 'POWERPLAY CHRONICLE').toUpperCase(),
    540,
    264,
    960,
    78,
    'Georgia, serif',
    '700'
  );
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 290);
  ctx.lineTo(1024, 290);
  ctx.moveTo(56, 297);
  ctx.lineTo(1024, 297);
  ctx.stroke();
  ctx.font = 'italic 700 22px Georgia, serif';
  ctx.fillStyle = '#4A5160';
  ctx.fillText('• PASANG GAYA, BIKIN CERITA — EDISI SPESIAL •', 540, 336);

  // Main Hero Photo (y: 368..1050)
  drawCover(ctx, f0, 60, 368, 960, 682, { zoom: 1.03 });
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(60, 368, 960, 682);

  // 2 Lower Framed Cutouts (y: 1082..1450)
  drawCover(ctx, f1, 60, 1082, 468, 368, { zoom: 1.04 });
  ctx.strokeRect(60, 1082, 468, 368);
  drawCover(ctx, f2, 552, 1082, 468, 368, { zoom: 1.04 });
  ctx.strokeRect(552, 1082, 468, 368);

  // Editorial Copy + Collector Plaque
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, 1480);
  ctx.lineTo(1020, 1480);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.font = '700 66px Georgia, serif';
  ctx.fillText('S', 60, 1558);
  ctx.font = '19px Georgia, serif';
  const col = [
    'etiap jepretan di PowerPlay 3.0',
    'adalah bukti serunya momen kita.',
    'Disimpan rapi di galeri digital CAM.',
    'dan siap dibagikan ke seluruh cerita.',
  ];
  col.forEach((ln, i) => ctx.fillText(ln, i < 2 ? 120 : 60, 1528 + i * 32, i < 2 ? 430 : 490));

  // Right Plaque
  ctx.fillStyle = '#1E2D4D';
  ctx.fillRect(584, 1506, 436, 136);
  ctx.strokeStyle = '#FFD100';
  ctx.lineWidth = 2;
  ctx.strokeRect(592, 1514, 420, 120);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FAF7F0';
  ctx.font = 'italic 700 22px Georgia, serif';
  ctx.fillText('Featured Memory', 802, 1560);
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 22px monospace';
  ctx.fillText(input.customTag?.trim() || '@POWERPLAY.FEST', 802, 1602, 390);

  if (assets.logo) {
    const lh = 94;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 60, 1684, lw, lh);
  }
  ctx.fillStyle = '#4A5160';
  ctx.textAlign = 'right';
  ctx.font = '700 18px monospace';
  ctx.fillText('CAM. × POWERPLAY 3.0 · STORY PRESS', 1020, 1742);
}

/**
 * TEMPLATE 11: BENTO SCRAPBOOK 5-PHOTO STORY (1080×1920, SEF-inspired)
 */
function renderBentoScrapbook(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;
  const f3 = frames[3] || f1;

  ctx.fillStyle = '#FAF4E6';
  ctx.fillRect(0, 0, 1080, 1920);

  // Soft Wavy Retro Background Bands
  ctx.save();
  ctx.fillStyle = '#EFE6D2';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 340);
    ctx.bezierCurveTo(320, i * 340 - 70, 760, i * 340 + 80, 1080, i * 340 - 15);
    ctx.lineTo(1080, i * 340 + 130);
    ctx.bezierCurveTo(760, i * 340 + 210, 320, i * 340 + 60, 0, i * 340 + 135);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawDrivePaletteBar(ctx, 0, 0, 1080, 14);
  drawDrivePaletteBar(ctx, 0, 1906, 1080, 14);

  // Top Header
  if (assets.logo) {
    const lh = 112;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 56, 86, lw, lh);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E2D4D';
  drawFittedSingleLine(
    ctx,
    (input.eventTitle || 'POWERPLAY 3.0').toUpperCase(),
    1024,
    138,
    640,
    40,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '900'
  );
  ctx.fillStyle = '#D12730';
  ctx.font = '700 18px monospace';
  ctx.fillText('BENTO SCRAPBOOK · BETAWI FEST', 1024, 174);

  const slot = (media: DrawableMedia, x: number, y: number, w: number, h: number, r: number, zoom = 1.03) => {
    ctx.save();
    ctx.shadowColor = 'rgba(30, 45, 77, 0.16)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, x - 8, y - 8, w + 16, h + 16, r + 6);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawCover(ctx, media, x, y, w, h, { zoom, radius: r });
    ctx.restore();
  };

  // 2 Top + 1 Giant Center + 2 Bottom Bento Grid
  slot(f1, 56, 232, 468, 356, 30);
  slot(f2, 556, 232, 468, 356, 30);
  slot(f0, 56, 620, 968, 676, 40, 1.04);
  slot(f3, 56, 1328, 468, 356, 30);
  slot(f1, 556, 1328, 468, 356, 30, 1.15);

  if (assets.bunga) {
    ctx.drawImage(assets.bunga, 480, 560, 120, 120);
    ctx.drawImage(assets.bunga, 920, 1610, 118, 118);
  }
  if (assets.confetti) {
    ctx.drawImage(assets.confetti, 36, 1615, 110, 110);
  }

  // Bottom Pill Footer
  ctx.fillStyle = '#1E2D4D';
  drawRoundedRectPath(ctx, 160, 1744, 760, 92, 46);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 22px monospace';
  ctx.fillText(
    `${input.customTag?.trim() || '@POWERPLAY.FEST'}  ·  ${(input.dateStr || 'POWERPLAY 3.0').toUpperCase()}`,
    540,
    1790,
    700
  );
}

/**
 * TEMPLATE 12: VIP CONCERT / THEATER TICKET STORY (1080×1920, CORNEA-inspired)
 */
function renderTicketPass(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: OfficialAssets,
  input: StoryRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;

  // Deep Cinema Velvet Backdrop
  ctx.fillStyle = '#160B12';
  ctx.fillRect(0, 0, 1080, 1920);

  // Main Crimson Ticket Body (x: 68..1012, y: 112..1808)
  ctx.save();
  const ticketGrad = ctx.createLinearGradient(0, 112, 0, 1808);
  ticketGrad.addColorStop(0, '#9B1C26');
  ticketGrad.addColorStop(0.55, '#82141E');
  ticketGrad.addColorStop(1, '#5D0E16');
  ctx.fillStyle = ticketGrad;
  drawRoundedRectPath(ctx, 68, 112, 944, 1696, 36);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 0, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Cream Ticket Stub Top Header
  ctx.fillStyle = '#FFF6E8';
  drawRoundedRectPath(ctx, 114, 162, 852, 186, 22);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#82141E';
  drawFittedSingleLine(
    ctx,
    (input.eventTitle || 'POWERPLAY 3.0 LIVE').toUpperCase(),
    540,
    236,
    800,
    46,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '900'
  );

  ctx.strokeStyle = 'rgba(130, 20, 30, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(148, 266);
  ctx.lineTo(932, 266);
  ctx.stroke();

  ctx.font = '700 20px monospace';
  ctx.fillStyle = '#1E2D4D';
  ctx.fillText(
    `${(input.dateStr || 'NOV 2026').toUpperCase()}   |   ROW 05   |   SEAT 26   |   VIP`,
    540,
    312,
    800
  );

  // 3 Stacked Cream-Matted Cinema Frames
  const drawFrame = (m: DrawableMedia, y: number, h: number) => {
    ctx.fillStyle = '#FFF6E8';
    drawRoundedRectPath(ctx, 114, y, 852, h, 20);
    ctx.fill();
    drawCover(ctx, m, 128, y + 14, 824, h - 28, { zoom: 1.03, radius: 12 });
  };
  drawFrame(f0, 384, 376);
  drawFrame(f1, 788, 356);
  drawFrame(f2, 1172, 356);

  // Perforated Tear Line + Side Circular Notches
  ctx.strokeStyle = 'rgba(255, 246, 232, 0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(106, 1564);
  ctx.lineTo(974, 1564);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#160B12';
  ctx.beginPath();
  ctx.arc(68, 1564, 34, 0, Math.PI * 2);
  ctx.arc(1012, 1564, 34, 0, Math.PI * 2);
  ctx.fill();

  // Bottom Stub Footer: Logo + Tag + Vector Barcode
  if (assets.logo) {
    const lh = 112;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 118, 1618, lw, lh);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFD100';
  ctx.font = '800 22px monospace';
  ctx.fillText('ADMIT ONE · OFFICIAL PASS', 344, 1656);
  ctx.fillStyle = '#FFF6E8';
  ctx.font = '700 24px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(input.customTag?.trim() || '@powerplay.fest', 344, 1698, 380);

  // Cream Barcode Box
  ctx.fillStyle = '#FFF6E8';
  drawRoundedRectPath(ctx, 764, 1608, 202, 136, 14);
  ctx.fill();
  ctx.fillStyle = '#160B12';
  for (let bx = 782; bx < 948; bx += 7) {
    const bw = (bx * 11) % 4 === 0 ? 4 : 2;
    ctx.fillRect(bx, 1624, bw, 78);
  }
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PP30-VIP-026', 865, 1726);
  ctx.restore();
}

/**
 * Master 1080×1920 IG Story Generator supporting 12 refined PowerPlay 3.0 templates.
 */
export async function generatePowerPlayStoryPoster(input: StoryRenderInput): Promise<string> {
  const stripImg = await loadImageSafe(input.stripUrl);
  if (!stripImg) return input.stripUrl;

  const rawUrls = (input.rawStills || []).filter(Boolean).slice(0, 6);
  const [loadedRaw, logo, bunga, confetti, frameBawah] = await Promise.all([
    Promise.all(rawUrls.map((u) => loadImageSafe(u))),
    loadImageSafe('/event/powerplay-logo.png'),
    loadImageSafe('/event/bunga.png'),
    loadImageSafe('/event/confetti-1.png'),
    loadImageSafe('/event/frame-bawah.png'),
  ]);

  const assets: OfficialAssets = { logo, bunga, confetti, frameBawah };
  const validRaw: DrawableMedia[] = loadedRaw.filter((img): img is HTMLImageElement => img !== null);
  const frames: DrawableMedia[] =
    validRaw.length >= 2 ? validRaw : [...validRaw, ...extractFramesFromStrip(stripImg)];

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return input.stripUrl;

  try {
    switch (input.templateId) {
      case 'torn-paper':
        renderTornPaperCollage(ctx, frames, stripImg, assets, input);
        break;
      case 'film-contact':
        renderFilmContactGrid(ctx, frames, stripImg, input);
        break;
      case 'powerplay-lenong':
        renderPowerPlayLenong(ctx, frames, stripImg, assets, input);
        break;
      case 'powerplay-carnival':
        renderPowerPlayCarnival(ctx, frames, stripImg, assets, input);
        break;
      case 'spotify-story':
        renderSpotifyStory(ctx, frames, stripImg, assets, input);
        break;
      case 'newspaper-story':
        renderNewspaperStory(ctx, frames, stripImg, assets, input);
        break;
      case 'bento-scrapbook':
        renderBentoScrapbook(ctx, frames, stripImg, assets, input);
        break;
      case 'ticket-pass':
        renderTicketPass(ctx, frames, stripImg, assets, input);
        break;
      case 'editorial-zine':
        renderEditorialZine(ctx, frames, stripImg, assets, input);
        break;
      case 'cinema-stack':
        renderCinemaStack(ctx, frames, stripImg, assets, input);
        break;
      case 'studio-flatlay':
        renderStudioFlatlay(ctx, frames, stripImg, assets, input);
        break;
      case 'minimal-gallery':
        renderMinimalGallery(ctx, stripImg, assets, input);
        break;
      default:
        renderTornPaperCollage(ctx, frames, stripImg, assets, input);
        break;
    }

    return canvas.toDataURL('image/jpeg', 0.95);
  } catch (err) {
    console.warn('Story template render fallback:', err);
    return input.stripUrl;
  }
}

export type PhotocardTemplateId =
  | 'vintage-newspaper'
  | 'breaking-news'
  | 'bento-collage'
  | 'music-photocard'
  | 'collectible-kpop'
  | 'twin-strip-4r';

export interface PhotocardTemplateMeta {
  id: PhotocardTemplateId;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  badgeId: string;
  badgeEn: string;
  swatches: [string, string, string];
}

const DRIVE_COLORS = ['#D12730', '#E85B28', '#FFD100', '#3EC600', '#425D9A', '#5B2C6F'];

export const PHOTOCARD_TEMPLATES: PhotocardTemplateMeta[] = [
  {
    id: 'vintage-newspaper',
    nameId: 'Koran Edisi Khusus',
    nameEn: 'Vintage Newspaper',
    descId: 'Halaman depan koran klasik dengan 1 foto utama + 3 strip mini.',
    descEn: 'Classic front-page newsprint with 1 hero + 3 mini frames.',
    badgeId: 'FAVORIT 4R',
    badgeEn: 'TOP 4R',
    swatches: ['#F6F1E4', '#1D222B', '#B89D6C'],
  },
  {
    id: 'bento-collage',
    nameId: 'Kolase Bento 5-Foto',
    nameEn: '5-Photo Bento Art',
    descId: 'Tata letak 5 foto organik asimetris bertabur ornamen Betawi.',
    descEn: 'Asymmetric 5-photo rounded bento layout with Betawi accents.',
    badgeId: 'KOLASE 5',
    badgeEn: 'BENTO 5',
    swatches: ['#FAF4E6', '#E85B28', '#425D9A'],
  },
  {
    id: 'breaking-news',
    nameId: 'Breaking News',
    nameEn: 'Breaking News Card',
    descId: 'Headline tebal 2 foto lebar dengan pita lencana eksklusif.',
    descEn: 'Bold headline 2-shot front page with bottom collector ribbon.',
    badgeId: 'HEADLINE',
    badgeEn: 'HEADLINE',
    swatches: ['#F4EFE3', '#1E2D4D', '#D12730'],
  },
  {
    id: 'music-photocard',
    nameId: 'Kartu Pemutar Musik',
    nameEn: 'Now Playing Card',
    descId: 'Photocard sampul album indigo-ungu dengan scrubber lagu.',
    descEn: 'Collectible album-art photocard with live scrubber bar.',
    badgeId: 'PLAYLIST',
    badgeEn: 'PLAYLIST',
    swatches: ['#1D2B4E', '#5B2C6F', '#FFD100'],
  },
  {
    id: 'collectible-kpop',
    nameId: 'Photocard Koleksi Holo',
    nameEn: 'Holo Collector Card',
    descId: 'Kartu koleksi bernomor seri dengan kilau pastel holografik.',
    descEn: 'Numbered holographic pastel collectible trading card.',
    badgeId: 'LIMITED',
    badgeEn: 'LIMITED',
    swatches: ['#EFE7FB', '#425D9A', '#FFD100'],
  },
  {
    id: 'twin-strip-4r',
    nameId: 'Lembar Cetak Twin-Strip',
    nameEn: '4R Twin-Strip Sheet',
    descId: 'Dua photostrip kembar siap potong dalam 1 lembar cetak 4R.',
    descEn: 'Two identical photo strips side-by-side on one 4R sheet.',
    badgeId: 'SIAP CETAK',
    badgeEn: 'PRINT 4R',
    swatches: ['#FAF7F0', '#FFD100', '#D12730'],
  },
];

export interface PhotocardRenderInput {
  templateId: PhotocardTemplateId;
  stripUrl: string;
  rawStills?: string[];
  eventTitle?: string;
  dateStr?: string;
  customHeadline?: string;
}

type DrawableMedia = HTMLImageElement | HTMLCanvasElement;

interface CardAssets {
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
      ctx.drawImage(stripImg, cropX, Math.round(startY + i * slotStep), cropW, cropH, 0, 0, c.width, c.height);
      frames.push(c);
    }
  }
  return frames;
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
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

function drawCover(
  ctx: CanvasRenderingContext2D,
  media: DrawableMedia,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { zoom?: number; radius?: number }
) {
  const iw = media instanceof HTMLCanvasElement ? media.width : media.naturalWidth || media.width;
  const ih = media instanceof HTMLCanvasElement ? media.height : media.naturalHeight || media.height;
  if (!iw || !ih) return;
  const zoom = opts?.zoom ?? 1;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  if (opts?.radius) drawRoundedRectPath(ctx, x, y, w, h, opts.radius);
  else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
  ctx.clip();
  ctx.drawImage(media, dx, dy, dw, dh);
  ctx.restore();
}

function drawFitted(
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
    size = Math.max(baseSize * 0.58, baseSize * (maxWidth / w));
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    w = ctx.measureText(text).width;
    if (w > maxWidth) {
      while (text.length > 4 && ctx.measureText(text + '…').width > maxWidth) text = text.slice(0, -1);
      text += '…';
    }
  }
  ctx.fillText(text, x, y, maxWidth);
}

/** 1. VINTAGE NEWSPAPER FRONT PAGE (4R 1200×1800) */
function renderVintageNewspaper(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;
  const f3 = frames[3] || f1;

  // Warm Newsprint Stock
  ctx.fillStyle = '#F6F1E4';
  ctx.fillRect(0, 0, 1200, 1800);

  // Subtle paper fiber horizontal grain
  ctx.fillStyle = 'rgba(30, 36, 48, 0.02)';
  for (let y = 0; y < 1800; y += 5) ctx.fillRect(0, y, 1200, 1.5);

  const ink = '#1B1F27';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  // Top Edition Bar
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 72);
  ctx.lineTo(1136, 72);
  ctx.stroke();

  ctx.font = '700 18px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('POWERPLAY 3.0 EDITION', 68, 102);
  ctx.textAlign = 'center';
  ctx.fillText('• EDISI BETAWI •', 600, 102);
  ctx.textAlign = 'right';
  ctx.fillText((input.dateStr || 'NOV 2026').toUpperCase(), 1132, 102);

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 120);
  ctx.lineTo(1136, 120);
  ctx.stroke();

  // Giant Classic Serif Masthead
  ctx.textAlign = 'center';
  const headline = (input.customHeadline?.trim() || input.eventTitle || 'POWERPLAY CHRONICLE').toUpperCase();
  drawFitted(ctx, headline, 600, 212, 1060, 82, 'Georgia, serif', '700');

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 240);
  ctx.lineTo(1136, 240);
  ctx.moveTo(64, 247);
  ctx.lineTo(1136, 247);
  ctx.stroke();

  ctx.font = 'italic 700 22px Georgia, serif';
  ctx.fillStyle = '#4A5160';
  ctx.fillText('• PASANG GAYA, BIKIN CERITA — KENANGAN ABADI BERSAMA •', 600, 286);

  // Large Hero Photo (y: 314..960)
  drawCover(ctx, f0, 68, 314, 1064, 650, { zoom: 1.03 });
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(68, 314, 1064, 650);

  // 3 Mini Photos Row (y: 988..1260)
  const miniW = 340;
  const miniGap = 22;
  [f1, f2, f3].forEach((m, idx) => {
    const mx = 68 + idx * (miniW + miniGap);
    drawCover(ctx, m, mx, 988, miniW, 272, { zoom: 1.04 });
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(mx, 988, miniW, 272);
  });

  // Rule under photos
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(68, 1288);
  ctx.lineTo(1132, 1288);
  ctx.stroke();

  // 3-Column Vintage Editorial Copy + Centered Commemorative Plaque
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.font = '700 68px Georgia, serif';
  ctx.fillText('M', 68, 1366);

  const leftLines = [
    'omen terbaik tidak pernah',
    'datang dua kali, namun setiap',
    'tawa di balik lensa PowerPlay',
    '3.0 akan selalu hidup dalam',
    'selembar kenangan hangat.',
    'Dari gaya kompak sampai pose',
    'paling spontan bersama teman.',
  ];
  ctx.font = '18px Georgia, serif';
  leftLines.forEach((ln, i) => {
    const lx = i < 2 ? 136 : 68;
    ctx.fillText(ln, lx, 1334 + i * 28, i < 2 ? 260 : 326);
  });

  // Center Plaque
  ctx.fillStyle = '#1E2D4D';
  ctx.fillRect(422, 1318, 356, 118);
  ctx.strokeStyle = '#FFD100';
  ctx.lineWidth = 2;
  ctx.strokeRect(430, 1326, 340, 102);
  ctx.fillStyle = '#FAF7F0';
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 22px Georgia, serif';
  ctx.fillText('Established to Celebrate', 600, 1368);
  ctx.fillStyle = '#FFD100';
  ctx.font = '700 24px monospace';
  ctx.fillText((input.dateStr || 'POWERPLAY 3.0').toUpperCase(), 600, 1406, 316);

  if (assets.logo) {
    const lh = 94;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 600 - lw / 2, 1456, lw, lh);
  }

  // Right Column Copy
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.font = '18px Georgia, serif';
  const rightLines = [
    'Arsip resmi ini dicetak khusus',
    'dari bilik foto PowerPlay 3.0',
    'berkolaborasi dengan CAM.',
    'Simpan sebagai kartu koleksi,',
    'pajang di meja kerja, atau',
    'bagikan ke lingkaran terdekat',
    'sebagai pengingat hari ini.',
  ];
  rightLines.forEach((ln, i) => ctx.fillText(ln, 806, 1334 + i * 28, 326));

  // Footer Edition Line
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 1712);
  ctx.lineTo(1136, 1712);
  ctx.stroke();
  ctx.font = '700 17px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('NO. 030 / ARCHIVAL PRINT 4R', 68, 1748);
  ctx.textAlign = 'right';
  ctx.fillText('CAM. × POWERPLAY 3.0', 1132, 1748);
}

/** 2. BREAKING NEWS 2-POSE HEADLINE (4R 1200×1800) */
function renderBreakingNews(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || frames[2] || f0;

  ctx.fillStyle = '#F5F0E3';
  ctx.fillRect(0, 0, 1200, 1800);

  const ink = '#141A29';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  // Double border frame
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, 1116, 1716);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(52, 52, 1096, 1696);

  // Top classic subtitle
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 28px Georgia, serif';
  ctx.fillStyle = '#D12730';
  ctx.fillText('Special PowerPlay 3.0 Edition', 600, 116);

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 136);
  ctx.lineTo(1124, 136);
  ctx.stroke();

  // Giant Ultra-Bold Headline
  ctx.fillStyle = ink;
  const mainHead = input.customHeadline?.trim() || 'Breaking News: Best Crew!';
  drawFitted(ctx, mainHead, 600, 232, 1040, 86, '"Plus Jakarta Sans", Arial, sans-serif', '900');

  ctx.fillStyle = '#4A5468';
  ctx.font = '700 20px monospace';
  ctx.fillText(
    `${(input.eventTitle || 'POWERPLAY 3.0').toUpperCase()}  ·  ${(input.dateStr || 'LIVE AT VENUE').toUpperCase()}`,
    600,
    278,
    1020
  );

  // 2 Giant Stacked Wide Group Photos
  drawCover(ctx, f0, 78, 314, 1044, 628, { zoom: 1.03 });
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(78, 314, 1044, 628);

  drawCover(ctx, f1, 78, 974, 1044, 628, { zoom: 1.03 });
  ctx.strokeRect(78, 974, 1044, 628);

  // Overlapping Solid Navy-Gold Bottom Ribbon Badge
  ctx.save();
  ctx.shadowColor = 'rgba(20, 26, 41, 0.32)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#1E2D4D';
  drawRoundedRectPath(ctx, 210, 1554, 780, 108, 16);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#FFD100';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 220, 1564, 760, 88, 10);
  ctx.stroke();

  ctx.fillStyle = '#FFD100';
  ctx.font = '900 38px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★  POWERPLAY 3.0  ★', 600, 1608);
  ctx.restore();

  if (assets.logo) {
    const lh = 76;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 92, 1666, lw, lh);
  }
  ctx.fillStyle = '#5C6573';
  ctx.font = '700 18px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('OFFICIAL CAM. COLLECTOR PRINT', 1108, 1712);
}

/** 3. ASYMMETRIC 5-PHOTO BENTO COLLAGE (4R 1200×1800, SEF-inspired) */
function renderBentoCollage(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;
  const f3 = frames[3] || f1;

  // Warm Retro Cream + Organic Wavy Sand Ribbons
  ctx.fillStyle = '#FAF4E6';
  ctx.fillRect(0, 0, 1200, 1800);

  ctx.save();
  ctx.fillStyle = '#EFE6D2';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 320);
    ctx.bezierCurveTo(360, i * 320 - 80, 820, i * 320 + 95, 1200, i * 320 - 20);
    ctx.lineTo(1200, i * 320 + 130);
    ctx.bezierCurveTo(820, i * 320 + 230, 360, i * 320 + 60, 0, i * 320 + 140);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Official Drive Palette Top Strip
  const segW = 1200 / DRIVE_COLORS.length;
  DRIVE_COLORS.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i * segW, 0, segW + 1, 14);
    ctx.fillRect(i * segW, 1786, segW + 1, 14);
  });

  // Top Header Row
  if (assets.logo) {
    const lh = 112;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 64, 42, lw, lh);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E2D4D';
  drawFitted(
    ctx,
    (input.customHeadline?.trim() || input.eventTitle || 'POWERPLAY 3.0').toUpperCase(),
    1136,
    98,
    740,
    46,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '900'
  );
  ctx.fillStyle = '#D12730';
  ctx.font = '700 20px monospace';
  ctx.fillText('EDISI BETAWI · BENTO COLLAGE', 1136, 134);

  const drawBentoSlot = (media: DrawableMedia, x: number, y: number, w: number, h: number, r: number, zoom = 1.03) => {
    ctx.save();
    ctx.shadowColor = 'rgba(30, 45, 77, 0.16)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, x - 8, y - 8, w + 16, h + 16, r + 6);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawCover(ctx, media, x, y, w, h, { zoom, radius: r });
    ctx.restore();
  };

  // Top 2 Small Rounded Bento Cards
  drawBentoSlot(f1, 68, 184, 514, 344, 34);
  drawBentoSlot(f2, 618, 184, 514, 344, 34);

  // Center Giant Hero Bento Card
  drawBentoSlot(f0, 68, 560, 1064, 668, 44, 1.04);

  // Bottom 2 Small Rounded Bento Cards
  drawBentoSlot(f3, 68, 1260, 514, 344, 34);
  drawBentoSlot(f1, 618, 1260, 514, 344, 34, 1.15);

  // Decorative Drive Bunga & Confetti Stickers breaking corners!
  if (assets.bunga) {
    ctx.drawImage(assets.bunga, 540, 496, 120, 120);
    ctx.drawImage(assets.bunga, 1030, 1525, 118, 118);
  }
  if (assets.confetti) {
    ctx.drawImage(assets.confetti, 42, 1545, 110, 110);
  }

  // Bottom Ribbon Tag
  ctx.fillStyle = '#1E2D4D';
  drawRoundedRectPath(ctx, 240, 1656, 720, 80, 40);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 24px monospace';
  ctx.fillText(`PASANG GAYA · ${(input.dateStr || 'POWERPLAY 3.0').toUpperCase()}`, 600, 1696, 660);
}

/** 4. MUSIC PLAYER PHOTOCARD (4R 1200×1800) */
function renderMusicPhotocard(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;
  const f3 = frames[3] || f1;

  // Deep Royal Indigo -> Purple Ambient Backdrop
  const bg = ctx.createLinearGradient(0, 0, 1200, 1800);
  bg.addColorStop(0, '#192647');
  bg.addColorStop(0.5, '#334C87');
  bg.addColorStop(1, '#5B2C6F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 1800);

  // Soft Ambient Glow behind Album Cover
  const glow = ctx.createRadialGradient(600, 620, 40, 600, 620, 560);
  glow.addColorStop(0, 'rgba(255, 209, 0, 0.25)');
  glow.addColorStop(0.6, 'rgba(232, 91, 40, 0.10)');
  glow.addColorStop(1, 'rgba(25, 38, 71, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 1240);

  // Top Header Row
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '700 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PLAYING FROM POWERPLAY 3.0 VAULT', 600, 96);

  // Big Rounded Square Album Cover Hero (y: 140..1040)
  ctx.save();
  ctx.shadowColor = 'rgba(10, 16, 32, 0.55)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 24;
  drawCover(ctx, f0, 150, 140, 900, 900, { zoom: 1.03, radius: 36 });
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 150, 140, 900, 900, 36);
  ctx.stroke();

  // 3 Mini Memory Thumbnails Strip below Cover
  [f1, f2, f3].forEach((m, i) => {
    const tx = 150 + i * 312;
    drawCover(ctx, m, tx, 1076, 276, 176, { zoom: 1.04, radius: 18 });
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, tx, 1076, 276, 176, 18);
    ctx.stroke();
  });

  // Track Info + Heart Icon
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  drawFitted(
    ctx,
    input.customHeadline?.trim() || input.eventTitle || 'PowerPlay 3.0 — Edisi Betawi',
    150,
    1336,
    780,
    46,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '800'
  );
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 26px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(input.dateStr || 'CAM. Photo Club · Official Session', 150, 1384, 780);

  // Crimson Heart Badge on Right
  ctx.fillStyle = '#D12730';
  ctx.beginPath();
  ctx.arc(1008, 1344, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 32px Arial, sans-serif';
  ctx.fillText('♥', 1008, 1346);

  // Scrubber Progress Bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  drawRoundedRectPath(ctx, 150, 1446, 900, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  drawRoundedRectPath(ctx, 150, 1446, 420, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(570, 1451, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = '600 20px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('01:24', 150, 1492);
  ctx.textAlign = 'right';
  ctx.fillText('03:58', 1050, 1492);

  // Playback Controls Row
  const cy = 1580;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(600, cy, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1E2D4D';
  ctx.fillRect(584, cy - 20, 11, 40);
  ctx.fillRect(605, cy - 20, 11, 40);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  const tri = (x: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dir * 24, cy);
    ctx.lineTo(x - dir * 18, cy - 22);
    ctx.lineTo(x - dir * 18, cy + 22);
    ctx.closePath();
    ctx.fill();
  };
  tri(430, -1);
  tri(770, 1);

  if (assets.logo) {
    const lh = 76;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 600 - lw / 2, 1680, lw, lh);
  }
}

/** 5. HOLOGRAPHIC COLLECTIBLE PHOTOCARD (4R 1200×1800) */
function renderCollectibleKpop(
  ctx: CanvasRenderingContext2D,
  frames: DrawableMedia[],
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  const f0 = frames[0] || stripImg;
  const f1 = frames[1] || f0;
  const f2 = frames[2] || f0;

  // Holographic Iridescent Pastel Foil Background
  const foil = ctx.createLinearGradient(0, 0, 1200, 1800);
  foil.addColorStop(0, '#F7EEFA');
  foil.addColorStop(0.28, '#E3F0FC');
  foil.addColorStop(0.55, '#FEF6DF');
  foil.addColorStop(0.82, '#E9F8EE');
  foil.addColorStop(1, '#F5E8FA');
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, 1200, 1800);

  // Diagonal Holographic Light Beams
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  for (let i = -300; i < 1600; i += 240) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 95, 0);
    ctx.lineTo(i - 420, 1800);
    ctx.lineTo(i - 515, 1800);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Outer Collector Card Frame
  ctx.save();
  ctx.shadowColor = 'rgba(66, 93, 154, 0.16)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, 56, 56, 1088, 1688, 52);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#425D9A';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 56, 56, 1088, 1688, 52);
  ctx.stroke();

  // Top Header Badges
  ctx.fillStyle = '#1E2D4D';
  drawRoundedRectPath(ctx, 100, 102, 260, 48, 24);
  ctx.fill();
  ctx.fillStyle = '#FFD100';
  ctx.font = '800 18px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIMITED · NO. 030', 230, 126);

  if (assets.logo) {
    const lh = 76;
    const lw = (assets.logo.naturalWidth / assets.logo.naturalHeight) * lh;
    ctx.drawImage(assets.logo, 1100 - lw, 88, lw, lh);
  }

  // Main Hero Portrait inside Rounded Frame
  drawCover(ctx, f0, 100, 184, 1000, 1110, { zoom: 1.04, radius: 36 });
  ctx.strokeStyle = 'rgba(66, 93, 154, 0.28)';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 100, 184, 1000, 1110, 36);
  ctx.stroke();

  // Two Overlapping Mini Polaroid Stamp Cutouts on Bottom-Right of Hero
  const miniStamps = [
    { media: f1, x: 740, y: 1090, rot: -0.06 },
    { media: f2, x: 930, y: 1120, rot: 0.05 },
  ];
  miniStamps.forEach((st) => {
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.rot);
    ctx.shadowColor = 'rgba(30, 45, 77, 0.25)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, -98, -110, 196, 220, 18);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawCover(ctx, st.media, -86, -98, 172, 172, { zoom: 1.04, radius: 10 });
    ctx.restore();
  });

  if (assets.bunga) {
    ctx.drawImage(assets.bunga, 82, 1175, 118, 118);
  }

  // Collector Card Footer Info & Signature Box
  ctx.textAlign = 'left';
  ctx.fillStyle = '#D12730';
  ctx.font = '800 20px monospace';
  ctx.fillText('OFFICIAL COLLECTOR PHOTOCARD', 104, 1368);

  ctx.fillStyle = '#1E2D4D';
  drawFitted(
    ctx,
    input.customHeadline?.trim() || input.eventTitle || 'PowerPlay 3.0 · Betawi Fest',
    104,
    1436,
    990,
    52,
    '"Plus Jakarta Sans", Arial, sans-serif',
    '900'
  );

  // Soft Cream Signature / Date Strip
  ctx.fillStyle = '#FAF7F0';
  drawRoundedRectPath(ctx, 100, 1484, 1000, 134, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(43, 43, 43, 0.09)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#5C6573';
  ctx.font = '700 18px monospace';
  ctx.fillText('SESSION ARCHIVE', 136, 1528);
  ctx.fillStyle = '#1E2D4D';
  ctx.font = 'italic 700 32px Georgia, serif';
  ctx.fillText(input.dateStr || 'Capture at Moment · PowerPlay 3.0', 136, 1578, 760);

  // 6-color collector dots
  DRIVE_COLORS.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(926 + i * 26, 1551, 8, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#425D9A';
  ctx.font = '700 18px monospace';
  ctx.fillText('POWERPLAY 3.0 × CAM. STUDIO  ·  EDITION 2026', 600, 1682);
}

/** 6. TWIN-STRIP 4R CUT-SHEET (1200×1800, OCCUFEST-inspired) */
function renderTwinStrip4R(
  ctx: CanvasRenderingContext2D,
  stripImg: HTMLImageElement,
  assets: CardAssets,
  input: PhotocardRenderInput
) {
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 1200, 1800);

  // Festive Pastel Star Dots along border
  DRIVE_COLORS.forEach((col, idx) => {
    ctx.fillStyle = col;
    for (let y = 80 + idx * 45; y < 1740; y += 270) {
      ctx.beginPath();
      ctx.arc(32, y, 6, 0, Math.PI * 2);
      ctx.arc(1168, y + 30, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Dashed center scissor cut line
  ctx.save();
  ctx.strokeStyle = 'rgba(66, 93, 154, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(600, 40);
  ctx.lineTo(600, 1760);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#425D9A';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✂', 600, 64);
  ctx.restore();

  // Draw two identical strips cleanly inside Left (0..600) and Right (600..1200) halves
  const aspect = (stripImg.naturalWidth || 600) / (stripImg.naturalHeight || 1800);
  const maxH = 1600;
  const maxW = 500;
  let dw = maxH * aspect;
  let dh = maxH;
  if (dw > maxW) {
    dw = maxW;
    dh = dw / aspect;
  }

  for (const cx of [300, 900]) {
    ctx.save();
    ctx.shadowColor = 'rgba(30, 45, 77, 0.18)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.drawImage(stripImg, cx - dw / 2, (1800 - dh) / 2 - 20, dw, dh);
    ctx.restore();

    if (assets.bunga) {
      ctx.drawImage(assets.bunga, cx + dw / 2 - 48, (1800 - dh) / 2 - 52, 74, 74);
    }

    ctx.fillStyle = '#5C6573';
    ctx.font = '700 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      (input.customHeadline?.trim() || 'POWERPLAY 3.0 · 2R TWIN PRINT').toUpperCase(),
      cx,
      1746,
      500
    );
  }
}

export async function generatePowerPlayPhotocard(input: PhotocardRenderInput): Promise<string> {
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

  const assets: CardAssets = { logo, bunga, confetti, frameBawah };
  const validRaw: DrawableMedia[] = loadedRaw.filter((img): img is HTMLImageElement => img !== null);
  const frames: DrawableMedia[] =
    validRaw.length >= 2 ? validRaw : [...validRaw, ...extractFramesFromStrip(stripImg)];

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1800;
  const ctx = canvas.getContext('2d');
  if (!ctx) return input.stripUrl;

  try {
    switch (input.templateId) {
      case 'vintage-newspaper':
        renderVintageNewspaper(ctx, frames, stripImg, assets, input);
        break;
      case 'breaking-news':
        renderBreakingNews(ctx, frames, stripImg, assets, input);
        break;
      case 'bento-collage':
        renderBentoCollage(ctx, frames, stripImg, assets, input);
        break;
      case 'music-photocard':
        renderMusicPhotocard(ctx, frames, stripImg, assets, input);
        break;
      case 'collectible-kpop':
        renderCollectibleKpop(ctx, frames, stripImg, assets, input);
        break;
      case 'twin-strip-4r':
        renderTwinStrip4R(ctx, stripImg, assets, input);
        break;
      default:
        renderVintageNewspaper(ctx, frames, stripImg, assets, input);
        break;
    }
    return canvas.toDataURL('image/jpeg', 0.95);
  } catch (err) {
    console.warn('Photocard render fallback:', err);
    return input.stripUrl;
  }
}

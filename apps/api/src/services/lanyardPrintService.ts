import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Response } from 'express';
import { POWERPLAY_WEB_ORIGIN, STORAGE_DIR } from '../config.js';
import { prisma } from '../prisma.js';

const require = createRequire(import.meta.url);
const archiverPkg: any = require('archiver');
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

export const LANYARD_PRINT_ROOT = path.join(STORAGE_DIR, 'lanyard-print');
export const LANYARD_CARD_ROOT = path.join(LANYARD_PRINT_ROOT, 'card');
export const LANYARD_ULTRAMAX_ROOT = path.join(STORAGE_DIR, 'lanyard-print-ultramax');
export const LANYARD_ULTRAMAX_CARD_ROOT = path.join(LANYARD_ULTRAMAX_ROOT, 'card');
export const LANYARD_ULTRAMAX_ZIP_PATH = path.join(STORAGE_DIR, 'lanyard-print-ultramax-all.zip');

const ASSETS_DIR = path.resolve(CURRENT_DIR, '../../assets/lanyard');
const RENDER_SCRIPT = path.resolve(CURRENT_DIR, '../../scripts/render_lanyard_card.py');
const HIGHLIGHTS_PATH = path.join(ASSETS_DIR, 'name_highlights.json');

let cachedHighlights: Record<string, string> | null = null;

export function getDefaultHighlightForNim(nim: string): string {
  if (!cachedHighlights) {
    try {
      cachedHighlights = JSON.parse(fs.readFileSync(HIGHLIGHTS_PATH, 'utf8')) as Record<string, string>;
    } catch {
      cachedHighlights = {};
    }
  }
  const norm = String(nim || '').replace(/\s+/g, '').trim();
  if (norm && cachedHighlights[norm]) return cachedHighlights[norm];
  const suffix = getNimSuffix(norm);
  for (const [k, v] of Object.entries(cachedHighlights)) {
    if (getNimSuffix(k) === suffix) return v;
  }
  return '';
}

const inFlight = new Map<number, Promise<GeneratedPrintCardResult>>();

export type GeneratedPrintCardResult = {
  ok: boolean;
  participantId: number;
  nimSuffix: string;
  folderName: string;
  lanyardPath: string;
  frontPath: string;
  backPath: string;
};

export function getNimSuffix(nim: string): string {
  const digits = String(nim || '').replace(/\D+/g, '');
  if (digits.length >= 3) return digits.slice(-3);
  if (digits.length > 0) return digits.padStart(3, '0');
  const cleaned = String(nim || '').replace(/[^a-zA-Z0-9]+/g, '').toUpperCase();
  return (cleaned.length >= 3 ? cleaned.slice(-3) : cleaned) || '000';
}

export function sanitizeFolderName(name: string): string {
  const cleaned = String(name || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
  return cleaned.slice(0, 90) || 'Peserta';
}

export function getParticipantPrintPaths(participant: { nim: string; name: string }) {
  const nimSuffix = getNimSuffix(participant.nim);
  const safeName = sanitizeFolderName(participant.name);
  const folderName = `${nimSuffix}_${safeName}`;
  const personDir = path.join(LANYARD_CARD_ROOT, folderName);
  return {
    nimSuffix,
    folderName,
    lanyardPath: path.join(LANYARD_PRINT_ROOT, 'lanyard.png'),
    personDir,
    frontFileName: `Depan_${nimSuffix}.png`,
    backFileName: `Belakang_${nimSuffix}.png`,
    frontPath: path.join(personDir, `Depan_${nimSuffix}.png`),
    backPath: path.join(personDir, `Belakang_${nimSuffix}.png`),
  };
}

function resolvePythonBin(): string {
  const candidates = [
    process.env.LANYARD_PYTHON_BIN,
    '/opt/powerplay/photobooth/apps/ai-worker/venv/bin/python',
    '/opt/powerplay/photobooth/apps/ai-worker/venv/bin/python3',
    process.platform === 'win32' ? 'python' : 'python3',
    'python',
  ].filter(Boolean) as string[];

  for (const bin of candidates) {
    if (bin.includes('/') || bin.includes('\\')) {
      if (fs.existsSync(bin)) return bin;
    } else {
      return bin;
    }
  }
  return 'python3';
}

function resolvePublicSiteBase(): string {
  const configured = (POWERPLAY_WEB_ORIGIN || '').replace(/\/+$/, '');
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(configured);
  if (configured && !isLocal) return configured;
  return 'https://powerplay.my.id';
}

function execRenderScript(args: string[]): Promise<string> {
  const pyBin = resolvePythonBin();
  return new Promise((resolve, reject) => {
    execFile(
      pyBin,
      [RENDER_SCRIPT, ...args],
      { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`Lanyard render failed (${pyBin}): ${stderr || err.message}`));
          return;
        }
        resolve(stdout.trim());
      },
    );
  });
}

export function ensureMasterLanyardStrap(): {
  lanyardPngPath: string;
  lanyardPdfPath: string;
  previewLanyardPath: string;
} {
  fs.mkdirSync(LANYARD_PRINT_ROOT, { recursive: true });
  fs.mkdirSync(LANYARD_CARD_ROOT, { recursive: true });

  const syncAsset = (fileName: string) => {
    const src = path.join(ASSETS_DIR, fileName);
    const dst = path.join(LANYARD_PRINT_ROOT, fileName);
    if (fs.existsSync(src)) {
      const srcStat = fs.statSync(src);
      const needCopy = !fs.existsSync(dst) || fs.statSync(dst).size !== srcStat.size;
      if (needCopy) {
        fs.copyFileSync(src, dst);
      }
    }
    return dst;
  };

  return {
    lanyardPngPath: syncAsset('lanyard.png'),
    lanyardPdfPath: syncAsset('lanyard.pdf'),
    previewLanyardPath: syncAsset('preview_lanyard.png'),
  };
}

async function runGenerateForParticipant(participantId: number): Promise<GeneratedPrintCardResult> {
  const row = await prisma.powerplayParticipant.findUnique({
    where: { id: participantId },
    select: {
      id: true,
      nim: true,
      alias: true,
      name: true,
      division: true,
      lanyardHighlight: true,
      photo: { select: { mimeType: true, content: true } },
    },
  });
  if (!row) {
    throw new Error(`Peserta #${participantId} tidak ditemukan.`);
  }

  ensureMasterLanyardStrap();

  const slug = (row.alias || row.nim).trim();
  const profileUrl = `${resolvePublicSiteBase()}/p/${encodeURIComponent(slug)}`;

  let tempPhotoPath = '';
  try {
    if (row.photo?.content && row.photo.content.length > 0) {
      const ext = row.photo.mimeType.includes('png')
        ? '.png'
        : row.photo.mimeType.includes('webp')
        ? '.webp'
        : '.jpg';
      tempPhotoPath = path.join(
        os.tmpdir(),
        `pp-card-${participantId}-${crypto.randomBytes(6).toString('hex')}${ext}`,
      );
      fs.writeFileSync(tempPhotoPath, Buffer.from(row.photo.content));
    }

    const effectiveHighlight = (row.lanyardHighlight || '').trim() || getDefaultHighlightForNim(row.nim);

    const rawOut = await execRenderScript([
      '--photo',
      tempPhotoPath,
      '--name',
      row.name,
      '--division',
      row.division,
      '--nim',
      row.nim,
      '--highlight',
      effectiveHighlight,
      '--profile-url',
      profileUrl,
      '--assets-dir',
      ASSETS_DIR,
      '--out-dir',
      LANYARD_PRINT_ROOT,
    ]);

    const parsed = JSON.parse(rawOut) as {
      ok: boolean;
      nimSuffix: string;
      folderName: string;
      lanyardPath: string;
      frontPath: string;
      backPath: string;
    };

    return {
      ok: Boolean(parsed.ok),
      participantId: row.id,
      nimSuffix: parsed.nimSuffix,
      folderName: parsed.folderName,
      lanyardPath: parsed.lanyardPath,
      frontPath: parsed.frontPath,
      backPath: parsed.backPath,
    };
  } finally {
    if (tempPhotoPath && fs.existsSync(tempPhotoPath)) {
      fs.unlink(tempPhotoPath, () => {});
    }
  }
}

export function generateLanyardPrintForParticipant(participantId: number): Promise<GeneratedPrintCardResult> {
  const existing = inFlight.get(participantId);
  if (existing) return existing;

  const job = runGenerateForParticipant(participantId).finally(() => {
    inFlight.delete(participantId);
  });
  inFlight.set(participantId, job);
  return job;
}

export function triggerLanyardPrintGenerationAsync(participantId: number, reason: string): void {
  void generateLanyardPrintForParticipant(participantId)
    .then((res) => {
      console.log(
        `[LanyardPrint] Auto-generated (${reason}) -> card/${res.folderName}/Depan_${res.nimSuffix}.png & Belakang_${res.nimSuffix}.png`,
      );
    })
    .catch((err) => {
      console.error(`[LanyardPrint] Auto-generate failed for #${participantId} (${reason}):`, err?.message || err);
    });
}

export async function getOrGenerateParticipantCardFile(
  participantId: number,
  side: 'front' | 'back',
  forceRegenerate = false,
  quality: 'standard' | 'ultramax' = 'standard',
): Promise<{ filePath: string; fileName: string }> {
  const row = await prisma.powerplayParticipant.findUnique({
    where: { id: participantId },
    select: { id: true, nim: true, name: true },
  });
  if (!row) {
    throw new Error('Peserta tidak ditemukan.');
  }
  const paths = getParticipantPrintPaths(row);
  const fileName = side === 'front' ? paths.frontFileName : paths.backFileName;

  if (quality === 'ultramax') {
    const ultraPath = path.join(LANYARD_ULTRAMAX_CARD_ROOT, paths.folderName, fileName);
    if (fs.existsSync(ultraPath)) {
      return {
        filePath: ultraPath,
        fileName: fileName.replace(/\.png$/i, '_UltraMax.png'),
      };
    }
  }

  const targetPath = side === 'front' ? paths.frontPath : paths.backPath;

  if (forceRegenerate || !fs.existsSync(targetPath)) {
    const res = await generateLanyardPrintForParticipant(participantId);
    return {
      filePath: side === 'front' ? res.frontPath : res.backPath,
      fileName,
    };
  }
  return { filePath: targetPath, fileName };
}

export function listGeneratedPrintSummary() {
  ensureMasterLanyardStrap();
  const lanyardPath = path.join(LANYARD_PRINT_ROOT, 'lanyard.png');
  const hasLanyard = fs.existsSync(lanyardPath);
  const cards: Array<{
    folderName: string;
    nimSuffix: string;
    hasFront: boolean;
    hasBack: boolean;
    updatedAt: string | null;
  }> = [];

  if (fs.existsSync(LANYARD_CARD_ROOT)) {
    const dirs = fs
      .readdirSync(LANYARD_CARD_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, 'id'));

    for (const folderName of dirs) {
      const nimSuffix = folderName.split('_')[0] || '';
      const dirPath = path.join(LANYARD_CARD_ROOT, folderName);
      const frontPath = path.join(dirPath, `Depan_${nimSuffix}.png`);
      const backPath = path.join(dirPath, `Belakang_${nimSuffix}.png`);
      const hasFront = fs.existsSync(frontPath);
      const hasBack = fs.existsSync(backPath);
      let updatedAt: string | null = null;
      if (hasFront) {
        updatedAt = fs.statSync(frontPath).mtime.toISOString();
      } else if (hasBack) {
        updatedAt = fs.statSync(backPath).mtime.toISOString();
      }
      cards.push({ folderName, nimSuffix, hasFront, hasBack, updatedAt });
    }
  }

  return {
    rootDir: LANYARD_PRINT_ROOT,
    hasLanyard,
    totalCards: cards.filter((c) => c.hasFront && c.hasBack).length,
    cards,
  };
}

export async function generateBatchLanyardPrintCards(participantIds: number[]): Promise<{
  total: number;
  generated: number;
  failed: Array<{ id: number; error: string }>;
}> {
  ensureMasterLanyardStrap();
  let generated = 0;
  const failed: Array<{ id: number; error: string }> = [];

  // Controlled concurrency of 2 to keep VPS RAM & CPU smooth
  const CONCURRENCY = 2;
  for (let i = 0; i < participantIds.length; i += CONCURRENCY) {
    const chunk = participantIds.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (id) => {
        try {
          await generateLanyardPrintForParticipant(id);
          generated++;
        } catch (err: any) {
          failed.push({ id, error: err?.message || 'Render error' });
        }
      }),
    );
  }

  return { total: participantIds.length, generated, failed };
}

export async function streamLanyardPrintZip(
  res: Response,
  participants: Array<{ id: number; nim: string; name: string }>,
  zipFileName: string,
  options?: { quality?: 'standard' | 'ultramax'; isAllUnfiltered?: boolean },
): Promise<void> {
  const quality = options?.quality === 'ultramax' ? 'ultramax' : 'standard';

  // Fast path: serve pre-built 4.6 GB Ultra-Max ZIP directly with HTTP Range & Content-Length support!
  if (quality === 'ultramax' && options?.isAllUnfiltered && fs.existsSync(LANYARD_ULTRAMAX_ZIP_PATH)) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    await new Promise<void>((resolve, reject) => {
      res.sendFile(LANYARD_ULTRAMAX_ZIP_PATH, (err) => {
        if (err && (err as any).code !== 'ECONNABORTED') reject(err);
        else resolve();
      });
    });
    return;
  }

  const useUltraDir = quality === 'ultramax' && fs.existsSync(LANYARD_ULTRAMAX_CARD_ROOT);
  const masterFiles = ensureMasterLanyardStrap();

  // Ensure every requested participant has fresh Depan & Belakang files on disk (for standard path)
  if (!useUltraDir) {
    const missingIds: number[] = [];
    for (const p of participants) {
      const paths = getParticipantPrintPaths(p);
      if (!fs.existsSync(paths.frontPath) || !fs.existsSync(paths.backPath)) {
        missingIds.push(p.id);
      }
    }
    if (missingIds.length > 0) {
      await generateBatchLanyardPrintCards(missingIds);
    }
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
  res.setHeader('Cache-Control', 'no-store');

  const createZip = (opts: any) => {
    if (typeof archiverPkg === 'function') return archiverPkg('zip', opts);
    if (archiverPkg?.ZipArchive) return new archiverPkg.ZipArchive(opts);
    if (archiverPkg?.Archiver) return new archiverPkg.Archiver(opts);
    if (typeof archiverPkg?.default === 'function') return archiverPkg.default('zip', opts);
    throw new Error('Could not instantiate archiver.');
  };
  // PNG files are already lossless-compressed -> store: true streams at wire speed with near-zero CPU!
  const archive = createZip({ store: true });
  archive.on('error', (err: Error) => {
    console.error('[LanyardPrint ZIP] Archiver error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membuat file ZIP kartu cetak lanyard.' });
    } else {
      res.end();
    }
  });
  archive.pipe(res);

  const rootDir = useUltraDir ? LANYARD_ULTRAMAX_ROOT : LANYARD_PRINT_ROOT;
  for (const rootName of ['lanyard.png', 'lanyard.pdf', 'preview_lanyard.png']) {
    const p = path.join(rootDir, rootName);
    if (fs.existsSync(p)) {
      archive.file(p, { name: rootName });
    } else {
      const fallback =
        rootName === 'lanyard.png'
          ? masterFiles.lanyardPngPath
          : rootName === 'lanyard.pdf'
          ? masterFiles.lanyardPdfPath
          : masterFiles.previewLanyardPath;
      if (fs.existsSync(fallback)) archive.file(fallback, { name: rootName });
    }
  }

  // Exact requested structure: card/<NIM3>_<Nama Lengkap>/Depan_<NIM3>.png & Belakang_<NIM3>.png
  for (const p of participants) {
    const paths = getParticipantPrintPaths(p);
    const frontPath = useUltraDir
      ? path.join(LANYARD_ULTRAMAX_CARD_ROOT, paths.folderName, paths.frontFileName)
      : paths.frontPath;
    const backPath = useUltraDir
      ? path.join(LANYARD_ULTRAMAX_CARD_ROOT, paths.folderName, paths.backFileName)
      : paths.backPath;
    const finalFront = fs.existsSync(frontPath) ? frontPath : paths.frontPath;
    const finalBack = fs.existsSync(backPath) ? backPath : paths.backPath;
    if (fs.existsSync(finalFront)) {
      archive.file(finalFront, { name: `card/${paths.folderName}/${paths.frontFileName}` });
    }
    if (fs.existsSync(finalBack)) {
      archive.file(finalBack, { name: `card/${paths.folderName}/${paths.backFileName}` });
    }
  }

  await archive.finalize();
}

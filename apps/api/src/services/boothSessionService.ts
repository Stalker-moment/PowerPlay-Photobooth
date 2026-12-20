import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { Response } from 'express';
import { createRequire } from 'module';
const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const archiverPkg: any = require('archiver');
import { EVENTS_STORAGE_DIR, CLIENT_VAULT_URL } from '../config.js';
import { prisma } from '../prisma.js';

const inFlightTranscodes = new Map<string, Promise<boolean>>();

/**
 * Transcodes any browser MediaRecorder video (WebM VP8/VP9 or fragmented MP4)
 * into a 100% iOS Safari / iPhone / Android / Instagram-compatible H.264 MP4
 * (Baseline 3.1, yuv420p, even dimensions, +faststart moov atom at front).
 */
export async function transcodeToIosMp4(inputPath: string, outputMp4Path: string): Promise<boolean> {
  if (!fs.existsSync(inputPath)) return false;
  if (fs.existsSync(outputMp4Path) && fs.statSync(outputMp4Path).size > 1000) return true;

  const existing = inFlightTranscodes.get(outputMp4Path);
  if (existing) return existing;

  const task = (async () => {
    const tmpPath = `${outputMp4Path}.${Date.now()}.tmp.mp4`;
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-nostdin',
          '-y',
          '-i',
          inputPath,
          '-an',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'baseline',
          '-level',
          '3.1',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-r',
          '30',
          '-movflags',
          '+faststart',
          tmpPath,
        ],
        { timeout: 45_000, maxBuffer: 10 * 1024 * 1024 }
      );
      if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 1000) {
        fs.renameSync(tmpPath, outputMp4Path);
        return true;
      }
      return false;
    } catch (err: any) {
      console.warn('[booth] ffmpeg iOS MP4 transcode failed:', err?.message || err);
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      return false;
    } finally {
      inFlightTranscodes.delete(outputMp4Path);
    }
  })();

  inFlightTranscodes.set(outputMp4Path, task);
  return task;
}

/**
 * Generates a snappy forward + reverse ping-pong Boomerang MP4 (iOS H.264 +faststart).
 */
export async function generateBoomerangMp4(inputPath: string, outputBoomerangPath: string): Promise<boolean> {
  if (!fs.existsSync(inputPath)) return false;
  if (fs.existsSync(outputBoomerangPath) && fs.statSync(outputBoomerangPath).size > 1000) return true;

  const existing = inFlightTranscodes.get(outputBoomerangPath);
  if (existing) return existing;

  const task = (async () => {
    const tmpPath = `${outputBoomerangPath}.${Date.now()}.tmp.mp4`;
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-nostdin',
          '-y',
          '-i',
          inputPath,
          '-an',
          '-filter_complex',
          '[0:v]fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2,split[f][r];[r]reverse[rv];[f][rv]concat=n=2:v=1:a=0,setpts=0.72*PTS[v]',
          '-map',
          '[v]',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'baseline',
          '-level',
          '3.1',
          '-movflags',
          '+faststart',
          tmpPath,
        ],
        { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 }
      );
      if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 1000) {
        fs.renameSync(tmpPath, outputBoomerangPath);
        return true;
      }
      return false;
    } catch (err: any) {
      console.warn('[booth] ffmpeg Boomerang transcode failed:', err?.message || err);
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      return false;
    } finally {
      inFlightTranscodes.delete(outputBoomerangPath);
    }
  })();

  inFlightTranscodes.set(outputBoomerangPath, task);
  return task;
}

function buildClaimUrl(rawToken: string): string {
  const cPath = `/c/${rawToken}`;
  return CLIENT_VAULT_URL ? `${CLIENT_VAULT_URL}${cPath}` : cPath;
}

export interface RawTakeInput {
  index: number;
  stillBase64?: string; // base64 or data URL (original)
  stillFilteredBase64?: string; // base64 or data URL (filtered)
  videoBase64?: string; // base64 or data URL (original)
  videoFilteredBase64?: string; // base64 or data URL (filtered)
}

export interface FinalizeSessionInput {
  eventId?: string;
  eventSlug?: string;
  sessionId: string;
  mode?: 'MODEL_1' | 'MODEL_2';
  layout?: string;
  style?: string;
  filterType?: string;
  finalStripBase64: string; // base64 or data URL (filtered)
  originalStripBase64?: string; // base64 or data URL (original)
  finalGifBase64?: string;
  originalGifBase64?: string;
  finalWebmBase64?: string;
  originalWebmBase64?: string;
  rawTakes?: RawTakeInput[];
}

export interface LeadSubmission {
  name: string;
  phone: string;
  email: string;
  gender: string;
}

export interface SessionPaths {
  sessionDir: string;
  rawDir: string;
  finalDir: string;
}

/**
 * Returns safe filesystem paths for a session under storage/events/[slug]/sessions/[sessionId]/
 */
export function getSessionStoragePaths(eventSlug: string, sessionId: string): SessionPaths {
  // Sanitize eventSlug and sessionId to prevent directory traversal
  const safeSlug = path.basename(eventSlug).replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSessionId = path.basename(sessionId).replace(/[^a-zA-Z0-9_-]/g, '');

  const sessionDir = path.join(EVENTS_STORAGE_DIR, safeSlug, 'sessions', safeSessionId);
  const rawDir = path.join(sessionDir, 'raw');
  const finalDir = path.join(sessionDir, 'final');

  return { sessionDir, rawDir, finalDir };
}

/**
 * Initializes session directories on disk
 */
export function initSessionDirectories(eventSlug: string, sessionId: string): SessionPaths {
  const paths = getSessionStoragePaths(eventSlug, sessionId);
  if (!fs.existsSync(paths.rawDir)) {
    fs.mkdirSync(paths.rawDir, { recursive: true });
  }
  if (!fs.existsSync(paths.finalDir)) {
    fs.mkdirSync(paths.finalDir, { recursive: true });
  }
  return paths;
}

/**
 * Decodes a data URL or raw base64 string into a Buffer
 */
export function decodeBase64Buffer(input: string): { buffer: Buffer; mimeType: string } {
  let base64Data = input;
  let mimeType = 'application/octet-stream';

  const commaIdx = input.indexOf(',');
  if (commaIdx !== -1 && input.slice(0, commaIdx).includes('base64')) {
    const header = input.slice(0, commaIdx);
    const mimeMatch = header.match(/^data:([^;]+)/);
    if (mimeMatch) mimeType = mimeMatch[1];
    base64Data = input.slice(commaIdx + 1);
  } else {
    const matches = input.match(/^data:([^;]+);base64,(.+)$/s);
    if (matches) {
      mimeType = matches[1];
      base64Data = matches[2];
    }
  }

  const buffer = Buffer.from(base64Data, 'base64');
  return { buffer, mimeType };
}

/**
 * Saves all session assets (raw takes, final strip, live composite GIF/WebM) to disk
 */
export async function saveSessionFilesToDisk(input: FinalizeSessionInput, paths: SessionPaths) {
  const savedFiles: {
    finalStrip: string;
    originalStrip?: string;
    finalGif?: string;
    originalGif?: string;
    finalWebm?: string;
    originalWebm?: string;
    rawStills: string[];
    rawStillsFiltered: string[];
    rawVideos: string[];
    rawVideosFiltered: string[];
  } = {
    finalStrip: 'strip.png',
    rawStills: [],
    rawStillsFiltered: [],
    rawVideos: [],
    rawVideosFiltered: [],
  };

  // 1. Save Final Still Strip (Filtered PNG)
  const stripDecoded = decodeBase64Buffer(input.finalStripBase64);
  const stripPath = path.join(paths.finalDir, 'strip.png');
  fs.writeFileSync(stripPath, stripDecoded.buffer);

  // 1b. Save Original Still Strip (if provided)
  if (input.originalStripBase64) {
    try {
      const origDecoded = decodeBase64Buffer(input.originalStripBase64);
      const origPath = path.join(paths.finalDir, 'strip_original.png');
      fs.writeFileSync(origPath, origDecoded.buffer);
      savedFiles.originalStrip = 'strip_original.png';
    } catch (err) {
      console.warn('Could not save strip_original.png:', err);
    }
  }

  // 2. Save Final Animated GIF (Filtered)
  if (input.finalGifBase64) {
    try {
      const gifDecoded = decodeBase64Buffer(input.finalGifBase64);
      if (gifDecoded.buffer.length > 0) {
        const gifPath = path.join(paths.finalDir, 'strip.gif');
        fs.writeFileSync(gifPath, gifDecoded.buffer);
        savedFiles.finalGif = 'strip.gif';
      }
    } catch (err) {
      console.warn('Could not save strip.gif:', err);
    }
  }

  // 2b. Save Original Animated GIF (if provided)
  if (input.originalGifBase64) {
    try {
      const gifOrigDecoded = decodeBase64Buffer(input.originalGifBase64);
      if (gifOrigDecoded.buffer.length > 0) {
        const gifOrigPath = path.join(paths.finalDir, 'strip_original.gif');
        fs.writeFileSync(gifOrigPath, gifOrigDecoded.buffer);
        savedFiles.originalGif = 'strip_original.gif';
      }
    } catch (err) {
      console.warn('Could not save strip_original.gif:', err);
    }
  }

  // 3. Save Final Animated Video (Transcode to universal iOS H.264 MP4 + Boomerang MP4)
  if (input.finalWebmBase64) {
    try {
      const webmDecoded = decodeBase64Buffer(input.finalWebmBase64);
      if (webmDecoded.buffer.length > 0) {
        const ext = webmDecoded.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const rawFilename = `strip_src.${ext}`;
        const rawPath = path.join(paths.finalDir, rawFilename);
        fs.writeFileSync(rawPath, webmDecoded.buffer);

        const iosMp4Path = path.join(paths.finalDir, 'strip_ios.mp4');
        const boomerangMp4Path = path.join(paths.finalDir, 'strip_boomerang.mp4');
        const okIos = await transcodeToIosMp4(rawPath, iosMp4Path);
        if (okIos) {
          savedFiles.finalWebm = 'strip_ios.mp4';
          // Also pre-generate Boomerang MP4 in background so Claim opens instantly
          void generateBoomerangMp4(iosMp4Path, boomerangMp4Path).catch(() => {});
          try { fs.unlinkSync(rawPath); } catch {}
        } else {
          const fallbackName = `strip.${ext}`;
          fs.renameSync(rawPath, path.join(paths.finalDir, fallbackName));
          savedFiles.finalWebm = fallbackName;
        }
      }
    } catch (err) {
      console.warn('Could not save strip video:', err);
    }
  }

  // 3b. Save Original Animated Video (Transcode to universal iOS H.264 MP4 + Boomerang MP4)
  if (input.originalWebmBase64) {
    try {
      const origWebmDecoded = decodeBase64Buffer(input.originalWebmBase64);
      if (origWebmDecoded.buffer.length > 0) {
        const ext = origWebmDecoded.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const rawFilename = `strip_original_src.${ext}`;
        const rawPath = path.join(paths.finalDir, rawFilename);
        fs.writeFileSync(rawPath, origWebmDecoded.buffer);

        const iosMp4Path = path.join(paths.finalDir, 'strip_original_ios.mp4');
        const boomerangMp4Path = path.join(paths.finalDir, 'strip_original_boomerang.mp4');
        const okIos = await transcodeToIosMp4(rawPath, iosMp4Path);
        if (okIos) {
          savedFiles.originalWebm = 'strip_original_ios.mp4';
          void generateBoomerangMp4(iosMp4Path, boomerangMp4Path).catch(() => {});
          try { fs.unlinkSync(rawPath); } catch {}
        } else {
          const fallbackName = `strip_original.${ext}`;
          fs.renameSync(rawPath, path.join(paths.finalDir, fallbackName));
          savedFiles.originalWebm = fallbackName;
        }
      }
    } catch (err) {
      console.warn('Could not save strip_original video:', err);
    }
  }

  // 4. Save Raw Takes (Original and Filtered)
  if (Array.isArray(input.rawTakes)) {
    for (const take of input.rawTakes) {
      const numStr = String(take.index + 1).padStart(2, '0');

      // Original Still
      if (take.stillBase64) {
        try {
          const decoded = decodeBase64Buffer(take.stillBase64);
          const ext = decoded.mimeType.includes('png') ? 'png' : 'jpg';
          const filename = `take_${numStr}.${ext}`;
          const filePath = path.join(paths.rawDir, filename);
          fs.writeFileSync(filePath, decoded.buffer);
          savedFiles.rawStills.push(filename);
        } catch (err) {
          console.warn(`Could not save raw still take ${take.index}:`, err);
        }
      }

      // Filtered Still
      if (take.stillFilteredBase64) {
        try {
          const decoded = decodeBase64Buffer(take.stillFilteredBase64);
          const ext = decoded.mimeType.includes('png') ? 'png' : 'jpg';
          const filename = `take_${numStr}_filtered.${ext}`;
          const filePath = path.join(paths.rawDir, filename);
          fs.writeFileSync(filePath, decoded.buffer);
          savedFiles.rawStillsFiltered.push(filename);
        } catch (err) {
          console.warn(`Could not save filtered still take ${take.index}:`, err);
        }
      }

      // Original Video (transcode to iOS-compatible H.264 MP4)
      if (take.videoBase64) {
        try {
          const decoded = decodeBase64Buffer(take.videoBase64);
          if (decoded.buffer.length > 500) {
            const ext = decoded.mimeType.includes('mp4') ? 'mp4' : 'webm';
            const rawSrc = path.join(paths.rawDir, `take_${numStr}_src.${ext}`);
            fs.writeFileSync(rawSrc, decoded.buffer);
            const iosFilename = `take_${numStr}_ios.mp4`;
            const iosPath = path.join(paths.rawDir, iosFilename);
            const ok = await transcodeToIosMp4(rawSrc, iosPath);
            if (ok) {
              try { fs.unlinkSync(rawSrc); } catch {}
              savedFiles.rawVideos.push(iosFilename);
            } else {
              const fallbackName = `take_${numStr}.${ext}`;
              fs.renameSync(rawSrc, path.join(paths.rawDir, fallbackName));
              savedFiles.rawVideos.push(fallbackName);
            }
          }
        } catch (err) {
          console.warn(`Could not save raw video take ${take.index}:`, err);
        }
      }

      // Filtered Video (transcode to iOS-compatible H.264 MP4)
      if (take.videoFilteredBase64) {
        try {
          const decoded = decodeBase64Buffer(take.videoFilteredBase64);
          if (decoded.buffer.length > 500) {
            const ext = decoded.mimeType.includes('mp4') ? 'mp4' : 'webm';
            const rawSrc = path.join(paths.rawDir, `take_${numStr}_filtered_src.${ext}`);
            fs.writeFileSync(rawSrc, decoded.buffer);
            const iosFilename = `take_${numStr}_filtered_ios.mp4`;
            const iosPath = path.join(paths.rawDir, iosFilename);
            const ok = await transcodeToIosMp4(rawSrc, iosPath);
            if (ok) {
              try { fs.unlinkSync(rawSrc); } catch {}
              savedFiles.rawVideosFiltered.push(iosFilename);
            } else {
              const fallbackName = `take_${numStr}_filtered.${ext}`;
              fs.renameSync(rawSrc, path.join(paths.rawDir, fallbackName));
              savedFiles.rawVideosFiltered.push(fallbackName);
            }
          }
        } catch (err) {
          console.warn(`Could not save filtered video take ${take.index}:`, err);
        }
      }
    }
  }

  // 5. Write Session Metadata Manifest
  const manifest = {
    sessionId: input.sessionId,
    eventSlug: input.eventSlug,
    mode: input.mode || 'MODEL_1',
    layout: input.layout || '4-cut',
    style: input.style || 'signature',
    createdAt: new Date().toISOString(),
    files: savedFiles,
  };

  fs.writeFileSync(path.join(paths.finalDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  return savedFiles;
}

/**
 * Creates a cryptographically secure claim token and stores it in the database
 */
export async function createBoothSessionClaimRecord(params: {
  eventId: string;
  eventSlug: string;
  sessionId: string;
  mode?: string;
  layout?: string;
  style?: string;
  filterType?: string;
  files: any;
  expiresInHours?: number;
}) {
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const hours = Math.max(1, Math.min(720, params.expiresInHours || 168)); // Default 7 days retention
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  const metadata = {
    sessionId: params.sessionId,
    claimToken: rawToken,
    eventSlug: params.eventSlug,
    mode: params.mode || 'MODEL_1',
    layout: params.layout || '4-cut',
    style: params.style || 'signature',
    filterType: params.filterType || 'normal',
    files: params.files,
    isUnlocked: false,
    unlockedAt: null,
    lead: null,
  };

  const claim = await prisma.sessionClaim.create({
    data: {
      eventId: params.eventId,
      tokenHash,
      claimType: 'BEARER_VIEW',
      status: 'ACTIVE',
      expiresAt,
      metadata,
    },
    include: {
      event: {
        select: { id: true, slug: true, title: true, coverUrl: true },
      },
    },
  });

  return {
    claimId: claim.id,
    claimToken: rawToken,
    claimUrl: buildClaimUrl(rawToken),
    qrCodeData: buildClaimUrl(rawToken),
    expiresAt: claim.expiresAt,
  };
}

/**
 * Fast Lightweight Claim Reservation (<50ms).
 * Creates the database claim token and URL immediately so the kiosk
 * can show the QR code and print without waiting for large video/image payloads.
 */
export async function reserveBoothSessionClaimRecord(params: {
  eventId: string;
  eventSlug: string;
  sessionId: string;
  mode?: string;
  layout?: string;
  style?: string;
  filterType?: string;
  expiresInHours?: number;
}) {
  // Check if already reserved or existing
  const existing = await prisma.sessionClaim.findFirst({
    where: {
      metadata: {
        path: ['sessionId'],
        equals: params.sessionId,
      },
    },
    include: {
      event: { select: { id: true, slug: true, title: true, coverUrl: true } },
    },
  });

  if (existing) {
    const meta = (existing.metadata as any) || {};
    const rawToken = meta.claimToken || existing.id;
    return {
      claimId: existing.id,
      claimToken: rawToken,
      claimUrl: buildClaimUrl(rawToken),
      qrCodeData: buildClaimUrl(rawToken),
      expiresAt: existing.expiresAt,
      uploadStatus: meta.uploadStatus || (meta.files ? 'COMPLETED' : 'PENDING_MEDIA'),
    };
  }

  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const hours = Math.max(1, Math.min(720, params.expiresInHours || 168)); // Default 7 days retention
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  const metadata = {
    sessionId: params.sessionId,
    claimToken: rawToken,
    eventSlug: params.eventSlug,
    mode: params.mode || 'MODEL_1',
    layout: params.layout || '4-cut',
    style: params.style || 'signature',
    filterType: params.filterType || 'normal',
    files: null,
    uploadStatus: 'PENDING_MEDIA',
    registeredAt: new Date().toISOString(),
    isUnlocked: false,
    unlockedAt: null,
    lead: null,
  };

  const claim = await prisma.sessionClaim.create({
    data: {
      eventId: params.eventId,
      tokenHash,
      claimType: 'BEARER_VIEW',
      status: 'ACTIVE',
      expiresAt,
      metadata,
    },
    include: {
      event: {
        select: { id: true, slug: true, title: true, coverUrl: true },
      },
    },
  });

  return {
    claimId: claim.id,
    claimToken: rawToken,
    claimUrl: buildClaimUrl(rawToken),
    qrCodeData: buildClaimUrl(rawToken),
    expiresAt: claim.expiresAt,
    uploadStatus: 'PENDING_MEDIA',
  };
}

/**
 * Validates Indonesian phone number or international standard
 */
export function isValidPhoneNumber(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;
  const cleaned = phone.replace(/[\s-]/g, '');
  // Accepts +62..., 62..., 08..., or standard 9-15 digit phone
  return /^(?:\+62|62|0)8[1-9][0-9]{7,11}$/.test(cleaned) || /^[0-9]{9,15}$/.test(cleaned);
}

/**
 * Validates email format
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Validates gender value
 */
export function isValidGender(gender: string): boolean {
  if (!gender || typeof gender !== 'string') return false;
  const lower = gender.toLowerCase().trim();
  return ['laki-laki', 'perempuan', 'l', 'p', 'male', 'female', 'other'].includes(lower);
}

/**
 * Helper to instantiate archiver instance across ESM / CJS bundlers
 */
function createArchiveInstance(options: any = { zlib: { level: 5 } }) {
  if (typeof archiverPkg === 'function') {
    return archiverPkg('zip', options);
  }
  if (archiverPkg.ZipArchive) {
    return new archiverPkg.ZipArchive(options);
  }
  if (archiverPkg.Archiver) {
    return new archiverPkg.Archiver(options);
  }
  throw new Error('Could not initialize ZIP archiver stream.');
}

/**
 * Streams an entire session folder as a ZIP file directly to response with zero buffering
 */
export async function streamSessionZipArchive(
  eventSlug: string,
  sessionId: string,
  res: Response
): Promise<void> {
  const paths = getSessionStoragePaths(eventSlug, sessionId);

  if (!fs.existsSync(paths.sessionDir)) {
    res.status(404).json({ error: 'Session folder not found on disk.' });
    return;
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="cam-session-${sessionId}.zip"`);
  res.setHeader('Cache-Control', 'private, no-store');

  const archive = createArchiveInstance({ zlib: { level: 5 } });

  archive.on('error', (err: any) => {
    console.error('ZIP streaming error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Archive streaming failed.' });
    }
  });

  archive.pipe(res);

  // 1. Append Final Framed Assets
  if (fs.existsSync(paths.finalDir)) {
    const finalFiles = fs.readdirSync(paths.finalDir);
    for (const file of finalFiles) {
      if (file !== 'manifest.json') {
        const fullPath = path.join(paths.finalDir, file);
        if (fs.statSync(fullPath).isFile()) {
          archive.file(fullPath, { name: `framed/${file}` });
        }
      }
    }
  }

  // 2. Append Raw Photo Takes & Live Video Clips
  if (fs.existsSync(paths.rawDir)) {
    const rawFiles = fs.readdirSync(paths.rawDir);
    for (const file of rawFiles) {
      const fullPath = path.join(paths.rawDir, file);
      if (fs.statSync(fullPath).isFile()) {
        archive.file(fullPath, { name: `raw/${file}` });
      }
    }
  }

  await archive.finalize();
}


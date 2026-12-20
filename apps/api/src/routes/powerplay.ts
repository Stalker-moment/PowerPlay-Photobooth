import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { AI_WORKER_URL, JWT_SECRET, POWERPLAY_ADMIN_PASSWORD, POWERPLAY_WEB_ORIGIN, WEB_ORIGIN } from '../config.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { recordAuditLog } from '../services/systemService.js';
import {
  sendPowerplayLanyardApprovedEmail,
  sendPowerplayLanyardRejectedEmail,
} from '../services/mailer.js';
import {
  generateBatchLanyardPrintCards,
  generateLanyardPrintForParticipant,
  getDefaultHighlightForNim,
  getOrGenerateParticipantCardFile,
  listGeneratedPrintSummary,
  streamLanyardPrintZip,
  triggerLanyardPrintGenerationAsync,
} from '../services/lanyardPrintService.js';
import { computeSimilarityScore } from './events.js';
import {
  getTrackLyrics,
  resolveTrackAudioFile,
  resolveYoutubeOfficialTrack,
  sanitizeTrackId,
  saveAndCacheTrack,
  searchMusicTracks,
} from '../services/musicService.js';

const router = Router();

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB

function createLanyardResubmitToken(participantId: number): string {
  return jwt.sign({ pid: participantId, purpose: 'lanyard-resubmit' }, JWT_SECRET, {
    expiresIn: '30d',
  });
}

function verifyLanyardResubmitToken(token: string): number | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { pid?: unknown; purpose?: unknown };
    if (decoded?.purpose !== 'lanyard-resubmit') return null;
    const pid = Number(decoded?.pid);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function resolveProductionSiteBase(rawReqOrigin?: unknown): string {
  const cleanedReq =
    typeof rawReqOrigin === 'string' && /^https?:\/\//i.test(rawReqOrigin.trim())
      ? rawReqOrigin.trim().replace(/\/+$/, '')
      : '';
  const isLocalOrigin = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(u);
  const configuredSiteOrigin = (POWERPLAY_WEB_ORIGIN || '').replace(/\/+$/, '');
  return (
    configuredSiteOrigin && !isLocalOrigin(configuredSiteOrigin)
      ? configuredSiteOrigin
      : cleanedReq && !isLocalOrigin(cleanedReq)
      ? cleanedReq
      : configuredSiteOrigin || cleanedReq || 'https://powerplay.my.id'
  ).replace(/\/+$/, '');
}

function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 160;
}

function sanitizeLanyardHighlight(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 48);
  return cleaned || null;
}

function parseValidatedImage(
  base64: unknown,
  maxBytes = MAX_PHOTO_BYTES,
  label = 'foto'
): { mimeType: string; content: Buffer } | null {
  if (base64 === undefined || base64 === null || base64 === '') {
    return null;
  }
  if (typeof base64 !== 'string') {
    throw new ValidationError(`Format ${label} tidak valid.`);
  }

  const cleaned = base64.includes(',') ? base64.split(',').pop() || '' : base64;
  const bytes = Buffer.from(cleaned, 'base64');

  if (bytes.length === 0) return null;
  if (bytes.length > maxBytes) {
    throw new ValidationError(`Ukuran ${label} maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }

  const isPng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';

  const mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null;
  if (!mimeType) {
    throw new ValidationError(`Pilih berkas ${label} JPG, PNG, atau WebP.`);
  }

  return { mimeType, content: bytes };
}

function parseMusicFields(body: any) {
  const musicTrackId =
    typeof body?.musicTrackId === 'string' ? sanitizeTrackId(body.musicTrackId) || null : null;
  const musicTitle =
    musicTrackId && typeof body?.musicTitle === 'string' ? body.musicTitle.trim().slice(0, 180) || null : null;
  const musicArtist =
    musicTrackId && typeof body?.musicArtist === 'string' ? body.musicArtist.trim().slice(0, 180) || null : null;
  const musicCoverUrl =
    musicTrackId && typeof body?.musicCoverUrl === 'string' && /^https?:\/\//i.test(body.musicCoverUrl.trim())
      ? body.musicCoverUrl.trim().slice(0, 500)
      : null;
  const musicPreviewUrl =
    musicTrackId && typeof body?.musicPreviewUrl === 'string' && /^https?:\/\//i.test(body.musicPreviewUrl.trim())
      ? body.musicPreviewUrl.trim().slice(0, 1000)
      : null;
  const rawDur = Number(body?.musicDurationMs);
  const musicDurationMs =
    musicTrackId && Number.isFinite(rawDur) && rawDur > 0 ? Math.min(3600_000, Math.round(rawDur)) : null;
  const musicSource =
    musicTrackId && typeof body?.musicSource === 'string'
      ? body.musicSource.trim().toLowerCase().slice(0, 24) || 'deezer'
      : null;
  return {
    musicTrackId,
    musicTitle,
    musicArtist,
    musicCoverUrl,
    musicPreviewUrl,
    musicDurationMs,
    musicSource,
  };
}

interface PowerplayAdminRequest extends Request {
  powerplayAdmin?: {
    scope: 'powerplay_admin' | 'photobooth_user';
    role: string;
    userId?: string;
    email?: string;
  };
}

class ValidationError extends Error {}

function normalizeSlug(value: string) {
  return value.trim().toLowerCase();
}

function isNim(value: string) {
  return /^[a-z0-9]{3,32}$/.test(value);
}

function isProfileSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 64;
}

function timingSafeTextEqual(a: string, b: string) {
  return crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest()
  );
}

const SOCIAL_KEYS = ['instagram', 'tiktok', 'linkedin', 'github', 'x', 'youtube', 'website'] as const;
type SocialKey = (typeof SOCIAL_KEYS)[number];
type ParticipantSocials = Partial<Record<SocialKey, string>>;

const PLACEHOLDER_PUNCT_RE = /^[-–—_.@~•·/\\,\s]+$/;
const PLACEHOLDER_WORD_RE =
  /^(tidak ada|tdk ada|ga ada|gak ada|ngga ada|nggak ada|gaada|gada|gapunya|ga punya|gak punya|tidak punya|belum ada|blm ada|kosong|none|null|n\/a|na|nil)$/i;

function isPlaceholderInput(raw: string): boolean {
  const val = raw.trim();
  if (!val || PLACEHOLDER_PUNCT_RE.test(val)) return true;
  const unprefixed = val.replace(/^@+\s*/, '').trim();
  if (!unprefixed || PLACEHOLDER_PUNCT_RE.test(unprefixed)) return true;
  return PLACEHOLDER_WORD_RE.test(unprefixed);
}

function sanitizeBio(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 400);
  return isPlaceholderInput(trimmed) ? '' : trimmed;
}

function sanitizeSocials(raw: unknown): ParticipantSocials | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: ParticipantSocials = {};
  for (const key of SOCIAL_KEYS) {
    const val = (raw as Record<string, unknown>)[key];
    if (typeof val !== 'string') continue;
    const trimmed = val.trim().slice(0, 200);
    if (!trimmed || isPlaceholderInput(trimmed)) continue;
    if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
      throw new ValidationError(`Tautan ${key} tidak valid.`);
    }
    if (key === 'website' && !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(trimmed)) {
      continue;
    }
    out[key] = trimmed;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function validateParticipantBody(body: any) {
  const nim = normalizeSlug(typeof body?.nim === 'string' ? body.nim : '');
  const rawAlias = typeof body?.alias === 'string' ? body.alias : '';
  const alias = normalizeSlug(rawAlias) || null;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const division = typeof body?.division === 'string' ? body.division.trim() : '';
  const role = typeof body?.role === 'string' ? body.role.trim() : '';
  const bio = sanitizeBio(body?.bio);

  const musicTrackId =
    typeof body?.musicTrackId === 'string' ? sanitizeTrackId(body.musicTrackId) || null : null;
  const musicTitle =
    musicTrackId && typeof body?.musicTitle === 'string' ? body.musicTitle.trim().slice(0, 180) || null : null;
  const musicArtist =
    musicTrackId && typeof body?.musicArtist === 'string' ? body.musicArtist.trim().slice(0, 180) || null : null;
  const musicCoverUrl =
    musicTrackId && typeof body?.musicCoverUrl === 'string' && /^https?:\/\//i.test(body.musicCoverUrl.trim())
      ? body.musicCoverUrl.trim().slice(0, 500)
      : null;
  const musicPreviewUrl =
    musicTrackId && typeof body?.musicPreviewUrl === 'string' && /^https?:\/\//i.test(body.musicPreviewUrl.trim())
      ? body.musicPreviewUrl.trim().slice(0, 1000)
      : null;
  const rawDur = Number(body?.musicDurationMs);
  const musicDurationMs =
    musicTrackId && Number.isFinite(rawDur) && rawDur > 0 ? Math.min(3600_000, Math.round(rawDur)) : null;
  const musicSource =
    musicTrackId && typeof body?.musicSource === 'string'
      ? body.musicSource.trim().toLowerCase().slice(0, 24) || 'deezer'
      : null;
  const socials = sanitizeSocials(body?.socials);

  if (!isNim(nim)) {
    throw new ValidationError('NIM harus terdiri dari 3–32 huruf atau angka.');
  }
  if (alias && !isProfileSlug(alias)) {
    throw new ValidationError('Tautan kustom hanya boleh berisi huruf, angka, dan tanda hubung.');
  }
  if (alias === nim) {
    throw new ValidationError('Tautan kustom harus berbeda dari NIM.');
  }
  if (!name || name.length > 100) {
    throw new ValidationError('Masukkan nama maksimal 100 karakter.');
  }
  if (!division || division.length > 60) {
    throw new ValidationError('Masukkan divisi maksimal 60 karakter.');
  }
  if (role.length > 60 || bio.length > 400) {
    throw new ValidationError('Jabatan maksimal 60 karakter dan bio maksimal 400 karakter.');
  }

  return {
    nim,
    alias,
    name,
    division,
    role,
    bio,
    musicTrackId,
    musicTitle,
    musicArtist,
    musicCoverUrl,
    musicPreviewUrl,
    musicDurationMs,
    musicSource,
    socials,
  };
}

function parseValidatedPhoto(photoBase64: unknown): { mimeType: string; content: Buffer } | null {
  if (photoBase64 === undefined || photoBase64 === null || photoBase64 === '') {
    return null;
  }
  if (typeof photoBase64 !== 'string') {
    throw new ValidationError('Format foto tidak valid.');
  }

  // Strip optional data URI prefix
  const cleaned = photoBase64.includes(',') ? photoBase64.split(',').pop() || '' : photoBase64;
  const bytes = Buffer.from(cleaned, 'base64');

  if (bytes.length === 0) return null;
  if (bytes.length > MAX_PHOTO_BYTES) {
    throw new ValidationError('Ukuran foto maksimal 4 MB.');
  }

  const isPng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';

  const mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null;
  if (!mimeType) {
    throw new ValidationError('Pilih foto JPG, PNG, atau WebP.');
  }

  return { mimeType, content: bytes };
}

function serializeParticipant(row: {
  id: number;
  nim: string;
  alias: string | null;
  name: string;
  division: string;
  role: string;
  bio: string;
  musicTrackId?: string | null;
  musicTitle?: string | null;
  musicArtist?: string | null;
  musicCoverUrl?: string | null;
  musicPreviewUrl?: string | null;
  musicDurationMs?: number | null;
  musicSource?: string | null;
  socials?: unknown;
  lanyardHighlight?: string | null;
  photo?: { participantId: number } | null;
  photoOptions?: Array<{ id: number; label: string; sortOrder: number; isSelected: boolean }>;
}) {
  return {
    id: row.id,
    nim: row.nim,
    alias: row.alias,
    name: row.name,
    division: row.division,
    role: row.role,
    bio: sanitizeBio(row.bio),
    lanyardHighlight: (row.lanyardHighlight || '').trim() || getDefaultHighlightForNim(row.nim) || null,
    hasPhoto: Boolean(row.photo),
    photoOptions: Array.isArray(row.photoOptions)
      ? row.photoOptions.map((o) => ({
          id: o.id,
          label: o.label,
          sortOrder: o.sortOrder,
          isSelected: Boolean(o.isSelected),
        }))
      : [],
    musicTrackId: row.musicTrackId ?? null,
    musicTitle: row.musicTitle ?? null,
    musicArtist: row.musicArtist ?? null,
    musicCoverUrl: row.musicCoverUrl ?? null,
    musicPreviewUrl: row.musicPreviewUrl ?? null,
    musicDurationMs: row.musicDurationMs ?? null,
    musicSource: row.musicSource ?? null,
    socials: sanitizeSocials(row.socials) ?? {},
  };
}

const PARTICIPANT_SELECT = {
  id: true,
  nim: true,
  alias: true,
  name: true,
  division: true,
  role: true,
  bio: true,
  musicTrackId: true,
  musicTitle: true,
  musicArtist: true,
  musicCoverUrl: true,
  musicPreviewUrl: true,
  musicDurationMs: true,
  musicSource: true,
  socials: true,
  lanyardHighlight: true,
  photo: { select: { participantId: true } },
  photoOptions: {
    select: { id: true, label: true, sortOrder: true, isSelected: true },
    orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
  },
};

async function extractAndStoreParticipantFace(
  participantId: number,
  bytes: Buffer,
  mimeType: string
): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mimeType }), `participant-${participantId}.${ext}`);

    const res = await fetch(`${AI_WORKER_URL}/extract-selfie`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) return false;

    const data = (await res.json()) as { embedding?: number[] };
    const emb = data?.embedding;
    if (!Array.isArray(emb) || emb.length < 128 || !emb.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return false;
    }

    const vectorStr = `[${emb.join(',')}]`;
    await prisma.$executeRaw`
      UPDATE powerplay_participants
      SET face_embedding = ${vectorStr}::vector
      WHERE id = ${participantId}
    `;
    return true;
  } catch (err) {
    console.warn(`[PowerPlay Face] Embedding extraction skipped for participant ${participantId}:`, (err as Error)?.message);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function clearParticipantFaceEmbedding(participantId: number): Promise<void> {
  try {
    await prisma.$executeRaw`
      UPDATE powerplay_participants
      SET face_embedding = NULL
      WHERE id = ${participantId}
    `;
  } catch {}
}

function generateReadableInitialPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PP3-${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

async function syncParticipantFaceEmbeddingToUser(participantId: number, userId: string): Promise<void> {
  try {
    await prisma.$executeRaw`
      UPDATE users u
      SET face_embedding = p.face_embedding,
          has_scanned_face = true
      FROM powerplay_participants p
      WHERE u.id = ${userId}
        AND p.id = ${participantId}
        AND p.face_embedding IS NOT NULL
        AND (u.face_embedding IS NULL OR u.has_scanned_face = false)
    `;
  } catch (err) {
    console.warn(`[PowerPlay SSO] Face sync skipped for participant ${participantId}:`, (err as Error)?.message);
  }
}

async function provisionUnifiedUserForParticipant(params: {
  participantId: number;
  email: string;
  name: string;
  nim: string;
  siteBase: string;
}): Promise<{ mode: 'created' | 'linked'; userId: string; email: string; initialPassword: string | null }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const avatarUrl = `${params.siteBase.replace(/\/+$/, '')}/p/${encodeURIComponent(params.nim)}/foto`;

  const existingUser = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true, email: true, avatarUrl: true, passwordHash: true },
  });

  if (existingUser) {
    // Link participant to existing user ONLY if that user isn't already linked to a different participant
    const alreadyLinked = await prisma.powerplayParticipant.findFirst({
      where: { userId: existingUser.id, id: { not: params.participantId } },
      select: { id: true },
    });
    if (!alreadyLinked) {
      await prisma.powerplayParticipant.update({
        where: { id: params.participantId },
        data: { userId: existingUser.id },
      });
    }
    let generatedForOAuth: string | null = null;
    const userUpdates: Record<string, unknown> = {};
    if (!existingUser.avatarUrl) {
      userUpdates.avatarUrl = avatarUrl;
    }
    if (!existingUser.passwordHash) {
      generatedForOAuth = generateReadableInitialPassword();
      userUpdates.passwordHash = await bcrypt.hash(generatedForOAuth, 10);
    }
    if (Object.keys(userUpdates).length > 0) {
      await prisma.user.update({
        where: { id: existingUser.id },
        data: userUpdates,
      }).catch(() => {});
    }
    await syncParticipantFaceEmbeddingToUser(params.participantId, existingUser.id);
    return { mode: 'linked', userId: existingUser.id, email: existingUser.email, initialPassword: generatedForOAuth };
  }

  // Create brand-new ATTENDEE account with secure initial password
  const initialPassword = generateReadableInitialPassword();
  const passwordHash = await bcrypt.hash(initialPassword, 10);

  const createdUser = await prisma.user.create({
    data: {
      name: params.name.trim(),
      email: cleanEmail,
      passwordHash,
      role: 'ATTENDEE',
      avatarUrl,
      hasScannedFace: false,
      isEmailVerified: true,
      tokenVersion: 1,
    },
    select: { id: true, email: true },
  });

  await prisma.powerplayParticipant.update({
    where: { id: params.participantId },
    data: { userId: createdUser.id },
  });

  await syncParticipantFaceEmbeddingToUser(params.participantId, createdUser.id);
  return { mode: 'created', userId: createdUser.id, email: createdUser.email, initialPassword };
}

const powerplayLoginLimiter = createRateLimiter({
  actionName: 'powerplay-admin-login',
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
});

/**
 * Unified Admin Guard:
 * Accepts either a PowerPlay panel admin JWT (from /api/powerplay/auth/login)
 * OR a standard Photobooth ADMIN / ORGANIZER JWT (from /api/auth/login).
 */
async function requirePowerplayAdmin(req: PowerplayAdminRequest, res: Response, next: NextFunction) {
  if (!JWT_SECRET || JWT_SECRET.length < 16) {
    return res.status(503).json({ error: 'JWT_SECRET belum dikonfigurasi pada server backend.' });
  }

  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  if (!token) {
    return res.status(401).json({ error: 'Sesi sudah berakhir. Masuk kembali untuk melanjutkan.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as {
      scope?: string;
      role?: string;
      userId?: string;
      email?: string;
      tokenVersion?: number;
    };

    // Mode 1: Dedicated PowerPlay panel password token
    if (payload.scope === 'powerplay_admin' && payload.role === 'ADMIN') {
      if (!POWERPLAY_ADMIN_PASSWORD) {
        return res.status(401).json({ error: 'Akses kata sandi panel belum aktif.' });
      }
      req.powerplayAdmin = { scope: 'powerplay_admin', role: 'ADMIN' };
      return next();
    }

    // Mode 2: Unified Photobooth ADMIN / ORGANIZER user account token
    if (payload.userId) {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, email: true, role: true, tokenVersion: true },
      });

      if (!user || user.tokenVersion !== payload.tokenVersion) {
        return res.status(401).json({ error: 'Sesi pengguna tidak valid. Silakan masuk kembali.' });
      }

      if (user.role !== 'ADMIN' && user.role !== 'ORGANIZER') {
        return res.status(403).json({ error: 'Akses ditolak. Memerlukan peran ADMIN atau ORGANIZER.' });
      }

      req.powerplayAdmin = {
        scope: 'photobooth_user',
        role: user.role,
        userId: user.id,
        email: user.email,
      };
      return next();
    }

    return res.status(401).json({ error: 'Token sesi tidak valid.' });
  } catch {
    return res.status(401).json({ error: 'Sesi sudah berakhir. Masuk kembali untuk melanjutkan.' });
  }
}

// =========================================================================
// AUTH ENDPOINTS
// =========================================================================

// Check whether panel auth is configured on the unified backend
router.get('/auth/status', async (_req: Request, res: Response) => {
  try {
    const hasSecret = JWT_SECRET.length >= 16;
    const hasPanelPassword = POWERPLAY_ADMIN_PASSWORD.length > 0;
    let hasAdminUser = false;
    if (!hasPanelPassword && hasSecret) {
      const count = await prisma.user.count({
        where: { role: { in: ['ADMIN', 'ORGANIZER'] } },
      });
      hasAdminUser = count > 0;
    }

    res.json({
      configured: hasSecret && (hasPanelPassword || hasAdminUser),
      passwordLoginEnabled: hasSecret && hasPanelPassword,
    });
  } catch (err: any) {
    res.status(500).json({ configured: false, error: err.message });
  }
});

// Login via panel password OR unified Photobooth ADMIN/ORGANIZER email + password
router.post('/auth/login', powerplayLoginLimiter.check, async (req: Request, res: Response) => {
  try {
    if (!JWT_SECRET || JWT_SECRET.length < 16) {
      return res.status(503).json({ error: 'Server backend belum memiliki JWT_SECRET yang valid.' });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      return res.status(400).json({ error: 'Kata sandi wajib diisi.' });
    }

    // Optional unified Photobooth account login if email is provided
    if (email) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user || !user.passwordHash || !['ADMIN', 'ORGANIZER'].includes(user.role)) {
        powerplayLoginLimiter.recordFailure(req);
        return res.status(401).json({ error: 'Email atau kata sandi admin salah.' });
      }
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        powerplayLoginLimiter.recordFailure(req);
        return res.status(401).json({ error: 'Email atau kata sandi admin salah.' });
      }

      powerplayLoginLimiter.reset(req);
      const token = jwt.sign(
        {
          userId: user.id,
          email: user.email,
          role: user.role,
          tokenVersion: user.tokenVersion,
        },
        JWT_SECRET,
        { expiresIn: '12h' }
      );

      await recordAuditLog('POWERPLAY_ADMIN_LOGIN', {
        userId: user.id,
        userEmail: user.email,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
        details: { mode: 'photobooth_user' },
      });

      return res.json({ token, expiresInSeconds: 60 * 60 * 12, role: user.role, scope: 'photobooth_user' });
    }

    // Default PowerPlay panitia password login
    if (!POWERPLAY_ADMIN_PASSWORD) {
      return res.status(503).json({
        error: 'POWERPLAY_ADMIN_PASSWORD belum disiapkan pada backend server.',
      });
    }

    if (!timingSafeTextEqual(password, POWERPLAY_ADMIN_PASSWORD)) {
      powerplayLoginLimiter.recordFailure(req);
      return res.status(401).json({ error: 'Kata sandi salah. Coba lagi.' });
    }

    powerplayLoginLimiter.reset(req);
    const token = jwt.sign(
      { scope: 'powerplay_admin', role: 'ADMIN' },
      JWT_SECRET,
      { expiresIn: '12h' }
    );

    await recordAuditLog('POWERPLAY_ADMIN_LOGIN', {
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { mode: 'powerplay_admin' },
    });

    return res.json({ token, expiresInSeconds: 60 * 60 * 12, role: 'ADMIN', scope: 'powerplay_admin' });
  } catch (err: any) {
    console.error('[PowerPlay Auth] Login error:', err);
    return res.status(500).json({ error: 'Gagal memverifikasi sesi admin.' });
  }
});

// Verify current admin session token
router.get('/auth/me', requirePowerplayAdmin, (req: PowerplayAdminRequest, res: Response) => {
  res.json({
    authenticated: true,
    role: req.powerplayAdmin?.role,
    scope: req.powerplayAdmin?.scope,
  });
});

// =========================================================================
// PUBLIC PARTICIPANT PROFILE & PHOTO ENDPOINTS
// =========================================================================

// Public directory of lanyard profiles (safe public fields only, for division showcases)
router.get('/participants/public', async (req: Request, res: Response) => {
  try {
    const rawDiv = typeof req.query.division === 'string' ? req.query.division.trim() : '';
    const rows = await prisma.powerplayParticipant.findMany({
      where: rawDiv
        ? { division: { contains: rawDiv, mode: 'insensitive' } }
        : undefined,
      select: PARTICIPANT_SELECT,
      orderBy: [{ division: 'asc' }, { name: 'asc' }],
    });
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    return res.json({ participants: rows.map(serializeParticipant) });
  } catch (err: any) {
    console.error('[PowerPlay] Public participants list error:', err);
    return res.status(500).json({ error: 'Gagal memuat daftar peserta.' });
  }
});

// Lookup participant by NIM or custom alias (preserves historical QR slugs)
router.get('/participants/slug/:slug', async (req: Request, res: Response) => {
  try {
    const slug = normalizeSlug(String(req.params.slug || ''));
    if (!isProfileSlug(slug)) {
      return res.status(404).json({ error: 'Profil peserta tidak ditemukan.' });
    }

    const link = await prisma.powerplayProfileLink.findUnique({
      where: { slug },
      include: {
        participant: {
          select: PARTICIPANT_SELECT,
        },
      },
    });

    if (!link?.participant) {
      return res.status(404).json({ error: 'Profil peserta tidak ditemukan.' });
    }

    return res.json({ participant: serializeParticipant(link.participant) });
  } catch (err: any) {
    console.error('[PowerPlay] Lookup slug error:', err);
    return res.status(500).json({ error: 'Gagal memuat profil peserta.' });
  }
});

// Serve participant photo binary by slug
router.get('/participants/slug/:slug/photo', async (req: Request, res: Response) => {
  try {
    const slug = normalizeSlug(String(req.params.slug || ''));
    if (!isProfileSlug(slug)) {
      return res.status(404).end();
    }

    const link = await prisma.powerplayProfileLink.findUnique({
      where: { slug },
      select: { participantId: true },
    });

    if (!link) {
      return res.status(404).end();
    }

    const photo = await prisma.powerplayParticipantPhoto.findUnique({
      where: { participantId: link.participantId },
      select: { mimeType: true, content: true },
    });

    if (!photo) {
      return res.status(404).end();
    }

    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(photo.content));
  } catch (err: any) {
    console.error('[PowerPlay] Photo fetch error:', err);
    return res.status(500).end();
  }
});

// Public Event Gallery matched against participant (Manual/Vision Index, Self-Confirmed Tags, and AI Face Match)
router.get('/participants/slug/:slug/gallery', async (req: Request, res: Response) => {
  try {
    const slug = normalizeSlug(String(req.params.slug || ''));
    if (!isProfileSlug(slug)) {
      return res.status(404).json({ error: 'Profil peserta tidak ditemukan.' });
    }

    const link = await prisma.powerplayProfileLink.findUnique({
      where: { slug },
      select: { participantId: true },
    });
    if (!link) {
      return res.status(404).json({ error: 'Profil peserta tidak ditemukan.' });
    }

    const participantId = link.participantId;

    // Fetch participant link metadata and check if participant already has a stored face embedding
    const [participantMeta, embCheck] = await Promise.all([
      prisma.powerplayParticipant.findUnique({
        where: { id: participantId },
        select: { userId: true, email: true },
      }),
      prisma.$queryRaw<Array<{ has_embedding: boolean }>>`
        SELECT (face_embedding IS NOT NULL) AS has_embedding
        FROM powerplay_participants
        WHERE id = ${participantId}
        LIMIT 1
      `,
    ]);

    let hasEmbedding = Boolean(embCheck[0]?.has_embedding);

    if (!hasEmbedding) {
      const photo = await prisma.powerplayParticipantPhoto.findUnique({
        where: { participantId },
        select: { mimeType: true, content: true },
      });
      if (photo) {
        hasEmbedding = await extractAndStoreParticipantFace(
          participantId,
          Buffer.from(photo.content),
          photo.mimeType
        );
      }
    }

    // Resolve all linked User accounts (via participant.userId or exact case-insensitive email)
    const cleanEmail = participantMeta?.email?.trim() || '';
    const linkedUsers =
      participantMeta?.userId || cleanEmail
        ? await prisma.user.findMany({
            where: {
              OR: [
                ...(participantMeta?.userId ? [{ id: participantMeta.userId }] : []),
                ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }] : []),
              ],
            },
            select: { id: true },
          })
        : [];
    const linkedUserIds = Array.from(new Set(linkedUsers.map((u) => u.id)));

    type ParticipantGalleryRawRow = {
      id: number;
      type: string;
      thumbnail_url: string | null;
      preview_url: string | null;
      original_filename: string | null;
      drive_url: string | null;
      drive_download_url: string | null;
      drive_file_id: string | null;
      original_pruned_at: Date | null;
      created_at: Date;
      event_id: string;
      event_title: string;
      event_slug: string;
      min_distance: number | string | null;
      video_timestamps: number[] | null;
    };

    const threshold = 0.52;

    // Query all 3 sources in parallel (filtered to publicly visible events):
    // 1. Manual / Vision Face Indexing (assigned_participant_id or assigned_user_id)
    // 2. User Self-Confirmations ("Ada Anda di foto ini? -> Ya")
    // 3. AI Vector Similarity against participant face_embedding (or user embedding fallback)
    const [manualRows, confirmedRows, rejectedFeedbacks, aiRows] = await Promise.all([
      prisma.$queryRawUnsafe<ParticipantGalleryRawRow[]>(
        `
          SELECT
            m.id,
            m.type,
            m.thumbnail_url,
            m.preview_url,
            m.original_filename,
            m.drive_url,
            m.drive_download_url,
            m.drive_file_id,
            m.original_pruned_at,
            m.created_at,
            e.id AS event_id,
            e.title AS event_title,
            e.slug AS event_slug,
            0::double precision AS min_distance,
            ARRAY_REMOVE(ARRAY_AGG(mf.video_timestamp ORDER BY mf.video_timestamp), NULL) AS video_timestamps
          FROM media_faces mf
          JOIN media m ON m.id = mf.media_id
          JOIN events e ON e.id = m.event_id
          WHERE (mf.assigned_participant_id = $1 OR mf.assigned_user_id = ANY($2::text[]))
            AND (e.is_public = true OR e.access_mode = 'PUBLIC')
          GROUP BY m.id, e.id
          ORDER BY m.created_at DESC
          LIMIT 120
        `,
        participantId,
        linkedUserIds
      ),
      linkedUserIds.length > 0
        ? prisma.$queryRawUnsafe<ParticipantGalleryRawRow[]>(
            `
              SELECT
                m.id,
                m.type,
                m.thumbnail_url,
                m.preview_url,
                m.original_filename,
                m.drive_url,
                m.drive_download_url,
                m.drive_file_id,
                m.original_pruned_at,
                m.created_at,
                e.id AS event_id,
                e.title AS event_title,
                e.slug AS event_slug,
                0::double precision AS min_distance,
                ARRAY[]::int[] AS video_timestamps
              FROM match_feedback fb
              JOIN media m ON m.id = fb.media_id
              JOIN events e ON e.id = m.event_id
              WHERE fb.user_id = ANY($1::text[])
                AND fb.feedback = 'CONFIRMED'
                AND (e.is_public = true OR e.access_mode = 'PUBLIC')
              ORDER BY fb.updated_at DESC, m.created_at DESC
              LIMIT 120
            `,
            linkedUserIds
          )
        : Promise.resolve([] as ParticipantGalleryRawRow[]),
      linkedUserIds.length > 0
        ? prisma.matchFeedback.findMany({
            where: { userId: { in: linkedUserIds }, feedback: 'REJECTED' },
            select: { mediaId: true },
          })
        : Promise.resolve([] as Array<{ mediaId: number }>),
      hasEmbedding
        ? prisma.$queryRaw<ParticipantGalleryRawRow[]>`
            SELECT
              m.id,
              m.type,
              m.thumbnail_url,
              m.preview_url,
              m.original_filename,
              m.drive_url,
              m.drive_download_url,
              m.drive_file_id,
              m.original_pruned_at,
              m.created_at,
              e.id AS event_id,
              e.title AS event_title,
              e.slug AS event_slug,
              MIN(mf.embedding <=> p.face_embedding) AS min_distance,
              ARRAY_REMOVE(ARRAY_AGG(mf.video_timestamp ORDER BY mf.video_timestamp), NULL) AS video_timestamps
            FROM powerplay_participants p
            JOIN media_faces mf ON (mf.embedding <=> p.face_embedding) <= ${threshold}
            JOIN media m ON m.id = mf.media_id
            JOIN events e ON e.id = m.event_id
            WHERE p.id = ${participantId}
              AND p.face_embedding IS NOT NULL
              AND m.ai_status = 'DONE'
              AND (e.is_public = true OR e.access_mode = 'PUBLIC')
            GROUP BY m.id, e.id
            ORDER BY min_distance ASC, m.created_at DESC
            LIMIT 120
          `
        : Promise.resolve([] as ParticipantGalleryRawRow[]),
    ]);

    const faceIndexed = hasEmbedding || manualRows.length > 0 || confirmedRows.length > 0;
    if (!faceIndexed) {
      return res.json({
        faceIndexed: false,
        total: 0,
        items: [],
      });
    }

    const rejectedMediaIds = new Set(rejectedFeedbacks.map((f) => f.mediaId));

    type GalleryMatchSource = 'AI_FACE' | 'MANUAL_INDEX' | 'USER_CONFIRMED';
    type MergedGalleryEntry = {
      row: ParticipantGalleryRawRow;
      similarityScore: number;
      distance: number;
      matchSource: GalleryMatchSource;
      videoTimestamps: number[];
    };

    const merged = new Map<number, MergedGalleryEntry>();

    const cleanTimestamps = (raw?: number[] | null): number[] =>
      Array.isArray(raw)
        ? Array.from(new Set(raw.map((n) => Number(n)).filter((n) => Number.isFinite(n)))).sort((a, b) => a - b)
        : [];

    for (const row of aiRows) {
      if (rejectedMediaIds.has(row.id)) continue;
      const dist = Number(row.min_distance ?? 0.5);
      merged.set(row.id, {
        row,
        similarityScore: computeSimilarityScore(dist),
        distance: Number(dist.toFixed(4)),
        matchSource: 'AI_FACE',
        videoTimestamps: cleanTimestamps(row.video_timestamps),
      });
    }

    for (const row of manualRows) {
      const existing = merged.get(row.id);
      const manualTs = cleanTimestamps(row.video_timestamps);
      if (existing) {
        existing.matchSource = 'MANUAL_INDEX';
        existing.similarityScore = 100;
        existing.distance = 0;
        existing.videoTimestamps = Array.from(new Set([...existing.videoTimestamps, ...manualTs])).sort(
          (a, b) => a - b
        );
      } else {
        merged.set(row.id, {
          row,
          similarityScore: 100,
          distance: 0,
          matchSource: 'MANUAL_INDEX',
          videoTimestamps: manualTs,
        });
      }
    }

    for (const row of confirmedRows) {
      const existing = merged.get(row.id);
      if (existing) {
        existing.matchSource = 'USER_CONFIRMED';
        existing.similarityScore = Math.max(existing.similarityScore, 100);
      } else {
        merged.set(row.id, {
          row,
          similarityScore: 100,
          distance: 0,
          matchSource: 'USER_CONFIRMED',
          videoTimestamps: [],
        });
      }
    }

    const normalizeMediaUrl = (val: string | null) => {
      if (!val) return null;
      if (/^https?:\/\//i.test(val) || val.startsWith('/api/media/')) return val;
      const cleaned = val.replace(/^\/+/, '');
      if (cleaned.startsWith('api/media/')) return `/${cleaned}`;
      if (cleaned.startsWith('storage/thumbnails/')) return `/api/media/thumbnail/${cleaned.slice('storage/thumbnails/'.length)}`;
      if (cleaned.startsWith('storage/previews/')) return `/api/media/preview/${cleaned.slice('storage/previews/'.length)}`;
      if (cleaned.startsWith('thumbnails/')) return `/api/media/thumbnail/${cleaned.slice('thumbnails/'.length)}`;
      if (cleaned.startsWith('previews/')) return `/api/media/preview/${cleaned.slice('previews/'.length)}`;
      return `/${cleaned}`;
    };

    const sourcePriority: Record<GalleryMatchSource, number> = {
      USER_CONFIRMED: 0,
      MANUAL_INDEX: 1,
      AI_FACE: 2,
    };

    const items = Array.from(merged.values())
      .sort((a, b) => {
        const simDiff = b.similarityScore - a.similarityScore;
        if (simDiff !== 0) return simDiff;
        const srcDiff = sourcePriority[a.matchSource] - sourcePriority[b.matchSource];
        if (srcDiff !== 0) return srcDiff;
        return new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime();
      })
      .slice(0, 120)
      .map(({ row, similarityScore, distance, matchSource, videoTimestamps }) => ({
        id: row.id,
        type: row.type,
        thumbnailUrl: normalizeMediaUrl(row.thumbnail_url),
        previewUrl: normalizeMediaUrl(row.preview_url),
        originalUrl:
          !row.original_pruned_at && row.original_filename
            ? `/api/media/original/${row.id}`
            : row.drive_url
            ? `/api/media/original/${row.id}`
            : null,
        driveUrl: row.drive_url,
        driveDownloadUrl: row.drive_download_url,
        driveFileId: row.drive_file_id,
        originalPrunedAt: row.original_pruned_at,
        similarityScore,
        distance,
        matchSource,
        videoTimestamps,
        createdAt: row.created_at,
        event: {
          id: row.event_id,
          title: row.event_title,
          slug: row.event_slug,
        },
      }));

    return res.json({
      faceIndexed: true,
      total: items.length,
      items,
    });
  } catch (err: any) {
    console.error('[PowerPlay] Face gallery match error:', err);
    return res.status(500).json({ error: 'Gagal memuat galeri deteksi wajah.' });
  }
});

// =========================================================================
// MUSIC SEARCH, CACHE & STREAMING (Adapted from BE-Music-Tierkun)
// =========================================================================

router.get('/music/search', async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length < 2) {
      return res.json({ tracks: [] });
    }
    const tracks = await searchMusicTracks(q);
    return res.json({ tracks });
  } catch (err: any) {
    console.error('[PowerPlay Music] Search error:', err);
    return res.status(500).json({ error: 'Gagal mencari lagu.', tracks: [] });
  }
});

router.post('/music/cache', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const body = req.body || {};
    const id = typeof body.id === 'string' ? sanitizeTrackId(body.id) : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const artistName = typeof body.artistName === 'string' ? body.artistName.trim() : '';
    if (!id || !title) {
      return res.status(400).json({ error: 'Data lagu tidak valid.' });
    }
    const result = await saveAndCacheTrack({
      id,
      source: body.source,
      externalId: body.externalId,
      title,
      artistName: artistName || 'Unknown Artist',
      albumName: body.albumName,
      coverUrl: body.coverUrl,
      durationMs: body.durationMs,
      previewUrl: body.previewUrl,
    });
    return res.json({
      ok: true,
      cached: Boolean(result?.cached),
      streamUrl: `/api/powerplay/music/stream/${id}`,
    });
  } catch (err: any) {
    console.error('[PowerPlay Music] Cache error:', err);
    return res.status(500).json({ error: 'Gagal menyimpan cache audio.' });
  }
});

router.get('/music/stream/:trackId', async (req: Request, res: Response) => {
  try {
    const trackId = sanitizeTrackId(String(req.params.trackId || ''));
    if (!trackId) {
      return res.status(400).json({ error: 'ID lagu tidak valid.' });
    }
    const fallbackPreview =
      typeof req.query.preview === 'string' && /^https?:\/\//i.test(req.query.preview)
        ? req.query.preview
        : undefined;
    const mode = req.query.mode === 'preview' ? 'preview' : 'full';
    const titleHint = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 180) : undefined;
    const artistHint = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 180) : undefined;

    const resolved = await resolveTrackAudioFile(trackId, {
      fallbackPreviewUrl: fallbackPreview,
      mode,
      titleHint,
      artistHint,
    });
    if (!resolved) {
      return res.status(404).json({ error: 'Audio lagu belum tersedia.' });
    }

    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-PowerPlay-Audio-Mode', resolved.isFullAudio ? 'full' : 'preview');
    return res.sendFile(resolved.filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(404).end();
      }
    });
  } catch (err: any) {
    console.error('[PowerPlay Music] Stream error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Gagal memutar audio.' });
    }
  }
});

router.get('/music/lyrics/:trackId', async (req: Request, res: Response) => {
  try {
    const trackId = sanitizeTrackId(String(req.params.trackId || ''));
    if (!trackId) {
      return res.status(400).json({ error: 'ID lagu tidak valid.', synced: false, lines: [] });
    }
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 180) : undefined;
    const artistName = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 180) : undefined;
    const durationMs = Number(req.query.durationMs) || undefined;

    const result = await getTrackLyrics(trackId, { title, artistName, durationMs });
    return res.json(result);
  } catch (err: any) {
    console.error('[PowerPlay Music] Lyrics error:', err);
    return res.status(500).json({ synced: false, lines: [], isFullAudio: false });
  }
});

router.get('/music/youtube/:trackId', async (req: Request, res: Response) => {
  try {
    const trackId = sanitizeTrackId(String(req.params.trackId || ''));
    if (!trackId) {
      return res.status(400).json({ error: 'ID lagu tidak valid.' });
    }
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 180) : undefined;
    const artistName = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 180) : undefined;
    const durationMs = Number(req.query.durationMs) || undefined;

    const match = await resolveYoutubeOfficialTrack(trackId, { title, artistName, durationMs });
    if (!match) {
      return res.status(404).json({ error: 'Video YouTube official tidak ditemukan.' });
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.json(match);
  } catch (err: any) {
    console.error('[PowerPlay Music] YouTube resolve error:', err);
    return res.status(500).json({ error: 'Gagal mencari audio YouTube official.' });
  }
});

// =========================================================================
// LANYARD REGISTRATION, STATIC QRIS & SELF-SERVICE SETTINGS
// =========================================================================

async function getOrCreateLanyardConfig() {
  const existing = await prisma.powerplayLanyardConfig.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.powerplayLanyardConfig.create({
    data: { id: 'default' },
  });
}

const LANYARD_DESIGN_LOCKED = true;

function serializeLanyardConfig(cfg: {
  isOpen: boolean;
  allowCustomPhoto: boolean;
  price: number;
  merchantName: string;
  paymentNote: string;
  qrisMimeType: string | null;
  updatedAt: Date;
}) {
  return {
    isOpen: cfg.isOpen,
    allowCustomPhoto: LANYARD_DESIGN_LOCKED ? false : Boolean(cfg.allowCustomPhoto),
    designLocked: LANYARD_DESIGN_LOCKED,
    price: cfg.price,
    merchantName: cfg.merchantName,
    paymentNote: cfg.paymentNote,
    hasQris: Boolean(cfg.qrisMimeType),
    updatedAt: cfg.updatedAt,
  };
}

// Public lanyard config (price, merchant name, open/closed, QRIS availability)
router.get('/lanyard/config', async (_req: Request, res: Response) => {
  try {
    const cfg = await getOrCreateLanyardConfig();
    return res.json({ config: serializeLanyardConfig(cfg) });
  } catch (err: any) {
    console.error('[PowerPlay Lanyard] Config error:', err);
    return res.status(500).json({ error: 'Gagal memuat konfigurasi lanyard.' });
  }
});

// Public static QRIS image binary
router.get('/lanyard/qris', async (_req: Request, res: Response) => {
  try {
    const cfg = await prisma.powerplayLanyardConfig.findUnique({
      where: { id: 'default' },
      select: { qrisMimeType: true, qrisContent: true },
    });
    if (!cfg?.qrisContent || !cfg.qrisMimeType) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', cfg.qrisMimeType);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(cfg.qrisContent));
  } catch {
    return res.status(500).end();
  }
});

// Serve a selectable lanyard photo option binary by option ID
router.get('/lanyard/photo-option/:optionId', async (req: Request, res: Response) => {
  try {
    const rawId = String(req.params.optionId || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).end();
    }
    const opt = await prisma.powerplayParticipantPhotoOption.findUnique({
      where: { id: Number(rawId) },
      select: { mimeType: true, content: true },
    });
    if (!opt) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', opt.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(opt.content));
  } catch (err: any) {
    console.error('[PowerPlay Lanyard] Photo option fetch error:', err);
    return res.status(500).end();
  }
});

// Public selectable roster for lanyard registration (NO email, NO tokens, NO proofs exposed!)
router.get('/lanyard/roster', async (_req: Request, res: Response) => {
  try {
    const rows = await prisma.powerplayParticipant.findMany({
      select: {
        id: true,
        name: true,
        division: true,
        role: true,
        nim: true,
        alias: true,
        lanyardStatus: true,
        lanyardNote: true,
        lanyardHighlight: true,
        photo: { select: { participantId: true } },
        photoOptions: {
          select: { id: true, label: true, sortOrder: true, isSelected: true },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ division: 'asc' }, { name: 'asc' }],
    });
    return res.json({
      participants: rows.map((r) => ({
        id: r.id,
        name: r.name,
        division: r.division,
        role: r.role,
        nim: r.nim,
        alias: r.alias,
        lanyardHighlight: (r.lanyardHighlight || '').trim() || getDefaultHighlightForNim(r.nim) || null,
        hasPhoto: Boolean(r.photo),
        photoOptions: r.photoOptions.map((o) => ({
          id: o.id,
          label: o.label,
          sortOrder: o.sortOrder,
          isSelected: Boolean(o.isSelected),
        })),
        lanyardStatus: r.lanyardStatus,
        lanyardNote: r.lanyardStatus === 'REJECTED' ? r.lanyardNote : null,
      })),
    });
  } catch (err: any) {
    console.error('[PowerPlay Lanyard] Roster error:', err);
    return res.status(500).json({ error: 'Gagal memuat daftar peserta.' });
  }
});

const lanyardSubmitLimiter = createRateLimiter({
  actionName: 'powerplay-lanyard-submit',
  maxAttempts: 20,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 10 * 60 * 1000,
});

// Signed resubmit pre-fill endpoint for rejected lanyard participants (preserves all saved profile data!)
router.get('/lanyard/resubmit', async (req: Request, res: Response) => {
  try {
    const token = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
    if (!token) {
      return res.status(400).json({ error: 'Tautan pembayaran ulang tidak valid.' });
    }
    const participantId = verifyLanyardResubmitToken(token);
    if (!participantId) {
      return res.status(400).json({ error: 'Tautan pembayaran ulang sudah tidak valid atau kedaluwarsa.' });
    }

    const row = await prisma.powerplayParticipant.findUnique({
      where: { id: participantId },
      select: {
        id: true,
        name: true,
        division: true,
        role: true,
        nim: true,
        alias: true,
        bio: true,
        email: true,
        musicTrackId: true,
        musicTitle: true,
        musicArtist: true,
        musicCoverUrl: true,
        musicPreviewUrl: true,
        musicDurationMs: true,
        musicSource: true,
        socials: true,
        lanyardStatus: true,
        lanyardNote: true,
        lanyardHighlight: true,
        photo: { select: { participantId: true } },
        photoOptions: {
          select: { id: true, label: true, sortOrder: true, isSelected: true },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!row) {
      return res.status(404).json({ error: 'Data peserta tidak ditemukan.' });
    }

    if (row.lanyardStatus === 'PAID') {
      return res.json({
        ok: true,
        state: 'PAID',
        participant: {
          id: row.id,
          name: row.name,
          division: row.division,
          role: row.role,
          nim: row.nim,
          alias: row.alias,
          lanyardStatus: row.lanyardStatus,
          lanyardNote: null,
          hasPhoto: Boolean(row.photo),
        },
      });
    }

    if (row.lanyardStatus === 'PENDING') {
      return res.json({
        ok: true,
        state: 'PENDING',
        participant: {
          id: row.id,
          name: row.name,
          division: row.division,
          role: row.role,
          nim: row.nim,
          alias: row.alias,
          lanyardStatus: row.lanyardStatus,
          lanyardNote: null,
          hasPhoto: Boolean(row.photo),
        },
      });
    }

    const selectedPhotoOption = row.photoOptions.find((o) => o.isSelected);
    return res.json({
      ok: true,
      state: row.lanyardStatus,
      participant: {
        id: row.id,
        name: row.name,
        division: row.division,
        role: row.role,
        nim: row.nim,
        alias: row.alias,
        bio: sanitizeBio(row.bio),
        email: row.email || '',
        musicTrackId: row.musicTrackId,
        musicTitle: row.musicTitle,
        musicArtist: row.musicArtist,
        musicCoverUrl: row.musicCoverUrl,
        musicPreviewUrl: row.musicPreviewUrl,
        musicDurationMs: row.musicDurationMs,
        musicSource: row.musicSource,
        socials: sanitizeSocials(row.socials) ?? {},
        lanyardStatus: row.lanyardStatus,
        lanyardNote: row.lanyardNote,
        lanyardHighlight: (row.lanyardHighlight || '').trim() || getDefaultHighlightForNim(row.nim) || null,
        hasPhoto: Boolean(row.photo),
        selectedPhotoOptionId: selectedPhotoOption?.id ?? null,
        photoOptions: row.photoOptions.map((o) => ({
          id: o.id,
          label: o.label,
          sortOrder: o.sortOrder,
          isSelected: Boolean(o.isSelected),
        })),
      },
    });
  } catch (err: any) {
    console.error('[PowerPlay Lanyard] Resubmit lookup error:', err);
    return res.status(500).json({ error: 'Gagal memuat data peserta untuk pembayaran ulang.' });
  }
});

// Public submission of lanyard form + payment proof upload
router.post('/lanyard/submit', lanyardSubmitLimiter.check, async (req: Request, res: Response) => {
  try {
    const cfg = await getOrCreateLanyardConfig();
    if (!cfg.isOpen) {
      return res.status(403).json({ error: 'Pendataan lanyard sedang ditutup oleh panitia.' });
    }

    const participantId = Number(req.body?.participantId);
    if (!Number.isInteger(participantId) || participantId <= 0) {
      throw new ValidationError('Pilih nama kamu dari daftar peserta terlebih dahulu.');
    }

    const proof = parseValidatedImage(req.body?.proofBase64, MAX_PROOF_BYTES, 'bukti pembayaran');
    if (!proof) {
      throw new ValidationError('Unggah gambar bukti pembayaran QRIS (JPG, PNG, atau WebP, maks. 5 MB).');
    }

    // Fast payment-only resubmit path (signed resubmitToken keeps ALL saved profile data intact!)
    const rawResubmitToken = typeof req.body?.resubmitToken === 'string' ? req.body.resubmitToken.trim() : '';
    const paymentOnly = req.body?.paymentOnly === true;
    if (paymentOnly && rawResubmitToken) {
      const verifiedPid = verifyLanyardResubmitToken(rawResubmitToken);
      if (!verifiedPid || verifiedPid !== participantId) {
        throw new ValidationError('Tautan pembayaran ulang tidak valid atau tidak sesuai dengan peserta ini.');
      }

      const resubmitted = await prisma.$transaction(async (tx) => {
        const existing = await tx.powerplayParticipant.findUnique({
          where: { id: participantId },
          select: {
            id: true,
            nim: true,
            alias: true,
            name: true,
            division: true,
            email: true,
            lanyardStatus: true,
          },
        });
        if (!existing) {
          throw new ValidationError('Data peserta tidak ditemukan.');
        }
        if (existing.lanyardStatus === 'PAID') {
          throw new ValidationError('Pembayaran lanyard kamu sudah terverifikasi LUNAS.');
        }
        if (existing.lanyardStatus === 'PENDING') {
          throw new ValidationError('Bukti pembayaran kamu sudah dikirim dan sedang menunggu verifikasi panitia.');
        }
        if (!existing.email) {
          throw new ValidationError('Email peserta belum tersimpan. Lengkapi email terlebih dahulu.');
        }

        const updated = await tx.powerplayParticipant.update({
          where: { id: participantId },
          data: {
            lanyardStatus: 'PENDING',
            lanyardNote: null,
            lanyardSubmittedAt: new Date(),
          },
          select: {
            id: true,
            nim: true,
            alias: true,
            name: true,
            division: true,
            email: true,
            lanyardStatus: true,
            lanyardSubmittedAt: true,
          },
        });

        await tx.powerplayLanyardProof.upsert({
          where: { participantId },
          create: {
            participantId,
            mimeType: proof.mimeType,
            content: proof.content,
          },
          update: {
            mimeType: proof.mimeType,
            content: proof.content,
            uploadedAt: new Date(),
          },
        });

        return updated;
      });

      triggerLanyardPrintGenerationAsync(participantId, 'lanyard-resubmit');

      return res.json({
        ok: true,
        submission: resubmitted,
        account: null,
      });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!isValidEmailAddress(email)) {
      throw new ValidationError('Masukkan alamat email yang valid (untuk pengiriman tautan pengaturan profil).');
    }

    const rawAlias = typeof req.body?.alias === 'string' ? req.body.alias : '';
    const alias = normalizeSlug(rawAlias) || null;
    if (alias && !isProfileSlug(alias)) {
      throw new ValidationError('Tautan kustom hanya boleh berisi huruf, angka, dan tanda hubung (-).');
    }

    const bio = sanitizeBio(req.body?.bio);
    const lanyardHighlight = sanitizeLanyardHighlight(req.body?.lanyardHighlight);
    const music = parseMusicFields(req.body);
    const socials = sanitizeSocials(req.body?.socials);
    const uploadedPhoto = parseValidatedImage(req.body?.photoBase64, MAX_PHOTO_BYTES, 'foto profil');
    const rawSelectedOptionId = req.body?.selectedPhotoOptionId;
    const selectedPhotoOptionId =
      rawSelectedOptionId !== undefined && rawSelectedOptionId !== null && rawSelectedOptionId !== ''
        ? Number(rawSelectedOptionId)
        : null;
    if (selectedPhotoOptionId !== null && (!Number.isInteger(selectedPhotoOptionId) || selectedPhotoOptionId <= 0)) {
      throw new ValidationError('Pilihan foto lanyard tidak valid.');
    }

    const txResult = await prisma.$transaction(async (tx) => {
      let photoForFace: { mimeType: string; content: Buffer } | null = null;
      const existing = await tx.powerplayParticipant.findUnique({
        where: { id: participantId },
        select: {
          id: true,
          nim: true,
          alias: true,
          name: true,
          division: true,
          lanyardStatus: true,
          lanyardHighlight: true,
          photo: { select: { participantId: true } },
        },
      });
      if (!existing) {
        throw new ValidationError('Data peserta tidak ditemukan.');
      }
      if (existing.lanyardStatus === 'PAID') {
        throw new ValidationError('Pembayaran lanyard kamu sudah terverifikasi LUNAS. Cek email untuk tautan pengaturan profil.');
      }
      if (existing.lanyardStatus === 'PENDING') {
        throw new ValidationError('Data & bukti pembayaran kamu sudah dikirim dan sedang menunggu verifikasi panitia.');
      }

      const existingPhotoOptions = await tx.powerplayParticipantPhotoOption.findMany({
        where: { participantId },
        select: { id: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });

      const hasNoPanitiaPhoto = !existing.photo && existingPhotoOptions.length === 0;
      const designLockedForParticipant = LANYARD_DESIGN_LOCKED && !hasNoPanitiaPhoto;
      const customPhoto = !designLockedForParticipant && (cfg.allowCustomPhoto || hasNoPanitiaPhoto) ? uploadedPhoto : null;

      if (hasNoPanitiaPhoto && !customPhoto) {
        throw new ValidationError(
          'Foto lanyardmu belum tersedia di sistem panitia. Unggah foto dirimu sesuai referensi dresscode terlebih dahulu.'
        );
      }

      let chosenOption: { id: number; mimeType: string; content: Uint8Array } | null = null;
      if (!designLockedForParticipant && !customPhoto) {
        if (existingPhotoOptions.length > 1 && !selectedPhotoOptionId) {
          throw new ValidationError(
            'Kamu memiliki beberapa pilihan foto. Pilih salah satu foto yang ingin diproses untuk lanyardmu terlebih dahulu.'
          );
        }
        const targetOptionId =
          selectedPhotoOptionId ?? (existingPhotoOptions.length === 1 ? existingPhotoOptions[0].id : null);
        if (targetOptionId !== null) {
          chosenOption = await tx.powerplayParticipantPhotoOption.findFirst({
            where: { id: targetOptionId, participantId },
            select: { id: true, mimeType: true, content: true },
          });
          if (!chosenOption) {
            throw new ValidationError('Pilihan foto tidak sesuai dengan data pesertamu. Muat ulang halaman lalu pilih kembali.');
          }
        }
      }

      const finalAlias = alias ?? existing.alias;
      if (finalAlias && finalAlias === existing.nim) {
        throw new ValidationError('Tautan kustom harus berbeda dari NIM.');
      }

      if (finalAlias) {
        const conflict = await tx.powerplayProfileLink.findFirst({
          where: { slug: finalAlias, participantId: { not: participantId } },
          select: { slug: true },
        });
        if (conflict) {
          throw new ValidationError(`Tautan kustom “/p/${finalAlias}” sudah dipakai peserta lain. Pilih nama tautan lain.`);
        }
      }

      const updated = await tx.powerplayParticipant.update({
        where: { id: participantId },
        data: {
          email,
          alias: finalAlias,
          bio,
          musicTrackId: music.musicTrackId,
          musicTitle: music.musicTitle,
          musicArtist: music.musicArtist,
          musicCoverUrl: music.musicCoverUrl,
          musicPreviewUrl: music.musicPreviewUrl,
          musicDurationMs: music.musicDurationMs,
          musicSource: music.musicSource,
          socials: socials ? socials : Prisma.DbNull,
          lanyardHighlight: designLockedForParticipant ? existing.lanyardHighlight : lanyardHighlight,
          lanyardStatus: 'PENDING',
          lanyardNote: null,
          lanyardSubmittedAt: new Date(),
        },
        select: {
          id: true,
          nim: true,
          alias: true,
          name: true,
          division: true,
          email: true,
          lanyardStatus: true,
          lanyardSubmittedAt: true,
        },
      });

      if (finalAlias) {
        await tx.powerplayProfileLink.createMany({
          data: [{ slug: finalAlias, participantId }],
          skipDuplicates: true,
        });
      }

      if (customPhoto) {
        await tx.powerplayParticipantPhotoOption.updateMany({
          where: { participantId },
          data: { isSelected: false },
        });
        await tx.powerplayParticipantPhoto.upsert({
          where: { participantId },
          create: {
            participantId,
            mimeType: customPhoto.mimeType,
            content: customPhoto.content,
          },
          update: {
            mimeType: customPhoto.mimeType,
            content: customPhoto.content,
          },
        });
        photoForFace = customPhoto;
      } else if (chosenOption) {
        const chosenBuf = Buffer.from(chosenOption.content);
        await tx.powerplayParticipantPhotoOption.updateMany({
          where: { participantId },
          data: { isSelected: false },
        });
        await tx.powerplayParticipantPhotoOption.update({
          where: { id: chosenOption.id },
          data: { isSelected: true },
        });
        await tx.powerplayParticipantPhoto.upsert({
          where: { participantId },
          create: {
            participantId,
            mimeType: chosenOption.mimeType,
            content: chosenBuf,
          },
          update: {
            mimeType: chosenOption.mimeType,
            content: chosenBuf,
          },
        });
        photoForFace = {
          mimeType: chosenOption.mimeType,
          content: chosenBuf,
        };
      }

      await tx.powerplayLanyardProof.upsert({
        where: { participantId },
        create: {
          participantId,
          mimeType: proof.mimeType,
          content: proof.content,
        },
        update: {
          mimeType: proof.mimeType,
          content: proof.content,
          uploadedAt: new Date(),
        },
      });

      return { updated, photoForFace };
    });

    const saved = txResult.updated;
    if (txResult.photoForFace) {
      void extractAndStoreParticipantFace(participantId, txResult.photoForFace.content, txResult.photoForFace.mimeType);
    }

    // Account provisioning & SSO password email are intentionally deferred until Admin confirms (ACC / PAID)
    if (music.musicTrackId && music.musicTitle) {
      void saveAndCacheTrack({
        id: music.musicTrackId,
        source: music.musicSource || undefined,
        title: music.musicTitle,
        artistName: music.musicArtist || 'Unknown Artist',
        coverUrl: music.musicCoverUrl || undefined,
        durationMs: music.musicDurationMs || undefined,
        previewUrl: music.musicPreviewUrl || undefined,
      }).catch(() => {});
    }

    // Automatically render print-ready Depan & Belakang lanyard cards right after submit (even while PENDING)
    triggerLanyardPrintGenerationAsync(participantId, 'lanyard-submit');

    return res.status(201).json({
      ok: true,
      submission: saved,
      account: null,
    });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Tautan kustom sudah digunakan peserta lain.' });
    }
    console.error('[PowerPlay Lanyard] Submit error:', err);
    return res.status(500).json({ error: 'Gagal mengirim data pendataan lanyard. Coba lagi.' });
  }
});

// Admin: list lanyard submissions + QRIS config
router.get('/admin/lanyard', requirePowerplayAdmin, async (_req: PowerplayAdminRequest, res: Response) => {
  try {
    const [cfg, rows] = await Promise.all([
      getOrCreateLanyardConfig(),
      prisma.powerplayParticipant.findMany({
        select: {
          ...PARTICIPANT_SELECT,
          email: true,
          lanyardStatus: true,
          lanyardNote: true,
          lanyardSubmittedAt: true,
          lanyardVerifiedAt: true,
          editToken: true,
          editEmailSentAt: true,
          lanyardProof: { select: { participantId: true, uploadedAt: true } },
        },
        orderBy: [{ lanyardSubmittedAt: 'desc' }, { id: 'desc' }],
      }),
    ]);

    return res.json({
      config: serializeLanyardConfig(cfg),
      participants: rows.map((r) => ({
        ...serializeParticipant(r),
        email: r.email ?? null,
        lanyardStatus: r.lanyardStatus,
        lanyardNote: r.lanyardNote ?? null,
        lanyardSubmittedAt: r.lanyardSubmittedAt ?? null,
        lanyardVerifiedAt: r.lanyardVerifiedAt ?? null,
        hasProof: Boolean(r.lanyardProof),
        proofUploadedAt: r.lanyardProof?.uploadedAt ?? null,
        editToken: r.editToken ?? null,
        editEmailSentAt: r.editEmailSentAt ?? null,
      })),
    });
  } catch (err: any) {
    console.error('[PowerPlay Admin Lanyard] List error:', err);
    return res.status(500).json({ error: 'Gagal memuat data verifikasi lanyard.' });
  }
});

// Admin: update static QRIS & lanyard price/settings
router.put('/admin/lanyard/config', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const body = req.body || {};
    const updateData: any = {};

    if (typeof body.isOpen === 'boolean') updateData.isOpen = body.isOpen;
    if (typeof body.allowCustomPhoto === 'boolean') updateData.allowCustomPhoto = body.allowCustomPhoto;
    if (body.price !== undefined) {
      const price = Math.round(Number(body.price));
      if (!Number.isFinite(price) || price < 0 || price > 10_000_000) {
        throw new ValidationError('Nominal pembayaran tidak valid.');
      }
      updateData.price = price;
    }
    if (typeof body.merchantName === 'string' && body.merchantName.trim()) {
      updateData.merchantName = body.merchantName.trim().slice(0, 120);
    }
    if (typeof body.paymentNote === 'string') {
      updateData.paymentNote = body.paymentNote.trim().slice(0, 500);
    }

    const qrisImg = parseValidatedImage(body.qrisBase64, MAX_PROOF_BYTES, 'gambar QRIS');
    if (qrisImg) {
      updateData.qrisMimeType = qrisImg.mimeType;
      updateData.qrisContent = qrisImg.content;
    } else if (body.removeQris === true) {
      updateData.qrisMimeType = null;
      updateData.qrisContent = null;
    }

    const saved = await prisma.powerplayLanyardConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', ...updateData },
      update: updateData,
    });

    return res.json({ ok: true, config: serializeLanyardConfig(saved) });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    console.error('[PowerPlay Admin Lanyard] Config update error:', err);
    return res.status(500).json({ error: 'Gagal memperbarui konfigurasi QRIS lanyard.' });
  }
});

// Admin: view participant uploaded payment proof binary
router.get('/admin/lanyard/:id/proof', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) return res.status(404).end();
    const proof = await prisma.powerplayLanyardProof.findUnique({
      where: { participantId: Number(rawId) },
      select: { mimeType: true, content: true },
    });
    if (!proof) return res.status(404).end();
    res.setHeader('Content-Type', proof.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(proof.content));
  } catch {
    return res.status(500).end();
  }
});

// Admin: confirm payment as PAID, issue self-service edit token & send email
router.post('/admin/lanyard/:id/confirm', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const [cfg, existing] = await Promise.all([
      getOrCreateLanyardConfig(),
      prisma.powerplayParticipant.findUnique({
        where: { id },
        select: { id: true, nim: true, alias: true, name: true, division: true, email: true, editToken: true },
      }),
    ]);

    if (!existing) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }

    const emailOverride =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().toLowerCase()
        : existing.email;
    if (emailOverride && !isValidEmailAddress(emailOverride)) {
      return res.status(400).json({ error: 'Alamat email peserta tidak valid.' });
    }

    const token = existing.editToken || crypto.randomBytes(24).toString('hex');
    const rawReqOrigin =
      typeof req.body?.siteOrigin === 'string' && /^https?:\/\//i.test(req.body.siteOrigin.trim())
        ? req.body.siteOrigin.trim().replace(/\/+$/, '')
        : '';
    const isLocalOrigin = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(u);
    const configuredSiteOrigin = (POWERPLAY_WEB_ORIGIN || '').replace(/\/+$/, '');
    const siteBase = (
      configuredSiteOrigin && !isLocalOrigin(configuredSiteOrigin)
        ? configuredSiteOrigin
        : rawReqOrigin && !isLocalOrigin(rawReqOrigin)
        ? rawReqOrigin
        : configuredSiteOrigin || rawReqOrigin || 'https://powerplay.my.id'
    ).replace(/\/+$/, '');
    const boothBase = (WEB_ORIGIN || 'https://cam.powerplay.my.id').replace(/\/+$/, '');

    const settingsPath = `/atur/${token}`;
    const settingsUrl = `${siteBase}${settingsPath}`;
    const loginUrl = `${siteBase}/masuk`;
    const photoboothLoginUrl = `${boothBase}/login`;
    const profileUrl = `${siteBase}/p/${existing.alias || existing.nim}`;

    const now = new Date();
    let emailResult: { success: boolean; error?: string } = { success: false, error: 'Peserta belum mengisi email.' };
    let provisionedAccount: { mode: 'created' | 'linked'; email: string; initialPassword: string | null } | null = null;

    if (emailOverride) {
      try {
        const prov = await provisionUnifiedUserForParticipant({
          participantId: id,
          email: emailOverride,
          name: existing.name,
          nim: existing.nim,
          siteBase,
        });
        provisionedAccount = {
          mode: prov.mode,
          email: prov.email,
          initialPassword: prov.initialPassword,
        };
      } catch (provErr) {
        console.warn('[PowerPlay SSO] Confirm provisioning warning:', (provErr as Error)?.message);
      }

      emailResult = await sendPowerplayLanyardApprovedEmail({
        to: emailOverride,
        name: existing.name,
        division: existing.division,
        nim: existing.nim,
        profileUrl,
        settingsUrl,
        loginUrl,
        photoboothLoginUrl,
        initialPassword: provisionedAccount?.initialPassword ?? null,
        price: cfg.price,
      });
    }

    const updated = await prisma.powerplayParticipant.update({
      where: { id },
      data: {
        email: emailOverride ?? existing.email,
        lanyardStatus: 'PAID',
        lanyardNote: null,
        lanyardVerifiedAt: now,
        editToken: token,
        ...(emailResult.success ? { editEmailSentAt: now } : {}),
      },
      select: {
        ...PARTICIPANT_SELECT,
        email: true,
        lanyardStatus: true,
        lanyardVerifiedAt: true,
        editToken: true,
        editEmailSentAt: true,
      },
    });

    await recordAuditLog('POWERPLAY_LANYARD_CONFIRM', {
      userId: req.powerplayAdmin?.userId,
      userEmail: req.powerplayAdmin?.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { participantId: id, email: emailOverride, emailSent: emailResult.success },
    });

    triggerLanyardPrintGenerationAsync(id, 'admin-confirm');

    return res.json({
      ok: true,
      participant: {
        ...serializeParticipant(updated),
        email: updated.email,
        lanyardStatus: updated.lanyardStatus,
        lanyardVerifiedAt: updated.lanyardVerifiedAt,
        editToken: updated.editToken,
        editEmailSentAt: updated.editEmailSentAt,
      },
      settingsPath,
      settingsUrl,
      account: provisionedAccount,
      emailSent: emailResult.success,
      emailError: emailResult.success ? null : emailResult.error || null,
    });
  } catch (err: any) {
    console.error('[PowerPlay Admin Lanyard] Confirm error:', err);
    return res.status(500).json({ error: 'Gagal mengonfirmasi pembayaran.' });
  }
});

// Admin: reject payment proof with optional reason note + send direct resubmit email
router.post('/admin/lanyard/:id/reject', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const existing = await prisma.powerplayParticipant.findUnique({
      where: { id },
      select: { id: true, name: true, division: true, nim: true, email: true },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }

    const note =
      typeof req.body?.note === 'string' && req.body.note.trim()
        ? req.body.note.trim().slice(0, 300)
        : 'Bukti pembayaran belum valid. Silakan unggah ulang bukti transfer yang jelas.';

    const updated = await prisma.powerplayParticipant.update({
      where: { id },
      data: {
        lanyardStatus: 'REJECTED',
        lanyardNote: note,
      },
      select: { id: true, lanyardStatus: true, lanyardNote: true },
    });

    const cfg = await getOrCreateLanyardConfig();
    const siteBase = resolveProductionSiteBase(req.body?.siteOrigin);
    const resubmitToken = createLanyardResubmitToken(id);
    const resubmitUrl = `${siteBase}/lanyard?resubmit=${encodeURIComponent(resubmitToken)}`;

    let emailResult: { success: boolean; error?: string } = {
      success: false,
      error: 'Peserta belum memiliki alamat email terdaftar.',
    };
    if (existing.email) {
      emailResult = await sendPowerplayLanyardRejectedEmail({
        to: existing.email,
        name: existing.name,
        division: existing.division,
        nim: existing.nim,
        reason: note,
        resubmitUrl,
        price: cfg.price,
      });
    }

    await recordAuditLog('POWERPLAY_LANYARD_REJECT', {
      userId: req.powerplayAdmin?.userId,
      userEmail: req.powerplayAdmin?.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: {
        participantId: id,
        email: existing.email,
        note,
        emailSent: emailResult.success,
      },
    });

    return res.json({
      ok: true,
      participant: updated,
      resubmitUrl,
      emailSent: emailResult.success,
      emailError: emailResult.success ? null : emailResult.error || null,
    });
  } catch (err: any) {
    console.error('[PowerPlay Admin Lanyard] Reject error:', err);
    return res.status(500).json({ error: 'Gagal menolak pembayaran.' });
  }
});

// =========================================================================
// AUTHENTICATED PERSONAL ACCOUNT ENDPOINTS (/api/powerplay/me)
// Role-based: EVERY logged-in user (ATTENDEE / ORGANIZER / ADMIN) accesses ONLY their own profile!
// =========================================================================

router.get('/me', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
        hasScannedFace: true,
        isEmailVerified: true,
        createdAt: true,
      },
    });
    if (!user) {
      return res.status(401).json({ error: 'Sesi pengguna tidak ditemukan.' });
    }

    // Find linked participant strictly by userId (or auto-link by verified email if unlinked)
    let participant = await prisma.powerplayParticipant.findFirst({
      where: { userId: user.id },
      select: {
        ...PARTICIPANT_SELECT,
        email: true,
        lanyardStatus: true,
        lanyardNote: true,
        lanyardSubmittedAt: true,
        lanyardVerifiedAt: true,
      },
    });

    if (!participant && user.email) {
      const byEmail = await prisma.powerplayParticipant.findFirst({
        where: { email: { equals: user.email, mode: 'insensitive' }, userId: null },
        select: { id: true },
      });
      if (byEmail) {
        participant = await prisma.powerplayParticipant.update({
          where: { id: byEmail.id },
          data: { userId: user.id },
          select: {
            ...PARTICIPANT_SELECT,
            email: true,
            lanyardStatus: true,
            lanyardNote: true,
            lanyardSubmittedAt: true,
            lanyardVerifiedAt: true,
          },
        });
        void syncParticipantFaceEmbeddingToUser(byEmail.id, user.id);
      }
    }

    return res.json({
      user,
      participant: participant
        ? {
            ...serializeParticipant(participant),
            email: participant.email ?? user.email,
            lanyardStatus: participant.lanyardStatus,
            lanyardNote: participant.lanyardNote ?? null,
            lanyardSubmittedAt: participant.lanyardSubmittedAt ?? null,
            lanyardVerifiedAt: participant.lanyardVerifiedAt ?? null,
          }
        : null,
    });
  } catch (err: any) {
    console.error('[PowerPlay Me] Fetch error:', err);
    return res.status(500).json({ error: 'Gagal memuat data akun.' });
  }
});

router.put('/me', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }

    const existing = await prisma.powerplayParticipant.findFirst({
      where: { userId },
      select: { id: true },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Profil kartu lanyard belum tertaut ke akun ini.' });
    }

    // Strictly allow editing ONLY own bio, music*, and socials — Name, Photo, Division, NIM & URL stay locked!
    const bio = sanitizeBio(req.body?.bio);
    const lanyardHighlight = sanitizeLanyardHighlight(req.body?.lanyardHighlight);
    const music = parseMusicFields(req.body);
    const socials = sanitizeSocials(req.body?.socials);

    const updated = await prisma.powerplayParticipant.update({
      where: { id: existing.id },
      data: {
        bio,
        musicTrackId: music.musicTrackId,
        musicTitle: music.musicTitle,
        musicArtist: music.musicArtist,
        musicCoverUrl: music.musicCoverUrl,
        musicPreviewUrl: music.musicPreviewUrl,
        musicDurationMs: music.musicDurationMs,
        musicSource: music.musicSource,
        socials: socials ? socials : Prisma.DbNull,
      },
      select: {
        ...PARTICIPANT_SELECT,
        email: true,
        lanyardStatus: true,
        lanyardNote: true,
        lanyardSubmittedAt: true,
        lanyardVerifiedAt: true,
      },
    });

    if (music.musicTrackId && music.musicTitle) {
      void saveAndCacheTrack({
        id: music.musicTrackId,
        source: music.musicSource || undefined,
        title: music.musicTitle,
        artistName: music.musicArtist || 'Unknown Artist',
        coverUrl: music.musicCoverUrl || undefined,
        durationMs: music.musicDurationMs || undefined,
        previewUrl: music.musicPreviewUrl || undefined,
      }).catch(() => {});
    }

    return res.json({
      ok: true,
      participant: {
        ...serializeParticipant(updated),
        email: updated.email ?? null,
        lanyardStatus: updated.lanyardStatus,
        lanyardNote: updated.lanyardNote ?? null,
        lanyardSubmittedAt: updated.lanyardSubmittedAt ?? null,
        lanyardVerifiedAt: updated.lanyardVerifiedAt ?? null,
      },
    });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    console.error('[PowerPlay Me] Update error:', err);
    return res.status(500).json({ error: 'Gagal menyimpan perubahan profil.' });
  }
});

// =========================================================================
// SELF-SERVICE PARTICIPANT SETTINGS (/atur/[token])
// Allows editing ONLY music, socials & bio — locks Name, Photo, Division, NIM & URL!
// =========================================================================

router.get('/self/:token', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{32,96}$/i.test(token)) {
      return res.status(404).json({ error: 'Tautan pengaturan profil tidak valid.' });
    }

    const row = await prisma.powerplayParticipant.findUnique({
      where: { editToken: token },
      select: {
        ...PARTICIPANT_SELECT,
        email: true,
        lanyardStatus: true,
        lanyardVerifiedAt: true,
      },
    });

    if (!row || row.lanyardStatus !== 'PAID') {
      return res.status(404).json({ error: 'Tautan pengaturan tidak ditemukan atau pembayaran belum terverifikasi.' });
    }

    return res.json({
      participant: {
        ...serializeParticipant(row),
        email: row.email ?? null,
        lanyardStatus: row.lanyardStatus,
        lanyardVerifiedAt: row.lanyardVerifiedAt,
      },
    });
  } catch (err: any) {
    console.error('[PowerPlay Self] Fetch error:', err);
    return res.status(500).json({ error: 'Gagal memuat pengaturan profil.' });
  }
});

router.put('/self/:token', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{32,96}$/i.test(token)) {
      return res.status(404).json({ error: 'Tautan pengaturan profil tidak valid.' });
    }

    const existing = await prisma.powerplayParticipant.findUnique({
      where: { editToken: token },
      select: { id: true, lanyardStatus: true },
    });
    if (!existing || existing.lanyardStatus !== 'PAID') {
      return res.status(404).json({ error: 'Tautan pengaturan tidak aktif.' });
    }

    // STRICTLY allow only bio, music*, and socials — Name, Photo, Division, NIM & URL are locked!
    const bio = sanitizeBio(req.body?.bio);
    const lanyardHighlight = sanitizeLanyardHighlight(req.body?.lanyardHighlight);
    const music = parseMusicFields(req.body);
    const socials = sanitizeSocials(req.body?.socials);

    const updated = await prisma.powerplayParticipant.update({
      where: { id: existing.id },
      data: {
        bio,
        musicTrackId: music.musicTrackId,
        musicTitle: music.musicTitle,
        musicArtist: music.musicArtist,
        musicCoverUrl: music.musicCoverUrl,
        musicPreviewUrl: music.musicPreviewUrl,
        musicDurationMs: music.musicDurationMs,
        musicSource: music.musicSource,
        socials: socials ? socials : Prisma.DbNull,
      },
      select: {
        ...PARTICIPANT_SELECT,
        email: true,
        lanyardStatus: true,
        lanyardVerifiedAt: true,
      },
    });

    if (music.musicTrackId && music.musicTitle) {
      void saveAndCacheTrack({
        id: music.musicTrackId,
        source: music.musicSource || undefined,
        title: music.musicTitle,
        artistName: music.musicArtist || 'Unknown Artist',
        coverUrl: music.musicCoverUrl || undefined,
        durationMs: music.musicDurationMs || undefined,
        previewUrl: music.musicPreviewUrl || undefined,
      }).catch(() => {});
    }

    return res.json({
      ok: true,
      participant: {
        ...serializeParticipant(updated),
        email: updated.email ?? null,
        lanyardStatus: updated.lanyardStatus,
        lanyardVerifiedAt: updated.lanyardVerifiedAt,
      },
    });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    console.error('[PowerPlay Self] Update error:', err);
    return res.status(500).json({ error: 'Gagal menyimpan perubahan profil.' });
  }
});

// =========================================================================
// ADMIN PARTICIPANT CRUD ENDPOINTS
// =========================================================================

router.get('/admin/participants', requirePowerplayAdmin, async (_req: PowerplayAdminRequest, res: Response) => {
  try {
    const [rows, lanyardConfig] = await Promise.all([
      prisma.powerplayParticipant.findMany({
        select: {
          ...PARTICIPANT_SELECT,
          email: true,
          lanyardStatus: true,
          lanyardNote: true,
          lanyardSubmittedAt: true,
          lanyardVerifiedAt: true,
          userId: true,
          lanyardProof: { select: { participantId: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      prisma.powerplayLanyardConfig.findUnique({ where: { id: 'default' } }).catch(() => null),
    ]);

    const participants = rows.map((row) => ({
      ...serializeParticipant(row),
      email: row.email ?? null,
      lanyardStatus: row.lanyardStatus || 'UNPAID',
      lanyardNote: row.lanyardNote ?? null,
      lanyardSubmittedAt: row.lanyardSubmittedAt ? row.lanyardSubmittedAt.toISOString() : null,
      lanyardVerifiedAt: row.lanyardVerifiedAt ? row.lanyardVerifiedAt.toISOString() : null,
      hasLanyardProof: Boolean(row.lanyardProof),
      hasUserAccount: Boolean(row.userId),
    }));

    return res.json({
      participants,
      lanyardPrice: lanyardConfig?.price ?? 15000,
    });
  } catch (err: any) {
    console.error('[PowerPlay Admin] List error:', err);
    return res.status(500).json({ error: 'Gagal memuat daftar peserta.' });
  }
});

router.get('/admin/participants/:id', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const row = await prisma.powerplayParticipant.findUnique({
      where: { id },
      select: PARTICIPANT_SELECT,
    });
    if (!row) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    return res.json({ participant: serializeParticipant(row) });
  } catch (err: any) {
    console.error('[PowerPlay Admin] Detail error:', err);
    return res.status(500).json({ error: 'Gagal memuat detail peserta.' });
  }
});

router.post('/admin/participants', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const input = validateParticipantBody(req.body);
    const photo = parseValidatedPhoto(req.body?.photoBase64);
    const slugs = input.alias ? [input.nim, input.alias] : [input.nim];

    const created = await prisma.$transaction(async (tx) => {
      const conflicts = await tx.powerplayProfileLink.findMany({
        where: { slug: { in: slugs } },
        select: { slug: true },
      });
      if (conflicts.length > 0) {
        throw new ValidationError(`Tautan “${conflicts[0].slug}” sudah digunakan peserta lain.`);
      }

      const participant = await tx.powerplayParticipant.create({
        data: {
          nim: input.nim,
          alias: input.alias,
          name: input.name,
          division: input.division,
          role: input.role,
          bio: input.bio,
          musicTrackId: input.musicTrackId,
          musicTitle: input.musicTitle,
          musicArtist: input.musicArtist,
          musicCoverUrl: input.musicCoverUrl,
          musicPreviewUrl: input.musicPreviewUrl,
          musicDurationMs: input.musicDurationMs,
          musicSource: input.musicSource,
          socials: input.socials ? input.socials : Prisma.DbNull,
        },
      });

      await tx.powerplayProfileLink.createMany({
        data: slugs.map((slug) => ({ slug, participantId: participant.id })),
        skipDuplicates: true,
      });

      if (photo) {
        await tx.powerplayParticipantPhoto.create({
          data: {
            participantId: participant.id,
            mimeType: photo.mimeType,
            content: photo.content,
          },
        });
      }

      return tx.powerplayParticipant.findUniqueOrThrow({
        where: { id: participant.id },
        select: PARTICIPANT_SELECT,
      });
    });

    if (photo) {
      void extractAndStoreParticipantFace(created.id, photo.content, photo.mimeType);
    }
    if (input.musicTrackId && input.musicTitle) {
      void saveAndCacheTrack({
        id: input.musicTrackId,
        source: input.musicSource || undefined,
        title: input.musicTitle,
        artistName: input.musicArtist || 'Unknown Artist',
        coverUrl: input.musicCoverUrl || undefined,
        durationMs: input.musicDurationMs || undefined,
        previewUrl: input.musicPreviewUrl || undefined,
      }).catch(() => {});
    }

    return res.status(201).json({ participant: serializeParticipant(created) });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'NIM atau tautan sudah digunakan peserta lain.' });
    }
    console.error('[PowerPlay Admin] Create error:', err);
    return res.status(500).json({ error: 'Data belum tersimpan. Coba lagi.' });
  }
});

router.put('/admin/participants/:id', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const input = validateParticipantBody(req.body);
    const photo = parseValidatedPhoto(req.body?.photoBase64);
    const removePhoto = Boolean(req.body?.removePhoto);
    const slugs = input.alias ? [input.nim, input.alias] : [input.nim];

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.powerplayParticipant.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!existing) {
        throw new ValidationError('Peserta tidak ditemukan.');
      }

      const conflicts = await tx.powerplayProfileLink.findMany({
        where: {
          slug: { in: slugs },
          participantId: { not: id },
        },
        select: { slug: true },
      });
      if (conflicts.length > 0) {
        throw new ValidationError(`Tautan “${conflicts[0].slug}” sudah digunakan peserta lain.`);
      }

      await tx.powerplayParticipant.update({
        where: { id },
        data: {
          nim: input.nim,
          alias: input.alias,
          name: input.name,
          division: input.division,
          role: input.role,
          bio: input.bio,
          musicTrackId: input.musicTrackId,
          musicTitle: input.musicTitle,
          musicArtist: input.musicArtist,
          musicCoverUrl: input.musicCoverUrl,
          musicPreviewUrl: input.musicPreviewUrl,
          musicDurationMs: input.musicDurationMs,
          musicSource: input.musicSource,
          socials: input.socials ? input.socials : Prisma.DbNull,
        },
      });

      // Keep historical QR slugs intact while adding any newly changed NIM/alias
      await tx.powerplayProfileLink.createMany({
        data: slugs.map((slug) => ({ slug, participantId: id })),
        skipDuplicates: true,
      });

      if (photo) {
        await tx.powerplayParticipantPhoto.upsert({
          where: { participantId: id },
          create: {
            participantId: id,
            mimeType: photo.mimeType,
            content: photo.content,
          },
          update: {
            mimeType: photo.mimeType,
            content: photo.content,
          },
        });
      } else if (removePhoto) {
        await tx.powerplayParticipantPhoto.deleteMany({
          where: { participantId: id },
        });
      }

      return tx.powerplayParticipant.findUniqueOrThrow({
        where: { id },
        select: PARTICIPANT_SELECT,
      });
    });

    if (photo) {
      void extractAndStoreParticipantFace(id, photo.content, photo.mimeType);
    } else if (removePhoto) {
      void clearParticipantFaceEmbedding(id);
    }
    if (input.musicTrackId && input.musicTitle) {
      void saveAndCacheTrack({
        id: input.musicTrackId,
        source: input.musicSource || undefined,
        title: input.musicTitle,
        artistName: input.musicArtist || 'Unknown Artist',
        coverUrl: input.musicCoverUrl || undefined,
        durationMs: input.musicDurationMs || undefined,
        previewUrl: input.musicPreviewUrl || undefined,
      }).catch(() => {});
    }

    // Refresh auto-generated lanyard card if participant already submitted/paid
    void prisma.powerplayParticipant
      .findUnique({ where: { id }, select: { lanyardStatus: true } })
      .then((row) => {
        if (row && (row.lanyardStatus === 'PENDING' || row.lanyardStatus === 'PAID')) {
          triggerLanyardPrintGenerationAsync(id, 'admin-update');
        }
      })
      .catch(() => {});

    return res.json({ participant: serializeParticipant(updated) });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      const status = err.message === 'Peserta tidak ditemukan.' ? 404 : 400;
      return res.status(status).json({ error: err.message });
    }
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'NIM atau tautan sudah digunakan peserta lain.' });
    }
    console.error('[PowerPlay Admin] Update error:', err);
    return res.status(500).json({ error: 'Data belum tersimpan. Coba lagi.' });
  }
});

router.delete('/admin/participants/:id', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const existing = await prisma.powerplayParticipant.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }

    await prisma.powerplayParticipant.delete({ where: { id } });
    return res.json({ ok: true });
  } catch (err: any) {
    console.error('[PowerPlay Admin] Delete error:', err);
    return res.status(500).json({ error: 'Gagal menghapus peserta.' });
  }
});

// =========================================================================
// AUTOMATED LANYARD PRINT CARDS (lanyard.png + card/<NIM3>_<Nama>/Depan & Belakang)
// =========================================================================

router.get('/admin/lanyard-print/status', requirePowerplayAdmin, async (_req: PowerplayAdminRequest, res: Response) => {
  try {
    return res.json({ ok: true, ...listGeneratedPrintSummary() });
  } catch (err: any) {
    console.error('[LanyardPrint] Status error:', err);
    return res.status(500).json({ error: 'Gagal membaca status kartu cetak lanyard.' });
  }
});

router.post('/admin/lanyard-print/generate', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const singleId = Number(req.body?.participantId);
    if (Number.isInteger(singleId) && singleId > 0) {
      const result = await generateLanyardPrintForParticipant(singleId);
      return res.json({ ok: true, result });
    }

    const scope = String(req.body?.scope || 'submitted').toLowerCase();
    const where =
      scope === 'all'
        ? {}
        : scope === 'paid'
        ? { lanyardStatus: 'PAID' }
        : { lanyardStatus: { in: ['PENDING', 'PAID'] } };

    const targets = await prisma.powerplayParticipant.findMany({
      where,
      select: { id: true },
      orderBy: { nim: 'asc' },
    });

    const summary = await generateBatchLanyardPrintCards(targets.map((t) => t.id));
    return res.json({ ok: true, scope, ...summary, printDir: listGeneratedPrintSummary() });
  } catch (err: any) {
    console.error('[LanyardPrint] Generate error:', err);
    return res.status(500).json({ error: err?.message || 'Gagal merender kartu cetak lanyard.' });
  }
});

router.get('/admin/lanyard-print/zip', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawStatus = String(req.query?.status || 'SUBMITTED').trim().toUpperCase();
    const rawDivision = String(req.query?.division || '').trim();
    const quality = String(req.query?.quality || 'standard').trim().toLowerCase() === 'ultramax' ? 'ultramax' : 'standard';

    const where: any = {};
    if (rawStatus === 'SUBMITTED') {
      where.lanyardStatus = { in: ['PENDING', 'PAID'] };
    } else if (rawStatus === 'PAID' || rawStatus === 'PENDING' || rawStatus === 'REJECTED' || rawStatus === 'UNPAID') {
      where.lanyardStatus = rawStatus;
    }
    if (rawDivision && rawDivision.toLowerCase() !== 'all') {
      where.division = rawDivision;
    }

    const participants = await prisma.powerplayParticipant.findMany({
      where,
      select: { id: true, nim: true, name: true },
      orderBy: [{ nim: 'asc' }],
    });

    if (participants.length === 0) {
      return res.status(404).json({ error: 'Belum ada peserta pada filter ini untuk diekspor.' });
    }

    const parts = [quality === 'ultramax' ? 'kartu-cetak-ultramax-powerplay' : 'kartu-siap-cetak-powerplay'];
    if (rawStatus && rawStatus !== 'ALL') parts.push(rawStatus.toLowerCase());
    if (rawDivision && rawDivision.toLowerCase() !== 'all') {
      parts.push(rawDivision.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    }
    const zipFileName = `${parts.join('-')}.zip`;
    const isAllUnfiltered = rawStatus === 'ALL' && (!rawDivision || rawDivision.toLowerCase() === 'all');

    await streamLanyardPrintZip(res, participants, zipFileName, { quality, isAllUnfiltered });
  } catch (err: any) {
    console.error('[LanyardPrint] ZIP error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: err?.message || 'Gagal membuat ZIP kartu cetak lanyard.' });
    }
  }
});

router.patch('/admin/lanyard-print/:id/highlight', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[1-9]\d{0,9}$/.test(rawId)) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }
    const id = Number(rawId);
    const existing = await prisma.powerplayParticipant.findUnique({
      where: { id },
      select: { id: true, nim: true, name: true },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    }

    const parsed = sanitizeLanyardHighlight(req.body?.lanyardHighlight);
    await prisma.powerplayParticipant.update({
      where: { id },
      data: { lanyardHighlight: parsed },
    });

    const result = await generateLanyardPrintForParticipant(id);
    const effectiveHighlight = parsed || getDefaultHighlightForNim(existing.nim) || null;
    return res.json({
      ok: true,
      participantId: id,
      lanyardHighlight: effectiveHighlight,
      result,
    });
  } catch (err: any) {
    console.error('[LanyardPrint] Update highlight error:', err);
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui highlight nama lanyard.' });
  }
});

router.get('/admin/lanyard-print/:id/:side', requirePowerplayAdmin, async (req: PowerplayAdminRequest, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    const side = req.params.side === 'back' ? 'back' : req.params.side === 'front' ? 'front' : null;
    if (!/^[1-9]\d{0,9}$/.test(rawId) || !side) {
      return res.status(404).end();
    }
    const forceRefresh = req.query?.refresh === '1';
    const quality = String(req.query?.quality || 'standard').trim().toLowerCase() === 'ultramax' ? 'ultramax' : 'standard';
    const { filePath, fileName } = await getOrGenerateParticipantCardFile(Number(rawId), side, forceRefresh, quality);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    if (req.query?.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    }
    return res.sendFile(filePath);
  } catch (err: any) {
    console.error('[LanyardPrint] Serve card error:', err);
    return res.status(500).json({ error: 'Gagal memuat file kartu cetak.' });
  }
});

export default router;

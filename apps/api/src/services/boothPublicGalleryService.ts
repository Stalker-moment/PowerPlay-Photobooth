import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { Request, Response } from 'express';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR } from '../config.js';
import {
  generateBoomerangMp4,
  getSessionStoragePaths,
  transcodeToIosMp4,
} from './boothSessionService.js';
import { ensureStorageDirs, processPhotoMedia, processVideoMedia } from './storage.js';
import { recordAuditLog } from './systemService.js';

const require = createRequire(import.meta.url);
const archiverPkg: any = require('archiver');

export type PublicPreset = 'strip' | 'strip_video' | 'all' | 'custom';
export type PublicSyncMode = 'replace' | 'add' | 'remove';

export interface AvailableSessionAsset {
  key: string;
  label: string;
  type: 'PHOTO' | 'VIDEO';
  sourcePath: string;
  ext: string;
  mimeType: string;
  filenameInGallery: string;
}

export interface StoredPublicAssetEntry {
  mediaId: number;
  publishedAt: string;
}

export interface SessionPublicGalleryMetadata {
  publishedAt?: string | null;
  publishedBy?: string | null;
  assets?: Record<string, StoredPublicAssetEntry>;
}

export interface PublicGallerySummary {
  isPublic: boolean;
  publishedCount: number;
  publishedMediaIds: number[];
  publishedAssetKeys: string[];
  publishedAt: string | null;
  availableAssets: Array<{
    key: string;
    label: string;
    type: 'PHOTO' | 'VIDEO';
    isPublic: boolean;
    mediaId: number | null;
  }>;
}

function formatSessionTimestampForName(createdAt: Date): string {
  // Shift to Asia/Jakarta (UTC+7) cleanly without locale edge cases
  const wib = new Date(createdAt.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}${mm}${dd}_${hh}${mi}`;
}

function slugPart(raw: string | undefined | null, fallback = 'booth'): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return cleaned || fallback;
}

function getSafeFilename(raw: string): string | null {
  const base = path.basename(raw || '');
  if (!base || base !== raw || !/^[a-zA-Z0-9_.-]+$/.test(base)) {
    return null;
  }
  return base;
}

/**
 * Inspects a booth session directory and lists all publishable high-res assets cleanly.
 */
export function resolveSessionAvailableAssets(params: {
  sessionId: string;
  eventSlug: string;
  style?: string;
  createdAt: Date;
  metadata?: any;
}): AvailableSessionAsset[] {
  const { sessionId, eventSlug, style, createdAt, metadata } = params;
  const paths = getSessionStoragePaths(eventSlug, sessionId);
  const savedFiles = metadata?.files || {};
  const assets: AvailableSessionAsset[] = [];

  const stamp = formatSessionTimestampForName(createdAt);
  const styleSlug = slugPart(style, 'signature');
  const shortSid = slugPart(sessionId.slice(-6), 'sess');
  const baseDisplayName = `CAM_${stamp}_${styleSlug}_${shortSid}`;

  // 1. Final Framed Strip PNG
  const stripPath = path.join(paths.finalDir, 'strip.png');
  if (fs.existsSync(stripPath)) {
    assets.push({
      key: 'strip',
      label: 'Strip Final (PNG)',
      type: 'PHOTO',
      sourcePath: stripPath,
      ext: '.png',
      mimeType: 'image/png',
      filenameInGallery: `Photobooth/${baseDisplayName}_strip.png`,
    });
  }

  // 2. Final Video Strip MP4 (prefer pre-transcoded iOS MP4, fall back to strip.mp4 / strip.webm)
  const videoCandidates = ['strip_ios.mp4', 'strip.mp4', 'strip.webm']
    .map((f) => path.join(paths.finalDir, f))
    .find((p) => fs.existsSync(p));
  if (videoCandidates) {
    assets.push({
      key: 'video',
      label: 'Video Strip (MP4)',
      type: 'VIDEO',
      sourcePath: videoCandidates,
      ext: path.extname(videoCandidates).toLowerCase() === '.webm' ? '.webm' : '.mp4',
      mimeType: path.extname(videoCandidates).toLowerCase() === '.webm' ? 'video/webm' : 'video/mp4',
      filenameInGallery: `Photobooth/${baseDisplayName}_video.mp4`,
    });
  }

  // 3. Final Boomerang MP4 (exists on disk OR derivable on-demand from video strip)
  const boomerangPath = path.join(paths.finalDir, 'strip_boomerang.mp4');
  if (fs.existsSync(boomerangPath) || Boolean(videoCandidates)) {
    assets.push({
      key: 'boomerang',
      label: 'Boomerang (MP4)',
      type: 'VIDEO',
      sourcePath: boomerangPath,
      ext: '.mp4',
      mimeType: 'video/mp4',
      filenameInGallery: `Photobooth/${baseDisplayName}_boomerang.mp4`,
    });
  }

  // 4. Individual Still Takes (prefer filtered takes if saved, else unfiltered)
  let diskRawFiles: string[] = [];
  try {
    if (fs.existsSync(paths.rawDir)) {
      diskRawFiles = fs.readdirSync(paths.rawDir).sort();
    }
  } catch {}

  const filteredStills: string[] =
    Array.isArray(savedFiles.rawStillsFiltered) && savedFiles.rawStillsFiltered.length > 0
      ? savedFiles.rawStillsFiltered
      : diskRawFiles.filter((f) => (f.endsWith('.jpg') || f.endsWith('.png') || f.endsWith('.webp')) && f.includes('_filtered'));
  const plainStills: string[] =
    Array.isArray(savedFiles.rawStills) && savedFiles.rawStills.length > 0
      ? savedFiles.rawStills
      : diskRawFiles.filter((f) => (f.endsWith('.jpg') || f.endsWith('.png') || f.endsWith('.webp')) && !f.includes('_filtered'));

  const chosenStills = filteredStills.length > 0 ? filteredStills : plainStills;
  chosenStills.forEach((rawName, idx) => {
    const safeName = getSafeFilename(rawName);
    if (!safeName) return;
    const fullPath = path.join(paths.rawDir, safeName);
    if (!fs.existsSync(fullPath)) return;
    const ext = path.extname(safeName).toLowerCase() || '.jpg';
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    assets.push({
      key: `raw:${safeName}`,
      label: `Foto Satuan #${idx + 1}`,
      type: 'PHOTO',
      sourcePath: fullPath,
      ext,
      mimeType,
      filenameInGallery: `Photobooth/${baseDisplayName}_pose-${idx + 1}${ext}`,
    });
  });

  // 5. Individual Live Video Clips
  const filteredVideos: string[] =
    Array.isArray(savedFiles.rawVideosFiltered) && savedFiles.rawVideosFiltered.length > 0
      ? savedFiles.rawVideosFiltered
      : diskRawFiles.filter((f) => (f.endsWith('.mp4') || f.endsWith('.webm')) && f.includes('_filtered'));
  const plainVideos: string[] =
    Array.isArray(savedFiles.rawVideos) && savedFiles.rawVideos.length > 0
      ? savedFiles.rawVideos
      : diskRawFiles.filter((f) => (f.endsWith('.mp4') || f.endsWith('.webm')) && !f.includes('_filtered'));

  const chosenVideos = filteredVideos.length > 0 ? filteredVideos : plainVideos;
  chosenVideos.forEach((rawName, idx) => {
    const safeName = getSafeFilename(rawName);
    if (!safeName) return;
    const iosName = safeName.endsWith('_ios.mp4') ? safeName : safeName.replace(/\.(webm|mp4)$/i, '_ios.mp4');
    const iosPath = path.join(paths.rawDir, iosName);
    const fallbackPath = path.join(paths.rawDir, safeName);
    const resolvedPath = fs.existsSync(iosPath) ? iosPath : fs.existsSync(fallbackPath) ? fallbackPath : null;
    if (!resolvedPath) return;
    const actualName = path.basename(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase() === '.webm' ? '.webm' : '.mp4';
    assets.push({
      key: `rawVideo:${actualName}`,
      label: `Klip Live #${idx + 1}`,
      type: 'VIDEO',
      sourcePath: resolvedPath,
      ext,
      mimeType: ext === '.webm' ? 'video/webm' : 'video/mp4',
      filenameInGallery: `Photobooth/${baseDisplayName}_clip-${idx + 1}${ext}`,
    });
  });

  return assets;
}

/**
 * Builds public gallery visibility summary for GET /api/booth/history against live Media IDs.
 */
export function buildPublicGallerySummary(params: {
  availableAssets: AvailableSessionAsset[];
  metadata?: any;
  liveMediaIds: Set<number>;
}): PublicGallerySummary {
  const { availableAssets, metadata, liveMediaIds } = params;
  const pubMeta: SessionPublicGalleryMetadata = metadata?.publicGallery || {};
  const storedAssets = pubMeta.assets && typeof pubMeta.assets === 'object' ? pubMeta.assets : {};

  const publishedAssetKeys: string[] = [];
  const publishedMediaIds: number[] = [];

  for (const [key, entry] of Object.entries(storedAssets)) {
    const mid = Number(entry?.mediaId);
    if (Number.isInteger(mid) && mid > 0 && liveMediaIds.has(mid)) {
      publishedAssetKeys.push(key);
      publishedMediaIds.push(mid);
    }
  }

  const publishedSet = new Set(publishedAssetKeys);
  return {
    isPublic: publishedMediaIds.length > 0,
    publishedCount: publishedMediaIds.length,
    publishedMediaIds,
    publishedAssetKeys,
    publishedAt: publishedMediaIds.length > 0 ? pubMeta.publishedAt || null : null,
    availableAssets: availableAssets.map((a) => {
      const entry = storedAssets[a.key];
      const mediaId =
        entry && Number.isInteger(Number(entry.mediaId)) && liveMediaIds.has(Number(entry.mediaId))
          ? Number(entry.mediaId)
          : null;
      return {
        key: a.key,
        label: a.label,
        type: a.type,
        isPublic: publishedSet.has(a.key),
        mediaId,
      };
    }),
  };
}

/**
 * Safely deletes a published Media row and ONLY its derived files under ORIGINALS_DIR / PREVIEWS_DIR / THUMBNAILS_DIR.
 * Original session claim assets under storage/events/<slug>/sessions/... remain 100% untouched.
 */
async function unpublishMediaRecord(mediaId: number): Promise<void> {
  const existing = await prisma.media.findUnique({
    where: { id: mediaId },
    select: { id: true, thumbnailUrl: true, previewUrl: true, originalFilename: true },
  });
  if (!existing) return;

  await prisma.media.delete({ where: { id: mediaId } });

  const tryUnlink = (dir: string, urlOrFile?: string | null) => {
    if (!urlOrFile) return;
    const base = path.basename(urlOrFile.split('?')[0]);
    if (!base) return;
    const target = path.join(dir, base);
    try {
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {}
  };

  tryUnlink(THUMBNAILS_DIR, existing.thumbnailUrl);
  if (existing.previewUrl && existing.previewUrl.includes('/preview/')) {
    tryUnlink(PREVIEWS_DIR, existing.previewUrl);
  }
  if (existing.originalFilename) {
    tryUnlink(ORIGINALS_DIR, existing.originalFilename);
  }
}

async function publishAssetToGallery(params: {
  asset: AvailableSessionAsset;
  eventId: string;
  sessionId: string;
  eventSlug: string;
}): Promise<number> {
  ensureStorageDirs();
  const { asset, eventId, sessionId, eventSlug } = params;
  const paths = getSessionStoragePaths(eventSlug, sessionId);

  let sourcePath = asset.sourcePath;
  let ext = asset.ext;
  let mimeType = asset.mimeType;

  // Ensure any .webm final/raw video is transcoded to iOS-compatible MP4 before publishing
  if (asset.type === 'VIDEO' && ext === '.webm') {
    const dir = path.dirname(sourcePath);
    const stem = path.basename(sourcePath, '.webm');
    const mp4Path = path.join(dir, `${stem}_ios.mp4`);
    if (await transcodeToIosMp4(sourcePath, mp4Path)) {
      sourcePath = mp4Path;
      ext = '.mp4';
      mimeType = 'video/mp4';
    }
  } else if (asset.key === 'boomerang' && !fs.existsSync(sourcePath)) {
    const srcVideo = ['strip_ios.mp4', 'strip.mp4', 'strip.webm']
      .map((f) => path.join(paths.finalDir, f))
      .find((p) => fs.existsSync(p));
    if (srcVideo && (await generateBoomerangMp4(srcVideo, sourcePath))) {
      ext = '.mp4';
      mimeType = 'video/mp4';
    }
  }

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Berkas sesi tidak ditemukan di disk untuk aset "${asset.label}".`);
  }

  const baseId = `booth-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const originalFilename = `${baseId}${ext}`;
  const destPath = path.join(ORIGINALS_DIR, originalFilename);
  fs.copyFileSync(sourcePath, destPath);

  try {
    const urls =
      asset.type === 'PHOTO'
        ? await processPhotoMedia(destPath, baseId)
        : await processVideoMedia(destPath, originalFilename, baseId);

    const stat = fs.statSync(destPath);
    const record = await prisma.media.create({
      data: {
        eventId,
        type: asset.type,
        thumbnailUrl: urls.thumbnailUrl,
        previewUrl: urls.previewUrl,
        originalFilename,
        originalName: asset.filenameInGallery,
        originalMimeType: mimeType,
        originalSize: stat.size,
        isBoothMedia: true,
        aiStatus: 'PENDING',
        priority: asset.type === 'VIDEO' ? 2 : 1,
        driveSyncStatus: 'NONE',
        ownerUserId: null,
        expiresAt: null,
      },
      select: { id: true },
    });
    return record.id;
  } catch (err) {
    try {
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    } catch {}
    throw err;
  }
}

export function selectKeysForPreset(
  availableAssets: AvailableSessionAsset[],
  preset: PublicPreset
): string[] {
  const keys = availableAssets.map((a) => a.key);
  if (preset === 'strip') {
    return keys.includes('strip') ? ['strip'] : keys.slice(0, 1);
  }
  if (preset === 'strip_video') {
    const preferred = keys.filter((k) => k === 'strip' || k === 'video' || k === 'boomerang');
    return preferred.length > 0 ? preferred : keys.slice(0, 1);
  }
  // 'all' includes strip + video + boomerang + raw stills + raw live clips
  return keys;
}

export async function syncSessionPublicVisibility(params: {
  sessionIdOrClaimId: string;
  isPublic?: boolean;
  assetKeys?: string[];
  preset?: PublicPreset;
  mode?: PublicSyncMode;
  actorUserId: string;
  actorRole: string;
  ipAddress?: string | null;
}): Promise<{
  sessionId: string;
  claimId: string;
  publicGallery: PublicGallerySummary;
  addedCount: number;
  removedCount: number;
}> {
  const { sessionIdOrClaimId, isPublic, assetKeys, preset, mode = 'replace', actorUserId, actorRole, ipAddress } =
    params;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionIdOrClaimId);
  const claim = await prisma.sessionClaim.findFirst({
    where: isUuid
      ? { OR: [{ id: sessionIdOrClaimId }, { metadata: { path: ['sessionId'], equals: sessionIdOrClaimId } }] }
      : { metadata: { path: ['sessionId'], equals: sessionIdOrClaimId } },
    include: {
      event: { select: { id: true, slug: true, title: true, organizerId: true } },
    },
  });

  if (!claim || !claim.event) {
    const err = new Error('Sesi photobooth tidak ditemukan.');
    (err as any).statusCode = 404;
    throw err;
  }

  if (actorRole !== 'ADMIN' && claim.event.organizerId !== actorUserId) {
    const err = new Error('Akses ditolak: Anda tidak memiliki izin mengelola sesi pada acara ini.');
    (err as any).statusCode = 403;
    throw err;
  }

  const meta = (claim.metadata as any) || {};
  const sessionId: string = meta.sessionId || claim.id;
  const availableAssets = resolveSessionAvailableAssets({
    sessionId,
    eventSlug: claim.event.slug,
    style: meta.style,
    createdAt: claim.createdAt,
    metadata: meta,
  });
  const availableByKey = new Map(availableAssets.map((a) => [a.key, a]));

  const currentPub: SessionPublicGalleryMetadata = meta.publicGallery || {};
  const currentMap: Record<string, StoredPublicAssetEntry> =
    currentPub.assets && typeof currentPub.assets === 'object' ? { ...currentPub.assets } : {};

  // Check which stored mediaIds actually exist in PostgreSQL right now
  const existingIds = Object.values(currentMap)
    .map((e) => Number(e?.mediaId))
    .filter((n) => Number.isInteger(n) && n > 0);
  const liveRows =
    existingIds.length > 0
      ? await prisma.media.findMany({ where: { id: { in: existingIds } }, select: { id: true } })
      : [];
  const liveIdSet = new Set(liveRows.map((r) => r.id));

  for (const k of Object.keys(currentMap)) {
    const mid = Number(currentMap[k]?.mediaId);
    if (!Number.isInteger(mid) || !liveIdSet.has(mid)) {
      delete currentMap[k];
    }
  }

  // Compute desired keys set cleanly
  let targetKeys: Set<string>;
  const currentKeys = new Set(Object.keys(currentMap));

  if (isPublic === false && mode === 'replace' && !Array.isArray(assetKeys)) {
    targetKeys = new Set<string>();
  } else {
    let requested: string[] = [];
    if (Array.isArray(assetKeys)) {
      requested = assetKeys.filter((k) => availableByKey.has(k));
    } else if (preset) {
      requested = selectKeysForPreset(availableAssets, preset);
    } else if (isPublic === true) {
      requested = currentKeys.size > 0 ? Array.from(currentKeys) : selectKeysForPreset(availableAssets, 'strip');
    } else {
      requested = Array.from(currentKeys);
    }

    if (mode === 'add') {
      targetKeys = new Set([...currentKeys, ...requested]);
    } else if (mode === 'remove') {
      targetKeys = new Set(currentKeys);
      for (const k of requested) targetKeys.delete(k);
    } else {
      targetKeys = new Set(requested);
    }
  }

  if (targetKeys.size > 0 && availableAssets.length === 0) {
    const err = new Error('Berkas foto/video untuk sesi ini belum tersedia di disk.');
    (err as any).statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  let removedCount = 0;
  let addedCount = 0;

  // 1. Unpublish deselected assets
  for (const key of Array.from(currentKeys)) {
    if (!targetKeys.has(key)) {
      const entry = currentMap[key];
      if (entry?.mediaId) {
        await unpublishMediaRecord(entry.mediaId);
        liveIdSet.delete(entry.mediaId);
        removedCount++;
      }
      delete currentMap[key];
    }
  }

  // 2. Publish newly selected assets
  for (const key of Array.from(targetKeys)) {
    if (!currentMap[key]) {
      const asset = availableByKey.get(key);
      if (!asset) continue;
      const newMediaId = await publishAssetToGallery({
        asset,
        eventId: claim.event.id,
        sessionId,
        eventSlug: claim.event.slug,
      });
      currentMap[key] = { mediaId: newMediaId, publishedAt: nowIso };
      liveIdSet.add(newMediaId);
      addedCount++;
    }
  }

  const remainingKeys = Object.keys(currentMap);
  const updatedMetadata = {
    ...meta,
    publicGallery: {
      publishedAt: remainingKeys.length > 0 ? currentPub.publishedAt || nowIso : null,
      publishedBy: remainingKeys.length > 0 ? actorUserId : null,
      assets: currentMap,
    },
  };

  await prisma.sessionClaim.update({
    where: { id: claim.id },
    data: { metadata: updatedMetadata },
  });

  await recordAuditLog(
    remainingKeys.length > 0 ? 'BOOTH_SESSION_PUBLISH_PUBLIC' : 'BOOTH_SESSION_UNPUBLISH_PUBLIC',
    {
      userId: actorUserId,
      ipAddress: ipAddress || undefined,
      details: {
        sessionId,
        claimId: claim.id,
        eventSlug: claim.event.slug,
        publishedKeys: remainingKeys,
        addedCount,
        removedCount,
      },
    }
  );

  return {
    sessionId,
    claimId: claim.id,
    addedCount,
    removedCount,
    publicGallery: buildPublicGallerySummary({
      availableAssets,
      metadata: updatedMetadata,
      liveMediaIds: liveIdSet,
    }),
  };
}

export interface PublicBoothSessionItem {
  sessionKey: string;
  shortCode: string;
  title: string;
  style: string;
  layout: string;
  mode: string;
  filterType: string;
  createdAt: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  counts: {
    photos: number;
    videos: number;
    clips: number;
    total: number;
  };
  publishedAssetKeys: string[];
  assetMediaIds: Record<string, number>;
  files: {
    stripUrl: string | null;
    originalStripUrl: string | null;
    gifUrl: string | null;
    originalGifUrl: string | null;
    webmUrl: string | null;
    originalWebmUrl: string | null;
    boomerangUrl: string | null;
    originalBoomerangUrl: string | null;
    rawStills: string[];
    rawStillsOriginal: string[];
    rawVideos: string[];
  };
  downloadAllUrl: string;
}

function formatStyleDisplayTitle(style?: string | null): string {
  const clean = String(style || 'signature')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!clean) return 'PowerPlay Signature';
  return clean
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function createPublicZipArchive(options: any = { zlib: { level: 5 } }) {
  if (typeof archiverPkg === 'function') return archiverPkg('zip', options);
  if (archiverPkg.ZipArchive) return new archiverPkg.ZipArchive(options);
  if (archiverPkg.Archiver) return new archiverPkg.Archiver(options);
  throw new Error('Could not initialize ZIP archiver stream.');
}

async function getLiveEventBoothClaims(eventId: string) {
  const claims = await prisma.sessionClaim.findMany({
    where: { eventId, status: { not: 'REVOKED' } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      createdAt: true,
      metadata: true,
    },
  });

  const mediaIds = new Set<number>();
  for (const claim of claims) {
    const assets = (claim.metadata as any)?.publicGallery?.assets;
    if (!assets || typeof assets !== 'object') continue;
    for (const entry of Object.values(assets) as StoredPublicAssetEntry[]) {
      const mid = Number(entry?.mediaId);
      if (Number.isInteger(mid) && mid > 0) mediaIds.add(mid);
    }
  }

  const liveRows =
    mediaIds.size > 0
      ? await prisma.media.findMany({
          where: { id: { in: Array.from(mediaIds) }, eventId },
          select: { id: true, thumbnailUrl: true, previewUrl: true, type: true },
        })
      : [];

  const mediaById = new Map(liveRows.map((row) => [row.id, row]));
  return { claims, mediaById };
}

/**
 * Counts how many photobooth sessions on this event currently have >= 1 live public asset.
 */
export async function countPublishedBoothSessions(eventId: string): Promise<number> {
  const { claims, mediaById } = await getLiveEventBoothClaims(eventId);
  let count = 0;
  for (const claim of claims) {
    const assets = (claim.metadata as any)?.publicGallery?.assets;
    if (!assets || typeof assets !== 'object') continue;
    const hasLive = Object.values(assets).some((entry: any) => mediaById.has(Number(entry?.mediaId)));
    if (hasLive) count += 1;
  }
  return count;
}

/**
 * Lists all publicly published photobooth sessions for an event, formatted for the
 * QR-Claim-style Photobooth Tab while strictly revealing only Admin-published assets and zero guest PII.
 */
export async function listEventPublicBoothSessions(params: {
  eventId: string;
  eventSlug: string;
  q?: string;
  layout?: string;
  sort?: string;
}): Promise<PublicBoothSessionItem[]> {
  const { eventId, eventSlug, q = '', layout = '', sort = 'newest' } = params;
  const { claims, mediaById } = await getLiveEventBoothClaims(eventId);
  const items: PublicBoothSessionItem[] = [];

  for (const claim of claims) {
    const meta = (claim.metadata as any) || {};
    const pubMeta: SessionPublicGalleryMetadata = meta.publicGallery || {};
    const storedAssets = pubMeta.assets && typeof pubMeta.assets === 'object' ? pubMeta.assets : {};

    const publishedKeys: string[] = [];
    const assetMediaIds: Record<string, number> = {};
    for (const [key, entry] of Object.entries(storedAssets)) {
      const mid = Number(entry?.mediaId);
      if (Number.isInteger(mid) && mediaById.has(mid)) {
        publishedKeys.push(key);
        assetMediaIds[key] = mid;
      }
    }
    if (publishedKeys.length === 0) continue;

    const sessionKey: string = meta.sessionId || claim.id;
    const shortRaw = sessionKey.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'BOOTH';
    const shortCode = `PP-${shortRaw}`;
    const style = String(meta.style || 'signature');
    const title = formatStyleDisplayTitle(style);
    const sessionLayout = String(meta.layout || 'a5-duo-strip');
    const mode = String(meta.mode || 'MODEL_1');
    const filterType = String(meta.filterType || 'normal');
    const publishedSet = new Set(publishedKeys);

    const availableAssets = resolveSessionAvailableAssets({
      sessionId: sessionKey,
      eventSlug,
      style,
      createdAt: claim.createdAt,
      metadata: meta,
    });
    const paths = getSessionStoragePaths(eventSlug, sessionKey);
    const savedFiles = meta.files || {};
    const baseFilePrefix = `/api/events/${encodeURIComponent(eventSlug)}/photobooth/${encodeURIComponent(sessionKey)}/file`;

    // Fast grid thumbnail (uses already-generated WebP thumbnail of strip or first published photo)
    let thumbnailUrl: string | null = null;
    if (publishedSet.has('strip')) {
      const m = mediaById.get(Number(storedAssets.strip?.mediaId));
      thumbnailUrl = m?.thumbnailUrl || null;
    }
    if (!thumbnailUrl) {
      for (const k of publishedKeys) {
        const m = mediaById.get(Number(storedAssets[k]?.mediaId));
        if (m?.thumbnailUrl) {
          thumbnailUrl = m.thumbnailUrl;
          break;
        }
      }
    }

    const hasOriginalStrip =
      Boolean(savedFiles.originalStrip && fs.existsSync(path.join(paths.finalDir, path.basename(savedFiles.originalStrip)))) ||
      fs.existsSync(path.join(paths.finalDir, 'strip_original.png'));
    const hasFinalGif =
      Boolean(savedFiles.finalGif && fs.existsSync(path.join(paths.finalDir, 'strip.gif'))) ||
      fs.existsSync(path.join(paths.finalDir, 'strip.gif'));
    const hasOriginalGif =
      Boolean(savedFiles.originalGif && fs.existsSync(path.join(paths.finalDir, path.basename(savedFiles.originalGif))));
    const hasOriginalVideo =
      Boolean(savedFiles.originalWebm) ||
      ['strip_original_ios.mp4', 'strip_original.mp4', 'strip_original.webm'].some((f) =>
        fs.existsSync(path.join(paths.finalDir, f))
      );

    const rawStills: string[] = [];
    const rawStillsOriginal: string[] = [];
    const rawVideos: string[] = [];

    for (const asset of availableAssets) {
      if (!publishedSet.has(asset.key)) continue;
      if (asset.key.startsWith('raw:')) {
        const fname = asset.key.slice('raw:'.length);
        rawStills.push(`${baseFilePrefix}/raw/${encodeURIComponent(fname)}`);
        if (fname.includes('_filtered')) {
          const origName = fname.replace('_filtered', '');
          if (fs.existsSync(path.join(paths.rawDir, origName))) {
            rawStillsOriginal.push(`${baseFilePrefix}/raw/${encodeURIComponent(origName)}`);
          }
        }
      } else if (asset.key.startsWith('rawVideo:')) {
        const fname = asset.key.slice('rawVideo:'.length);
        rawVideos.push(`${baseFilePrefix}/raw/${encodeURIComponent(fname)}`);
      }
    }

    const stripUrl = publishedSet.has('strip') ? `${baseFilePrefix}/final/strip.png` : null;
    const originalStripUrl =
      publishedSet.has('strip') && hasOriginalStrip
        ? `${baseFilePrefix}/final/${encodeURIComponent(path.basename(savedFiles.originalStrip || 'strip_original.png'))}`
        : null;
    const webmUrl = publishedSet.has('video') ? `${baseFilePrefix}/final/strip_ios.mp4` : null;
    const originalWebmUrl =
      publishedSet.has('video') && hasOriginalVideo ? `${baseFilePrefix}/final/strip_original_ios.mp4` : null;
    const boomerangUrl = publishedSet.has('boomerang') ? `${baseFilePrefix}/final/strip_boomerang.mp4` : null;
    const originalBoomerangUrl =
      publishedSet.has('boomerang') && hasOriginalVideo ? `${baseFilePrefix}/final/strip_original_boomerang.mp4` : null;
    const gifUrl =
      (publishedSet.has('video') || publishedSet.has('gif')) && hasFinalGif ? `${baseFilePrefix}/final/strip.gif` : null;
    const originalGifUrl =
      (publishedSet.has('video') || publishedSet.has('gif')) && hasOriginalGif
        ? `${baseFilePrefix}/final/${encodeURIComponent(path.basename(savedFiles.originalGif))}`
        : null;

    const item: PublicBoothSessionItem = {
      sessionKey,
      shortCode,
      title,
      style,
      layout: sessionLayout,
      mode,
      filterType,
      createdAt: claim.createdAt.toISOString(),
      publishedAt: pubMeta.publishedAt || null,
      thumbnailUrl,
      counts: {
        photos: (publishedSet.has('strip') ? 1 : 0) + rawStills.length,
        videos: (publishedSet.has('video') ? 1 : 0) + (publishedSet.has('boomerang') ? 1 : 0) + (gifUrl ? 1 : 0),
        clips: rawVideos.length,
        total: publishedKeys.length,
      },
      publishedAssetKeys: publishedKeys,
      assetMediaIds,
      files: {
        stripUrl,
        originalStripUrl,
        gifUrl,
        originalGifUrl,
        webmUrl,
        originalWebmUrl,
        boomerangUrl,
        originalBoomerangUrl,
        rawStills,
        rawStillsOriginal,
        rawVideos,
      },
      downloadAllUrl: `/api/events/${encodeURIComponent(eventSlug)}/photobooth/${encodeURIComponent(sessionKey)}/download-all`,
    };

    items.push(item);
  }

  let filtered = items;
  const searchLower = q.trim().toLowerCase();
  if (searchLower) {
    filtered = filtered.filter(
      (i) =>
        i.title.toLowerCase().includes(searchLower) ||
        i.style.toLowerCase().includes(searchLower) ||
        i.layout.toLowerCase().includes(searchLower) ||
        i.shortCode.toLowerCase().includes(searchLower) ||
        i.sessionKey.toLowerCase().includes(searchLower)
    );
  }
  const layoutFilter = layout.trim().toLowerCase();
  if (layoutFilter) {
    filtered = filtered.filter((i) => i.layout.toLowerCase() === layoutFilter);
  }
  if (sort === 'oldest') {
    filtered = [...filtered].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  } else {
    filtered = [...filtered].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  return filtered;
}

async function resolveAuthorizedPublicSession(eventId: string, eventSlug: string, sessionKey: string) {
  const claim = await prisma.sessionClaim.findFirst({
    where: {
      eventId,
      status: { not: 'REVOKED' },
      metadata: { path: ['sessionId'], equals: sessionKey },
    },
    select: { id: true, createdAt: true, metadata: true },
  });

  if (!claim) return null;
  const meta = (claim.metadata as any) || {};
  const storedAssets = meta.publicGallery?.assets;
  if (!storedAssets || typeof storedAssets !== 'object') return null;

  const candidateIds = Object.values(storedAssets)
    .map((e: any) => Number(e?.mediaId))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (candidateIds.length === 0) return null;

  const liveRows = await prisma.media.findMany({
    where: { id: { in: candidateIds }, eventId },
    select: { id: true },
  });
  const liveIdSet = new Set(liveRows.map((r) => r.id));

  const publishedKeys = Object.entries(storedAssets)
    .filter(([, entry]: [string, any]) => liveIdSet.has(Number(entry?.mediaId)))
    .map(([k]) => k);
  if (publishedKeys.length === 0) return null;

  const publishedSet = new Set(publishedKeys);
  const paths = getSessionStoragePaths(eventSlug, sessionKey);
  const savedFiles = meta.files || {};

  const allowedFinal = new Set<string>();
  const allowedRaw = new Set<string>();

  if (publishedSet.has('strip')) {
    allowedFinal.add('strip.png');
    if (savedFiles.originalStrip) allowedFinal.add(path.basename(savedFiles.originalStrip));
    allowedFinal.add('strip_original.png');
  }
  if (publishedSet.has('video') || publishedSet.has('gif')) {
    ['strip_ios.mp4', 'strip.mp4', 'strip.webm', 'strip.gif'].forEach((f) => allowedFinal.add(f));
    ['strip_original_ios.mp4', 'strip_original.mp4', 'strip_original.webm', 'strip_original.gif'].forEach((f) =>
      allowedFinal.add(f)
    );
    if (savedFiles.originalGif) allowedFinal.add(path.basename(savedFiles.originalGif));
  }
  if (publishedSet.has('boomerang')) {
    allowedFinal.add('strip_boomerang.mp4');
    allowedFinal.add('strip_original_boomerang.mp4');
  }

  for (const key of publishedKeys) {
    if (key.startsWith('raw:')) {
      const safe = getSafeFilename(key.slice('raw:'.length));
      if (safe) {
        allowedRaw.add(safe);
        if (safe.includes('_filtered')) {
          const orig = safe.replace('_filtered', '');
          if (orig) allowedRaw.add(orig);
        }
      }
    } else if (key.startsWith('rawVideo:')) {
      const safe = getSafeFilename(key.slice('rawVideo:'.length));
      if (safe) {
        allowedRaw.add(safe);
        const stem = safe.replace(/(_ios)?\.(mp4|webm)$/i, '');
        allowedRaw.add(`${stem}_ios.mp4`);
        allowedRaw.add(`${stem}.mp4`);
        allowedRaw.add(`${stem}.webm`);
      }
    }
  }

  return {
    claim,
    meta,
    sessionKey,
    publishedSet,
    paths,
    allowedFinal,
    allowedRaw,
  };
}

/**
 * Serves a single published booth asset strictly verifying it belongs to the session's published whitelist.
 */
export async function servePublicBoothAssetFile(params: {
  eventId: string;
  eventSlug: string;
  sessionKey: string;
  folder: string;
  filename: string;
  req: Request;
  res: Response;
}): Promise<void> {
  const { eventId, eventSlug, sessionKey, folder, filename, req, res } = params;
  if (folder !== 'raw' && folder !== 'final') {
    res.status(400).json({ error: 'Folder berkas tidak valid.' });
    return;
  }

  const safeFilename = getSafeFilename(filename);
  if (!safeFilename) {
    res.status(400).json({ error: 'Nama berkas tidak valid.' });
    return;
  }

  const ctx = await resolveAuthorizedPublicSession(eventId, eventSlug, sessionKey);
  if (!ctx) {
    res.status(404).json({ error: 'Sesi photobooth publik tidak ditemukan.' });
    return;
  }

  const allowedSet = folder === 'final' ? ctx.allowedFinal : ctx.allowedRaw;
  if (!allowedSet.has(safeFilename)) {
    res.status(403).json({ error: 'Berkas ini tidak dipublikasikan ke galeri publik.' });
    return;
  }

  const targetDir = folder === 'final' ? ctx.paths.finalDir : ctx.paths.rawDir;
  let targetFilePath = path.join(targetDir, safeFilename);

  if (!fs.existsSync(targetFilePath) && safeFilename.endsWith('_ios.mp4')) {
    const stem = safeFilename.slice(0, -'_ios.mp4'.length);
    const src = [`${stem}.mp4`, `${stem}.webm`].map((c) => path.join(targetDir, c)).find((p) => fs.existsSync(p));
    if (src) {
      const ok = await transcodeToIosMp4(src, targetFilePath);
      if (!ok) targetFilePath = src;
    }
  } else if (!fs.existsSync(targetFilePath) && safeFilename.endsWith('_boomerang.mp4')) {
    const stem = safeFilename.slice(0, -'_boomerang.mp4'.length);
    const src = [`${stem}_ios.mp4`, `${stem}.mp4`, `${stem}.webm`]
      .map((c) => path.join(targetDir, c))
      .find((p) => fs.existsSync(p));
    if (src) {
      await generateBoomerangMp4(src, targetFilePath);
    }
  }

  if (!fs.existsSync(targetFilePath)) {
    res.status(404).json({ error: 'Berkas media tidak ditemukan di penyimpanan.' });
    return;
  }

  const actualExt = path.extname(targetFilePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.webm': 'video/webm',
    '.mp4': 'video/mp4',
  };
  const contentType = mimeMap[actualExt] || 'application/octet-stream';
  const stat = fs.statSync(targetFilePath);
  const fileSize = stat.size;
  const isVideo = actualExt === '.mp4' || actualExt === '.webm';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', isVideo ? 'public, max-age=3600' : 'public, max-age=600');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');

  if (req.query.download === '1' || req.query.download === 'true') {
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  } else {
    res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader && fileSize > 0) {
    const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!m) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.status(416).end();
      return;
    }
    const start = m[1] === '' ? Math.max(0, fileSize - Number(m[2])) : Number(m[1]);
    const end = m[2] === '' ? fileSize - 1 : Math.min(fileSize - 1, Number(m[2]));
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.status(416).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(targetFilePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(fileSize));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(targetFilePath).pipe(res);
}

/**
 * Streams a ZIP archive containing ONLY the Admin-published assets of a public booth session.
 */
export async function streamPublicBoothZip(params: {
  eventId: string;
  eventSlug: string;
  sessionKey: string;
  res: Response;
}): Promise<void> {
  const { eventId, eventSlug, sessionKey, res } = params;
  const ctx = await resolveAuthorizedPublicSession(eventId, eventSlug, sessionKey);
  if (!ctx) {
    res.status(404).json({ error: 'Sesi photobooth publik tidak ditemukan.' });
    return;
  }

  const availableAssets = resolveSessionAvailableAssets({
    sessionId: sessionKey,
    eventSlug,
    style: ctx.meta.style,
    createdAt: ctx.claim.createdAt,
    metadata: ctx.meta,
  });

  const filesToPack: Array<{ fullPath: string; archiveName: string }> = [];
  for (const asset of availableAssets) {
    if (!ctx.publishedSet.has(asset.key)) continue;
    let src = asset.sourcePath;
    if (asset.key === 'boomerang' && !fs.existsSync(src)) {
      const videoSrc = ['strip_ios.mp4', 'strip.mp4', 'strip.webm']
        .map((f) => path.join(ctx.paths.finalDir, f))
        .find((p) => fs.existsSync(p));
      if (videoSrc) await generateBoomerangMp4(videoSrc, src);
    }
    if (fs.existsSync(src) && fs.statSync(src).isFile()) {
      filesToPack.push({
        fullPath: src,
        archiveName: path.posix.basename(asset.filenameInGallery),
      });
    }
  }

  // Also include strip.gif when video/gif was published
  if ((ctx.publishedSet.has('video') || ctx.publishedSet.has('gif')) && !ctx.publishedSet.has('gif')) {
    const gifPath = path.join(ctx.paths.finalDir, 'strip.gif');
    if (fs.existsSync(gifPath) && fs.statSync(gifPath).isFile()) {
      filesToPack.push({ fullPath: gifPath, archiveName: 'strip.gif' });
    }
  }

  if (filesToPack.length === 0) {
    res.status(404).json({ error: 'Tidak ada berkas publik yang siap diunduh untuk sesi ini.' });
    return;
  }

  const shortRaw = sessionKey.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'BOOTH';
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="powerplay-photobooth-PP-${shortRaw}.zip"`);
  res.setHeader('Cache-Control', 'public, max-age=300');

  const archive = createPublicZipArchive({ zlib: { level: 5 } });
  archive.on('error', (err: any) => {
    console.error('[booth-public-zip] streaming error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membuat arsip ZIP.' });
    }
  });

  archive.pipe(res);
  for (const item of filesToPack) {
    archive.file(item.fullPath, { name: item.archiveName });
  }
  await archive.finalize();
}

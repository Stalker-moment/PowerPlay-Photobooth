import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import sharp from 'sharp';
import { prisma } from '../prisma.js';
import { CHUNKS_DIR, GDRIVE_API_BASE, PREVIEWS_DIR, THUMBNAILS_DIR } from '../config.js';
import {
  extractDriveFileOrFolderId,
  getGDriveReadCredentials,
  getVideoAiGuardThresholds,
  GDriveReadCredentials,
} from './gdriveService.js';
import {
  getSystemResourceSnapshot,
  normalizeGuardThresholds,
  SystemResourceSnapshot,
} from './resourceGuard.js';

const DRIVE_VIDEO_STAGE_DIR = path.join(CHUNKS_DIR, 'drive-video-ai');

const RAW_CAMERA_EXTENSIONS = new Set([
  '.cr2', '.cr3', '.crw', '.arw', '.srf', '.sr2', '.nef', '.nrw',
  '.dng', '.raf', '.orf', '.rw2', '.pef', '.srw', '.x3f', '.3fr', '.iiq',
]);

const SUPPORTED_PHOTO_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/bmp',
  'image/tiff',
  'image/gif',
]);

const SUPPORTED_PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.bmp', '.tif', '.tiff', '.gif']);

const SUPPORTED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/x-matroska',
  'video/webm',
  'video/x-msvideo',
  'video/mpeg',
  'video/3gpp',
  'video/x-m4v',
]);

const SUPPORTED_VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.mpeg', '.mpg']);

interface DriveApiFileEntry {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  trashed?: boolean;
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

interface DiscoveredDriveItem {
  id: string;
  name: string;
  displayPath: string;
  folderPath: string;
  mimeType: string;
  size: number;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  mediaType: 'PHOTO' | 'VIDEO';
}

export interface DriveImportFolderStat {
  path: string;
  photos: number;
  videos: number;
}

export interface DriveImportJob {
  id: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  folderInput: string;
  rootId: string;
  rootName: string | null;
  status: 'QUEUED' | 'DISCOVERING' | 'IMPORTING_PHOTOS' | 'IMPORTING_VIDEOS' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  phaseLabel: string;
  options: {
    includeSubfolders: boolean;
    includeVideos: boolean;
    enableVideoAiScan: boolean;
    maxVideoScanMb: number;
    maxDepth: number;
  };
  progress: {
    foldersScanned: number;
    currentFolder: string;
    discoveredPhotos: number;
    discoveredVideos: number;
    skippedDuplicates: number;
    ignoredFiles: number;
    importedPhotos: number;
    failedPhotos: number;
    importedVideos: number;
    failedVideos: number;
    videosQueuedForAi: number;
    videosAiSkippedByGuard: number;
  };
  folderSummary: DriveImportFolderStat[];
  warnings: string[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  updatedAt: string;
  startedBy: string | null;
}

const importJobs = new Map<string, DriveImportJob>();
const cancelledJobIds = new Set<string>();
const MAX_STORED_JOBS = 20;

let activeVideoStageLock: { mediaId: number; startedAt: number } | null = null;

function ensureStageDir(): void {
  if (!fs.existsSync(DRIVE_VIDEO_STAGE_DIR)) {
    fs.mkdirSync(DRIVE_VIDEO_STAGE_DIR, { recursive: true });
  }
}

function pruneOldJobs(): void {
  if (importJobs.size <= MAX_STORED_JOBS) return;
  const sorted = Array.from(importJobs.values()).sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
  );
  for (const old of sorted.slice(MAX_STORED_JOBS)) {
    importJobs.delete(old.id);
    cancelledJobIds.delete(old.id);
  }
}

function classifyDriveMedia(entry: DriveApiFileEntry): 'PHOTO' | 'VIDEO' | 'IGNORE' {
  const name = String(entry.name || '').trim();
  if (!name || name.startsWith('.') || name.toLowerCase() === 'thumbs.db' || name.toLowerCase() === 'desktop.ini') {
    return 'IGNORE';
  }
  const ext = path.extname(name).toLowerCase();
  const mime = String(entry.mimeType || '').toLowerCase();

  if (RAW_CAMERA_EXTENSIONS.has(ext) || mime.startsWith('image/x-')) {
    return 'IGNORE';
  }
  if (SUPPORTED_PHOTO_MIMES.has(mime) || (mime.startsWith('image/') && SUPPORTED_PHOTO_EXTS.has(ext))) {
    return 'PHOTO';
  }
  if (SUPPORTED_VIDEO_MIMES.has(mime) || (mime.startsWith('video/') && SUPPORTED_VIDEO_EXTS.has(ext))) {
    return 'VIDEO';
  }
  if (mime === 'application/octet-stream') {
    if (SUPPORTED_PHOTO_EXTS.has(ext)) return 'PHOTO';
    if (SUPPORTED_VIDEO_EXTS.has(ext)) return 'VIDEO';
  }
  return 'IGNORE';
}

function buildDriveApiUrl(endpointPath: string, params: Record<string, string>, creds: GDriveReadCredentials): string {
  const url = new URL(`${GDRIVE_API_BASE}${endpointPath}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  if (creds.mode === 'api_key') {
    url.searchParams.set('key', creds.apiKey);
  }
  return url.toString();
}

function buildDriveHeaders(creds: GDriveReadCredentials): Record<string, string> {
  if (creds.mode === 'oauth2' || creds.mode === 'service_account') {
    return { Authorization: `Bearer ${creds.accessToken}` };
  }
  return {};
}

async function driveJsonFetch<T>(
  endpointPath: string,
  params: Record<string, string>,
  creds: GDriveReadCredentials,
  timeoutMs = 20000
): Promise<T> {
  const url = buildDriveApiUrl(endpointPath, params, creds);
  const resp = await fetch(url, {
    headers: buildDriveHeaders(creds),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    let apiMsg = '';
    try {
      const parsed = JSON.parse(errBody);
      apiMsg = parsed?.error?.message || '';
    } catch {
      apiMsg = errBody.slice(0, 180);
    }
    if (resp.status === 404) {
      throw new Error(
        `Folder/File Google Drive tidak ditemukan atau belum dibagikan (${apiMsg || 'HTTP 404'}). Pastikan folder diset "Siapa saja yang memiliki link (Pelihat)" atau dibagikan ke akun Google Drive yang terhubung.`
      );
    }
    if (resp.status === 403) {
      throw new Error(
        `Akses Google Drive ditolak (${apiMsg || 'HTTP 403'}). Pastikan Google Drive API sudah aktif, API Key/OAuth valid, dan izin folder sudah dibuka.`
      );
    }
    throw new Error(`Google Drive API error (${resp.status}): ${apiMsg || 'Permintaan gagal'}`);
  }
  return (await resp.json()) as T;
}

async function fetchDriveMetadata(fileId: string, creds: GDriveReadCredentials): Promise<DriveApiFileEntry> {
  return driveJsonFetch<DriveApiFileEntry>(
    `/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      fields: 'id,name,mimeType,size,thumbnailLink,webViewLink,webContentLink,trashed,shortcutDetails',
      supportsAllDrives: 'true',
    },
    creds
  );
}

function upgradeDriveThumbnailUrl(rawUrl: string, targetPx: number): string {
  if (!rawUrl) return '';
  // Google Drive thumbnailLink typically ends with "=s220" or "=w220-h160-p-k-nu"
  if (/=[sw]\d+[^&]*$/i.test(rawUrl)) {
    return rawUrl.replace(/=[sw]\d+[^&]*$/i, `=s${targetPx}`);
  }
  if (/&sz=w\d+/i.test(rawUrl)) {
    return rawUrl.replace(/&sz=w\d+/i, `&sz=w${targetPx}`);
  }
  return rawUrl;
}

async function fetchImageBuffer(url: string, headers: Record<string, string>, timeoutMs = 20000): Promise<Buffer | null> {
  try {
    const resp = await fetch(url, {
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.startsWith('image/') && !ct.includes('octet-stream')) {
      return null;
    }
    const arr = await resp.arrayBuffer();
    if (arr.byteLength < 128) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

async function downloadDrivePhotoPreviewBuffer(
  item: DiscoveredDriveItem,
  creds: GDriveReadCredentials
): Promise<Buffer> {
  const authHeaders = buildDriveHeaders(creds);

  // Strategy 1: Upgraded Drive thumbnailLink (~1600px JPEG from Google CDN — super fast, 0 Drive download quota hit)
  if (item.thumbnailLink) {
    const hiResThumb = upgradeDriveThumbnailUrl(item.thumbnailLink, 1600);
    const buf1 = await fetchImageBuffer(hiResThumb, authHeaders, 20000);
    if (buf1) return buf1;

    // Retry without Authorization header (Google lh3 CDN URLs sometimes reject Bearer headers on public thumbnails)
    if (Object.keys(authHeaders).length > 0) {
      const buf1NoAuth = await fetchImageBuffer(hiResThumb, {}, 20000);
      if (buf1NoAuth) return buf1NoAuth;
    }

    // Strategy 2: Original thumbnailLink as-is
    const buf2 = await fetchImageBuffer(item.thumbnailLink, authHeaders, 15000);
    if (buf2) return buf2;
    if (Object.keys(authHeaders).length > 0) {
      const buf2NoAuth = await fetchImageBuffer(item.thumbnailLink, {}, 15000);
      if (buf2NoAuth) return buf2NoAuth;
    }
  }

  // Strategy 3: Public Google Drive thumbnail endpoint (works for public files even when thumbnailLink is temporarily omitted)
  const directThumb = `https://drive.google.com/thumbnail?id=${encodeURIComponent(item.id)}&sz=w1600`;
  const buf3 = await fetchImageBuffer(directThumb, {}, 20000);
  if (buf3) return buf3;

  // Strategy 4: Fallback to Drive v3 alt=media ONLY for reasonably sized photos (<= 30 MB), processed to WebP in-memory without saving original!
  if (item.size === 0 || item.size <= 30 * 1024 * 1024) {
    const mediaUrl = buildDriveApiUrl(
      `/drive/v3/files/${encodeURIComponent(item.id)}`,
      { alt: 'media', supportsAllDrives: 'true' },
      creds
    );
    const resp = await fetch(mediaUrl, {
      headers: authHeaders,
      signal: AbortSignal.timeout(45000),
    });
    if (resp.ok) {
      const arr = await resp.arrayBuffer();
      if (arr.byteLength >= 128 && arr.byteLength <= 35 * 1024 * 1024) {
        return Buffer.from(arr);
      }
    }
  }

  throw new Error(`Tidak dapat mengambil preview untuk foto '${item.name}' dari Google Drive.`);
}

async function generateVideoPosterThumbnail(
  item: DiscoveredDriveItem,
  creds: GDriveReadCredentials,
  baseId: string
): Promise<string> {
  const thumbnailFilename = `${baseId}.webp`;
  const thumbnailPath = path.join(THUMBNAILS_DIR, thumbnailFilename);
  const authHeaders = buildDriveHeaders(creds);

  let posterBuf: Buffer | null = null;
  if (item.thumbnailLink) {
    const hiThumb = upgradeDriveThumbnailUrl(item.thumbnailLink, 800);
    posterBuf =
      (await fetchImageBuffer(hiThumb, authHeaders, 15000)) ||
      (Object.keys(authHeaders).length > 0 ? await fetchImageBuffer(hiThumb, {}, 15000) : null) ||
      (await fetchImageBuffer(item.thumbnailLink, {}, 15000));
  }
  if (!posterBuf) {
    posterBuf = await fetchImageBuffer(
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(item.id)}&sz=w800`,
      {},
      15000
    );
  }

  if (posterBuf) {
    try {
      await sharp(posterBuf)
        .rotate()
        .resize(400, 400, { fit: 'cover', position: 'center' })
        .webp({ quality: 78, effort: 3 })
        .toFile(thumbnailPath);
      return `/api/media/thumbnail/${thumbnailFilename}`;
    } catch {
      // fall through to clean branded poster placeholder
    }
  }

  const safeTitle = item.name.replace(/[<>&"']/g, '').slice(0, 26);
  const svgPoster = Buffer.from(
    `<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#102624"/>
          <stop offset="100%" stop-color="#1E3A5F"/>
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#bg)"/>
      <circle cx="200" cy="182" r="46" fill="rgba(255,250,240,0.16)" stroke="#F7C65B" stroke-width="3"/>
      <polygon points="188,162 224,182 188,202" fill="#FFF8DD"/>
      <text x="200" y="264" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#FFF8DD">VIDEO · GOOGLE DRIVE</text>
      <text x="200" y="292" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#B8D4D1">${safeTitle}</text>
    </svg>`
  );

  await sharp(svgPoster).webp({ quality: 80 }).toFile(thumbnailPath);
  return `/api/media/thumbnail/${thumbnailFilename}`;
}

async function discoverDriveMediaRecursive(
  rootId: string,
  creds: GDriveReadCredentials,
  job: DriveImportJob
): Promise<{ photos: DiscoveredDriveItem[]; videos: DiscoveredDriveItem[] }> {
  const photos: DiscoveredDriveItem[] = [];
  const videos: DiscoveredDriveItem[] = [];
  const folderMap = new Map<string, DriveImportFolderStat>();
  const visitedFolders = new Set<string>();
  const seenFileIds = new Set<string>();

  const rootMeta = await fetchDriveMetadata(rootId, creds);
  if (rootMeta.trashed) {
    throw new Error(`Target Google Drive '${rootMeta.name || rootId}' berada di Trash.`);
  }

  let effectiveRoot = rootMeta;
  if (
    rootMeta.mimeType === 'application/vnd.google-apps.shortcut' &&
    rootMeta.shortcutDetails?.targetId
  ) {
    effectiveRoot = await fetchDriveMetadata(rootMeta.shortcutDetails.targetId, creds);
  }

  job.rootName = effectiveRoot.name || rootId;
  job.updatedAt = new Date().toISOString();

  const recordFolderStat = (folderPath: string, type: 'PHOTO' | 'VIDEO') => {
    const key = folderPath || job.rootName || 'Root';
    const current = folderMap.get(key) || { path: key, photos: 0, videos: 0 };
    if (type === 'PHOTO') current.photos += 1;
    else current.videos += 1;
    folderMap.set(key, current);
  };

  // Handle single-file link seamlessly too!
  if (effectiveRoot.mimeType !== 'application/vnd.google-apps.folder') {
    const kind = classifyDriveMedia(effectiveRoot);
    job.progress.foldersScanned = 1;
    job.progress.currentFolder = effectiveRoot.name || rootId;
    if (kind === 'PHOTO') {
      photos.push({
        id: effectiveRoot.id,
        name: effectiveRoot.name,
        displayPath: effectiveRoot.name,
        folderPath: '',
        mimeType: effectiveRoot.mimeType || 'image/jpeg',
        size: Number(effectiveRoot.size || 0),
        thumbnailLink: effectiveRoot.thumbnailLink,
        webViewLink: effectiveRoot.webViewLink,
        webContentLink: effectiveRoot.webContentLink,
        mediaType: 'PHOTO',
      });
      job.progress.discoveredPhotos = 1;
      recordFolderStat(job.rootName || 'File', 'PHOTO');
    } else if (kind === 'VIDEO' && job.options.includeVideos) {
      videos.push({
        id: effectiveRoot.id,
        name: effectiveRoot.name,
        displayPath: effectiveRoot.name,
        folderPath: '',
        mimeType: effectiveRoot.mimeType || 'video/mp4',
        size: Number(effectiveRoot.size || 0),
        thumbnailLink: effectiveRoot.thumbnailLink,
        webViewLink: effectiveRoot.webViewLink,
        webContentLink: effectiveRoot.webContentLink,
        mediaType: 'VIDEO',
      });
      job.progress.discoveredVideos = 1;
      recordFolderStat(job.rootName || 'File', 'VIDEO');
    } else {
      job.progress.ignoredFiles = 1;
    }
    job.folderSummary = Array.from(folderMap.values());
    return { photos, videos };
  }

  const MAX_TOTAL_FILES = 5000;
  const queue: Array<{ id: string; relPath: string; depth: number }> = [
    { id: effectiveRoot.id, relPath: '', depth: 0 },
  ];

  while (queue.length > 0) {
    if (cancelledJobIds.has(job.id)) {
      break;
    }
    if (photos.length + videos.length >= MAX_TOTAL_FILES) {
      job.warnings.push(`Batas aman ${MAX_TOTAL_FILES} file per sesi scan tercapai. Jalankan Scan Ulang untuk folder spesifik jika masih ada sisa.`);
      break;
    }

    const current = queue.shift()!;
    if (visitedFolders.has(current.id)) continue;
    visitedFolders.add(current.id);

    job.progress.foldersScanned += 1;
    job.progress.currentFolder = current.relPath
      ? `${job.rootName} / ${current.relPath}`
      : job.rootName || current.id;
    job.updatedAt = new Date().toISOString();

    let pageToken: string | undefined = undefined;
    do {
      if (cancelledJobIds.has(job.id)) break;

      const params: Record<string, string> = {
        q: `'${current.id.replace(/'/g, "\\'")}' in parents and trashed = false`,
        fields:
          'nextPageToken,files(id,name,mimeType,size,thumbnailLink,webViewLink,webContentLink,shortcutDetails)',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        orderBy: 'folder,name',
      };
      if (pageToken) params.pageToken = pageToken;

      const listing = await driveJsonFetch<{
        nextPageToken?: string;
        files?: DriveApiFileEntry[];
      }>('/drive/v3/files', params, creds, 25000);

      for (const rawFile of listing.files || []) {
        if (cancelledJobIds.has(job.id)) break;
        if (photos.length + videos.length >= MAX_TOTAL_FILES) break;

        let fileEntry = rawFile;
        // Resolve Google Drive Shortcuts transparently
        if (
          rawFile.mimeType === 'application/vnd.google-apps.shortcut' &&
          rawFile.shortcutDetails?.targetId
        ) {
          const targetId = rawFile.shortcutDetails.targetId;
          const targetMime = rawFile.shortcutDetails.targetMimeType || '';
          if (targetMime === 'application/vnd.google-apps.folder') {
            if (job.options.includeSubfolders && current.depth < job.options.maxDepth && !visitedFolders.has(targetId)) {
              const childRel = current.relPath ? `${current.relPath}/${rawFile.name}` : rawFile.name;
              queue.push({ id: targetId, relPath: childRel, depth: current.depth + 1 });
            }
            continue;
          }
          try {
            const resolved = await fetchDriveMetadata(targetId, creds);
            if (!resolved.trashed) {
              fileEntry = resolved;
            } else {
              continue;
            }
          } catch {
            job.progress.ignoredFiles += 1;
            continue;
          }
        }

        if (fileEntry.mimeType === 'application/vnd.google-apps.folder') {
          if (job.options.includeSubfolders) {
            if (current.depth < job.options.maxDepth) {
              const childRel = current.relPath ? `${current.relPath}/${fileEntry.name}` : fileEntry.name;
              if (!visitedFolders.has(fileEntry.id)) {
                queue.push({ id: fileEntry.id, relPath: childRel, depth: current.depth + 1 });
              }
            } else {
              job.warnings.push(`Subfolder '${current.relPath}/${fileEntry.name}' dilewati (melebihi kedalaman ${job.options.maxDepth} level).`);
            }
          }
          continue;
        }

        if (seenFileIds.has(fileEntry.id)) continue;

        const kind = classifyDriveMedia(fileEntry);
        if (kind === 'IGNORE') {
          job.progress.ignoredFiles += 1;
          continue;
        }
        if (kind === 'VIDEO' && !job.options.includeVideos) {
          job.progress.ignoredFiles += 1;
          continue;
        }

        seenFileIds.add(fileEntry.id);
        const folderLabel = current.relPath || job.rootName || 'Root';
        const displayPath = current.relPath ? `${current.relPath}/${fileEntry.name}` : fileEntry.name;
        const item: DiscoveredDriveItem = {
          id: fileEntry.id,
          name: fileEntry.name,
          displayPath: displayPath.slice(0, 240),
          folderPath: folderLabel,
          mimeType: fileEntry.mimeType || (kind === 'VIDEO' ? 'video/mp4' : 'image/jpeg'),
          size: Number(fileEntry.size || 0),
          thumbnailLink: fileEntry.thumbnailLink,
          webViewLink: fileEntry.webViewLink,
          webContentLink: fileEntry.webContentLink,
          mediaType: kind,
        };

        if (kind === 'PHOTO') {
          photos.push(item);
          job.progress.discoveredPhotos = photos.length;
        } else {
          videos.push(item);
          job.progress.discoveredVideos = videos.length;
        }
        recordFolderStat(folderLabel, kind);
      }

      pageToken = listing.nextPageToken;
      job.folderSummary = Array.from(folderMap.values()).slice(0, 40);
      job.updatedAt = new Date().toISOString();
    } while (pageToken);
  }

  job.folderSummary = Array.from(folderMap.values()).slice(0, 40);
  return { photos, videos };
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  shouldStop: () => boolean
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!shouldStop()) {
      const i = index++;
      if (i >= items.length) break;
      await worker(items[i]);
    }
  });
  await Promise.all(runners);
}

async function executeImportJob(job: DriveImportJob, ownerUserId: string | null): Promise<void> {
  try {
    const creds = await getGDriveReadCredentials();
    const event = await prisma.event.findUnique({
      where: { id: job.eventId },
      select: { id: true, slug: true, title: true, retentionDays: true, expiresAt: true },
    });
    if (!event) {
      throw new Error('Event tujuan tidak ditemukan.');
    }

    const mediaExpiresAt =
      event.expiresAt ||
      (event.retentionDays && event.retentionDays > 0
        ? new Date(Date.now() + event.retentionDays * 24 * 60 * 60 * 1000)
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

    // PHASE 1: Recursive discovery across all subfolders
    job.status = 'DISCOVERING';
    job.phaseLabel = 'Memindai folder & seluruh subfolder Google Drive…';
    job.updatedAt = new Date().toISOString();

    const { photos, videos } = await discoverDriveMediaRecursive(job.rootId, creds, job);

    if (cancelledJobIds.has(job.id)) {
      job.status = 'CANCELLED';
      job.phaseLabel = 'Pemindaian dibatalkan oleh operator.';
      job.finishedAt = new Date().toISOString();
      return;
    }

    // Deduplicate against existing media in this event by driveFileId
    const existingRows = await prisma.media.findMany({
      where: {
        eventId: event.id,
        driveFileId: { not: null },
      },
      select: { driveFileId: true },
    });
    const existingDriveIds = new Set(existingRows.map((r) => r.driveFileId).filter(Boolean) as string[]);

    const newPhotos = photos.filter((p) => !existingDriveIds.has(p.id));
    const newVideos = videos.filter((v) => !existingDriveIds.has(v.id));
    job.progress.skippedDuplicates =
      (photos.length - newPhotos.length) + (videos.length - newVideos.length);
    job.updatedAt = new Date().toISOString();

    // PHASE 2: PHOTOS FIRST (Priority 1 — preview-only WebP + AI Face Match queue)
    if (newPhotos.length > 0) {
      job.status = 'IMPORTING_PHOTOS';
      job.phaseLabel = `Mengimpor ${newPhotos.length} foto (Prioritas 1 · hanya preview ringan)…`;
      job.updatedAt = new Date().toISOString();

      await runWithConcurrency(
        newPhotos,
        4,
        async (photo) => {
          if (cancelledJobIds.has(job.id)) return;
          const snap = getSystemResourceSnapshot();
          if (!snap.guard.safeForPhotoImport) {
            cancelledJobIds.add(job.id);
            job.warnings.push(
              `Import dihentikan otomatis: sisa disk server sangat rendah (${snap.disk.freeGb.toFixed(1)} GB).`
            );
            return;
          }

          try {
            const buf = await downloadDrivePhotoPreviewBuffer(photo, creds);
            const baseId = `gd-${Date.now()}-${randomUUID().slice(0, 8)}`;
            const previewFilename = `${baseId}.webp`;
            const thumbnailFilename = `${baseId}.webp`;

            await sharp(buf)
              .rotate()
              .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
              .webp({ quality: 80, effort: 3 })
              .toFile(path.join(PREVIEWS_DIR, previewFilename));

            await sharp(buf)
              .rotate()
              .resize(400, 400, { fit: 'cover', position: 'center' })
              .webp({ quality: 75, effort: 3 })
              .toFile(path.join(THUMBNAILS_DIR, thumbnailFilename));

            const driveUrl =
              photo.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(photo.id)}/view?usp=sharing`;
            const driveDownloadUrl =
              photo.webContentLink || `https://drive.google.com/uc?export=download&id=${encodeURIComponent(photo.id)}`;

            await prisma.media.create({
              data: {
                type: 'PHOTO',
                thumbnailUrl: `/api/media/thumbnail/${thumbnailFilename}`,
                previewUrl: `/api/media/preview/${previewFilename}`,
                eventId: event.id,
                ownerUserId,
                aiStatus: 'PENDING',
                priority: 1,
                originalFilename: null,
                originalName: photo.displayPath,
                originalMimeType: photo.mimeType,
                originalSize: photo.size > 0 ? photo.size : null,
                originalPrunedAt: new Date(),
                driveFileId: photo.id,
                driveUrl,
                driveDownloadUrl,
                driveSyncStatus: 'UPLOADED',
                driveSyncedAt: new Date(),
                expiresAt: mediaExpiresAt,
              },
            });

            job.progress.importedPhotos += 1;
            job.progress.currentFolder = photo.folderPath;
          } catch (err: any) {
            job.progress.failedPhotos += 1;
            if (job.warnings.length < 15) {
              job.warnings.push(`Foto '${photo.displayPath}': ${String(err?.message || err).slice(0, 140)}`);
            }
          } finally {
            job.updatedAt = new Date().toISOString();
          }
        },
        () => cancelledJobIds.has(job.id)
      );
    }

    if (cancelledJobIds.has(job.id)) {
      job.status = 'CANCELLED';
      job.phaseLabel = 'Import dihentikan setelah sebagian proses selesai.';
      job.finishedAt = new Date().toISOString();
      return;
    }

    // PHASE 3: VIDEOS SECOND (Priority 2 — Drive HD Embed + Optional Guarded Video AI)
    if (job.options.includeVideos && newVideos.length > 0) {
      job.status = 'IMPORTING_VIDEOS';
      job.phaseLabel = job.options.enableVideoAiScan
        ? `Mengimpor ${newVideos.length} video (Prioritas 2 · AI Video dijaga batas Disk/CPU/RAM)…`
        : `Mengimpor ${newVideos.length} video (mode Drive Embed HD · 0 beban server)…`;
      job.updatedAt = new Date().toISOString();

      const maxVideoBytes = job.options.maxVideoScanMb * 1024 * 1024;

      await runWithConcurrency(
        newVideos,
        2,
        async (video) => {
          if (cancelledJobIds.has(job.id)) return;
          try {
            const baseId = `gdv-${Date.now()}-${randomUUID().slice(0, 8)}`;
            const thumbnailUrl = await generateVideoPosterThumbnail(video, creds, baseId);

            const driveUrl =
              video.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(video.id)}/view?usp=sharing`;
            const driveDownloadUrl =
              video.webContentLink || `https://drive.google.com/uc?export=download&id=${encodeURIComponent(video.id)}`;
            const driveEmbedPreview = `https://drive.google.com/file/d/${encodeURIComponent(video.id)}/preview`;

            let aiStatus: 'PENDING' | 'DONE' = 'DONE';
            let aiError: string | null = null;
            let processedAt: Date | null = new Date();

            if (job.options.enableVideoAiScan) {
              if (video.size > 0 && video.size > maxVideoBytes) {
                const sizeMb = (video.size / (1024 * 1024)).toFixed(0);
                aiStatus = 'DONE';
                processedAt = new Date();
                aiError = `AI Video dilewati (Guard ukuran: ${sizeMb} MB > batas ${job.options.maxVideoScanMb} MB) — tetap bisa diputar & unduh HD via Drive.`;
                job.progress.videosAiSkippedByGuard += 1;
              } else {
                aiStatus = 'PENDING';
                processedAt = null;
                job.progress.videosQueuedForAi += 1;
              }
            }

            await prisma.media.create({
              data: {
                type: 'VIDEO',
                thumbnailUrl,
                previewUrl: driveEmbedPreview,
                eventId: event.id,
                ownerUserId,
                aiStatus,
                aiError,
                processedAt,
                priority: 2,
                originalFilename: null,
                originalName: video.displayPath,
                originalMimeType: video.mimeType,
                originalSize: video.size > 0 ? video.size : null,
                originalPrunedAt: new Date(),
                driveFileId: video.id,
                driveUrl,
                driveDownloadUrl,
                driveSyncStatus: 'UPLOADED',
                driveSyncedAt: new Date(),
                expiresAt: mediaExpiresAt,
              },
            });

            job.progress.importedVideos += 1;
            job.progress.currentFolder = video.folderPath;
          } catch (err: any) {
            job.progress.failedVideos += 1;
            if (job.warnings.length < 15) {
              job.warnings.push(`Video '${video.displayPath}': ${String(err?.message || err).slice(0, 140)}`);
            }
          } finally {
            job.updatedAt = new Date().toISOString();
          }
        },
        () => cancelledJobIds.has(job.id)
      );
    }

    job.status = cancelledJobIds.has(job.id) ? 'CANCELLED' : 'COMPLETED';
    job.phaseLabel =
      job.status === 'CANCELLED'
        ? 'Import dibatalkan.'
        : `Selesai: ${job.progress.importedPhotos} foto & ${job.progress.importedVideos} video baru diimpor (${job.progress.skippedDuplicates} duplikat dilewati).`;
    job.finishedAt = new Date().toISOString();
    job.updatedAt = job.finishedAt;
  } catch (err: any) {
    job.status = 'FAILED';
    job.error = String(err?.message || err);
    job.phaseLabel = 'Import gagal.';
    job.finishedAt = new Date().toISOString();
    job.updatedAt = job.finishedAt;
  }
}

export async function startDriveFolderImportJob(params: {
  eventSlug: string;
  folderInput: string;
  includeSubfolders?: boolean;
  includeVideos?: boolean;
  enableVideoAiScan?: boolean;
  maxVideoScanMb?: number;
  userId: string;
  userRole: string;
  userEmail?: string | null;
}): Promise<DriveImportJob> {
  // Verify read credentials upfront so error returns synchronously
  await getGDriveReadCredentials();

  const rootId = extractDriveFileOrFolderId(params.folderInput);
  if (!rootId || rootId.length < 10) {
    throw new Error('Link atau ID Folder Google Drive tidak valid.');
  }

  const event = await prisma.event.findUnique({
    where: { slug: params.eventSlug },
    select: { id: true, slug: true, title: true, organizerId: true },
  });
  if (!event) {
    throw new Error(`Acara '${params.eventSlug}' tidak ditemukan.`);
  }
  if (event.organizerId !== params.userId && params.userRole !== 'ADMIN') {
    throw new Error('Anda tidak memiliki izin mengimpor media ke acara ini.');
  }

  // Prevent overlapping active jobs on the same event
  const activeForEvent = Array.from(importJobs.values()).find(
    (j) =>
      j.eventId === event.id &&
      ['QUEUED', 'DISCOVERING', 'IMPORTING_PHOTOS', 'IMPORTING_VIDEOS'].includes(j.status)
  );
  if (activeForEvent) {
    throw new Error('Proses scan/import Google Drive untuk acara ini masih berjalan. Tunggu selesai atau batalkan terlebih dahulu.');
  }

  const guardCfg = getVideoAiGuardThresholds();
  const maxVideoScanMb = normalizeGuardThresholds({
    ...guardCfg,
    ...(params.maxVideoScanMb !== undefined ? { maxVideoFileMb: params.maxVideoScanMb } : {}),
  }).maxVideoFileMb;

  const nowIso = new Date().toISOString();
  const job: DriveImportJob = {
    id: `imp_${Date.now()}_${randomUUID().slice(0, 6)}`,
    eventId: event.id,
    eventSlug: event.slug,
    eventTitle: event.title,
    folderInput: params.folderInput.trim(),
    rootId,
    rootName: null,
    status: 'QUEUED',
    phaseLabel: 'Menyiapkan koneksi Google Drive…',
    options: {
      includeSubfolders: params.includeSubfolders !== false,
      includeVideos: params.includeVideos !== false,
      enableVideoAiScan: Boolean(params.enableVideoAiScan),
      maxVideoScanMb,
      maxDepth: 10,
    },
    progress: {
      foldersScanned: 0,
      currentFolder: '',
      discoveredPhotos: 0,
      discoveredVideos: 0,
      skippedDuplicates: 0,
      ignoredFiles: 0,
      importedPhotos: 0,
      failedPhotos: 0,
      importedVideos: 0,
      failedVideos: 0,
      videosQueuedForAi: 0,
      videosAiSkippedByGuard: 0,
    },
    folderSummary: [],
    warnings: [],
    error: null,
    startedAt: nowIso,
    finishedAt: null,
    updatedAt: nowIso,
    startedBy: params.userEmail || params.userId,
  };

  importJobs.set(job.id, job);
  pruneOldJobs();

  // Save the scanned root folder ID on the event for easy reference
  await prisma.event
    .update({
      where: { id: event.id },
      data: { driveFolderId: rootId },
    })
    .catch(() => {});

  // Kick off background worker asynchronously
  void executeImportJob(job, params.userId);

  return job;
}

export function getDriveImportJob(jobId: string): DriveImportJob | null {
  return importJobs.get(jobId) || null;
}

export function listDriveImportJobs(eventSlug?: string): DriveImportJob[] {
  const all = Array.from(importJobs.values()).sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
  );
  if (eventSlug) {
    return all.filter((j) => j.eventSlug === eventSlug);
  }
  return all;
}

export function cancelDriveImportJob(jobId: string): DriveImportJob | null {
  const job = importJobs.get(jobId);
  if (!job) return null;
  if (['QUEUED', 'DISCOVERING', 'IMPORTING_PHOTOS', 'IMPORTING_VIDEOS'].includes(job.status)) {
    cancelledJobIds.add(jobId);
    job.phaseLabel = 'Membatalkan proses…';
    job.updatedAt = new Date().toISOString();
  }
  return job;
}

/**
 * Guarded On-Demand Video Stager called exclusively by apps/ai-worker for Drive-imported videos.
 * Strictly enforces:
 *   1. Photo-first priority (zero PENDING/PROCESSING photos)
 *   2. Single video staged at a time
 *   3. Max video size cap + live Disk, CPU, and RAM guardrails (before AND during download)
 */
export async function stageDriveVideoForAi(mediaId: number): Promise<{
  staged: boolean;
  retryable: boolean;
  filePath?: string;
  sizeBytes?: number;
  reason?: string;
  resources: SystemResourceSnapshot;
}> {
  const thresholds = getVideoAiGuardThresholds();

  // 1. Strict Photo-First Enforcement
  const activePhotosCount = await prisma.media.count({
    where: {
      type: 'PHOTO',
      aiStatus: { in: ['PENDING', 'PROCESSING'] },
    },
  });
  if (activePhotosCount > 0) {
    return {
      staged: false,
      retryable: true,
      reason: `Prioritas Foto: masih ada ${activePhotosCount} foto yang sedang/menunggu dipindai AI.`,
      resources: getSystemResourceSnapshot({ thresholds }),
    };
  }

  // 2. Concurrency lock (only 1 staged Drive video at any time)
  if (activeVideoStageLock && activeVideoStageLock.mediaId !== mediaId) {
    // Auto-expire stale lock after 15 minutes
    if (Date.now() - activeVideoStageLock.startedAt < 15 * 60 * 1000) {
      return {
        staged: false,
        retryable: true,
        reason: `Video lain (#${activeVideoStageLock.mediaId}) sedang diproses. Hanya 1 video pada satu waktu.`,
        resources: getSystemResourceSnapshot({ thresholds }),
      };
    }
    activeVideoStageLock = null;
  }

  const media = await prisma.media.findUnique({
    where: { id: mediaId },
    select: {
      id: true,
      type: true,
      driveFileId: true,
      originalName: true,
      originalMimeType: true,
      originalSize: true,
      thumbnailUrl: true,
    },
  });

  if (!media || media.type !== 'VIDEO' || !media.driveFileId) {
    return {
      staged: false,
      retryable: false,
      reason: 'Media video Google Drive tidak valid atau driveFileId kosong.',
      resources: getSystemResourceSnapshot({ thresholds }),
    };
  }

  const maxBytes = thresholds.maxVideoFileMb * 1024 * 1024;
  const knownSize = Number(media.originalSize || 0);
  if (knownSize > 0 && knownSize > maxBytes) {
    return {
      staged: false,
      retryable: false,
      reason: `Ukuran video (${(knownSize / (1024 * 1024)).toFixed(0)} MB) melebihi batas aman scan AI (${thresholds.maxVideoFileMb} MB). Video tetap bisa diputar & diunduh HD via Drive.`,
      resources: getSystemResourceSnapshot({ thresholds }),
    };
  }

  // 3. Pre-download Resource Security Guard (Disk + CPU + RAM)
  const requiredExtraDiskBytes = Math.max(knownSize, 80 * 1024 * 1024) * 2;
  const preCheck = getSystemResourceSnapshot({ requiredExtraDiskBytes, thresholds });
  if (!preCheck.guard.safeForVideoAi) {
    return {
      staged: false,
      retryable: preCheck.guard.retryable,
      reason: `Resource Guard menahan AI video: ${preCheck.guard.reasons.join(' · ')}`,
      resources: preCheck,
    };
  }

  let creds: GDriveReadCredentials;
  try {
    creds = await getGDriveReadCredentials();
  } catch (err: any) {
    return {
      staged: false,
      retryable: false,
      reason: String(err?.message || 'Kredensial Google Drive tidak tersedia.'),
      resources: preCheck,
    };
  }

  ensureStageDir();
  const ext = path.extname(media.originalName || '').toLowerCase() || '.mp4';
  const safeExt = SUPPORTED_VIDEO_EXTS.has(ext) ? ext : '.mp4';
  const tempPath = path.join(DRIVE_VIDEO_STAGE_DIR, `media-${media.id}${safeExt}`);

  activeVideoStageLock = { mediaId: media.id, startedAt: Date.now() };
  try {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch {}
    }

    const downloadUrl = buildDriveApiUrl(
      `/drive/v3/files/${encodeURIComponent(media.driveFileId)}`,
      { alt: 'media', supportsAllDrives: 'true', acknowledgeAbuse: 'true' },
      creds
    );

    const resp = await fetch(downloadUrl, {
      headers: buildDriveHeaders(creds),
      signal: AbortSignal.timeout(5 * 60 * 1000),
    });

    if (!resp.ok || !resp.body) {
      activeVideoStageLock = null;
      const errText = await resp.text().catch(() => '');
      const retryable = resp.status === 429 || resp.status >= 500;
      return {
        staged: false,
        retryable,
        reason: `Gagal mengunduh sementara video dari Drive (${resp.status}): ${errText.slice(0, 140)}`,
        resources: getSystemResourceSnapshot({ thresholds }),
      };
    }

    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      activeVideoStageLock = null;
      try { await resp.body.cancel(); } catch {}
      return {
        staged: false,
        retryable: false,
        reason: `Ukuran video (${(contentLength / (1024 * 1024)).toFixed(0)} MB) melebihi batas aman scan AI (${thresholds.maxVideoFileMb} MB).`,
        resources: getSystemResourceSnapshot({ thresholds }),
      };
    }

    // Stream directly to temp file with live disk & size guardrails every ~4 MB
    const writeStream = fs.createWriteStream(tempPath);
    const reader = resp.body.getReader();
    let downloadedBytes = 0;
    let lastDiskCheckBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        downloadedBytes += value.byteLength;
        if (downloadedBytes > maxBytes) {
          throw Object.assign(
            new Error(`Stream video melebihi batas aman ${thresholds.maxVideoFileMb} MB — dibatalkan.`),
            { retryable: false }
          );
        }

        if (downloadedBytes - lastDiskCheckBytes >= 4 * 1024 * 1024) {
          lastDiskCheckBytes = downloadedBytes;
          const midCheck = getSystemResourceSnapshot({ thresholds });
          if (midCheck.disk.totalGb > 0 && midCheck.disk.freeGb < thresholds.minDiskFreeGb) {
            throw Object.assign(
              new Error(`Sisa storage turun ke ${midCheck.disk.freeGb.toFixed(1)} GB (< ${thresholds.minDiskFreeGb} GB) saat unduh video — dibatalkan demi keamanan server.`),
              { retryable: false }
            );
          }
        }

        if (!writeStream.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => writeStream.once('drain', resolve));
        }
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.end(() => resolve());
        writeStream.once('error', reject);
      });
    } catch (streamErr: any) {
      try { await reader.cancel(); } catch {}
      try { writeStream.destroy(); } catch {}
      try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
      activeVideoStageLock = null;
      return {
        staged: false,
        retryable: Boolean(streamErr?.retryable),
        reason: String(streamErr?.message || 'Gagal mengunduh sementara video.'),
        resources: getSystemResourceSnapshot({ thresholds }),
      };
    }

    // Opportunistically upgrade placeholder video thumbnail using FFmpeg while staged
    if (media.thumbnailUrl) {
      const thumbFile = path.join(THUMBNAILS_DIR, path.basename(media.thumbnailUrl));
      try {
        const thumbStat = fs.existsSync(thumbFile) ? fs.statSync(thumbFile) : null;
        if (!thumbStat || thumbStat.size < 6000) {
          await new Promise<void>((resolve) => {
            const ff = spawn(
              'ffmpeg',
              [
                '-nostdin',
                '-loglevel', 'error',
                '-threads', '1',
                '-ss', '00:00:01',
                '-i', tempPath,
                '-vframes', '1',
                '-vf', 'scale=400:400:force_original_aspect_ratio=increase,crop=400:400',
                '-f', 'image2',
                '-vcodec', 'libwebp',
                '-y',
                thumbFile,
              ],
              { windowsHide: true }
            );
            ff.on('close', () => resolve());
            ff.on('error', () => resolve());
          });
        }
      } catch {
        // non-critical thumbnail refresh
      }
    }

    return {
      staged: true,
      retryable: false,
      filePath: tempPath,
      sizeBytes: downloadedBytes,
      resources: getSystemResourceSnapshot({ thresholds }),
    };
  } catch (err: any) {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
    activeVideoStageLock = null;
    return {
      staged: false,
      retryable: true,
      reason: String(err?.message || err),
      resources: getSystemResourceSnapshot({ thresholds }),
    };
  }
}

export function cleanupStagedDriveVideo(mediaId: number): { cleaned: boolean; deletedFiles: number } {
  let deletedFiles = 0;
  try {
    if (fs.existsSync(DRIVE_VIDEO_STAGE_DIR)) {
      const prefix = `media-${mediaId}.`;
      for (const entry of fs.readdirSync(DRIVE_VIDEO_STAGE_DIR)) {
        if (entry.startsWith(prefix)) {
          try {
            fs.unlinkSync(path.join(DRIVE_VIDEO_STAGE_DIR, entry));
            deletedFiles += 1;
          } catch {}
        }
      }
    }
  } catch {}
  if (activeVideoStageLock?.mediaId === mediaId) {
    activeVideoStageLock = null;
  }
  return { cleaned: true, deletedFiles };
}

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import sharp from 'sharp';
sharp.cache(false); // Prevents Windows file descriptor lock
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR, FACE_CROPS_DIR, CHUNKS_DIR, EXPORTS_DIR, BACKUPS_DIR, EVENTS_STORAGE_DIR } from '../config.js';

export function ensureStorageDirs() {
  for (const dir of [ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR, FACE_CROPS_DIR, CHUNKS_DIR, EXPORTS_DIR, BACKUPS_DIR, EVENTS_STORAGE_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Computes directory size recursively in bytes.
 */
export function getDirectorySize(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        try {
          total += fs.statSync(fullPath).size;
        } catch {}
      } else if (entry.isDirectory()) {
        total += getDirectorySize(fullPath);
      }
    }
  } catch {}
  return total;
}

/**
 * Generates 1280px preview and 400px thumbnail for photos using sharp.
 */
export async function processPhotoMedia(originalFilePath: string, baseId: string): Promise<{ previewUrl: string; thumbnailUrl: string }> {
  const previewFilename = `${baseId}.webp`;
  const thumbnailFilename = `${baseId}.webp`;

  const previewPath = path.join(PREVIEWS_DIR, previewFilename);
  const thumbnailPath = path.join(THUMBNAILS_DIR, thumbnailFilename);

  // High performance Sharp processing (Rule 2: lightweight WebP)
  await sharp(originalFilePath)
    .rotate() // Auto-orient based on EXIF
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80, effort: 3 })
    .toFile(previewPath);

  await sharp(originalFilePath)
    .rotate()
    .resize(400, 400, { fit: 'cover', position: 'center' })
    .webp({ quality: 75, effort: 3 })
    .toFile(thumbnailPath);

  return {
    previewUrl: `/api/media/preview/${previewFilename}`,
    thumbnailUrl: `/api/media/thumbnail/${thumbnailFilename}`,
  };
}

/**
 * Extracts a 400px WebP poster thumbnail from a video file at 1s timestamp via FFmpeg.
 */
export async function processVideoMedia(originalFilePath: string, originalFilename: string, baseId: string): Promise<{ previewUrl: string; thumbnailUrl: string }> {
  const thumbnailFilename = `${baseId}.webp`;
  const thumbnailPath = path.join(THUMBNAILS_DIR, thumbnailFilename);

  await new Promise<void>((resolve, reject) => {
    // Rule 4: No video transcoding. Only extract single frame poster
    const ffmpeg = spawn('ffmpeg', [
      '-ss', '00:00:01',
      '-i', originalFilePath,
      '-vframes', '1',
      '-vf', 'scale=400:400:force_original_aspect_ratio=increase,crop=400:400',
      '-f', 'image2',
      '-vcodec', 'libwebp',
      '-y',
      thumbnailPath,
    ], { windowsHide: true });

    ffmpeg.on('close', (code) => {
      if (code === 0 && fs.existsSync(thumbnailPath)) {
        resolve();
      } else {
        // Fallback: try frame 0 if 1 second was beyond duration
        const fallbackFfmpeg = spawn('ffmpeg', [
          '-i', originalFilePath,
          '-vframes', '1',
          '-vf', 'scale=400:400:force_original_aspect_ratio=increase,crop=400:400',
          '-f', 'image2',
          '-vcodec', 'libwebp',
          '-y',
          thumbnailPath,
        ], { windowsHide: true });
        fallbackFfmpeg.on('close', (fCode) => {
          if (fCode === 0 && fs.existsSync(thumbnailPath)) {
            resolve();
          } else {
            reject(new Error(`FFmpeg thumbnail generation failed with code ${fCode}`));
          }
        });
      }
    });

    ffmpeg.on('error', (err) => reject(err));
  });

  return {
    previewUrl: `/api/media/stream/${originalFilename}`,
    thumbnailUrl: `/api/media/thumbnail/${thumbnailFilename}`,
  };
}

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const archiverPkg: any = require('archiver');
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR, EXPORTS_DIR } from '../config.js';

export interface ExportMediaItem {
  id: number;
  type: string;
  thumbnailUrl: string;
  previewUrl?: string | null;
  eventId?: string | null;
}

export function sanitizeArchiveEntryName(rawName: string, id: number, fallbackExt: string = '.jpg'): string {
  // Strip paths, control characters, and unsafe symbols
  const base = path.basename(rawName).trim();
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+|_+$/g, '');

  const ext = path.extname(cleaned) || fallbackExt;
  const nameWithoutExt = path.basename(cleaned, ext);
  return `moment-${id}-${nameWithoutExt || 'photo'}${ext}`;
}

export function resolveMediaDiskPath(item: ExportMediaItem): { filePath: string; exists: boolean } {
  // Try preview first (high res WebP/MP4), then original, then thumbnail
  if (item.previewUrl) {
    const filename = path.basename(item.previewUrl);
    // Videos use ORIGINALS_DIR for range streaming; photos use PREVIEWS_DIR
    const targetDir = item.type === 'VIDEO' ? ORIGINALS_DIR : PREVIEWS_DIR;
    const candidate = path.join(targetDir, filename);
    if (fs.existsSync(candidate)) {
      return { filePath: candidate, exists: true };
    }
  }

  // Fallback to thumbnail
  if (item.thumbnailUrl) {
    const filename = path.basename(item.thumbnailUrl);
    const candidate = path.join(THUMBNAILS_DIR, filename);
    if (fs.existsSync(candidate)) {
      return { filePath: candidate, exists: true };
    }
  }

  return { filePath: '', exists: false };
}

function createArchive(options: any = { zlib: { level: 5 } }) {
  if (typeof archiverPkg === 'function') {
    return archiverPkg('zip', options);
  }
  if (archiverPkg.ZipArchive) {
    return new archiverPkg.ZipArchive(options);
  }
  if (archiverPkg.Archiver) {
    return new archiverPkg.Archiver(options);
  }
  throw new Error('Could not instantiate archiver: no compatible constructor found.');
}

/**
 * Streams media files into an archiver zip stream without buffering the entire archive in RAM.
 */
export async function streamMediaZip(
  items: ExportMediaItem[],
  outputDestination: NodeJS.WritableStream,
  options?: {
    onProgress?: (processed: number, total: number) => Promise<void> | void;
    checkCancelled?: () => Promise<boolean> | boolean;
    archiveTitle?: string;
  }
): Promise<{ totalItems: number; processedItems: number; skippedItems: number; bytesWritten: number }> {
  return new Promise(async (resolve, reject) => {
    let archive: any;
    try {
      archive = createArchive({
        zlib: { level: 5 }, // Balanced compression speed vs CPU
      });
    } catch (err) {
      return reject(err);
    }

    let processedCount = 0;
    let skippedCount = 0;
    const manifestLines: string[] = [
      `CAM. — Capture at Moment Export Archive`,
      `Generated: ${new Date().toISOString()}`,
      `Title: ${options?.archiveTitle || 'Exported Media Selection'}`,
      `Total Requested: ${items.length}`,
      `-----------------------------------------`,
    ];

    archive.on('error', (err: any) => {
      reject(err);
    });

    archive.on('warning', (err: any) => {
      console.warn('[Archiver warning]:', err);
    });

    // Pipe archive output to destination (file or HTTP response)
    archive.pipe(outputDestination);

    let resolved = false;
    const finishPromise = new Promise<void>((done) => {
      if ('on' in outputDestination && typeof (outputDestination as any).on === 'function') {
        const dest: any = outputDestination;
        if (dest.writableEnded || dest.closed) {
          return done();
        }
        const onEnd = () => {
          if (!resolved) {
            resolved = true;
            done();
          }
        };
        dest.once('finish', onEnd);
        dest.once('close', onEnd);
      } else {
        done();
      }
    });

    try {
      for (let i = 0; i < items.length; i++) {
        if (options?.checkCancelled) {
          const isCancelled = await options.checkCancelled();
          if (isCancelled) {
            archive.abort();
            return reject(new Error('Export job cancelled by user'));
          }
        }

        const item = items[i];
        const resolved = resolveMediaDiskPath(item);

        if (resolved.exists) {
          const entryExt = item.type === 'VIDEO' ? '.mp4' : path.extname(resolved.filePath) || '.webp';
          const entryName = sanitizeArchiveEntryName(path.basename(resolved.filePath), item.id, entryExt);
          archive.file(resolved.filePath, { name: entryName });
          manifestLines.push(`[OK] Media #${item.id} -> ${entryName}`);
          processedCount++;
        } else {
          manifestLines.push(`[MISSING] Media #${item.id} was not found on storage.`);
          skippedCount++;
        }

        if (options?.onProgress) {
          await options.onProgress(i + 1, items.length);
        }
      }

      // Append manifest.txt summary inside the ZIP
      manifestLines.push(`-----------------------------------------`);
      manifestLines.push(`Included: ${processedCount} | Skipped: ${skippedCount}`);
      archive.append(manifestLines.join('\n'), { name: 'manifest.txt' });

      // Finalize the archive stream
      await archive.finalize();

      // Wait for output stream to close/finish
      await finishPromise;

      resolve({
        totalItems: items.length,
        processedItems: processedCount,
        skippedItems: skippedCount,
        bytesWritten: typeof archive.pointer === 'function' ? archive.pointer() : 0,
      });
    } catch (err) {
      try {
        archive.abort();
      } catch {}
      reject(err);
    }
  });
}

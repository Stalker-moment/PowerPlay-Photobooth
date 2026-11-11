import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { CHUNKS_DIR } from '../config.js';

export interface FileValidationResult {
  isValid: boolean;
  detectedType: string;
  isVideo: boolean;
  error?: string;
}

/**
 * Validates file magic bytes (file signature) to ensure uploaded content matches permitted media types.
 */
export async function validateFileSignature(filePath: string): Promise<FileValidationResult> {
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(32);
  const bytesRead = fs.readSync(fd, buffer, 0, 32, 0);
  fs.closeSync(fd);

  if (bytesRead < 4) {
    return { isValid: false, detectedType: 'unknown', isVideo: false, error: 'File too small to identify format.' };
  }

  // 1. JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isValid: true, detectedType: 'image/jpeg', isVideo: false };
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { isValid: true, detectedType: 'image/png', isVideo: false };
  }

  // 3. WebP: RIFF .... WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { isValid: true, detectedType: 'image/webp', isVideo: false };
  }

  // 4. MP4 / MOV: bytes 4-8 are 'ftyp'
  if (
    bytesRead >= 8 &&
    buffer[4] === 0x66 && // 'f'
    buffer[5] === 0x74 && // 't'
    buffer[6] === 0x79 && // 'y'
    buffer[7] === 0x70    // 'p'
  ) {
    return { isValid: true, detectedType: 'video/mp4', isVideo: true };
  }

  // 5. Matroska / WebM: 1A 45 DF A3 (EBML Header)
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { isValid: true, detectedType: 'video/webm', isVideo: true };
  }

  return {
    isValid: false,
    detectedType: 'unknown',
    isVideo: false,
    error: 'Unsupported file format signature. Allowed formats: JPEG, PNG, WebP, MP4, WebM/MKV.',
  };
}

/**
 * Sequentially streams chunks into the final destination with bounded memory (64 KB buffer)
 * and calculates SHA256 checksum during the assembly.
 */
export async function assembleChunksAndHash(
  sessionId: string,
  totalChunks: number,
  outputFilePath: string
): Promise<{ sha256: string; totalBytes: number }> {
  const sessionChunkDir = path.join(CHUNKS_DIR, sessionId);
  if (!fs.existsSync(sessionChunkDir)) {
    throw new Error(`Chunk directory not found for session ${sessionId}`);
  }

  const hash = crypto.createHash('sha256');
  const writeStream = fs.createWriteStream(outputFilePath, { highWaterMark: 64 * 1024 });

  let totalBytes = 0;

  for (let index = 0; index < totalChunks; index++) {
    const chunkPath = path.join(sessionChunkDir, `chunk_${index}.part`);
    if (!fs.existsSync(chunkPath)) {
      writeStream.destroy();
      if (fs.existsSync(outputFilePath)) fs.unlinkSync(outputFilePath);
      throw new Error(`Missing chunk #${index} for session ${sessionId}`);
    }

    await new Promise<void>((resolve, reject) => {
      const readStream = fs.createReadStream(chunkPath, { highWaterMark: 64 * 1024 });

      readStream.on('data', (chunk: string | Buffer) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        hash.update(buf);
      });

      readStream.on('error', (err) => reject(err));

      readStream.on('end', () => resolve());

      readStream.pipe(writeStream, { end: false });
    });
  }

  await new Promise<void>((resolve, reject) => {
    writeStream.end((err?: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });

  const sha256 = hash.digest('hex');

  // Clean up chunk files and directory
  try {
    for (let index = 0; index < totalChunks; index++) {
      const chunkPath = path.join(sessionChunkDir, `chunk_${index}.part`);
      if (fs.existsSync(chunkPath)) fs.unlinkSync(chunkPath);
    }
    if (fs.existsSync(sessionChunkDir)) fs.rmdirSync(sessionChunkDir);
  } catch (err: any) {
    console.warn(`[ResumableUpload] Failed to remove chunks directory ${sessionId}:`, err.message);
  }

  return { sha256, totalBytes };
}

/**
 * Removes chunk folder for a cancelled or failed session.
 */
export function removeSessionChunks(sessionId: string): void {
  const sessionChunkDir = path.join(CHUNKS_DIR, sessionId);
  try {
    if (fs.existsSync(sessionChunkDir)) {
      const files = fs.readdirSync(sessionChunkDir);
      for (const f of files) {
        fs.unlinkSync(path.join(sessionChunkDir, f));
      }
      fs.rmdirSync(sessionChunkDir);
    }
  } catch (err: any) {
    console.warn(`[ResumableUpload] Failed to clean chunks for ${sessionId}:`, err.message);
  }
}


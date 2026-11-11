/**
 * Pure TypeScript Client-Side GIF89a Encoder
 * Lightweight, zero-dependency, works in browser and Node.js.
 * Encodes sequence of RGBA pixel frames into a looping animated GIF.
 */

export interface GifFrameInput {
  data: Uint8Array | Uint8ClampedArray; // RGBA pixels (width * height * 4)
  width: number;
  height: number;
  delayMs?: number; // Delay in milliseconds (default 100ms)
}

export interface GifEncoderOptions {
  width: number;
  height: number;
  loop?: number; // 0 = infinite loop
  paletteSize?: number; // 64 or 256
}

// Generate a fast 256-color palette (216 uniform RGB + 32 grayscale + 8 key accents)
function buildStandardPalette(): Uint8Array {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;

  // 1. 6x6x6 uniform RGB cube (216 colors)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }

  // 2. Grayscale ramp (32 levels)
  for (let i = 0; i < 32; i++) {
    const val = Math.round((i * 255) / 31);
    palette[idx++] = val;
    palette[idx++] = val;
    palette[idx++] = val;
  }

  // 3. CAM. Accent colors (Vermilion, Soft Blue, Soft Paper, Midnight, etc.)
  const accents = [
    [0xE6, 0x4B, 0x32], // Vermilion
    [0x50, 0x76, 0xAE], // Soft Blue
    [0x22, 0x37, 0x51], // Ink Navy
    [0xF3, 0xF7, 0xFC], // Light Paper
    [0x36, 0x23, 0x54], // Lavender Dark
    [0x1E, 0x46, 0x2B], // Matcha Green
    [0xFD, 0xE6, 0xED], // Sakura
    [0xFA, 0xF3, 0xD7], // Butter
  ];
  for (const [r, g, b] of accents) {
    if (idx < 256 * 3) {
      palette[idx++] = r;
      palette[idx++] = g;
      palette[idx++] = b;
    }
  }

  return palette;
}

const GLOBAL_PALETTE = buildStandardPalette();

// Map an RGBA color to the closest palette index in O(1)
function quantizePixel(r: number, g: number, b: number): number {
  // Fast uniform quantization to 6x6x6 cube
  const ri = Math.min(5, Math.max(0, Math.round((r * 5) / 255)));
  const gi = Math.min(5, Math.max(0, Math.round((g * 5) / 255)));
  const bi = Math.min(5, Math.max(0, Math.round((b * 5) / 255)));
  return ri * 36 + gi * 6 + bi;
}

class BitWriter {
  private bytes: number[] = [];
  private currentByte = 0;
  private currentBit = 0;

  writeBits(value: number, numBits: number) {
    for (let i = 0; i < numBits; i++) {
      const bit = (value >> i) & 1;
      this.currentByte |= bit << this.currentBit;
      this.currentBit++;
      if (this.currentBit === 8) {
        this.bytes.push(this.currentByte);
        this.currentByte = 0;
        this.currentBit = 0;
      }
    }
  }

  flush(): number[] {
    if (this.currentBit > 0) {
      this.bytes.push(this.currentByte);
      this.currentByte = 0;
      this.currentBit = 0;
    }
    return this.bytes;
  }
}

// LZW Compression for GIF
function lzwCompress(pixelIndices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;

  let codeSize = minCodeSize + 1;
  let nextCode = clearCode + 2;
  const maxTableSize = 4096;

  const bitWriter = new BitWriter();
  // Prefix tree dictionary for fast prefix matching
  let prefixTree = new Map<number, number>();

  const resetDict = () => {
    prefixTree = new Map();
    codeSize = minCodeSize + 1;
    nextCode = clearCode + 2;
  };

  bitWriter.writeBits(clearCode, codeSize);

  let curPrefix = pixelIndices[0];

  for (let i = 1; i < pixelIndices.length; i++) {
    const k = pixelIndices[i];
    const key = (curPrefix << 8) | k;

    if (prefixTree.has(key)) {
      curPrefix = prefixTree.get(key)!;
    } else {
      bitWriter.writeBits(curPrefix, codeSize);

      if (nextCode < maxTableSize) {
        prefixTree.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        bitWriter.writeBits(clearCode, codeSize);
        resetDict();
      }
      curPrefix = k;
    }
  }

  bitWriter.writeBits(curPrefix, codeSize);
  bitWriter.writeBits(eoiCode, codeSize);

  const rawBytes = bitWriter.flush();

  // Pack into GIF sub-blocks (max 255 bytes each)
  const result: number[] = [minCodeSize];
  let offset = 0;
  while (offset < rawBytes.length) {
    const blockSize = Math.min(255, rawBytes.length - offset);
    result.push(blockSize);
    for (let j = 0; j < blockSize; j++) {
      result.push(rawBytes[offset + j]);
    }
    offset += blockSize;
  }
  result.push(0x00); // Block terminator

  return new Uint8Array(result);
}

export class GifEncoder {
  private width: number;
  private height: number;
  private loop: number;
  private output: number[] = [];

  constructor(options: GifEncoderOptions) {
    this.width = options.width;
    this.height = options.height;
    this.loop = options.loop ?? 0;
    this.writeHeader();
  }

  private writeHeader() {
    // 1. Signature 'GIF89a'
    const sig = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
    this.output.push(...sig);

    // 2. Logical Screen Descriptor
    // Width & Height (little endian)
    this.output.push(this.width & 0xff, (this.width >> 8) & 0xff);
    this.output.push(this.height & 0xff, (this.height >> 8) & 0xff);

    // Packed field: Global Color Table Flag = 1, Color Res = 7 (8 bits), Sort = 0, Size = 7 (256 colors)
    this.output.push(0xf7);
    this.output.push(0x00); // Background Color Index
    this.output.push(0x00); // Pixel Aspect Ratio

    // 3. Global Color Table (256 * 3 bytes)
    for (let i = 0; i < GLOBAL_PALETTE.length; i++) {
      this.output.push(GLOBAL_PALETTE[i]);
    }

    // 4. Netscape 2.0 Loop Extension
    if (this.loop !== undefined) {
      this.output.push(
        0x21, 0xff, // Extension introducer & application label
        0x0b, // Block size 11
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, // 'NETSCAPE2.0'
        0x03, 0x01, // Sub-block size 3, loop sub-block ID
        this.loop & 0xff, (this.loop >> 8) & 0xff, // Loop count (0 = infinite)
        0x00 // Terminator
      );
    }
  }

  addFrame(frame: GifFrameInput) {
    const delay = Math.round((frame.delayMs || 100) / 10); // 1/100ths of second

    // 1. Graphic Control Extension
    this.output.push(
      0x21, 0xf9, // Extension introducer & Graphic Control label
      0x04, // Block size 4
      0x08, // Packed fields: Disposal = 2 (restore to background), no user input, no transparency
      delay & 0xff, (delay >> 8) & 0xff, // Delay time
      0x00, // Transparent color index
      0x00 // Block terminator
    );

    // 2. Image Descriptor
    this.output.push(
      0x2c, // Image separator
      0x00, 0x00, // Left 0
      0x00, 0x00, // Top 0
      this.width & 0xff, (this.width >> 8) & 0xff,
      this.height & 0xff, (this.height >> 8) & 0xff,
      0x00 // Packed fields: No local color table, not interlaced
    );

    // 3. Quantize pixels from RGBA to palette indices
    const totalPixels = this.width * this.height;
    const indices = new Uint8Array(totalPixels);
    const data = frame.data;

    for (let p = 0; p < totalPixels; p++) {
      const offset = p * 4;
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      indices[p] = quantizePixel(r, g, b);
    }

    // 4. LZW Compressed Image Data
    const compressed = lzwCompress(indices, 8);
    for (let b = 0; b < compressed.length; b++) {
      this.output.push(compressed[b]);
    }
  }

  finish(): Uint8Array {
    this.output.push(0x3b); // GIF Trailer ';'
    return new Uint8Array(this.output);
  }
}

/**
 * Convenience helper to encode an array of RGBA frames to a GIF Uint8Array
 */
export function encodeGif(frames: GifFrameInput[], options: GifEncoderOptions): Uint8Array {
  const encoder = new GifEncoder(options);
  for (const frame of frames) {
    encoder.addFrame(frame);
  }
  return encoder.finish();
}


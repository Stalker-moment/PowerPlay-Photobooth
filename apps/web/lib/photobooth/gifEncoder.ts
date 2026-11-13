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
  palette?: Uint8Array; // Custom 256-color palette (256 * 3 bytes)
  paletteSize?: number; // 64 or 256
}

/**
 * Builds an adaptive 256-color palette using Median-Cut quantization
 * directly tailored to the actual photo strip colors (skin tones, backgrounds, clothing).
 * Eliminates harsh color-banding, blotches, and posterization.
 */
export function buildAdaptivePalette(
  pixelData: Uint8Array | Uint8ClampedArray,
  maxColors = 256
): Uint8Array {
  // Sample up to 16,000 pixels for fast, accurate color distribution
  const totalPixels = Math.floor(pixelData.length / 4);
  const step = Math.max(1, Math.floor(totalPixels / 16000));
  const samples: { r: number; g: number; b: number }[] = [];

  for (let i = 0; i < totalPixels; i += step) {
    const offset = i * 4;
    // Skip fully transparent pixels
    if (pixelData[offset + 3] < 32) continue;
    samples.push({
      r: pixelData[offset],
      g: pixelData[offset + 1],
      b: pixelData[offset + 2],
    });
  }

  if (samples.length === 0) {
    return buildStandardPalette();
  }

  // Anchor colors to guarantee brand, contrast, and smooth portrait tones remain crisp
  const anchors: [number, number, number][] = [
    [0, 0, 0],          // True Black
    [255, 255, 255],    // Pure White
    [0x23, 0x39, 0x58], // CAM Navy (#233958)
    [0xFF, 0xCF, 0x36], // Sun Yellow (#FFCF36)
    [0xAD, 0x29, 0x4F], // Berry Accent (#AD294F)
    [0xFF, 0xF5, 0xDC], // Warm Paper (#FFF5DC)
    // Dedicated portrait skin tones & warm transitions to eliminate posterization
    [255, 224, 189],    // Light Peach
    [255, 205, 148],    // Warm Fair
    [234, 192, 134],    // Golden Fair
    [224, 172, 105],    // Medium Honey
    [198, 134, 66],     // Tan Warm
    [141, 85, 36],      // Deep Brown
    [70, 40, 20],       // Shadow Skin
    [240, 180, 160],    // Blush Glow
    [210, 150, 130],    // Warm Cheek
    [180, 120, 100],    // Contour Shadow
    [120, 80, 70],      // Dark Hair / Contour
    [50, 45, 45],       // Deep Shadow
  ];
  const targetCuts = maxColors - anchors.length;

  interface ColorBox {
    pixels: { r: number; g: number; b: number }[];
    minR: number; maxR: number;
    minG: number; maxG: number;
    minB: number; maxB: number;
    volume: number;
  }

  function createBox(px: { r: number; g: number; b: number }[]): ColorBox {
    let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (let j = 0; j < px.length; j++) {
      const p = px[j];
      if (p.r < minR) minR = p.r; if (p.r > maxR) maxR = p.r;
      if (p.g < minG) minG = p.g; if (p.g > maxG) maxG = p.g;
      if (p.b < minB) minB = p.b; if (p.b > maxB) maxB = p.b;
    }
    const rSpan = Math.max(0, maxR - minR);
    const gSpan = Math.max(0, maxG - minG);
    const bSpan = Math.max(0, maxB - minB);
    // Weighted by human eye luminance perception
    const volume = (rSpan * 0.299 + gSpan * 0.587 + bSpan * 0.114) * px.length;
    return { pixels: px, minR, maxR, minG, maxG, minB, maxB, volume };
  }

  let boxes: ColorBox[] = [createBox(samples)];

  while (boxes.length < targetCuts) {
    // Find box with highest perceptual volume and at least 2 pixels
    let bestIdx = -1;
    let maxVol = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].pixels.length >= 2 && boxes[i].volume > maxVol) {
        maxVol = boxes[i].volume;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const boxToSplit = boxes[bestIdx];
    const px = boxToSplit.pixels;
    const rSpan = boxToSplit.maxR - boxToSplit.minR;
    const gSpan = boxToSplit.maxG - boxToSplit.minG;
    const bSpan = boxToSplit.maxB - boxToSplit.minB;

    const channel = (rSpan >= gSpan && rSpan >= bSpan) ? 'r' : (gSpan >= bSpan ? 'g' : 'b');
    px.sort((a, b) => a[channel] - b[channel]);

    const mid = px.length >> 1;
    const box1 = createBox(px.slice(0, mid));
    const box2 = createBox(px.slice(mid));

    boxes.splice(bestIdx, 1, box1, box2);
  }

  const palette = new Uint8Array(maxColors * 3);
  let pIdx = 0;

  // 1. Insert anchors
  for (const [r, g, b] of anchors) {
    palette[pIdx++] = r;
    palette[pIdx++] = g;
    palette[pIdx++] = b;
  }

  // 2. Average colors from each quantized cluster
  for (const box of boxes) {
    if (pIdx >= maxColors * 3) break;
    let sumR = 0, sumG = 0, sumB = 0;
    const len = box.pixels.length || 1;
    for (let k = 0; k < box.pixels.length; k++) {
      sumR += box.pixels[k].r;
      sumG += box.pixels[k].g;
      sumB += box.pixels[k].b;
    }
    palette[pIdx++] = Math.round(sumR / len);
    palette[pIdx++] = Math.round(sumG / len);
    palette[pIdx++] = Math.round(sumB / len);
  }

  // Pad remainder with zeros if fewer than maxColors
  while (pIdx < maxColors * 3) {
    palette[pIdx++] = 0;
  }

  return palette;
}

// Generate a fast 256-color palette (216 uniform RGB + 20 skin tone anchors + 12 grayscale levels + 8 accents)
export function buildStandardPalette(): Uint8Array {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;

  // 1. 6x6x6 uniform RGB cube (216 colors, indices 0..215)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }

  // 2. 20 Human Skin Tone & Warm Portrait Anchors (crucial for photobooths)
  const skinTones = [
    [255, 245, 238], // Ivory Glow / Highlight
    [255, 235, 220], // Light Peach Glow
    [250, 220, 200], // Soft Porcelain
    [245, 205, 180], // Warm Cream
    [240, 190, 160], // Fair Skin Tone
    [235, 175, 145], // Rosy Fair
    [225, 185, 140], // Natural Light Warm
    [215, 165, 125], // Medium Beige
    [200, 150, 110], // Warm Honey Tan
    [185, 135,  95], // Golden Sand
    [170, 120,  80], // Medium Warm Brown
    [155, 105,  68], // Rich Caramel
    [138,  88,  54], // Warm Umber
    [120,  72,  42], // Deep Chestnut
    [100,  56,  32], // Bronze Glow
    [ 80,  42,  24], // Deep Warm Shadow
    [ 60,  30,  18], // Rich Espresso Shadow
    [235, 150, 140], // Soft Blush Pink
    [215, 125, 115], // Warm Lip / Cheek Red
    [190,  95,  85], // Deep Terracotta Accent
  ];
  for (const [r, g, b] of skinTones) {
    if (idx < 256 * 3) {
      palette[idx++] = r;
      palette[idx++] = g;
      palette[idx++] = b;
    }
  }

  // 3. 12 Fine-Grained Grayscale & Shadow Levels
  const grays = [
    12, 28, 48, 72, 96, 120, 144, 168, 192, 216, 238, 255,
  ];
  for (const val of grays) {
    if (idx < 256 * 3) {
      palette[idx++] = val;
      palette[idx++] = val;
      palette[idx++] = val;
    }
  }

  // 4. CAM. Brand & Accent colors (8 colors)
  const accents = [
    [0xE6, 0x4B, 0x32], // Vermilion (#E64B32)
    [0x50, 0x76, 0xAE], // Soft Blue (#5076AE)
    [0x22, 0x37, 0x51], // Ink Navy (#223751)
    [0xF3, 0xF7, 0xFC], // Light Paper (#F3F7FC)
    [0xFF, 0xCF, 0x36], // Gold / Sun Yellow (#FFCF36)
    [0x1E, 0x46, 0x2B], // Matcha Green
    [0xFD, 0xE6, 0xED], // Soft Sakura Rose
    [0x11, 0x1B, 0x27], // Deep Midnight Black
  ];
  for (const [r, g, b] of accents) {
    if (idx < 256 * 3) {
      palette[idx++] = r;
      palette[idx++] = g;
      palette[idx++] = b;
    }
  }

  while (idx < 256 * 3) {
    palette[idx++] = 0;
  }

  return palette;
}

const GLOBAL_PALETTE = buildStandardPalette();

// Precompute 15-bit (32x32x32 = 32KB) perceptual lookup table for instant O(1) matching
export function buildColorLookup(palette: Uint8Array = GLOBAL_PALETTE): Uint8Array {
  const lut = new Uint8Array(32768);
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 256; i++) {
          const pr = palette[i * 3];
          const pg = palette[i * 3 + 1];
          const pb = palette[i * 3 + 2];
          // Human eye sensitivity weights: Red 0.299, Green 0.587, Blue 0.114
          const dr = r - pr;
          const dg = g - pg;
          const db = b - pb;
          const dist = 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = bestIdx;
      }
    }
  }
  return lut;
}

const COLOR_LOOKUP = buildColorLookup(GLOBAL_PALETTE);

// Map an RGBA color to closest palette index in O(1) via perceptual LUT
export function quantizePixel(r: number, g: number, b: number): number {
  const r5 = (r >> 3) & 31;
  const g5 = (g >> 3) & 31;
  const b5 = (b >> 3) & 31;
  return COLOR_LOOKUP[(r5 << 10) | (g5 << 5) | b5];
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
  private palette: Uint8Array;
  private colorLookup: Uint8Array;
  private output: number[] = [];

  constructor(options: GifEncoderOptions) {
    this.width = options.width;
    this.height = options.height;
    this.loop = options.loop ?? 0;
    this.palette = options.palette || GLOBAL_PALETTE;
    this.colorLookup = options.palette ? buildColorLookup(this.palette) : COLOR_LOOKUP;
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
    for (let i = 0; i < this.palette.length; i++) {
      this.output.push(this.palette[i]);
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

    // 3. Quantize pixels from RGBA to palette indices with Floyd-Steinberg Error-Diffusion Dithering
    const width = this.width;
    const height = this.height;
    const totalPixels = width * height;
    const indices = new Uint8Array(totalPixels);
    const data = frame.data;

    // 2-row error buffers (width + 2 elements to prevent edge bounds checking)
    const stride = width + 2;
    let curErrors = new Int16Array(stride * 3);
    let nextErrors = new Int16Array(stride * 3);

    for (let y = 0; y < height; y++) {
      nextErrors.fill(0);
      const rowOffset = y * width;

      for (let x = 0; x < width; x++) {
        const p = rowOffset + x;
        const dataOffset = p * 4;
        const errOffset = (x + 1) * 3;

        // Apply error from neighbor pixels and clamp to [0, 255]
        let r = data[dataOffset] + curErrors[errOffset];
        let g = data[dataOffset + 1] + curErrors[errOffset + 1];
        let b = data[dataOffset + 2] + curErrors[errOffset + 2];

        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        // Perceptual nearest palette lookup in O(1)
        const lutIdx = (((r >> 3) & 31) << 10) | (((g >> 3) & 31) << 5) | ((b >> 3) & 31);
        const paletteIdx = this.colorLookup[lutIdx];
        indices[p] = paletteIdx;

        // Quantization error with clamp to avoid runaway dithering artifacts
        const palOffset = paletteIdx * 3;
        let errR = r - this.palette[palOffset];
        let errG = g - this.palette[palOffset + 1];
        let errB = b - this.palette[palOffset + 2];
        if (errR > 48) errR = 48; else if (errR < -48) errR = -48;
        if (errG > 48) errG = 48; else if (errG < -48) errG = -48;
        if (errB > 48) errB = 48; else if (errB < -48) errB = -48;

        // Floyd-Steinberg error distribution:
        // Right: (x+1, y)       -> 7/16
        // Down-Left: (x-1, y+1) -> 3/16
        // Down: (x, y+1)        -> 5/16
        // Down-Right: (x+1, y+1)-> 1/16

        // (x + 1, y)
        curErrors[errOffset + 3]     += (errR * 7) >> 4;
        curErrors[errOffset + 3 + 1] += (errG * 7) >> 4;
        curErrors[errOffset + 3 + 2] += (errB * 7) >> 4;

        // (x - 1, y + 1)
        const nextLeft = errOffset - 3;
        nextErrors[nextLeft]     += (errR * 3) >> 4;
        nextErrors[nextLeft + 1] += (errG * 3) >> 4;
        nextErrors[nextLeft + 2] += (errB * 3) >> 4;

        // (x, y + 1)
        nextErrors[errOffset]     += (errR * 5) >> 4;
        nextErrors[errOffset + 1] += (errG * 5) >> 4;
        nextErrors[errOffset + 2] += (errB * 5) >> 4;

        // (x + 1, y + 1)
        const nextRight = errOffset + 3;
        nextErrors[nextRight]     += (errR * 1) >> 4;
        nextErrors[nextRight + 1] += (errG * 1) >> 4;
        nextErrors[nextRight + 2] += (errB * 1) >> 4;
      }

      // Swap error rows
      const tmp = curErrors;
      curErrors = nextErrors;
      nextErrors = tmp;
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


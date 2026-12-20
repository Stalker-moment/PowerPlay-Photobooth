/**
 * Client-Side Live Photo Recorder
 * Records 1.5-second live video clips per shot and samples frame sequences
 * for instant browser canvas playback and animated GIF composition.
 * Strictly executes 100% client-side with zero server transcoding.
 */

export interface LivePhotoTake {
  id: string;
  stillDataUrl: string;       // Filtered still photo
  rawStillDataUrl: string;    // Raw unfiltered still photo
  videoClipUrl: string;       // Object URL or data URL for 1.5s video playback
  videoBlob?: Blob;           // Blob for downloading / session storage upload
  frames: string[];           // 10-12 sampled frame data URLs for zero-lag canvas playback & GIF encoding
  frameSnapshots?: string[];  // Alias for frames sequence
  durationMs: number;         // Clip duration (default 1500ms)
  timestamp: number;
}

export interface LivePhotoRecordOptions {
  durationMs?: number;       // Recording duration (default 5000ms)
  sampleCount?: number;      // Number of frames to sample for canvas/GIF loop
  filterCss?: string;        // Active filter CSS to bake into preview
  mirror?: boolean;          // Whether to horizontally mirror sampled frames (default true)
}

export interface CountdownLiveRecorderHandle {
  finish: (finalRawStill: string, finalFilteredStill?: string) => Promise<LivePhotoTake>;
  abort: () => void;
}

/**
 * Starts recording a Live Photo immediately when the countdown starts (e.g. 5..4..3..2..1),
 * capturing real motion leading right up to the shutter moment.
 * Call `finish(finalStill)` at countdown 0 so the final posed photo closes the clip with zero post-shutter lag.
 */
export function startCountdownLiveRecording(
  video: HTMLVideoElement,
  stream: MediaStream | null,
  options: LivePhotoRecordOptions = {}
): CountdownLiveRecorderHandle {
  const durationMs = Math.max(1500, Math.min(10000, options.durationMs || 5000));
  const targetSampleCount = Math.min(48, Math.max(20, options.sampleCount || Math.round((durationMs / 1000) * 8)));
  const filterCss = options.filterCss || 'none';
  const mirror = options.mirror !== false;
  const id = `live_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const startedAt = Date.now();

  const width = video.videoWidth || 1920;
  const height = video.videoHeight || 1080;

  const sampleCanvas = document.createElement('canvas');
  const sampleWidth = Math.min(960, width);
  const sampleHeight = Math.max(1, Math.round((height / width) * sampleWidth));
  sampleCanvas.width = sampleWidth;
  sampleCanvas.height = sampleHeight;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (sampleCtx) {
    sampleCtx.imageSmoothingEnabled = true;
    sampleCtx.imageSmoothingQuality = 'high';
  }

  const sampledFrames: string[] = [];
  const captureSampleFrame = () => {
    if (!sampleCtx || !video || video.readyState < 2 || !video.videoWidth) return;
    sampleCtx.save();
    if (mirror) {
      sampleCtx.translate(sampleWidth, 0);
      sampleCtx.scale(-1, 1);
    }
    if (filterCss && filterCss !== 'none') {
      try {
        sampleCtx.filter = filterCss;
      } catch {}
    }
    sampleCtx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
    sampleCtx.restore();
    sampledFrames.push(sampleCanvas.toDataURL('image/jpeg', 0.80));
  };

  // Capture initial frame right as countdown begins
  captureSampleFrame();

  const sampleIntervalMs = Math.max(60, Math.floor(durationMs / targetSampleCount));
  let sampleTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
    if (sampledFrames.length >= targetSampleCount - 1) return;
    captureSampleFrame();
  }, sampleIntervalMs);

  let recorder: MediaRecorder | null = null;
  let chosenMime = 'video/webm';
  const chunks: Blob[] = [];
  let aborted = false;
  let stoppedPromiseResolve: () => void = () => {};
  let recorderStopped = true;

  const stoppedPromise = new Promise<void>((resolve) => {
    stoppedPromiseResolve = resolve;
  });

  if (stream && typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined') {
    try {
      const candidateTypes = [
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      for (const t of candidateTypes) {
        if (MediaRecorder.isTypeSupported(t)) {
          chosenMime = t;
          break;
        }
      }

      recorder = new MediaRecorder(stream, {
        mimeType: chosenMime,
        videoBitsPerSecond: 3_500_000,
      });
      recorderStopped = false;

      recorder.ondataavailable = (e) => {
        if (!aborted && e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        recorderStopped = true;
        stoppedPromiseResolve();
      };
      recorder.onerror = () => {
        recorderStopped = true;
        stoppedPromiseResolve();
      };
      recorder.start(150);
    } catch {
      recorder = null;
      recorderStopped = true;
      stoppedPromiseResolve();
    }
  } else {
    stoppedPromiseResolve();
  }

  const cleanupTimers = () => {
    if (sampleTimer) {
      clearInterval(sampleTimer);
      sampleTimer = null;
    }
  };

  return {
    abort: () => {
      aborted = true;
      cleanupTimers();
      try {
        if (recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      } catch {}
      chunks.length = 0;
      sampledFrames.length = 0;
    },
    finish: async (finalRawStill: string, finalFilteredStill?: string): Promise<LivePhotoTake> => {
      cleanupTimers();
      const stillDataUrl = finalFilteredStill || finalRawStill;

      // Append final crisp shutter frame as the closing pose of the Live Photo
      captureSampleFrame();
      if (sampledFrames.length === 0) {
        sampledFrames.push(stillDataUrl);
      }

      if (recorder && !recorderStopped) {
        try {
          if (recorder.state === 'recording') {
            recorder.stop();
          } else {
            stoppedPromiseResolve?.();
          }
        } catch {
          stoppedPromiseResolve?.();
        }
        await Promise.race([
          stoppedPromise,
          new Promise<void>((res) => setTimeout(res, 600)),
        ]);
      }

      let videoBlob: Blob | undefined;
      let videoClipUrl = stillDataUrl;
      if (!aborted && chunks.length > 0) {
        videoBlob = new Blob(chunks, { type: chosenMime });
        videoClipUrl = URL.createObjectURL(videoBlob);
      }

      const elapsedMs = Math.max(1000, Math.min(durationMs + 500, Date.now() - startedAt));
      return {
        id,
        stillDataUrl,
        rawStillDataUrl: finalRawStill,
        videoClipUrl,
        videoBlob,
        frames: [...sampledFrames],
        frameSnapshots: [...sampledFrames],
        durationMs: Math.max(durationMs, elapsedMs),
        timestamp: Date.now(),
      };
    },
  };
}

/**
 * Capture a 3.2-second Live Photo (Still + Video Clip + Sampled Frame Sequence)
 */
export async function recordLivePhotoTake(
  video: HTMLVideoElement,
  stream: MediaStream | null,
  options: LivePhotoRecordOptions = {}
): Promise<LivePhotoTake> {
  const durationMs = Math.max(1500, Math.min(10000, options.durationMs || 5000));
  const sampleCount = Math.min(48, Math.max(20, options.sampleCount || Math.round((durationMs / 1000) * 8)));
  const filterCss = options.filterCss || 'none';
  const mirror = options.mirror !== false;
  const id = `live_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const width = video.videoWidth || 1920;
  const height = video.videoHeight || 1080;

  // 1. Capture primary still photo (Raw & Filtered)
  const stillCanvas = document.createElement('canvas');
  stillCanvas.width = width;
  stillCanvas.height = height;
  const sCtx = stillCanvas.getContext('2d');
  if (sCtx) {
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';
    if (mirror) {
      sCtx.translate(width, 0);
      sCtx.scale(-1, 1);
    }
    sCtx.drawImage(video, 0, 0, width, height);
  }
  const rawStillDataUrl = stillCanvas.toDataURL('image/jpeg', 0.96);

  const filteredStillCanvas = document.createElement('canvas');
  filteredStillCanvas.width = width;
  filteredStillCanvas.height = height;
  const fCtx = filteredStillCanvas.getContext('2d');
  if (fCtx) {
    fCtx.imageSmoothingEnabled = true;
    fCtx.imageSmoothingQuality = 'high';
    if (mirror) {
      fCtx.translate(width, 0);
      fCtx.scale(-1, 1);
    }
    if (filterCss && filterCss !== 'none') {
      try {
        fCtx.filter = filterCss;
      } catch {}
    }
    fCtx.drawImage(video, 0, 0, width, height);
  }
  const stillDataUrl = filteredStillCanvas.toDataURL('image/jpeg', 0.96);

  // 2. Sample frames over 3.2s for instant synchronized canvas playback & GIF generation
  const sampledFrames: string[] = [stillDataUrl];
  const sampleInterval = Math.max(40, Math.floor(durationMs / sampleCount));

  // Native Full HD sampling canvas for razor-sharp, photorealistic video strips
  const sampleCanvas = document.createElement('canvas');
  const sampleWidth = Math.min(960, width);
  const sampleHeight = Math.round((height / width) * sampleWidth);
  sampleCanvas.width = sampleWidth;
  sampleCanvas.height = sampleHeight;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (sampleCtx) {
    sampleCtx.imageSmoothingEnabled = true;
    sampleCtx.imageSmoothingQuality = 'high';
  }

  const samplingPromise = new Promise<string[]>((resolve) => {
    let count = 1;
    const interval = setInterval(() => {
      if (sampleCtx && video && video.readyState >= 2) {
        sampleCtx.save();
        if (mirror) {
          sampleCtx.translate(sampleWidth, 0);
          sampleCtx.scale(-1, 1);
        }
        if (filterCss && filterCss !== 'none') {
          try {
            sampleCtx.filter = filterCss;
          } catch {}
        }
        sampleCtx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
        sampleCtx.restore();
        sampledFrames.push(sampleCanvas.toDataURL('image/jpeg', 0.82));
      }
      count++;
      if (count >= sampleCount) {
        clearInterval(interval);
        resolve(sampledFrames);
      }
    }, sampleInterval);

    setTimeout(() => {
      clearInterval(interval);
      resolve(sampledFrames);
    }, durationMs + 200);
  });

  // 3. Record video clip using MediaRecorder if supported
  let videoBlob: Blob | undefined;
  let videoClipUrl = stillDataUrl; // fallback

  const mediaRecorderPromise = new Promise<void>((resolve) => {
    if (!stream || typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
      resolve();
      return;
    }

    try {
      const candidateTypes = [
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      let mimeType = 'video/webm';
      for (const t of candidateTypes) {
        if (MediaRecorder.isTypeSupported(t)) {
          mimeType = t;
          break;
        }
      }

      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 3_500_000, // High-performance 3.5 Mbps for crystal-clear motion without payload bloating
      });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        if (chunks.length > 0) {
          videoBlob = new Blob(chunks, { type: mimeType });
          videoClipUrl = URL.createObjectURL(videoBlob);
        }
        resolve();
      };

      recorder.onerror = () => resolve();

      recorder.start(100);
      setTimeout(() => {
        if (recorder.state === 'recording') {
          recorder.stop();
        }
      }, durationMs);
    } catch {
      resolve();
    }
  });

  await Promise.all([samplingPromise, mediaRecorderPromise]);

  return {
    id,
    stillDataUrl,
    rawStillDataUrl,
    videoClipUrl,
    videoBlob,
    frames: sampledFrames,
    frameSnapshots: sampledFrames,
    durationMs,
    timestamp: Date.now(),
  };
}

/**
 * Revoke object URLs created for live photos to prevent memory leaks
 */
export function cleanupLivePhotoTakes(takes: LivePhotoTake[]) {
  if (typeof window === 'undefined') return;
  for (const take of takes) {
    if (take.videoClipUrl && take.videoClipUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(take.videoClipUrl);
      } catch {}
    }
  }
}

/**
 * Synthesize a valid LivePhotoTake with animated video blob from a still photo data URL
 * Guarantees every timeout take or fallback slot has a working video clip and sampled frames.
 */
export async function createLiveTakeFromStill(stillDataUrl: string, durationMs = 5000): Promise<LivePhotoTake> {
  const id = `live_synth_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  let videoBlob: Blob | undefined;
  let videoClipUrl = stillDataUrl;

  if (typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined') {
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject();
        img.src = stillDataUrl;
      });

      const canvas = document.createElement('canvas');
      const w = Math.round((img.naturalWidth || 800) / 8) * 8;
      const h = Math.round((img.naturalHeight || 600) / 8) * 8;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const stream = (canvas as any).captureStream ? (canvas as any).captureStream(30) : null;
        if (stream) {
          const candidateTypes = [
            'video/mp4;codecs=avc1',
            'video/mp4',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
          ];
          let chosenMime = 'video/webm';
          for (const t of candidateTypes) {
            if (MediaRecorder.isTypeSupported(t)) {
              chosenMime = t;
              break;
            }
          }
          const recorder = new MediaRecorder(stream, {
            mimeType: chosenMime,
            videoBitsPerSecond: 10_000_000,
          });
          const chunks: Blob[] = [];
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) chunks.push(e.data);
          };

          await new Promise<void>((resolve) => {
            recorder.onstop = () => {
              if (chunks.length > 0) {
                videoBlob = new Blob(chunks, { type: chosenMime });
                videoClipUrl = URL.createObjectURL(videoBlob);
              }
              resolve();
            };
            recorder.start(100);
            const track = stream.getVideoTracks()[0] as any;
            let count = 0;
            const timer = setInterval(() => {
              count += 100;
              ctx.drawImage(img, 0, 0, w, h);
              track?.requestFrame?.();
              if (count >= durationMs) {
                clearInterval(timer);
                if (recorder.state === 'recording') recorder.stop();
              }
            }, 100);
          });
        }
      }
    } catch {}
  }

  const frames = Array.from({ length: 32 }, () => stillDataUrl);

  return {
    id,
    stillDataUrl,
    rawStillDataUrl: stillDataUrl,
    videoClipUrl,
    videoBlob,
    frames,
    frameSnapshots: frames,
    durationMs,
    timestamp: Date.now(),
  };
}

/**
 * Convert a Blob to a Base64 Data URL string
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string) || '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

/**
 * Render a crisp, hardware-accelerated filtered video clip from sampled live frames.
 * Supports both Natural loop and Boomerang (ping-pong) playback.
 */
export async function createFilteredVideoFromFrames(
  frames: string[],
  filterCss?: string,
  options: {
    durationMs?: number;
    fps?: number;
    loopMode?: 'natural' | 'boomerang';
  } = {}
): Promise<Blob | undefined> {
  if (!frames || frames.length === 0 || typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return undefined;
  }

  try {
    const images = await Promise.all(
      frames.map((src) =>
        new Promise<HTMLImageElement | null>((res) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => res(img);
          img.onerror = () => res(null);
          img.src = src;
        })
      )
    );

    const validImages = images.filter((img): img is HTMLImageElement => img !== null);
    if (validImages.length === 0) return undefined;

    const baseImg = validImages[0];
    const maxDim = 1280;
    let rawW = baseImg.naturalWidth || 1280;
    let rawH = baseImg.naturalHeight || 720;
    if (rawW > maxDim || rawH > maxDim) {
      const s = Math.min(maxDim / rawW, maxDim / rawH);
      rawW = Math.round((rawW * s) / 8) * 8;
      rawH = Math.round((rawH * s) / 8) * 8;
    } else {
      rawW = Math.round(rawW / 8) * 8;
      rawH = Math.round(rawH / 8) * 8;
    }
    const w = rawW;
    const h = rawH;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Sequence calculation: Natural vs Boomerang
    let rawSequence: HTMLImageElement[] = [];
    if (options.loopMode === 'boomerang') {
      const forward = [...validImages];
      const backward = [...validImages].reverse().slice(1, -1);
      rawSequence = [...forward, ...backward];
    } else {
      rawSequence = [...validImages];
    }

    if (rawSequence.length === 0) return undefined;

    // Pre-filter frames onto offscreen canvas buffers to guarantee 100% filter application and zero loop stutter
    const hasFilter = filterCss && filterCss !== 'none';
    const sequence: (HTMLImageElement | HTMLCanvasElement)[] = hasFilter
      ? rawSequence.map((img) => {
          const fc = document.createElement('canvas');
          fc.width = w;
          fc.height = h;
          const fctx = fc.getContext('2d');
          if (fctx) {
            fctx.imageSmoothingEnabled = true;
            fctx.imageSmoothingQuality = 'high';
            try {
              fctx.filter = filterCss;
            } catch {}
            fctx.drawImage(img, 0, 0, w, h);
            return fc;
          }
          return img;
        })
      : rawSequence;

    const fps = options.fps || 30;
    const stream = (canvas as any).captureStream ? (canvas as any).captureStream(fps) : (canvas as any).mozCaptureStream?.(fps);
    if (!stream) return undefined;

    const candidateTypes = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    let chosenMime = 'video/webm';
    for (const t of candidateTypes) {
      if (MediaRecorder.isTypeSupported(t)) {
        chosenMime = t;
        break;
      }
    }

    const recorder = new MediaRecorder(stream, {
      mimeType: chosenMime,
      videoBitsPerSecond: 3_000_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    let videoBlob: Blob | undefined;
    await new Promise<void>((resolve) => {
      let isStopped = false;
      const safeStop = () => {
        if (isStopped) return;
        isStopped = true;
        try {
          if (recorder.state === 'recording') recorder.stop();
          else resolve();
        } catch {
          resolve();
        }
      };

      recorder.onstop = () => {
        if (chunks.length > 0) {
          videoBlob = new Blob(chunks, { type: chosenMime });
        }
        resolve();
      };

      recorder.onerror = () => safeStop();

      recorder.start(100);
      const track = stream.getVideoTracks()[0] as any;
      const targetDuration = Math.min(10000, Math.max(1500, options.durationMs || 5000));
      const frameInterval = Math.max(25, Math.floor(1000 / fps));
      const startTime = performance.now();

      const timer = setInterval(() => {
        if (isStopped) {
          clearInterval(timer);
          return;
        }

        const elapsed = performance.now() - startTime;
        if (elapsed >= targetDuration) {
          clearInterval(timer);
          safeStop();
          return;
        }

        const progress = Math.min(1, elapsed / targetDuration);
        const frameIdx = Math.floor(progress * sequence.length) % sequence.length;
        const curImg = sequence[frameIdx];

        ctx.drawImage(curImg, 0, 0, w, h);
        track?.requestFrame?.();
      }, frameInterval);

      // Hard safety timeout guard
      setTimeout(() => {
        if (!isStopped) {
          clearInterval(timer);
          safeStop();
        }
      }, targetDuration + 300);
    });

    return videoBlob;
  } catch (e) {
    console.warn('Failed to render filtered video from frames:', e);
    return undefined;
  }
}

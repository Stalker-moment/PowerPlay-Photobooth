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
  durationMs?: number;       // Recording duration (default 1500ms)
  sampleCount?: number;      // Number of frames to sample for canvas/GIF loop (default 10)
  filterCss?: string;        // Active filter CSS to bake into preview
}

/**
 * Capture a 1.5-second Live Photo (Still + Video Clip + Sampled Frame Sequence)
 */
export async function recordLivePhotoTake(
  video: HTMLVideoElement,
  stream: MediaStream | null,
  options: LivePhotoRecordOptions = {}
): Promise<LivePhotoTake> {
  const durationMs = options.durationMs || 1500;
  const sampleCount = options.sampleCount || 10;
  const filterCss = options.filterCss || 'none';
  const id = `live_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 960;

  // 1. Capture primary still photo (Raw & Filtered)
  const stillCanvas = document.createElement('canvas');
  stillCanvas.width = width;
  stillCanvas.height = height;
  const sCtx = stillCanvas.getContext('2d');
  if (sCtx) {
    sCtx.translate(width, 0);
    sCtx.scale(-1, 1);
    sCtx.drawImage(video, 0, 0, width, height);
  }
  const rawStillDataUrl = stillCanvas.toDataURL('image/jpeg', 0.95);

  const filteredStillCanvas = document.createElement('canvas');
  filteredStillCanvas.width = width;
  filteredStillCanvas.height = height;
  const fCtx = filteredStillCanvas.getContext('2d');
  if (fCtx) {
    fCtx.translate(width, 0);
    fCtx.scale(-1, 1);
    if (filterCss && filterCss !== 'none') {
      try {
        fCtx.filter = filterCss;
      } catch {}
    }
    fCtx.drawImage(video, 0, 0, width, height);
  }
  const stillDataUrl = filteredStillCanvas.toDataURL('image/jpeg', 0.95);

  // 2. Sample frames over 1.5s for instant synchronized canvas playback & GIF generation
  const sampledFrames: string[] = [stillDataUrl];
  const sampleInterval = Math.max(50, Math.floor(durationMs / sampleCount));

  // Small scratch canvas for sampling frames efficiently
  const sampleCanvas = document.createElement('canvas');
  const sampleWidth = Math.min(640, width);
  const sampleHeight = Math.round((height / width) * sampleWidth);
  sampleCanvas.width = sampleWidth;
  sampleCanvas.height = sampleHeight;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  const samplingPromise = new Promise<string[]>((resolve) => {
    let count = 1;
    const interval = setInterval(() => {
      if (sampleCtx && video && video.readyState >= 2) {
        sampleCtx.save();
        sampleCtx.translate(sampleWidth, 0);
        sampleCtx.scale(-1, 1);
        if (filterCss && filterCss !== 'none') {
          try {
            sampleCtx.filter = filterCss;
          } catch {}
        }
        sampleCtx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
        sampleCtx.restore();
        sampledFrames.push(sampleCanvas.toDataURL('image/jpeg', 0.8));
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
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : 'video/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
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

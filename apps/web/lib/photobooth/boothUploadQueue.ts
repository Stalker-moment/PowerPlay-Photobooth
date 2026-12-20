/**
 * Offline-Resilient Background Upload Queue for Venue Photobooths
 *
 * Guarantees zero booth downtime:
 * 1. Kiosk reserves claim (<50ms), generates QR code, and triggers physical print immediately.
 * 2. Heavy dual-asset media (strip PNG, 30fps MP4/WebM video, GIF, raw takes) is enqueued here.
 * 3. Worker uploads sessions sequentially in the background with exponential backoff on weak/intermittent venue Wi-Fi.
 * 4. Kiosk resets immediately for the next guest without waiting for uploads.
 */

import { finalizeBoothSession, reportBoothUploadProgress } from '../api';

export interface BoothUploadJobPayload {
  eventId?: string;
  eventSlug?: string;
  sessionId: string;
  mode?: 'MODEL_1' | 'MODEL_2';
  layout?: string;
  style?: string;
  filterType?: string;
  finalStripBase64: string;
  originalStripBase64?: string;
  finalGifBase64?: string;
  originalGifBase64?: string;
  finalWebmBase64?: string;
  originalWebmBase64?: string;
  rawTakes?: Array<{
    index: number;
    stillBase64?: string;
    stillFilteredBase64?: string;
    videoBase64?: string;
    videoFilteredBase64?: string;
  }>;
}

export interface BoothUploadJob {
  id: string; // sessionId
  sessionId: string;
  claimToken: string;
  claimUrl: string;
  payload: BoothUploadJobPayload;
  status: 'pending' | 'uploading' | 'completed' | 'failed';
  attempts: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string;
}

export type BoothUploadStage = 'queued' | 'uploading' | 'processing' | 'failed' | 'completed';

export interface BoothUploadJobSummary {
  sessionId: string;
  claimToken: string;
  status: 'pending' | 'uploading' | 'completed' | 'failed';
  stage: BoothUploadStage;
  progress: number;
  loadedBytes?: number;
  totalBytes?: number;
  attempts: number;
  lastError?: string;
  updatedAt: number;
}

export interface BoothUploadQueueStatus {
  total: number;
  pending: number;
  uploading: number;
  completed: number;
  failed: number;
  activeJobId?: string;
  activeJobProgress?: number;
  activeJobStage?: BoothUploadStage;
  activeJobLoadedBytes?: number;
  activeJobTotalBytes?: number;
  lastError?: string;
  jobs?: BoothUploadJobSummary[];
}

interface LiveJobProgress {
  progress: number;
  stage: BoothUploadStage;
  loadedBytes?: number;
  totalBytes?: number;
}

const liveProgressMap = new Map<string, LiveJobProgress>();
let lastRemoteReportAt = 0;
let lastRemoteReportStage = '';
let lastRemoteReportPct = -1;

const DB_NAME = 'cam_photobooth_upload_queue';
const DB_VERSION = 1;
const STORE_NAME = 'jobs';

type QueueListener = (status: BoothUploadQueueStatus) => void;
const listeners = new Set<QueueListener>();

let workerRunning = false;
let workerTimer: any = null;

function notifyListeners(status: BoothUploadQueueStatus) {
  listeners.forEach((listener) => {
    try {
      listener(status);
    } catch (err) {
      console.warn('[boothUploadQueue] Listener error:', err);
    }
  });
}

function openQueueDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (e: IDBVersionChangeEvent) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('by_status', 'status', { unique: false });
          store.createIndex('by_createdAt', 'createdAt', { unique: false });
        }
      };

      req.onsuccess = (e) => {
        resolve((e.target as IDBOpenDBRequest).result);
      };

      req.onerror = () => {
        console.warn('[boothUploadQueue] Failed to open IndexedDB.');
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function getAllUploadJobs(): Promise<BoothUploadJob[]> {
  const db = await openQueueDB();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const jobs = (req.result as BoothUploadJob[]) || [];
        resolve(jobs.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
    } catch {
      resolve([]);
    }
  });
}

export async function getQueueStatus(): Promise<BoothUploadQueueStatus> {
  const jobs = await getAllUploadJobs();
  const pending = jobs.filter((j) => j.status === 'pending').length;
  const uploading = jobs.filter((j) => j.status === 'uploading').length;
  const completed = jobs.filter((j) => j.status === 'completed').length;
  const failed = jobs.filter((j) => j.status === 'failed').length;
  const activeJob = jobs.find((j) => j.status === 'uploading');
  const lastFailedJob = jobs.find((j) => j.status === 'failed');

  const summaries: BoothUploadJobSummary[] = jobs.map((j) => {
    const live = liveProgressMap.get(j.sessionId);
    const defaultStage: BoothUploadStage =
      j.status === 'completed'
        ? 'completed'
        : j.status === 'failed'
        ? 'failed'
        : j.status === 'uploading'
        ? 'uploading'
        : 'queued';
    const defaultProgress = j.status === 'completed' ? 100 : j.status === 'uploading' ? 5 : j.status === 'pending' ? 2 : 0;
    return {
      sessionId: j.sessionId,
      claimToken: j.claimToken,
      status: j.status,
      stage: live?.stage ?? defaultStage,
      progress: j.status === 'completed' ? 100 : (live?.progress ?? defaultProgress),
      loadedBytes: live?.loadedBytes,
      totalBytes: live?.totalBytes,
      attempts: j.attempts,
      lastError: j.lastError,
      updatedAt: j.updatedAt,
    };
  });

  const activeSummary = activeJob ? summaries.find((s) => s.sessionId === activeJob.sessionId) : undefined;

  return {
    total: jobs.length,
    pending,
    uploading,
    completed,
    failed,
    activeJobId: activeJob?.id,
    activeJobProgress: activeSummary?.progress,
    activeJobStage: activeSummary?.stage,
    activeJobLoadedBytes: activeSummary?.loadedBytes,
    activeJobTotalBytes: activeSummary?.totalBytes,
    lastError: lastFailedJob?.lastError,
    jobs: summaries,
  };
}

export function subscribeQueueStatus(listener: QueueListener): () => void {
  listeners.add(listener);
  getQueueStatus().then(listener).catch(() => {});
  return () => {
    listeners.delete(listener);
  };
}

export async function enqueueUploadJob(item: {
  sessionId: string;
  claimToken: string;
  claimUrl: string;
  payload: BoothUploadJobPayload;
}): Promise<BoothUploadJob | null> {
  const db = await openQueueDB();
  if (!db) return null;

  const job: BoothUploadJob = {
    id: item.sessionId,
    sessionId: item.sessionId,
    claimToken: item.claimToken,
    claimUrl: item.claimUrl,
    payload: item.payload,
    status: 'pending',
    attempts: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(job);
      // A request's success is not a durable transaction commit (quota/abort can still fail).
      tx.oncomplete = () => {
        db.close();
        liveProgressMap.set(job.sessionId, { progress: 2, stage: 'queued' });
        void reportBoothUploadProgress({ sessionId: job.sessionId, progress: 2, stage: 'queued' });
        getQueueStatus().then(notifyListeners);
        startQueueWorker();
        resolve(job);
      };
      tx.onerror = tx.onabort = () => { db.close(); resolve(null); };
    } catch { db.close(); resolve(null); }
  });
}

async function updateJob(job: BoothUploadJob): Promise<void> {
  const db = await openQueueDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      job.updatedAt = Date.now();
      store.put(job);
      tx.oncomplete = () => {
        db.close();
        getQueueStatus().then(notifyListeners);
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function pruneOldCompletedJobs(maxKeep = 15): Promise<void> {
  const db = await openQueueDB();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();

    req.onsuccess = () => {
      const all = (req.result as BoothUploadJob[]) || [];
      const completed = all
        .filter((j) => j.status === 'completed')
        .sort((a, b) => b.updatedAt - a.updatedAt);

      if (completed.length > maxKeep) {
        const toDelete = completed.slice(maxKeep);
        toDelete.forEach((j) => store.delete(j.id));
      }
    };

    tx.oncomplete = () => db.close();
  } catch {}
}

export async function retryUploadJob(sessionId: string): Promise<void> {
  const jobs = await getAllUploadJobs();
  const target = jobs.find((j) => j.sessionId === sessionId);
  if (!target || target.status === 'completed') return;
  target.status = 'pending';
  target.attempts = 0;
  delete target.lastError;
  liveProgressMap.set(sessionId, { progress: 2, stage: 'queued' });
  await updateJob(target);
  void reportBoothUploadProgress({ sessionId, progress: 2, stage: 'queued' });
  if (workerTimer) {
    clearTimeout(workerTimer);
    workerTimer = null;
    workerRunning = false;
  }
  startQueueWorker();
}

export function startQueueWorker(): void {
  if (workerRunning) return;
  if (typeof window === 'undefined') return;

  workerRunning = true;

  const processNext = async () => {
    if (workerTimer) {
      clearTimeout(workerTimer);
      workerTimer = null;
    }

    try {
      const jobs = await getAllUploadJobs();
      // Recover any stale 'uploading' job interrupted by an unexpected tab reload
      const staleUploading = jobs.find((j) => j.status === 'uploading' && !liveProgressMap.has(j.sessionId) && Date.now() - j.updatedAt > 5000);
      if (staleUploading) {
        staleUploading.status = 'pending';
        await updateJob(staleUploading);
      }
      // Pick next job: prioritize 'pending', then retriable 'failed' jobs (attempts < 8)
      const nextJob =
        staleUploading ||
        jobs.find((j) => j.status === 'pending') ||
        jobs.find((j) => j.status === 'failed' && j.attempts < 8 && Date.now() - j.updatedAt > 10000);

      if (!nextJob) {
        workerRunning = false;
        await pruneOldCompletedJobs();
        return;
      }

      // Mark uploading
      nextJob.status = 'uploading';
      nextJob.attempts += 1;
      liveProgressMap.set(nextJob.sessionId, { progress: 5, stage: 'uploading' });
      lastRemoteReportAt = 0;
      lastRemoteReportStage = '';
      lastRemoteReportPct = -1;
      await updateJob(nextJob);
      void reportBoothUploadProgress({ sessionId: nextJob.sessionId, progress: 5, stage: 'uploading' });

      try {
        console.log(`[boothUploadQueue] Starting background upload for session ${nextJob.sessionId} (attempt ${nextJob.attempts})...`);
        let lastLocalNotifyAt = 0;
        const res = await finalizeBoothSession(nextJob.payload, {
          onUploadProgress: (pct, loaded, total) => {
            const isUploadDone = pct >= 100 || (total > 0 && loaded >= total);
            const overall = isUploadDone ? 82 : Math.max(5, Math.min(80, Math.round(5 + pct * 0.75)));
            const stage: BoothUploadStage = isUploadDone ? 'processing' : 'uploading';
            liveProgressMap.set(nextJob.sessionId, {
              progress: overall,
              stage,
              loadedBytes: loaded,
              totalBytes: total,
            });
            const now = Date.now();
            if (isUploadDone || now - lastLocalNotifyAt >= 200) {
              lastLocalNotifyAt = now;
              getQueueStatus().then(notifyListeners).catch(() => {});
            }
            if (
              stage !== lastRemoteReportStage ||
              (now - lastRemoteReportAt >= 1400 && Math.abs(overall - lastRemoteReportPct) >= 5)
            ) {
              lastRemoteReportAt = now;
              lastRemoteReportStage = stage;
              lastRemoteReportPct = overall;
              void reportBoothUploadProgress({ sessionId: nextJob.sessionId, progress: overall, stage });
            }
          },
        });
        console.log(`[boothUploadQueue] Session ${nextJob.sessionId} finalized successfully!`, res);

        nextJob.status = 'completed';
        delete nextJob.lastError;
        liveProgressMap.set(nextJob.sessionId, { progress: 100, stage: 'completed' });
        await updateJob(nextJob);

        // Immediate next step
        workerTimer = setTimeout(processNext, 500);
      } catch (err: any) {
        console.warn(`[boothUploadQueue] Failed to upload session ${nextJob.sessionId}:`, err);
        const isConflict = err.message && err.message.includes('sudah disimpan sebelumnya');
        if (isConflict) {
          // Already saved on server, mark completed cleanly
          nextJob.status = 'completed';
          delete nextJob.lastError;
          liveProgressMap.set(nextJob.sessionId, { progress: 100, stage: 'completed' });
        } else {
          nextJob.status = 'failed';
          nextJob.lastError = err.message || 'Gagal mengunggah media';
          liveProgressMap.set(nextJob.sessionId, { progress: 0, stage: 'failed' });
          void reportBoothUploadProgress({
            sessionId: nextJob.sessionId,
            progress: 0,
            stage: 'failed',
            error: nextJob.lastError,
          });
        }
        await updateJob(nextJob);

        // Exponential backoff delay before trying the next job
        const backoffMs = Math.min(45000, 3000 * Math.pow(1.8, Math.min(nextJob.attempts, 6)));
        workerTimer = setTimeout(processNext, backoffMs);
      }
    } catch (fatalErr) {
      console.warn('[boothUploadQueue] Worker loop error:', fatalErr);
      workerRunning = false;
    }
  };

  processNext();
}

// Auto-resume queue when network connectivity is re-established
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log('[boothUploadQueue] Network connection restored. Resuming background upload worker...');
    startQueueWorker();
  });
}


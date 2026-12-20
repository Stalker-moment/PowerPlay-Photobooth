/**
 * Offline-Resilient Background Upload Queue for Venue Photobooths
 *
 * Guarantees zero booth downtime:
 * 1. Kiosk reserves claim (<50ms), generates QR code, and triggers physical print immediately.
 * 2. Heavy dual-asset media (strip PNG, 30fps MP4/WebM video, GIF, raw takes) is enqueued here.
 * 3. Worker uploads sessions sequentially in the background with exponential backoff on weak/intermittent venue Wi-Fi.
 * 4. Kiosk resets immediately for the next guest without waiting for uploads.
 */

import { finalizeBoothSession } from '../api';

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

export interface BoothUploadQueueStatus {
  total: number;
  pending: number;
  uploading: number;
  completed: number;
  failed: number;
  activeJobId?: string;
  lastError?: string;
}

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

  return {
    total: jobs.length,
    pending,
    uploading,
    completed,
    failed,
    activeJobId: activeJob?.id,
    lastError: lastFailedJob?.lastError,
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
      tx.oncomplete = () => { db.close(); getQueueStatus().then(notifyListeners); startQueueWorker(); resolve(job); };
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
      // Pick next job: prioritize 'pending', then retriable 'failed' jobs (attempts < 8)
      const nextJob =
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
      await updateJob(nextJob);

      try {
        console.log(`[boothUploadQueue] Starting background upload for session ${nextJob.sessionId} (attempt ${nextJob.attempts})...`);
        const res = await finalizeBoothSession(nextJob.payload);
        console.log(`[boothUploadQueue] Session ${nextJob.sessionId} finalized successfully!`, res);

        nextJob.status = 'completed';
        delete nextJob.lastError;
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
        } else {
          nextJob.status = 'failed';
          nextJob.lastError = err.message || 'Gagal mengunggah media';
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


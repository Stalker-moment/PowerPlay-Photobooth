/**
 * Client-Side Photobooth Session Storage (IndexedDB)
 * Reliably persists active shooting session state and uncompressed HD photos.
 * Prevents loss of progress on page refresh, accidental navigation, or tab crashes.
 */

import { BoothLayout, BoothStyleId } from './designs';
import { BoothSettingsData } from '../api';

export interface StoredBoothSession {
  sessionId: string;
  paymentOrder?: import('../api').CreatePaymentOrderResponse | null;
  sessionEventId?: string;
  step: 'idle' | 'payment' | 'guidance' | 'capturing' | 'review' | 'styling' | 'complete';
  currentSlotIndex: number;
  capturedTakes: string[]; // Raw Full-HD PNG takes
  model2PendingTake: string | null;
  layoutId: BoothLayout;
  styleId: BoothStyleId;
  filterType: string;
  customCaption: string;
  boothSettings?: BoothSettingsData;
  savedAt: number;
}

const DB_NAME = 'cam_photobooth_storage';
const DB_VERSION = 1;
const STORE_NAME = 'active_booth_session';
const ACTIVE_KEY = 'current_session';

// Max session lifetime before auto-discarding stale cached session (45 minutes)
const MAX_SESSION_AGE_MS = 45 * 60 * 1000;

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = (e) => {
        resolve((e.target as IDBOpenDBRequest).result);
      };

      request.onerror = () => {
        console.warn('[boothStorage] Failed to open IndexedDB, falling back to memory.');
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persists active photobooth session state and takes to IndexedDB
 */
export async function saveActiveSession(state: StoredBoothSession): Promise<void> {
  try {
    const db = await openDB();
    if (!db) return;

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const payload: StoredBoothSession = {
        ...state,
        savedAt: Date.now(),
      };
      const req = store.put(payload, ACTIVE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
    });
  } catch (err) {
    console.warn('[boothStorage] saveActiveSession error:', err);
  }
}

/**
 * Retrieves the latest valid active session.
 * Discards sessions older than 45 minutes to prevent stale state.
 */
export async function loadActiveSession(): Promise<StoredBoothSession | null> {
  try {
    const db = await openDB();
    if (!db) return null;

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);

      req.onsuccess = () => {
        const data = req.result as StoredBoothSession | undefined;
        if (!data) {
          resolve(null);
          return;
        }

        // Check age
        const age = Date.now() - (data.savedAt || 0);
        if (age > MAX_SESSION_AGE_MS || data.step === 'idle' || data.step === 'complete') {
          clearActiveSession();
          resolve(null);
        } else {
          resolve(data);
        }
      };

      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

/**
 * Clears the stored active session upon successful completion or explicit cancellation
 */
export async function clearActiveSession(): Promise<void> {
  try {
    const db = await openDB();
    if (!db) return;

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(ACTIVE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
    });
  } catch {}
}


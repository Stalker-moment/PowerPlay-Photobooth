'use client';

export type GalleryActivityAction =
  | 'GALLERY_VIEW'
  | 'MEDIA_VIEW'
  | 'MEDIA_DOWNLOAD'
  | 'MEDIA_ZIP_DOWNLOAD'
  | 'MEDIA_ZOOM'
  | 'MEDIA_VIDEO_PLAY'
  | 'MEDIA_FAVORITE'
  | 'MEDIA_COPY_LINK'
  | 'MEDIA_SHARE'
  | 'MEDIA_OPEN_DRIVE'
  | 'MEDIA_INFO_OPEN'
  | 'FOLDER_OPEN'
  | 'SEARCH_QUERY'
  | 'FACE_SEARCH'
  | 'BOOTH_CLAIM_UNLOCK'
  | 'BOOTH_STUDIO_EDIT'
  | 'MEDIA_EMAIL_SEND';

export interface QueuedGalleryEvent {
  clientEventId: string;
  eventSlug?: string;
  eventId?: string;
  mediaId?: number | null;
  action: GalleryActivityAction;
  metadata?: Record<string, unknown>;
  occurredAt: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const VISITOR_ID_KEY = 'pp_visitor_id';
const PENDING_QUEUE_KEY = 'pp_pending_gallery_analytics';
const MAX_PENDING_EVENTS = 150;
const MAX_PENDING_AGE_MS = 14 * 24 * 60 * 60 * 1000;

let activeFlushPromise: Promise<void> | null = null;
const recentDedupMap = new Map<string, number>();

function generateId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {}
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const created = generateId('v');
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return generateId('v');
  }
}

function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem('event_auth_token');
  } catch {
    return null;
  }
}

function readPendingQueue(): QueuedGalleryEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - MAX_PENDING_AGE_MS;
    return parsed.filter(
      (item: any) =>
        item &&
        typeof item.clientEventId === 'string' &&
        typeof item.action === 'string' &&
        (!item.occurredAt || new Date(item.occurredAt).getTime() >= cutoff)
    );
  } catch {
    return [];
  }
}

function writePendingQueue(events: QueuedGalleryEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (events.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(events.slice(-MAX_PENDING_EVENTS)));
    }
  } catch {}
}

export function getPendingGalleryAnalyticsCount(): number {
  return readPendingQueue().length;
}

/**
 * Records a gallery/media view or detailed interaction:
 * - Logged-in users: sent immediately with JWT + real IP.
 * - Guests (not logged in): buffered in localStorage (pp_pending_gallery_analytics) so
 *   every pre-login interaction automatically flushes & attaches to their account on login,
 *   AND also sends a lightweight anonymous ping with the same clientEventId so Admin immediately
 *   sees IP-level analytics even if the guest never signs in (backend deduplicates by clientEventId).
 */
export function trackGalleryEvent(params: {
  eventSlug?: string;
  eventId?: string;
  mediaId?: number | null;
  action: GalleryActivityAction;
  metadata?: Record<string, unknown>;
  dedupeWindowMs?: number;
}): void {
  if (typeof window === 'undefined') return;

  const dedupeMs = params.dedupeWindowMs ?? (params.action === 'GALLERY_VIEW' ? 4000 : 600);
  if (dedupeMs > 0) {
    const dedupeKey = `${params.action}:${params.eventSlug || params.eventId || ''}:${params.mediaId || ''}`;
    const lastAt = recentDedupMap.get(dedupeKey) || 0;
    const now = Date.now();
    if (now - lastAt < dedupeMs) return;
    recentDedupMap.set(dedupeKey, now);
  }

  const visitorId = getOrCreateVisitorId();
  const clientEventId = generateId('ev');
  const occurredAt = new Date().toISOString();
  const token = getStoredAuthToken();

  const payload: QueuedGalleryEvent = {
    clientEventId,
    eventSlug: params.eventSlug,
    eventId: params.eventId,
    mediaId: params.mediaId ?? null,
    action: params.action,
    metadata: params.metadata,
    occurredAt,
  };

  // Buffer in localStorage when unauthenticated so login flushes & attributes history to the user's account
  if (!token) {
    const queue = readPendingQueue();
    queue.push(payload);
    writePendingQueue(queue);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    void fetch(`${API_BASE}/api/gallery-analytics/track`, {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        ...payload,
        visitorId,
      }),
    }).catch(() => {});
  } catch {}
}

/**
 * Flushes all buffered guest analytics stored in localStorage to the backend
 * once the user signs in, upgrading/stitching pre-login IP activity to their account.
 */
export async function flushPendingGalleryAnalytics(explicitToken?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const token = explicitToken || getStoredAuthToken();
  if (!token) return;

  const queue = readPendingQueue();
  const visitorId = getOrCreateVisitorId();
  if (queue.length === 0 && !visitorId) return;

  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    try {
      // Only call backend if there are buffered events (or visitorId to stitch once per login)
      const flushedIds = new Set(queue.map((e) => e.clientEventId));
      const res = await fetch(`${API_BASE}/api/gallery-analytics/flush`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        keepalive: true,
        body: JSON.stringify({
          visitorId,
          events: queue,
        }),
      });
      if (res.ok && queue.length > 0) {
        // Remove only events that were part of this flush snapshot (preserving any newly added ones)
        const latestQueue = readPendingQueue();
        const remaining = latestQueue.filter((e) => !flushedIds.has(e.clientEventId));
        writePendingQueue(remaining);
      }
    } catch {
      // Keep queue intact so it retries cleanly on next page load
    } finally {
      activeFlushPromise = null;
    }
  })();

  return activeFlushPromise;
}

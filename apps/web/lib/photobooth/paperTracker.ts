export interface PaperTrackerState {
  remaining: number;
  capacity: number;
  updatedAt: string;
}

const STORAGE_KEY = 'powerplay-booth-paper-tracker-v1';
const CUSTOM_EVENT = 'powerplay-paper-updated';

const DEFAULT_STATE: PaperTrackerState = {
  remaining: 100,
  capacity: 100,
  updatedAt: new Date(0).toISOString(),
};

export function getPaperTrackerState(): PaperTrackerState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw);
    const capacity = Math.max(10, Math.min(2000, Math.round(Number(parsed?.capacity) || 100)));
    const remaining = Math.max(0, Math.min(2000, Math.round(Number(parsed?.remaining ?? capacity))));
    return {
      remaining,
      capacity,
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function savePaperTrackerState(next: PaperTrackerState): PaperTrackerState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CUSTOM_EVENT, { detail: next }));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }
  return next;
}

export function setPaperCount(remaining: number, capacity?: number): PaperTrackerState {
  const prev = getPaperTrackerState();
  const safeRemaining = Math.max(0, Math.min(2000, Math.round(remaining)));
  const safeCapacity = capacity !== undefined
    ? Math.max(10, Math.min(2000, Math.round(capacity)))
    : Math.max(prev.capacity, safeRemaining);
  return savePaperTrackerState({
    remaining: safeRemaining,
    capacity: safeCapacity,
    updatedAt: new Date().toISOString(),
  });
}

export function addPaperSheets(delta: number): PaperTrackerState {
  const prev = getPaperTrackerState();
  return setPaperCount(prev.remaining + delta, Math.max(prev.capacity, prev.remaining + delta));
}

export function decrementPaperCount(copies = 1): PaperTrackerState {
  const prev = getPaperTrackerState();
  const dec = Math.max(1, Math.round(copies));
  return savePaperTrackerState({
    remaining: Math.max(0, prev.remaining - dec),
    capacity: prev.capacity,
    updatedAt: new Date().toISOString(),
  });
}

export function subscribePaperTracker(onChange: (state: PaperTrackerState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<PaperTrackerState>).detail;
    onChange(detail || getPaperTrackerState());
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) {
      onChange(getPaperTrackerState());
    }
  };
  window.addEventListener(CUSTOM_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(CUSTOM_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

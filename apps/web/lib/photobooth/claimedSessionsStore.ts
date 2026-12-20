export interface SavedClaimedSession {
  token: string;
  sessionId?: string;
  eventTitle: string;
  eventSlug?: string;
  eventDate?: string | null;
  isUnlocked: boolean;
  stripUrl?: string | null;
  savedAt: string;
}

const STORAGE_KEY = 'cam_claimed_sessions_v1';

export function getSavedClaimedSessions(): SavedClaimedSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.token === 'string' && item.token.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveClaimedSession(entry: Omit<SavedClaimedSession, 'savedAt'>): void {
  if (typeof window === 'undefined' || !entry.token) return;
  try {
    const current = getSavedClaimedSessions();
    const cleanToken = entry.token.trim();
    const filtered = current.filter(
      (item) => item.token !== cleanToken && (!entry.sessionId || item.sessionId !== entry.sessionId)
    );
    const updated: SavedClaimedSession[] = [
      {
        ...entry,
        token: cleanToken,
        savedAt: new Date().toISOString(),
      },
      ...filtered,
    ].slice(0, 20);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

export function removeSavedClaimedSession(token: string): SavedClaimedSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const current = getSavedClaimedSessions();
    const updated = current.filter((item) => item.token !== token);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

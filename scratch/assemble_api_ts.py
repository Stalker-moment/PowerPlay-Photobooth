code = """export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface User {
  id: string;
  name: string;
  email: string;
  role?: string;
  avatarUrl?: string;
  hasScannedFace: boolean;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface MediaItem {
  id: number;
  type: 'PHOTO' | 'VIDEO';
  thumbnailUrl: string;
  previewUrl: string;
  aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  priority?: number;
  createdAt?: string;
  bestMatchDistance?: number | null;
  confidenceScore?: number | null;
  videoTimestamps?: number[] | null;
}

export interface StatsResponse {
  total: number;
  photos: number;
  videos: number;
  queue: {
    pending: number;
    processing: number;
    done: number;
    failed: number;
  };
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('event_auth_token');
  } catch {
    return null;
  }
}

export function getAuthUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('event_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(auth: AuthResponse): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('event_user', JSON.stringify(auth.user));
    if (auth.token) {
      localStorage.setItem('event_auth_token', auth.token);
    }
    window.dispatchEvent(new CustomEvent('auth-changed', { detail: auth.user }));
  } catch (e) {
    console.error('Failed to save auth session:', e);
  }
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('event_user');
    localStorage.removeItem('event_auth_token');
    window.dispatchEvent(new CustomEvent('auth-changed', { detail: null }));
  } catch (e) {
    console.error('Failed to clear auth session:', e);
  }
}

function getAuthHeaders(): HeadersInit {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

// Register with email and password
export async function registerUser(name: string, email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json().catch(() => ({ error: 'Registration failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to register');
  }
  setAuthSession(data);
  return data;
}

// Login with email and password
export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({ error: 'Login failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to authenticate');
  }
  setAuthSession(data);
  return data;
}

// Google Authentication
export async function loginWithGoogle(credential?: string, profile?: any): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential, profile }),
  });
  const data = await res.json().catch(() => ({ error: 'Google login failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Google authentication failed');
  }
  setAuthSession(data);
  return data;
}

// Get current profile (/me)
export async function getCurrentUser(): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    headers: getAuthHeaders(),
  });
  if (res.status === 401) {
    clearAuthSession();
    throw new Error('Session expired. Please sign in again.');
  }
  if (!res.ok) throw new Error('Failed to fetch profile');
  return res.json();
}

// Request password reset link / token
export async function forgotPassword(email: string): Promise<{ success: boolean; message: string; debugToken?: string }> {
  const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await res.json().catch(() => ({ error: 'Request failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to request password reset');
  }
  return data;
}

// Reset password with single-use token
export async function resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword }),
  });
  const data = await res.json().catch(() => ({ error: 'Password reset failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to reset password');
  }
  return data;
}

// Logout current session
export async function logoutUser(): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  } catch {
    // Ignore network error on logout
  } finally {
    clearAuthSession();
  }
}

// Invalidate all sessions across all devices
export async function logoutAllDevices(): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/logout-all`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await res.json().catch(() => ({ error: 'Request failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to invalidate all sessions');
  }
  clearAuthSession();
  return data;
}

// Legacy register-or-login for backward compatibility
export async function loginOrRegister(name: string, email: string): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/register-or-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Login failed' }));
    throw new Error(data.error || 'Failed to authenticate');
  }
  const data = await res.json();
  const user = {
    id: data.id,
    name: data.name,
    email: data.email,
    role: data.role,
    avatarUrl: data.avatarUrl,
    hasScannedFace: data.hasScannedFace,
    createdAt: data.createdAt,
  };
  setAuthSession({ user, token: data.token || '' });
  return user;
}

export async function getUser(id: string): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/user/${id}`);
  if (!res.ok) throw new Error('Failed to get user');
  return res.json();
}

export async function listUsers(): Promise<User[]> {
  const res = await fetch(`${API_BASE}/api/auth/users`);
  if (!res.ok) return [];
  return res.json();
}

export async function uploadSelfie(userId: string, imageBlob: Blob, filename = 'selfie.jpg') {
  const formData = new FormData();
  formData.append('file', imageBlob, filename);

  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}/api/user/${userId}/selfie`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await res.json().catch(() => ({ error: 'Upload failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Selfie verification failed');
  }
  return data;
}

export interface PersonalStats {
  totalMatches: number;
  photosCount: number;
  videosCount: number;
  topConfidence: number;
  avgConfidence: number;
}

export interface PersonalMediaResponse {
  items: MediaItem[];
  locked?: boolean;
  consentRevoked?: boolean;
  sensitivity?: number;
  count?: number;
  user?: User;
  stats?: PersonalStats;
}

export async function getPersonalMedia(userId: string, sensitivity: number): Promise<PersonalMediaResponse> {
  const res = await fetch(`${API_BASE}/api/gallery/my-media?userId=${userId}&sensitivity=${sensitivity}`, {
    headers: getAuthHeaders(),
  });
  if (res.status === 403) {
    const data = await res.json().catch(() => ({ locked: true }));
    return { items: [], locked: true, consentRevoked: data.consentRevoked };
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Query failed' }));
    throw new Error(data.error || 'Failed to fetch personal gallery');
  }
  return res.json();
}

export async function resetUserFace(userId: string): Promise<User> {
  const res = await fetch(`${API_BASE}/api/user/${userId}/reset-face`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to reset face biometric key');
  const data = await res.json();
  if (data.user) {
    setAuthSession({ user: data.user, token: getAuthToken() || '' });
    return data.user;
  }
  return data;
}

export async function bindFacePersona(userId: string, target: { faceId?: number; mediaId?: number }): Promise<User> {
  const res = await fetch(`${API_BASE}/api/user/${userId}/bind-face-persona`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(target),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Failed to bind persona' }));
    throw new Error(data.error || 'Failed to bind demo face persona');
  }
  const data = await res.json();
  if (data.user) {
    setAuthSession({ user: data.user, token: getAuthToken() || '' });
    return data.user;
  }
  return data;
}

export async function getAllMedia(page = 1, limit = 40, type?: string): Promise<{ items: MediaItem[]; total: number; totalPages: number }> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (type) params.append('type', type);

  const res = await fetch(`${API_BASE}/api/media/all?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch media');
  return res.json();
}

export async function getStats(): Promise<StatsResponse> {
  const res = await fetch(`${API_BASE}/api/media/stats`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch stats');
  return res.json();
}

export async function deleteMedia(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/media/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete media');
}

export function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// ==========================================
// EVENTS, COLLECTIONS & OFFLINE KIOSK TYPES & API
// ==========================================

export interface EventItem {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  location?: string | null;
  date: string;
  coverUrl?: string | null;
  isPublic: boolean;
  organizerId?: string | null;
  collectionId?: string | null;
  retentionDays?: number | null;
  retentionPolicy?: string | null;
  expiresAt?: string | null;
  mediaCount?: number;
  photosCount?: number;
  videosCount?: number;
  organizer?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  } | null;
  collection?: {
    id: string;
    slug: string;
    title: string;
    description?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionItem {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  organizerId?: string | null;
  eventsCount?: number;
  totalMediaCount?: number;
  organizer?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  } | null;
  events?: EventItem[];
  createdAt: string;
  updatedAt: string;
}

export interface OfflineKioskItem {
  id: string;
  name: string;
  city: string;
  address: string;
  status: 'ACTIVE' | 'COMING_SOON';
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
  updatedAt: string;
}

export async function getEvents(): Promise<EventItem[]> {
  const res = await fetch(`${API_BASE}/api/events`);
  if (!res.ok) throw new Error('Failed to fetch events');
  const data = await res.json();
  return data.items || [];
}

export async function getEvent(slug: string): Promise<EventItem> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error('Event not found');
  const data = await res.json();
  return data.event;
}

export async function createEvent(data: {
  title: string;
  description?: string;
  location?: string;
  date?: string;
  coverUrl?: string;
  collectionId?: string;
  organizerId?: string;
  retentionDays?: number;
  retentionPolicy?: string;
}): Promise<EventItem> {
  const res = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create event' }));
    throw new Error(err.error || 'Failed to create event');
  }
  const result = await res.json();
  return result.event;
}

export async function getEventMedia(
  slug: string,
  page = 1,
  limit = 40,
  type?: string
): Promise<{ items: MediaItem[]; total: number; totalPages: number }> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (type) params.append('type', type);

  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/media?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch event media');
  return res.json();
}

export async function getEventPersonalMedia(
  slug: string,
  userId: string,
  sensitivity = 0.5
): Promise<PersonalMediaResponse> {
  const res = await fetch(
    `${API_BASE}/api/events/${encodeURIComponent(slug)}/my-media?userId=${encodeURIComponent(userId)}&sensitivity=${sensitivity}`,
    {
      headers: getAuthHeaders(),
    }
  );
  if (res.status === 403) {
    const data = await res.json().catch(() => ({ locked: true }));
    return { items: [], locked: true, consentRevoked: data.consentRevoked };
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Query failed' }));
    throw new Error(data.error || 'Failed to fetch personal event photos');
  }
  return res.json();
}

export async function getCollections(): Promise<CollectionItem[]> {
  const res = await fetch(`${API_BASE}/api/collections`);
  if (!res.ok) throw new Error('Failed to fetch collections');
  const data = await res.json();
  return data.items || [];
}

export async function getCollection(slug: string): Promise<CollectionItem> {
  const res = await fetch(`${API_BASE}/api/collections/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error('Collection not found');
  const data = await res.json();
  return data.collection;
}

export async function createCollection(data: {
  title: string;
  description?: string;
  coverUrl?: string;
  organizerId?: string;
}): Promise<CollectionItem> {
  const res = await fetch(`${API_BASE}/api/collections`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create collection' }));
    throw new Error(err.error || 'Failed to create collection');
  }
  const result = await res.json();
  return result.collection;
}

export async function getOfflineKiosks(): Promise<{ items: OfflineKioskItem[]; activeCount: number; comingSoonCount: number }> {
  const res = await fetch(`${API_BASE}/api/kiosks`);
  if (!res.ok) throw new Error('Failed to fetch offline kiosks');
  return res.json();
}

export async function updateUserRole(userId: string, role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN'): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ userId, role }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to switch role' }));
    throw new Error(err.error || 'Failed to switch role');
  }
  const data = await res.json();
  if (data.user) {
    const currentToken = getAuthToken() || data.token || '';
    setAuthSession({ user: data.user, token: currentToken });
    return data.user;
  }
  return data;
}

// ==========================================
// PRIVACY CENTRE & RETENTION API
// ==========================================

export interface ConsentStatusResponse {
  success: boolean;
  activeConsent: {
    CAMERA_ACCESS: boolean;
    PHOTO_CAPTURE: boolean;
    CLOUD_STORAGE: boolean;
    FACE_ENROLLMENT: boolean;
  };
  history: Array<{
    id: string;
    purpose: string;
    version: string;
    granted: boolean;
    grantedAt: string;
    revokedAt?: string | null;
  }>;
}

export async function getConsentStatus(): Promise<ConsentStatusResponse> {
  const res = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch consent status');
  return res.json();
}

export async function updateConsent(purpose: string, granted: boolean, version = '2026.1') {
  const res = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ purpose, granted, version }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Failed to update consent' }));
    throw new Error(data.error || 'Failed to update consent');
  }
  return res.json();
}

export async function exportMyData() {
  const res = await fetch(`${API_BASE}/api/privacy/my-data`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to export personal data');
  return res.json();
}

export async function deleteMyData(): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/privacy/delete-my-data`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Failed to delete data' }));
    throw new Error(data.error || 'Failed to delete personal data');
  }
  clearAuthSession();
  return res.json();
}

export async function getRetentionStatus() {
  const res = await fetch(`${API_BASE}/api/privacy/retention-status`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch retention status');
  return res.json();
}
"""

with open('apps/web/lib/api.ts', 'w', encoding='utf-8') as f:
    f.write(code.strip() + '\n')
print("Successfully generated apps/web/lib/api.ts with", len(code.splitlines()), "lines")


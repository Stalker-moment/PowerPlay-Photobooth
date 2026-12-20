export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface User {
  id: string;
  name: string;
  email: string;
  role?: string;
  avatarUrl?: string | null;
  hasScannedFace: boolean;
  phoneNumber?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  bio?: string | null;
  isEmailVerified?: boolean;
  createdAt: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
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
  similarityScore?: number | null;
  confidenceScore?: number | null;
  userFeedback?: 'CONFIRMED' | 'REJECTED' | null;
  matchSource?: 'AI_FACE' | 'MANUAL_INDEX' | 'USER_CONFIRMED';
  isBoothMedia?: boolean;
  videoTimestamps?: number[] | null;
  isFavorited?: boolean;
  originalName?: string | null;
  originalSize?: number | null;
  originalPrunedAt?: string | null;
  driveFileId?: string | null;
  driveUrl?: string | null;
  driveDownloadUrl?: string | null;
  driveSyncStatus?: string | null;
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
    // Automatically flush buffered guest gallery analytics from localStorage to the newly logged-in account
    if (auth.token) {
      import('./galleryAnalytics')
        .then((mod) => mod.flushPendingGalleryAnalytics(auth.token))
        .catch(() => {});
    }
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

// Register with email and password, plus rich profile attributes
export interface RegisterExtraData {
  phoneNumber?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  bio?: string | null;
  role?: string;
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  extra?: RegisterExtraData
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      email,
      password,
      phoneNumber: extra?.phoneNumber,
      gender: extra?.gender,
      dateOfBirth: extra?.dateOfBirth,
      bio: extra?.bio,
      role: extra?.role,
    }),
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

// Google Authentication with ID Token credential or OAuth2 Access Token
export async function loginWithGoogle(
  credential?: string,
  options?: { accessToken?: string; profile?: any }
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      credential,
      accessToken: options?.accessToken,
      profile: options?.profile,
    }),
  });
  const data = await res.json().catch(() => ({ error: 'Google login failed' }));
  if (!res.ok) {
    throw new Error(data.error || 'Google authentication failed');
  }
  setAuthSession(data);
  return data;
}

// Update current user profile
export async function updateUserProfile(data: Partial<User>): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/profile`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  const resData = await res.json().catch(() => ({ error: 'Update failed' }));
  if (!res.ok) throw new Error(resData.error || 'Failed to update profile');
  const updatedUser: User = resData.user;
  const currentToken = getAuthToken();
  if (currentToken) {
    setAuthSession({ user: updatedUser, token: currentToken });
  }
  return updatedUser;
}

// Change authenticated user password
export async function changeUserPassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/change-password`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await res.json().catch(() => ({ error: 'Gagal mengubah kata sandi' }));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengubah kata sandi');
  }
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
export async function verifyResetPasswordToken(token: string): Promise<{
  valid: boolean;
  maskedEmail?: string;
  expiresAt?: string;
  reason?: string;
  error?: string;
}> {
  const res = await fetch(`${API_BASE}/api/auth/reset-password/verify?token=${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({ valid: false, error: 'Gagal memverifikasi tautan pemulihan.' }));
  return data;
}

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

// Send email verification instructions / token
export async function sendEmailVerification(email?: string): Promise<{ success: boolean; message: string; debugToken?: string }> {
  const res = await fetch(`${API_BASE}/api/auth/send-verification`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(email ? { email } : {}),
  });
  const data = await res.json().catch(() => ({ error: 'Failed to request email verification' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to request email verification');
  }
  return data;
}

// Confirm email verification with token
export async function verifyEmail(token: string): Promise<{ success: boolean; message: string; user?: User }> {
  const res = await fetch(`${API_BASE}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await res.json().catch(() => ({ error: 'Failed to verify email' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to verify email');
  }
  if (data.user) {
    const currentToken = getAuthToken();
    if (currentToken) {
      setAuthSession({ user: data.user, token: currentToken });
    }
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
  const currentUser = getAuthUser();
  if (token && currentUser) {
    setAuthSession({
      token,
      user: {
        ...currentUser,
        ...(data.user || {}),
        hasScannedFace: true,
        avatarUrl: data.user?.avatarUrl || `/api/user/${userId}/avatar?t=${Date.now()}`,
      },
    });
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
  needsFaceScan?: boolean;
  code?: string;
  error?: string;
  message?: string;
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
    return { items: [], locked: true, consentRevoked: data.consentRevoked, code: data.code, error: data.error, message: data.message };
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
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete media' }));
    throw new Error(err.error || 'Failed to delete media');
  }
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
  accessMode?: 'PUBLIC' | 'UNLISTED' | 'INVITED_ONLY';
  accessKey?: string | null;
  isMember?: boolean;
  isOwner?: boolean;
  organizerId?: string | null;
  collectionId?: string | null;
  retentionDays?: number | null;
  retentionPolicy?: string | null;
  expiresAt?: string | null;
  mediaCount?: number;
  photosCount?: number;
  videosCount?: number;
  photoboothCount?: number;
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
  const res = await fetch(`${API_BASE}/api/events`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to fetch events');
  const data = await res.json();
  return data.items || [];
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export async function getEventsPaged(
  page = 1,
  limit = 12,
  search?: string
): Promise<PagedResult<EventItem>> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (search) params.append('search', search);
  const res = await fetch(`${API_BASE}/api/events?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch events');
  const data = await res.json();
  return {
    items: data.items || [],
    total: data.total ?? (data.items?.length || 0),
    page: data.page ?? page,
    limit: data.limit ?? limit,
    totalPages: data.totalPages ?? 1,
    hasMore: data.hasMore ?? false,
  };
}

export async function getEvent(slug: string, accessKey?: string): Promise<EventItem> {
  const url = new URL(`${API_BASE}/api/events/${encodeURIComponent(slug)}`);
  if (accessKey) url.searchParams.set('accessKey', accessKey);
  const res = await fetch(url.toString(), {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Event not found' }));
    throw new Error(err.error || 'Event not found');
  }
  const data = await res.json();
  return data.event;
}

export async function createEvent(data: {
  title: string;
  description?: string;
  location?: string;
  date?: string;
  coverUrl?: string;
  accessMode?: 'PUBLIC' | 'UNLISTED' | 'INVITED_ONLY';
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

export interface EventInvitationItem {
  id: string;
  email: string;
  role: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
}

export interface EventMemberItem {
  id: string;
  role: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
  };
}

export async function createEventInvitation(
  slug: string,
  data: { email: string; role?: string; expiresInDays?: number }
): Promise<{ success: boolean; invitation: EventInvitationItem; inviteToken: string; inviteLink: string }> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/invitations`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create invitation' }));
    throw new Error(err.error || 'Failed to create invitation');
  }
  return res.json();
}

export async function listEventInvitations(slug: string): Promise<EventInvitationItem[]> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/invitations`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch invitations');
  const data = await res.json();
  return data.invitations || [];
}

export async function revokeEventInvitation(slug: string, id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/invitations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to revoke invitation' }));
    throw new Error(err.error || 'Failed to revoke invitation');
  }
}

export async function acceptEventInvitation(
  slug: string,
  token: string
): Promise<{ success: boolean; message: string; alreadyMember?: boolean; member?: any }> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/invitations/accept`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ token }),
  });
  const data = await res.json().catch(() => ({ error: 'Failed to accept invitation' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to accept invitation');
  }
  return data;
}

export async function listEventMembers(slug: string): Promise<EventMemberItem[]> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/members`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch members');
  const data = await res.json();
  return data.members || [];
}

export async function removeEventMember(slug: string, userId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to remove member' }));
    throw new Error(err.error || 'Failed to remove member');
  }
}

export interface EventFolderItem {
  name: string;
  path: string;
  totalCount: number;
  photoCount: number;
  videoCount: number;
  coverUrl: string | null;
}

export async function getEventMedia(
  slug: string,
  page = 1,
  limit = 30,
  type?: string,
  accessKey?: string,
  options?: {
    folder?: string;
    q?: string;
    sort?: 'newest' | 'oldest' | 'name_asc' | 'name_desc' | 'size_desc';
    signal?: AbortSignal;
  }
): Promise<{
  items: MediaItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  folder?: string | null;
  folders?: EventFolderItem[];
}> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (type) params.append('type', type);
  if (accessKey) params.append('accessKey', accessKey);
  if (options?.folder) params.append('folder', options.folder);
  if (options?.q) params.append('q', options.q);
  if (options?.sort) params.append('sort', options.sort);

  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/media?${params.toString()}`, {
    headers: getAuthHeaders(),
    signal: options?.signal,
  });
  if (!res.ok) throw new Error('Failed to fetch event media');
  return res.json();
}

export async function getEventMediaItem(
  slug: string,
  mediaId: number,
  accessKey?: string,
  options?: { folder?: string; signal?: AbortSignal }
): Promise<{ item: MediaItem; prevId: number | null; nextId: number | null }> {
  const params = new URLSearchParams();
  if (accessKey) params.append('accessKey', accessKey);
  if (options?.folder) params.append('folder', options.folder);
  const qs = params.toString();
  const res = await fetch(
    `${API_BASE}/api/events/${encodeURIComponent(slug)}/media/${encodeURIComponent(String(mediaId))}${qs ? `?${qs}` : ''}`,
    {
      headers: getAuthHeaders(),
      signal: options?.signal,
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to load media item' }));
    throw new Error(err.error || 'Failed to load media item');
  }
  const data = await res.json();
  return {
    item: data.item,
    prevId: data.prevId ?? null,
    nextId: data.nextId ?? null,
  };
}

export async function getEventPersonalMedia(
  slug: string,
  userId: string,
  sensitivity = 0.5,
  accessKey?: string
): Promise<PersonalMediaResponse> {
  const url = new URL(`${API_BASE}/api/events/${encodeURIComponent(slug)}/my-media`);
  url.searchParams.set('userId', userId);
  url.searchParams.set('sensitivity', sensitivity.toString());
  if (accessKey) url.searchParams.set('accessKey', accessKey);

  const res = await fetch(
    url.toString(),
    {
      headers: getAuthHeaders(),
    }
  );
  if (res.status === 403) {
    const data = await res.json().catch(() => ({ locked: true }));
    return { items: [], locked: true, consentRevoked: data.consentRevoked, code: data.code, error: data.error, message: data.message };
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Query failed' }));
    throw new Error(data.error || 'Failed to fetch personal event photos');
  }
  return res.json();
}

export interface EventQueueResponse {
  success: boolean;
  eventId: string;
  eventSlug: string;
  queue: {
    pending: number;
    processing: number;
    done: number;
    failed: number;
    total: number;
    searchable: number;
    uploaded: number;
  };
  drive?: {
    configured: boolean;
    enabled: boolean;
    authMode: 'oauth2' | 'service_account' | 'unconfigured';
    connectedEmail: string | null;
    rootFolderId: string | null;
    eventDriveFolderId: string | null;
    eventDriveFolderUrl: string | null;
    uploaded: number;
    pending: number;
    uploading: number;
    failed: number;
    none: number;
    skipped: number;
    prunedCount: number;
    bytesFreed: number;
  };
  throughput: {
    avgPhotoSeconds: number;
    avgVideoSeconds: number;
    concurrency: number;
  };
  estimate: {
    estimatedWaitSeconds: number;
    isEstimate: boolean;
    labelId: string;
    labelEn: string;
  };
  items: Array<{
    id: number;
    type: 'PHOTO' | 'VIDEO';
    thumbnailUrl: string;
    previewUrl?: string | null;
    originalName?: string | null;
    originalSize?: number | null;
    aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
    aiRetries: number;
    aiError?: string | null;
    driveSyncStatus?: 'NONE' | 'PENDING' | 'UPLOADING' | 'UPLOADED' | 'FAILED' | 'SKIPPED' | string;
    driveUrl?: string | null;
    driveDownloadUrl?: string | null;
    driveSyncError?: string | null;
    driveSyncedAt?: string | null;
    originalPrunedAt?: string | null;
    leaseExpiresAt?: string | null;
    lockedBy?: string | null;
    createdAt: string;
    processedAt?: string | null;
  }>;
}

export async function getEventQueue(slug: string): Promise<EventQueueResponse> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/queue`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch event queue' }));
    throw new Error(err.error || 'Failed to fetch event queue');
  }
  return res.json();
}

export async function retryEventFailedMedia(slug: string): Promise<{ success: boolean; retriedCount: number; message: string }> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/retry-failed`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to retry failed media' }));
    throw new Error(err.error || 'Failed to retry failed media');
  }
  return res.json();
}

export async function getCollections(): Promise<CollectionItem[]> {
  const res = await fetch(`${API_BASE}/api/collections`);
  if (!res.ok) throw new Error('Failed to fetch collections');
  const data = await res.json();
  return data.items || [];
}

export async function getCollectionsPaged(
  page = 1,
  limit = 12,
  search?: string
): Promise<PagedResult<CollectionItem>> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (search) params.append('search', search);
  const res = await fetch(`${API_BASE}/api/collections?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch collections');
  const data = await res.json();
  return {
    items: data.items || [],
    total: data.total ?? (data.items?.length || 0),
    page: data.page ?? page,
    limit: data.limit ?? limit,
    totalPages: data.totalPages ?? 1,
    hasMore: data.hasMore ?? false,
  };
}

export async function getCollectionMedia(
  slug: string,
  page = 1,
  limit = 24,
  type?: string
): Promise<PagedResult<MediaItem>> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  if (type && type !== 'ALL') params.append('type', type);
  const res = await fetch(`${API_BASE}/api/collections/${encodeURIComponent(slug)}/media?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch collection media');
  const data = await res.json();
  return {
    items: data.items || [],
    total: data.total ?? (data.items?.length || 0),
    page: data.page ?? page,
    limit: data.limit ?? limit,
    totalPages: data.totalPages ?? 1,
    hasMore: data.hasMore ?? false,
  };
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

export async function listAdminUsers(params?: { q?: string; role?: string }): Promise<User[]> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.role) qs.set('role', params.role);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`${API_BASE}/api/auth/admin/users${query}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal memuat daftar pengguna' }));
    throw new Error(err.error || 'Gagal memuat daftar pengguna');
  }
  const data = await res.json();
  return Array.isArray(data.users) ? data.users : [];
}

export async function updateUserRole(userId: string, role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN'): Promise<User> {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ userId, role }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal mengubah peran pengguna' }));
    throw new Error(err.error || 'Gagal mengubah peran pengguna');
  }
  const data = await res.json();
  if (data.user) {
    const current = getAuthUser();
    if (current && current.id === data.user.id) {
      const currentToken = data.token || getAuthToken() || '';
      setAuthSession({ user: data.user, token: currentToken });
    }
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

// ==========================================
// RESUMABLE CHUNKED UPLOADS API
// ==========================================

export interface ResumableSession {
  id: string;
  eventId?: string | null;
  filename: string;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  status?: string;
  expiresAt: string;
}

export async function initiateUploadSession(data: {
  eventSlug?: string;
  filename: string;
  fileSize: number;
  mimeType: string;
  chunkSize?: number;
}): Promise<ResumableSession> {
  const res = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to initiate upload session' }));
    throw new Error(err.error || 'Failed to initiate upload session');
  }
  const result = await res.json();
  return result.session;
}

export async function getUploadSession(sessionId: string): Promise<ResumableSession> {
  const res = await fetch(`${API_BASE}/api/uploads/sessions/${sessionId}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Upload session not found');
  const result = await res.json();
  return result.session;
}

export async function uploadChunk(
  sessionId: string,
  chunkIndex: number,
  chunkBlob: Blob,
  signal?: AbortSignal
): Promise<{ success: boolean; chunkIndex: number; uploadedCount: number; totalChunks: number }> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api/uploads/sessions/${sessionId}/chunks/${chunkIndex}`, {
    method: 'PUT',
    headers,
    body: chunkBlob,
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Failed to upload chunk ${chunkIndex}` }));
    throw new Error(err.error || `Failed to upload chunk ${chunkIndex}`);
  }
  return res.json();
}

export async function finalizeUploadSession(
  sessionId: string
): Promise<{ success: boolean; media?: MediaItem; duplicate?: boolean; message?: string }> {
  const res = await fetch(`${API_BASE}/api/uploads/sessions/${sessionId}/finalize`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to finalize upload' }));
    throw new Error(err.error || 'Failed to finalize upload');
  }
  return res.json();
}

export async function cancelUploadSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/uploads/sessions/${sessionId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
}

export async function uploadFileResumable(
  file: File,
  options?: {
    eventSlug?: string;
    chunkSize?: number;
    resumeSessionId?: string;
    signal?: AbortSignal;
    onProgress?: (percent: number, uploadedChunks: number, totalChunks: number) => void;
  }
): Promise<{ success: boolean; media?: MediaItem; duplicate?: boolean }> {
  let session: ResumableSession;

  if (options?.resumeSessionId) {
    try {
      session = await getUploadSession(options.resumeSessionId);
    } catch {
      session = await initiateUploadSession({
        eventSlug: options?.eventSlug,
        filename: file.name,
        fileSize: file.size,
        mimeType: file.type,
        chunkSize: options?.chunkSize,
      });
    }
  } else {
    session = await initiateUploadSession({
      eventSlug: options?.eventSlug,
      filename: file.name,
      fileSize: file.size,
      mimeType: file.type,
      chunkSize: options?.chunkSize,
    });
  }

  const uploadedSet = new Set(session.uploadedChunks || []);
  const chunkSize = session.chunkSize;
  const totalChunks = session.totalChunks;

  for (let i = 0; i < totalChunks; i++) {
    if (uploadedSet.has(i)) {
      if (options?.onProgress) {
        options.onProgress(Math.round(((i + 1) / totalChunks) * 100), uploadedSet.size, totalChunks);
      }
      continue;
    }

    if (options?.signal?.aborted) {
      throw new Error('Upload cancelled');
    }

    const start = i * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const chunkBlob = file.slice(start, end);

    await uploadChunk(session.id, i, chunkBlob, options?.signal);
    uploadedSet.add(i);

    if (options?.onProgress) {
      options.onProgress(Math.round((uploadedSet.size / totalChunks) * 100), uploadedSet.size, totalChunks);
    }
  }

  return finalizeUploadSession(session.id);
}

export interface ExportJobItem {
  id: string;
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  totalItems: number;
  processedItems: number;
  progress: number;
  fileSize?: number | null;
  error?: string | null;
  expiresAt: string;
  downloadUrl?: string | null;
}

export async function toggleMediaFavorite(mediaId: number): Promise<{ favorited: boolean }> {
  const res = await fetch(`${API_BASE}/api/media/${mediaId}/favorite`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update favorite' }));
    throw new Error(err.error || 'Failed to update favorite');
  }
  return res.json();
}

export async function removeMediaFavorite(mediaId: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/media/${mediaId}/favorite`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove favorite');
}

export async function getFavorites(
  page = 1,
  limit = 40
): Promise<{ items: MediaItem[]; total: number; totalPages: number }> {
  const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() });
  const res = await fetch(`${API_BASE}/api/media/favorites?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch favorites');
  return res.json();
}

export async function createExportJob(
  mediaIds: number[],
  title?: string
): Promise<{ job: ExportJobItem }> {
  const res = await fetch(`${API_BASE}/api/exports`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ mediaIds, title }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create export job' }));
    throw new Error(err.error || 'Failed to create export job');
  }
  return res.json();
}

export async function getExportJob(id: string): Promise<{ job: ExportJobItem }> {
  const res = await fetch(`${API_BASE}/api/exports/${encodeURIComponent(id)}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch export job');
  return res.json();
}

export async function cancelExportJob(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/exports/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to cancel export job');
}

export function getDirectExportStreamUrl(mediaIds: number[]): string {
  const token = getAuthToken();
  const params = new URLSearchParams({ mediaIds: mediaIds.join(',') });
  if (token) params.set('token', token);
  return `${API_BASE}/api/exports/stream/direct?${params.toString()}`;
}

export async function submitMatchFeedback(
  mediaId: number,
  feedback: 'CONFIRMED' | 'REJECTED'
): Promise<{ success: boolean; message: string; feedback: any }> {
  const res = await fetch(`${API_BASE}/api/media/${mediaId}/feedback`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ feedback }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to submit feedback' }));
    throw new Error(err.error || 'Failed to submit feedback');
  }
  return res.json();
}

export async function deleteMatchFeedback(mediaId: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/media/${mediaId}/feedback`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to remove feedback');
}

export async function getEventFeedbackSummary(slug: string): Promise<{
  totalFeedback: number;
  confirmedCount: number;
  rejectedCount: number;
  confirmationRate: number;
}> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/feedback-summary`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch event feedback summary');
  return res.json();
}

export async function getEventBoothTemplate(
  slug: string,
  accessKey?: string
): Promise<{
  success: boolean;
  template: any;
  isCustom: boolean;
}> {
  const url = new URL(`${API_BASE}/api/events/${encodeURIComponent(slug)}/template`);
  if (accessKey) url.searchParams.set('accessKey', accessKey);
  const res = await fetch(url.toString(), { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to fetch event booth template');
  return res.json();
}

export async function updateEventBoothTemplate(
  slug: string,
  templateData: any
): Promise<{
  success: boolean;
  message: string;
  template: any;
}> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/template`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(templateData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update booth template' }));
    throw new Error(err.error || 'Failed to update booth template');
  }
  return res.json();
}

export async function resetEventBoothTemplate(slug: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/template/reset`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to reset booth template');
}

export interface SessionClaimItem {
  id: string;
  claimType: 'OWNERSHIP_CLAIM' | 'BEARER_VIEW';
  status: 'ACTIVE' | 'CLAIMED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  claimedAt?: string | null;
  claimedByUser?: { id: string; name: string; email: string } | null;
  metadata?: any;
  media?: {
    id: number;
    thumbnailUrl: string;
    previewUrl?: string | null;
    type: 'PHOTO' | 'VIDEO';
  } | null;
}

export async function generateSessionClaim(data: {
  eventSlug?: string;
  eventId?: string;
  mediaId?: number;
  claimType?: 'OWNERSHIP_CLAIM' | 'BEARER_VIEW';
  expiresInHours?: number;
  metadata?: any;
}): Promise<{
  success: boolean;
  claimId: string;
  claimToken: string;
  claimUrl: string;
  qrPayload: string;
  expiresAt: string;
  claimType: string;
}> {
  const res = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to generate claim token' }));
    throw new Error(err.error || 'Failed to generate claim token');
  }
  return res.json();
}

export async function resolveClaimToken(token: string): Promise<{
  success: boolean;
  alreadyClaimed: boolean;
  claim?: SessionClaimItem;
  event: EventItem;
  media?: MediaItem | null;
  message?: string;
}> {
  const res = await fetch(`${API_BASE}/api/claims/resolve?token=${encodeURIComponent(token.trim())}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to resolve claim token' }));
    throw new Error(err.error || 'Failed to resolve claim token');
  }
  return res.json();
}

export async function claimSession(token: string, eventSlug?: string): Promise<{
  success: boolean;
  message: string;
  claim: any;
  event: { id: string; slug: string; title: string };
  media?: any;
}> {
  const res = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: token.trim(), eventSlug }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to claim photo session' }));
    throw new Error(err.error || 'Failed to claim photo session');
  }
  return res.json();
}

export async function revokeSessionClaim(claimId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/claims/${encodeURIComponent(claimId)}/revoke`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Failed to revoke session claim');
}

export async function listEventClaims(slug: string, status?: string): Promise<{
  success: boolean;
  count: number;
  claims: SessionClaimItem[];
}> {
  const url = new URL(`${API_BASE}/api/claims/event/${encodeURIComponent(slug)}`);
  if (status) url.searchParams.set('status', status);
  const res = await fetch(url.toString(), { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to list event claims');
  return res.json();
}

export type AnalyticsMetricName = 'VISIT' | 'SEARCH_ATTEMPT' | 'SEARCH_MATCH' | 'DOWNLOAD' | 'BOOTH_COMPLETE';

export interface EventAnalyticsSummary {
  media: { total: number; processed: number; pending: number };
  visits: { total: number; today: number };
  searches: { attempts: number; matches: number; completionRate: number };
  downloads: { total: number };
  booth: { completedSessions: number };
  claims: { total: number; claimed: number; active: number; expired: number };
  feedback: { total: number; confirmed: number; rejected: number; confirmationRate: number };
}

export interface DailyTrendPoint {
  date: string;
  visits: number;
  searches: number;
  matches: number;
  downloads: number;
  boothSessions: number;
}

export interface EventAnalyticsResponse {
  success: boolean;
  event: {
    id: string;
    slug: string;
    title: string;
    isPublic: boolean;
    accessMode: string;
  };
  summary: EventAnalyticsSummary;
  dailyTrends: DailyTrendPoint[];
  definitions: Record<string, string>;
}

export async function recordEventMetric(
  slug: string,
  metric: AnalyticsMetricName,
  accessKey?: string
): Promise<void> {
  try {
    const url = new URL(`${API_BASE}/api/events/${encodeURIComponent(slug)}/analytics/record`);
    if (accessKey) url.searchParams.set('accessKey', accessKey);
    await fetch(url.toString(), {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric }),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function getEventAnalytics(slug: string): Promise<EventAnalyticsResponse> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}/analytics`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch event analytics' }));
    throw new Error(err.error || 'Failed to fetch event analytics');
  }
  return res.json();
}

export interface SystemReadinessResponse {
  status: 'READY' | 'DEGRADED' | 'NOT_READY';
  database: 'UP' | 'DOWN';
  storage: 'UP' | 'DOWN';
  aiWorker: 'UP' | 'DOWN';
  aiWorkerDetails?: any;
  latencyMs: { database: number; aiWorker: number };
  remediation?: string;
  timestamp: string;
}

export interface SystemDiagnosticsResponse {
  success: boolean;
  diagnostics: {
    overallStatus: 'HEALTHY' | 'DEGRADED' | 'CRITICAL';
    readiness: SystemReadinessResponse;
    disk: {
      totalGB: string;
      freeGB: string;
      usedGB: string;
      percentUsed: number;
      state: 'HEALTHY' | 'WARNING' | 'CRITICAL';
      warningMessage: string | null;
    };
    storageBreakdown: {
      originalsBytes: number;
      previewsBytes: number;
      thumbnailsBytes: number;
      chunksBytes: number;
      exportsBytes: number;
      backupsBytes: number;
    };
    queue: {
      pending: number;
      processing: number;
      done: number;
      failed: number;
      staleProcessingJobs: number;
      oldestPendingJobAgeSeconds: number;
      recentUploadFailuresLast24h: number;
      averageProcessingLatencyMs: number;
      concurrency: number;
    };
    remediations: string[];
    configuration: {
      nodeEnv: string;
      apiPort: number;
      databaseUrl: string;
      aiWorkerUrl: string;
      storageDirectory: string;
      corsAllowedOrigins: string[];
      hardwareProfile: {
        targetCapacity: string;
        aiConcurrencyLimit: number;
        videoTranscoding: string;
        faceModel: string;
      };
      secretsRedacted: boolean;
      biometricsExposed: boolean;
    };
    timestamp: string;
  };
}

export interface SystemAuditLogItem {
  id: string;
  action: string;
  userId: string | null;
  userEmail: string | null;
  ipAddress: string | null;
  details: any;
  status: string;
  createdAt: string;
}

export async function getSystemReadiness(): Promise<SystemReadinessResponse> {
  const res = await fetch(`${API_BASE}/api/health/ready`);
  if (!res.ok && res.status !== 503) throw new Error('Failed to fetch system readiness');
  return res.json();
}

export async function getSystemDiagnostics(): Promise<SystemDiagnosticsResponse> {
  const res = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch diagnostics' }));
    throw new Error(err.error || 'Failed to fetch diagnostics');
  }
  return res.json();
}

export async function triggerSystemBackup(): Promise<any> {
  const res = await fetch(`${API_BASE}/api/system/backup`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create backup' }));
    throw new Error(err.error || 'Failed to create backup');
  }
  return res.json();
}

export async function triggerSystemRestore(backupFilename: string): Promise<any> {
  const res = await fetch(`${API_BASE}/api/system/restore`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ backupFilename }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to restore backup' }));
    throw new Error(err.error || 'Failed to restore backup');
  }
  return res.json();
}

export interface AppNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  event: {
    id: string;
    slug: string;
    title: string;
  } | null;
  metadata?: any;
  isAccessible: boolean;
  accessReason?: string;
  activeMediaCount: number;
  hasAvailablePhotos: boolean;
}

export interface NotificationPreferences {
  emailNotificationsEnabled: boolean;
  isEmailVerified: boolean;
  email: string;
  unsubscribeToken: string | null;
}

export async function getUserNotifications(options?: {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
}): Promise<{
  success: boolean;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  notifications: AppNotificationItem[];
}> {
  const url = new URL(`${API_BASE}/api/notifications`);
  if (options?.page) url.searchParams.set('page', String(options.page));
  if (options?.limit) url.searchParams.set('limit', String(options.limit));
  if (options?.unreadOnly) url.searchParams.set('unreadOnly', 'true');

  const res = await fetch(url.toString(), { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to fetch notifications');
  return res.json();
}

export async function getUnreadNotificationCount(): Promise<number> {
  try {
    const res = await fetch(`${API_BASE}/api/notifications/unread-count`, { headers: getAuthHeaders() });
    if (!res.ok) return 0;
    const data = await res.json();
    return data.unreadCount || 0;
  } catch {
    return 0;
  }
}

export async function markNotificationAsRead(id: string): Promise<void> {
  await fetch(`${API_BASE}/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
}

export async function markAllNotificationsAsRead(): Promise<void> {
  await fetch(`${API_BASE}/api/notifications/read-all`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
}

export async function getUserNotificationPreferences(): Promise<NotificationPreferences> {
  const res = await fetch(`${API_BASE}/api/notifications/preferences`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to fetch notification preferences');
  const data = await res.json();
  return data.preferences;
}

export async function updateUserNotificationPreferences(preferences: {
  emailNotificationsEnabled: boolean;
}): Promise<NotificationPreferences> {
  const res = await fetch(`${API_BASE}/api/notifications/preferences`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update preferences' }));
    throw new Error(err.error || 'Failed to update preferences');
  }
  const data = await res.json();
  return data.preferences;
}

export async function unsubscribeNotifications(token: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to unsubscribe' }));
    throw new Error(err.error || 'Failed to unsubscribe');
  }
  return res.json();
}

// ==========================================
// SHARED ALBUMS (CAM-P2-06)
// ==========================================

export interface SharedAlbumItem {
  id: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  ownerId: string;
  owner: { id: string; name: string; avatarUrl?: string | null };
  userRole?: string;
  memberCount?: number;
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedAlbumMemberItem {
  id: string;
  albumId: string;
  userId: string;
  role: 'OWNER' | 'CONTRIBUTOR' | 'VIEWER';
  joinedAt: string;
  user: { id: string; name: string; email: string; avatarUrl?: string | null };
}

export interface SharedAlbumMediaItem {
  id: number;
  albumItemId: string;
  eventId: string | null;
  eventSlug: string | null;
  eventTitle: string | null;
  type: string;
  thumbnailUrl: string;
  previewUrl: string | null;
  createdAt: string;
  addedAt: string;
  addedByUser: { id: string; name: string; avatarUrl?: string | null };
}

export interface SharedAlbumInvitationItem {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export async function createSharedAlbum(data: {
  title: string;
  description?: string;
  coverUrl?: string;
}): Promise<SharedAlbumItem> {
  const res = await fetch(`${API_BASE}/api/albums`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create album' }));
    throw new Error(err.error || 'Failed to create album');
  }
  const body = await res.json();
  return body.album;
}

export async function getUserSharedAlbums(): Promise<SharedAlbumItem[]> {
  const res = await fetch(`${API_BASE}/api/albums`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Failed to fetch albums');
  const body = await res.json();
  return body.albums || [];
}

export async function getSharedAlbumDetails(albumId: string): Promise<
  SharedAlbumItem & {
    currentUserRole: string;
    members: SharedAlbumMemberItem[];
  }
> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch album details' }));
    throw new Error(err.error || 'Failed to fetch album details');
  }
  const body = await res.json();
  return body.album;
}

export async function updateSharedAlbum(
  albumId: string,
  data: { title?: string; description?: string; coverUrl?: string }
): Promise<SharedAlbumItem> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update album' }));
    throw new Error(err.error || 'Failed to update album');
  }
  const body = await res.json();
  return body.album;
}

export async function deleteSharedAlbum(albumId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete album' }));
    throw new Error(err.error || 'Failed to delete album');
  }
}

export async function addMediaToSharedAlbum(
  albumId: string,
  mediaIds: number[]
): Promise<{ success: boolean; addedCount: number; totalRequested: number }> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}/media`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to add media to album' }));
    throw new Error(err.error || 'Failed to add media to album');
  }
  return res.json();
}

export async function removeMediaFromSharedAlbum(albumId: string, mediaId: number): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/albums/${encodeURIComponent(albumId)}/media/${encodeURIComponent(String(mediaId))}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to remove media from album' }));
    throw new Error(err.error || 'Failed to remove media from album');
  }
}

export async function getSharedAlbumMedia(albumId: string): Promise<{
  success: boolean;
  items: SharedAlbumMediaItem[];
  totalVisible: number;
  hiddenRestrictedCount: number;
}> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}/media`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch album media' }));
    throw new Error(err.error || 'Failed to fetch album media');
  }
  return res.json();
}

export async function inviteSharedAlbumMember(
  albumId: string,
  data: { email: string; role?: 'CONTRIBUTOR' | 'VIEWER'; expiresInDays?: number }
): Promise<{
  success: boolean;
  invitation: SharedAlbumInvitationItem;
  inviteToken: string;
  inviteLink: string;
}> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}/invitations`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create invitation' }));
    throw new Error(err.error || 'Failed to create invitation');
  }
  return res.json();
}

export async function listSharedAlbumInvitations(
  albumId: string
): Promise<{ success: boolean; count: number; invitations: SharedAlbumInvitationItem[] }> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}/invitations`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to list invitations' }));
    throw new Error(err.error || 'Failed to list invitations');
  }
  return res.json();
}

export async function revokeSharedAlbumInvitation(albumId: string, inviteId: string): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/albums/${encodeURIComponent(albumId)}/invitations/${encodeURIComponent(inviteId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to revoke invitation' }));
    throw new Error(err.error || 'Failed to revoke invitation');
  }
}

export async function acceptSharedAlbumInvitation(
  albumId: string,
  token: string
): Promise<{ success: boolean; message: string; alreadyMember?: boolean; member?: any }> {
  const res = await fetch(`${API_BASE}/api/albums/${encodeURIComponent(albumId)}/invitations/accept`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to accept invitation' }));
    throw new Error(err.error || 'Failed to accept invitation');
  }
  return res.json();
}

export async function removeSharedAlbumMember(albumId: string, userId: string): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/albums/${encodeURIComponent(albumId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to remove member' }));
    throw new Error(err.error || 'Failed to remove member');
  }
}

// ==========================================
// COMMERCIAL PHOTOBOOTH SESSION & GATED CLAIM
// ==========================================

export interface BoothStartResponse {
  paymentTicket?: string;
  success: boolean;
  sessionId: string;
  eventId?: string | null;
  eventSlug: string;
  mode: 'MODEL_1' | 'MODEL_2';
}

export interface BoothFinalizeResponse {
  success: boolean;
  sessionId: string;
  eventSlug: string;
  claimId: string;
  claimToken: string;
  claimUrl: string;
  qrCodeData: string;
  expiresAt: string;
  files?: any;
  uploadStatus?: string;
}

export interface BoothSessionLead {
  name: string;
  phone: string;
  email: string;
  gender: string;
  submittedAt?: string;
}

export interface BoothSessionDetail {
  success: boolean;
  isUnlocked: boolean;
  uploadStatus?: 'PENDING_MEDIA' | 'COMPLETED' | string;
  isMediaReady?: boolean;
  uploadProgress?: number;
  uploadStage?: 'queued' | 'uploading' | 'processing' | 'failed' | 'completed' | string;
  uploadError?: string | null;
  registeredAt?: string | null;
  event: {
    id: string;
    slug: string;
    title: string;
    description?: string | null;
    coverUrl?: string | null;
    date?: string | null;
    location?: string | null;
  };
  sessionId: string;
  lead?: BoothSessionLead | null;
  unlockedAt?: string | null;
  metadata?: {
    mode?: string;
    layout?: string;
    style?: string;
    filterType?: string;
    uploadStatus?: string;
  };
  assetMediaIds?: Record<string, number>;
  files?: {
    stripUrl: string;
    originalStripUrl?: string | null;
    gifUrl?: string | null;
    originalGifUrl?: string | null;
    webmUrl?: string | null;
    originalWebmUrl?: string | null;
    boomerangUrl?: string | null;
    originalBoomerangUrl?: string | null;
    rawStills: string[];
    rawStillsFiltered?: string[];
    rawVideos: string[];
    rawVideosFiltered?: string[];
  };
  downloadAllUrl?: string;
  requiredFields?: string[];
  message?: string;
}

const PAYMENT_TICKET_PREFIX = 'cam-payment:';

export function storePaymentTicket(sessionId: string, ticket: string): void {
  if (!sessionId || !ticket) return;
  const key = PAYMENT_TICKET_PREFIX + sessionId;
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, ticket);
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      const existingKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PAYMENT_TICKET_PREFIX)) existingKeys.push(k);
      }
      if (existingKeys.length > 20) {
        existingKeys.sort().slice(0, existingKeys.length - 20).forEach((k) => {
          try { localStorage.removeItem(k); } catch {}
        });
      }
      localStorage.setItem(key, ticket);
    }
  } catch {}
}

export function getStoredPaymentTicket(sessionId: string): string | null {
  if (!sessionId) return null;
  const key = PAYMENT_TICKET_PREFIX + sessionId;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(key);
      if (s) return s;
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(key);
      if (l) {
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, l); } catch {}
        return l;
      }
    }
  } catch {}
  return null;
}

export async function startBoothSession(data?: {
  eventSlug?: string;
  eventId?: string;
  mode?: 'MODEL_1' | 'MODEL_2';
}): Promise<BoothStartResponse> {
  const res = await fetch(`${API_BASE}/api/booth/session/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data || {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to start booth session' }));
    throw new Error(err.error || 'Failed to start booth session');
  }
  const result = await res.json();
  if (result.paymentTicket) storePaymentTicket(result.sessionId, result.paymentTicket);
  return result;
}

export interface ReserveBoothClaimInput {
  eventId?: string;
  eventSlug?: string;
  sessionId: string;
  mode?: 'MODEL_1' | 'MODEL_2';
  layout?: string;
  style?: string;
  filterType?: string;
}

export interface ReserveBoothClaimResponse {
  success: boolean;
  sessionId: string;
  eventId: string;
  eventSlug: string;
  claimId: string;
  claimToken: string;
  claimUrl: string;
  qrCodeData: string;
  expiresAt: string;
}

export async function reserveBoothClaim(data: ReserveBoothClaimInput): Promise<ReserveBoothClaimResponse> {
  const res = await fetch(`${API_BASE}/api/booth/session/reserve-claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to reserve booth claim' }));
    throw new Error(err.error || 'Failed to reserve booth claim');
  }
  return res.json();
}

export async function reportBoothUploadProgress(data: {
  sessionId: string;
  progress: number;
  stage: 'queued' | 'uploading' | 'processing' | 'failed';
  error?: string;
}): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/booth/session/upload-progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  } catch {
    // Non-critical telemetry for mobile claim progress bar
  }
}

function parseBoothErrorResponse(rawText: string, fallback: string): string {
  let errorMsg = fallback;
  try {
    const parsed = JSON.parse(rawText);
    errorMsg = parsed.error || parsed.message || errorMsg;
  } catch {
    if (rawText) {
      const match = rawText.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i) || rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (match && match[1]) {
        errorMsg = match[1].trim();
      } else if (rawText.length < 300) {
        errorMsg = rawText.replace(/<[^>]+>/g, '').trim() || errorMsg;
      }
    }
  }
  return errorMsg;
}

export async function finalizeBoothSession(data: {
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
}, options?: {
  onUploadProgress?: (pct: number, loaded: number, total: number) => void;
}): Promise<BoothFinalizeResponse> {
  const payloadStr = JSON.stringify(data);

  if (options?.onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
    const onProgress = options.onUploadProgress;
    return new Promise<BoothFinalizeResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/booth/session/finalize`, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 180000;

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
          onProgress(pct, evt.loaded, evt.total);
        }
      };
      xhr.upload.onload = () => {
        onProgress(100, payloadStr.length, payloadStr.length);
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText || '{}'));
          } catch {
            reject(new Error('Respons server tidak valid saat menyimpan sesi.'));
          }
        } else {
          reject(new Error(parseBoothErrorResponse(xhr.responseText || '', 'Failed to finalize booth session')));
        }
      };
      xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah foto ke server.'));
      xhr.ontimeout = () => reject(new Error('Waktu unggah habis. Akan dicoba ulang otomatis.'));
      xhr.send(payloadStr);
    });
  }

  const res = await fetch(`${API_BASE}/api/booth/session/finalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payloadStr,
  });
  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    throw new Error(parseBoothErrorResponse(rawText, 'Failed to finalize booth session'));
  }
  return res.json();
}

function resolveBoothAssetUrls(detail: BoothSessionDetail): BoothSessionDetail {
  const absolute = (url: string) => new URL(url, API_BASE).toString();
  if (detail.files) {
    detail.files = {
      ...detail.files,
      stripUrl: absolute(detail.files.stripUrl),
      originalStripUrl: detail.files.originalStripUrl ? absolute(detail.files.originalStripUrl) : null,
      gifUrl: detail.files.gifUrl ? absolute(detail.files.gifUrl) : null,
      originalGifUrl: detail.files.originalGifUrl ? absolute(detail.files.originalGifUrl) : null,
      webmUrl: detail.files.webmUrl ? absolute(detail.files.webmUrl) : null,
      originalWebmUrl: detail.files.originalWebmUrl ? absolute(detail.files.originalWebmUrl) : null,
      boomerangUrl: detail.files.boomerangUrl ? absolute(detail.files.boomerangUrl) : null,
      originalBoomerangUrl: detail.files.originalBoomerangUrl ? absolute(detail.files.originalBoomerangUrl) : null,
      rawStills: Array.isArray(detail.files.rawStills) ? detail.files.rawStills.map(absolute) : [],
      rawStillsFiltered: Array.isArray(detail.files.rawStillsFiltered) ? detail.files.rawStillsFiltered.map(absolute) : [],
      rawVideos: Array.isArray(detail.files.rawVideos) ? detail.files.rawVideos.map(absolute) : [],
      rawVideosFiltered: Array.isArray(detail.files.rawVideosFiltered) ? detail.files.rawVideosFiltered.map(absolute) : [],
    };
  }
  if (detail.downloadAllUrl) detail.downloadAllUrl = absolute(detail.downloadAllUrl);
  return detail;
}

export async function getBoothSession(token: string): Promise<BoothSessionDetail> {
  const res = await fetch(`${API_BASE}/api/booth/session/${encodeURIComponent(token.trim())}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to retrieve booth session' }));
    throw new Error(err.error || 'Failed to retrieve booth session');
  }
  return resolveBoothAssetUrls(await res.json());
}

export async function unlockBoothSession(
  token: string,
  lead: BoothSessionLead
): Promise<BoothSessionDetail> {
  const res = await fetch(`${API_BASE}/api/booth/session/${encodeURIComponent(token.trim())}/unlock`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(lead),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to submit lead form' }));
    throw new Error(err.error || 'Failed to submit lead form');
  }
  return resolveBoothAssetUrls(await res.json());
}

export async function unlockBoothSessionWithAccount(token: string): Promise<BoothSessionDetail> {
  const res = await fetch(`${API_BASE}/api/booth/session/${encodeURIComponent(token.trim())}/unlock`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ useAccount: true }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal membuka sesi dengan akun.' }));
    throw new Error(err.error || 'Gagal membuka sesi dengan akun.');
  }
  return resolveBoothAssetUrls(await res.json());
}

export async function createSsoTicket(
  targetApp: 'powerplay' | 'photobooth',
  redirectPath?: string
): Promise<{ ok: boolean; code: string; ssoUrl: string; expiresInSeconds: number }> {
  const res = await fetch(`${API_BASE}/api/auth/sso/ticket`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ targetApp, redirectPath }),
  });
  const data = await res.json().catch(() => ({ error: 'Gagal membuat sesi SSO.' }));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal membuat sesi SSO.');
  }
  return data;
}

export async function exchangeSsoCode(
  code: string
): Promise<{ ok: boolean; token: string; user: User; targetApp: string; redirectPath: string }> {
  const res = await fetch(`${API_BASE}/api/auth/sso/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({ error: 'Kode SSO tidak valid atau kedaluwarsa.' }));
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Kode SSO tidak valid atau kedaluwarsa.');
  }
  setAuthSession({ token: data.token, user: data.user });
  return data;
}

export async function sendBoothSessionEmail(
  token: string,
  email: string
): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/booth/session/${encodeURIComponent(token.trim())}/send-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim() }),
  });
  const data = await res.json().catch(() => ({ error: 'Gagal mengirim email.' }));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim tautan ke email.');
  }
  return data;
}

export function getBoothSessionDownloadAllUrl(token: string): string {
  return `${API_BASE}/api/booth/session/${encodeURIComponent(token.trim())}/download-all`;
}

export async function getBoothLeads(
  eventId: string,
  format?: 'csv'
): Promise<any> {
  const url = `${API_BASE}/api/booth/leads/${encodeURIComponent(eventId)}${format ? `?format=${format}` : ''}`;
  const res = await fetch(url, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to fetch booth leads' }));
    throw new Error(err.error || 'Failed to fetch booth leads');
  }
  if (format === 'csv') {
    return res.text();
  }
  return res.json();
}

export interface BoothSettingsData {
  mode: 'MODEL_1' | 'MODEL_2';
  activeEventSlug?: string;
  captureDuration: number;
  stylingDuration: number;
  autoBurstInterval: number;
  livePhotoDuration?: number;
  defaultLayout: string;
  defaultStyle: string;
  allowedLayouts?: string[] | null;
  allowedStyles?: string[] | null;
  cameraAdapter: string;
  printerName: string | null;
  printerCopies: number;
  silentPrintEnabled: boolean;
  operatorPin?: string;
  isPaid?: boolean;
  price?: number;
  paymentGateway?: string;
  dokuMode?: string;
}

export interface CreatePaymentOrderResponse {
  success: boolean;
  isPaid: boolean;
  status: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  provider?: string;
  gateway?: 'DOKU' | 'MIDTRANS';
  channel?: 'qris' | 'snap';
  environment?: 'sandbox' | 'production' | string;
  qrContent?: string | null;
  paymentUrl?: string | null;
  snapToken?: string | null;
  midtrans?: {
    clientKey: string | null;
    snapJsUrl: string;
  };
  expiresAt?: string;
  paidAt?: string;
  message?: string;
}

export interface CheckPaymentStatusResponse {
  success: boolean;
  status: string;
  provider?: string;
  gateway?: 'DOKU' | 'MIDTRANS';
  channel?: 'qris' | 'snap';
  paidAt?: string;
  amount?: number;
  expiresAt?: string;
}

export interface PaymentConfigResponse {
  success: boolean;
  isPaid: boolean;
  price: number;
  ready: boolean;
  environment: 'sandbox' | 'production' | string;
  channel: 'qris' | 'snap' | string;
  midtransClientKey?: string | null;
  midtransSnapJsUrl?: string;
}

export async function getPaymentConfig(): Promise<PaymentConfigResponse> {
  const res = await fetch(`${API_BASE}/api/payment/config`);
  if (!res.ok) {
    throw new Error('Gagal memuat konfigurasi pembayaran');
  }
  return res.json();
}

export async function createPaymentOrder(data: {
  sessionId: string;
  eventId?: string;
  payerEmail?: string;
}): Promise<CreatePaymentOrderResponse> {
  const res = await fetch(`${API_BASE}/api/payment/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, paymentTicket: getStoredPaymentTicket(data.sessionId) }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal membuat pesanan pembayaran' }));
    throw new Error(err.error || 'Gagal membuat pesanan pembayaran');
  }
  return res.json();
}

export async function checkPaymentStatus(orderId: string, sessionId: string): Promise<CheckPaymentStatusResponse> {
  const res = await fetch(`${API_BASE}/api/payment/status/${encodeURIComponent(orderId)}`, { headers: { 'X-Booth-Session': sessionId } });
  if (!res.ok) {
    throw new Error('Gagal memeriksa status pembayaran');
  }
  return res.json();
}

export async function simulatePayment(orderId: string): Promise<{ success: boolean; status: string; message: string }> {
  const res = await fetch(`${API_BASE}/api/payment/simulate/${encodeURIComponent(orderId)}`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error('Gagal mensimulasikan pembayaran');
  }
  return res.json();
}

export async function operatorBypassPayment(data: {
  sessionId: string;
  pin: string;
  method: 'CASH' | 'VOUCHER';
  note?: string;
}): Promise<{
  success: boolean;
  status: string;
  orderId: string;
  provider: string;
  amount: number;
  paidAt: string;
}> {
  const res = await fetch(`${API_BASE}/api/payment/operator-bypass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...data,
      paymentTicket: getStoredPaymentTicket(data.sessionId),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal memverifikasi PIN panitia.' }));
    throw new Error(err.error || 'Gagal memverifikasi PIN panitia.');
  }
  return res.json();
}

export async function sendPaymentReceipt(orderId: string, email: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/payment/send-receipt`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, email }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal mengirim bukti pembayaran' }));
    throw new Error(err.error || 'Gagal mengirim bukti pembayaran');
  }
  return res.json();
}

export interface PaymentTransactionItem {
  id: string;
  sessionId: string;
  eventId?: string | null;
  orderId: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED' | 'CANCELLED';
  provider: string;
  providerReference?: string | null;
  metadata?: {
    gateway?: string;
    channel?: string;
    environment?: string;
  } | null;
  payerEmail?: string | null;
  paidAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransactionsSummary {
  success: boolean;
  totalRevenue: number;
  totalTransactions: number;
  paidCount: number;
  transactions: PaymentTransactionItem[];
}

export async function getPaymentTransactions(): Promise<PaymentTransactionsSummary> {
  const res = await fetch(`${API_BASE}/api/payment/transactions`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error('Gagal memuat data transaksi pembayaran');
  }
  return res.json();
}

export async function getBoothSettings(): Promise<BoothSettingsData> {
  const res = await fetch(`${API_BASE}/api/booth/settings`);
  if (!res.ok) {
    throw new Error('Failed to fetch booth settings');
  }
  const data = await res.json();
  return data.settings;
}

export async function updateBoothSettings(settings: Partial<BoothSettingsData>): Promise<BoothSettingsData> {
  const res = await fetch(`${API_BASE}/api/booth/settings`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update booth settings' }));
    throw new Error(err.error || 'Failed to update booth settings');
  }
  const data = await res.json();
  return data.settings;
}

export interface BoothPublicGalleryAsset {
  key: string;
  label: string;
  type: 'PHOTO' | 'VIDEO';
  isPublic: boolean;
  mediaId: number | null;
}

export interface BoothPublicGallerySummary {
  isPublic: boolean;
  publishedCount: number;
  publishedMediaIds: number[];
  publishedAssetKeys: string[];
  publishedAt: string | null;
  availableAssets: BoothPublicGalleryAsset[];
}

export interface BoothSessionHistoryItem {
  id: string;
  sessionId: string;
  event: { id: string; slug: string; title: string };
  mode: 'MODEL_1' | 'MODEL_2';
  layout: string;
  style: string;
  filterType?: string;
  isUnlocked: boolean;
  uploadStatus?: string;
  printCount: number;
  lead: { name: string; phone: string; email: string; gender: string } | null;
  thumbnailUrl: string | null;
  stripUrl?: string | null;
  videoUrl?: string | null;
  boomerangUrl?: string | null;
  gifUrl?: string | null;
  rawStillUrls?: string[];
  rawVideoUrls?: string[];
  downloadAllUrl?: string | null;
  claimUrl: string | null;
  createdAt: string;
  publicGallery?: BoothPublicGallerySummary;
  files?: {
    finalStrip?: string;
    finalWebm?: string;
    finalGif?: string;
    rawTakes?: string[];
    rawClips?: string[];
    rawFilteredTakes?: string[];
    rawFilteredClips?: string[];
    [key: string]: any;
  };
}

export async function updateEvent(
  slug: string,
  data: {
    title?: string;
    description?: string;
    location?: string;
    date?: string;
    coverUrl?: string;
    isPublic?: boolean;
    accessMode?: 'PUBLIC' | 'UNLISTED' | 'INVITED_ONLY';
  }
): Promise<EventItem> {
  const res = await fetch(`${API_BASE}/api/events/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update event' }));
    throw new Error(err.error || 'Failed to update event');
  }
  const body = await res.json();
  return body.event;
}


export function getAuthedMediaUrl(url: string): string {
  const abs = url.startsWith('http') ? url : `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
  const authToken = getAuthToken();
  if (!authToken) return abs;
  return abs.includes('?')
    ? `${abs}&auth_token=${encodeURIComponent(authToken)}`
    : `${abs}?auth_token=${encodeURIComponent(authToken)}`;
}

export async function getBoothHistory(): Promise<BoothSessionHistoryItem[]> {
  const res = await fetch(`${API_BASE}/api/booth/history`, { headers: getAuthHeaders() });
  if (!res.ok) {
    throw new Error('Failed to fetch booth history');
  }
  const data = await res.json();
  const resolveStaffMedia = (u?: string | null): string | null => (u ? getAuthedMediaUrl(u) : null);
  const items: BoothSessionHistoryItem[] = Array.isArray(data.history) ? data.history : [];
  return items.map((item) => ({
    ...item,
    thumbnailUrl: resolveStaffMedia(item.thumbnailUrl),
    stripUrl: resolveStaffMedia(item.stripUrl),
    videoUrl: resolveStaffMedia(item.videoUrl),
    boomerangUrl: resolveStaffMedia(item.boomerangUrl),
    gifUrl: resolveStaffMedia(item.gifUrl),
    downloadAllUrl: resolveStaffMedia(item.downloadAllUrl),
    rawStillUrls: Array.isArray(item.rawStillUrls)
      ? (item.rawStillUrls.map((u) => resolveStaffMedia(u)).filter(Boolean) as string[])
      : [],
    rawVideoUrls: Array.isArray(item.rawVideoUrls)
      ? (item.rawVideoUrls.map((u) => resolveStaffMedia(u)).filter(Boolean) as string[])
      : [],
  }));
}

export type BoothPublicPreset = 'strip' | 'strip_video' | 'all' | 'custom';

export interface PublicBoothSessionItem {
  sessionKey: string;
  shortCode: string;
  title: string;
  style: string;
  layout: string;
  mode: string;
  filterType: string;
  createdAt: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  counts: {
    photos: number;
    videos: number;
    clips: number;
    total: number;
  };
  publishedAssetKeys: string[];
  assetMediaIds?: Record<string, number>;
  files: {
    stripUrl: string | null;
    originalStripUrl: string | null;
    gifUrl: string | null;
    originalGifUrl: string | null;
    webmUrl: string | null;
    originalWebmUrl: string | null;
    boomerangUrl: string | null;
    originalBoomerangUrl: string | null;
    rawStills: string[];
    rawStillsOriginal: string[];
    rawVideos: string[];
  };
  downloadAllUrl: string;
}

export async function getEventPublicBoothSessions(
  slug: string,
  opts?: {
    q?: string;
    layout?: string;
    sort?: 'newest' | 'oldest';
    accessKey?: string;
    signal?: AbortSignal;
  }
): Promise<{ total: number; sessions: PublicBoothSessionItem[] }> {
  const params = new URLSearchParams();
  if (opts?.q) params.set('q', opts.q);
  if (opts?.layout) params.set('layout', opts.layout);
  if (opts?.sort) params.set('sort', opts.sort);
  if (opts?.accessKey) params.set('accessKey', opts.accessKey);
  const qs = params.toString();

  const res = await fetch(
    `${API_BASE}/api/events/${encodeURIComponent(slug)}/photobooth${qs ? `?${qs}` : ''}`,
    {
      headers: getAuthHeaders(),
      signal: opts?.signal,
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to load photobooth gallery' }));
    throw new Error(err.error || 'Failed to load photobooth gallery');
  }
  const data = await res.json();
  const abs = (u?: string | null): string | null => {
    if (!u) return null;
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    return `${API_BASE}${u.startsWith('/') ? '' : '/'}${u}`;
  };

  const sessions: PublicBoothSessionItem[] = (Array.isArray(data.sessions) ? data.sessions : []).map(
    (s: PublicBoothSessionItem) => ({
      ...s,
      thumbnailUrl: abs(s.thumbnailUrl),
      downloadAllUrl: abs(s.downloadAllUrl) || '#',
      files: {
        stripUrl: abs(s.files?.stripUrl),
        originalStripUrl: abs(s.files?.originalStripUrl),
        gifUrl: abs(s.files?.gifUrl),
        originalGifUrl: abs(s.files?.originalGifUrl),
        webmUrl: abs(s.files?.webmUrl),
        originalWebmUrl: abs(s.files?.originalWebmUrl),
        boomerangUrl: abs(s.files?.boomerangUrl),
        originalBoomerangUrl: abs(s.files?.originalBoomerangUrl),
        rawStills: Array.isArray(s.files?.rawStills)
          ? (s.files.rawStills.map((u) => abs(u)).filter(Boolean) as string[])
          : [],
        rawStillsOriginal: Array.isArray(s.files?.rawStillsOriginal)
          ? (s.files.rawStillsOriginal.map((u) => abs(u)).filter(Boolean) as string[])
          : [],
        rawVideos: Array.isArray(s.files?.rawVideos)
          ? (s.files.rawVideos.map((u) => abs(u)).filter(Boolean) as string[])
          : [],
      },
    })
  );

  return {
    total: typeof data.total === 'number' ? data.total : sessions.length,
    sessions,
  };
}

export async function updateBoothSessionPublicVisibility(
  sessionId: string,
  payload: {
    isPublic?: boolean;
    assetKeys?: string[];
    preset?: BoothPublicPreset;
    mode?: 'replace' | 'add' | 'remove';
  }
): Promise<{
  success: boolean;
  sessionId: string;
  claimId: string;
  addedCount: number;
  removedCount: number;
  publicGallery: BoothPublicGallerySummary;
  message?: string;
}> {
  const res = await fetch(`${API_BASE}/api/booth/session/${encodeURIComponent(sessionId)}/public-visibility`, {
    method: 'PATCH',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui visibilitas galeri publik.');
  }
  return data;
}

export async function bulkUpdateBoothPublicVisibility(
  sessionIds: string[],
  isPublic: boolean,
  preset: 'strip' | 'strip_video' | 'all' = 'strip'
): Promise<{
  success: boolean;
  updatedSessions: number;
  addedCount: number;
  removedCount: number;
  results: Array<{ sessionId: string; publicGallery: BoothPublicGallerySummary }>;
  errors: Array<{ sessionId: string; error: string }>;
  message?: string;
}> {
  const res = await fetch(`${API_BASE}/api/booth/sessions/public-visibility/bulk`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionIds, isPublic, preset }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui visibilitas publik secara massal.');
  }
  return data;
}

export async function recordPrintJob(sessionId: string, copies: number = 1): Promise<any> {
  const res = await fetch(`${API_BASE}/api/booth/print-job`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, copies }),
  });
  if (!res.ok) throw new Error('Gagal mencatat cetak. Masuk sebagai operator yang berwenang.');
  return res.json();
}

export interface PaymentReadiness {
  mode: string;
  ready: boolean;
  missing: string[];
  flow?: string;
  merchantId: string;
  terminalId: string;
  production: { ready: boolean; missing: string[] };
}
export async function getPaymentReadiness(): Promise<PaymentReadiness> {
  const response = await fetch(`${API_BASE}/api/payment/readiness`, { headers: getAuthHeaders() });
  if (!response.ok) throw new Error('Status pembayaran belum dapat diperiksa.');
  return response.json();
}

export interface VideoAiGuardThresholds {
  minDiskFreeGb: number;
  maxCpuPercent: number;
  maxRamPercent: number;
  minRamFreeMb: number;
  maxVideoFileMb: number;
}

export interface GDriveStatusSummary {
  configured: boolean;
  canScanDrive?: boolean;
  enabled: boolean;
  authMode: 'oauth2' | 'service_account' | 'unconfigured';
  readAuthMode?: 'oauth2' | 'service_account' | 'api_key' | 'unconfigured';
  connectedEmail?: string | null;
  rootFolderId: string | null;
  rootFolderUrl?: string | null;
  hasApiKey?: boolean;
  clientId?: string | null;
  hasClientSecret?: boolean;
  hasRefreshToken?: boolean;
  hasServiceAccount?: boolean;
  oauthCallbackUrl?: string | null;
  publicLink: boolean;
  pruneOriginalPhotos: boolean;
  pruneOriginalVideos: boolean;
  videoAiGuard?: VideoAiGuardThresholds;
  counts: {
    uploaded: number;
    pending: number;
    uploading: number;
    failed: number;
    skipped: number;
    unqueuedDone: number;
    waitingFaceDetection: number;
  };
  storageSaved: {
    prunedFilesCount: number;
    bytesFreed: number;
  };
}

export interface SystemResourceSnapshot {
  timestamp: string;
  cpu: {
    cores: number;
    usagePercent: number;
    loadAvg1m: number;
    loadPercent: number;
  };
  ram: {
    totalMb: number;
    availableMb: number;
    usedMb: number;
    usedPercent: number;
  };
  disk: {
    totalGb: number;
    freeGb: number;
    usedGb: number;
    usedPercent: number;
    freeBytes: number;
  };
  thresholds: VideoAiGuardThresholds;
  guard: {
    safeForPhotoImport: boolean;
    safeForVideoAi: boolean;
    severity: 'HEALTHY' | 'CAUTION' | 'BLOCKED';
    reasons: string[];
    retryable: boolean;
  };
}

export interface SystemResourcesResponse {
  success: boolean;
  resources: SystemResourceSnapshot;
  aiQueue: {
    photosPending: number;
    photosProcessing: number;
    videosPending: number;
    videosProcessing: number;
    photoPriorityActive: boolean;
  };
}

export interface DriveImportJob {
  id: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  folderInput: string;
  rootId: string;
  rootName: string | null;
  status: 'QUEUED' | 'DISCOVERING' | 'IMPORTING_PHOTOS' | 'IMPORTING_VIDEOS' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  phaseLabel: string;
  options: {
    includeSubfolders: boolean;
    includeVideos: boolean;
    enableVideoAiScan: boolean;
    maxVideoScanMb: number;
    maxDepth: number;
  };
  progress: {
    foldersScanned: number;
    currentFolder: string;
    discoveredPhotos: number;
    discoveredVideos: number;
    skippedDuplicates: number;
    ignoredFiles: number;
    importedPhotos: number;
    failedPhotos: number;
    importedVideos: number;
    failedVideos: number;
    videosQueuedForAi: number;
    videosAiSkippedByGuard: number;
  };
  folderSummary: Array<{ path: string; photos: number; videos: number }>;
  warnings: string[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  updatedAt: string;
  startedBy: string | null;
}

export function getMediaOriginalDownloadUrl(id: number, accessKey?: string): string {
  const params = new URLSearchParams({ download: '1' });
  if (accessKey) params.set('accessKey', accessKey);
  return `${API_BASE}/api/media/original/${id}?${params.toString()}`;
}

export function getMediaVideoStreamUrl(id: number, accessKey?: string): string {
  const params = new URLSearchParams();
  if (accessKey) params.set('accessKey', accessKey);
  const token = getAuthToken();
  if (token) params.set('token', token);
  const qs = params.toString();
  return `${API_BASE}/api/media/video/${id}${qs ? `?${qs}` : ''}`;
}

export async function getGDriveStatus(): Promise<GDriveStatusSummary> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/status`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error('Status Google Drive belum dapat dimuat.');
  const data = await res.json();
  return data.gdrive;
}

export async function updateGDriveConfig(payload: {
  enabled?: boolean;
  rootFolderId?: string;
  publicLink?: boolean;
  pruneOriginalPhotos?: boolean;
  pruneOriginalVideos?: boolean;
  apiKey?: string;
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  serviceAccountJson?: string;
  videoAiGuard?: Partial<VideoAiGuardThresholds>;
}): Promise<{ gdrive: GDriveStatusSummary; message: string }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/config`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pengaturan Google Drive.');
  return data;
}

export async function testGDriveConnection(): Promise<{
  test: {
    ok: boolean;
    authMode: 'oauth2' | 'service_account' | 'api_key';
    email: string | null;
    displayName: string | null;
    rootFolderId: string | null;
    rootFolderName: string | null;
    storageQuota?: { usageBytes: number; limitBytes: number };
  };
  gdrive: GDriveStatusSummary;
}> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/test`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Uji koneksi Google Drive gagal.');
  return data;
}

export async function startGDriveOAuth(payload: {
  clientId?: string;
  clientSecret?: string;
  rootFolderId?: string;
  returnUrl?: string;
}): Promise<{ authUrl: string; callbackUrl: string }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/oauth/start`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memulai otorisasi Google Drive.');
  return data;
}

export async function disconnectGDrive(): Promise<{ gdrive: GDriveStatusSummary; message: string }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/disconnect`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memutus koneksi Google Drive.');
  return data;
}

export async function triggerGDriveSync(eventSlug?: string): Promise<{ gdrive: GDriveStatusSummary; result: any }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/sync-now`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ includeFailed: true, includeUnqueued: true, ...(eventSlug ? { eventSlug } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal menjalankan sinkronisasi Google Drive.');
  return data;
}

export async function getSystemResources(): Promise<SystemResourcesResponse> {
  const res = await fetch(`${API_BASE}/api/system/resources`, { headers: getAuthHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal membaca status resource server.');
  return data;
}

export async function startDriveFolderImport(payload: {
  eventSlug: string;
  folderUrl: string;
  includeSubfolders?: boolean;
  includeVideos?: boolean;
  enableVideoAiScan?: boolean;
  maxVideoScanMb?: number;
}): Promise<{ job: DriveImportJob; resources: SystemResourceSnapshot }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/import`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memulai scan folder Google Drive.');
  return data;
}

export async function getDriveImportJobs(eventSlug?: string): Promise<{
  jobs: DriveImportJob[];
  resources: SystemResourceSnapshot;
}> {
  const qs = eventSlug ? `?eventSlug=${encodeURIComponent(eventSlug)}` : '';
  const res = await fetch(`${API_BASE}/api/system/gdrive/import${qs}`, { headers: getAuthHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memuat status scan Google Drive.');
  return data;
}

export async function getDriveImportJob(jobId: string): Promise<{
  job: DriveImportJob;
  resources: SystemResourceSnapshot;
}> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/import/${encodeURIComponent(jobId)}`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memuat detail job scan Google Drive.');
  return data;
}

export async function cancelDriveImportJob(jobId: string): Promise<{ job: DriveImportJob }> {
  const res = await fetch(`${API_BASE}/api/system/gdrive/import/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal membatalkan scan Google Drive.');
  return data;
}

export interface AdminFaceAppearance {
  faceId: number;
  faceCropUrl: string | null;
  manuallyAssigned: boolean;
  selfConfirmed?: boolean;
  mediaId: number;
  eventSlug: string | null;
  thumbnailUrl: string;
  previewUrl: string | null;
  originalName: string | null;
  type: 'PHOTO' | 'VIDEO' | string;
  similarity: number | null;
  videoTimestamp: number | null;
}

export interface AdminLanyardParticipantOption {
  id: number;
  nim: string;
  alias: string | null;
  name: string;
  division: string;
  role: string;
  email: string | null;
  lanyardStatus: string;
  userId: string | null;
  hasPhoto: boolean;
  hasFaceEmbedding: boolean;
  photoUrl: string | null;
}

export interface AdminFaceIndexUser {
  id: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  role: string;
  avatarUrl: string | null;
  authSource: string;
  googleConnected: boolean;
  hasScannedFace: boolean;
  createdAt: string;
  nim: string | null;
  division: string | null;
  alias: string | null;
  lanyardStatus: string | null;
  searchCount: number;
  lastSearchedAt: string | null;
  lastLoginAt: string | null;
  profileComplete: boolean;
}

export interface AdminFaceIndexRecord {
  clusterId: string;
  status: 'IDENTIFIED_SEARCHED' | 'IDENTIFIED_REGISTERED' | 'UNIDENTIFIED';
  label: string;
  faceIds: number[];
  assignedFaceIds: number[];
  representativeFaceId: number | null;
  faceCropUrl: string | null;
  manuallyAssigned: boolean;
  selfConfirmedCount?: number;
  participantId: number | null;
  faceDetectionsCount: number;
  matchedPhotosCount: number;
  bestSimilarity: number | null;
  representativeMedia: AdminFaceAppearance | null;
  appearances: AdminFaceAppearance[];
  user: AdminFaceIndexUser | null;
}

export interface AdminFaceIndexResponse {
  success: boolean;
  threshold: number;
  clusterThreshold: number;
  eventSlug: string | null;
  summary: {
    totalRecordedFaces: number;
    totalMediaWithFaces: number;
    totalUniqueClusters: number;
    identifiedPersonsCount: number;
    identifiedWithProfileCount: number;
    searchedUsersCount: number;
    unidentifiedClustersCount: number;
    totalEnrolledUsers: number;
    faceCropsAvailableCount?: number;
  };
  events: Array<{
    id: string;
    slug: string;
    title: string;
    faceCount: number;
    mediaCount: number;
  }>;
  lanyardParticipants: AdminLanyardParticipantOption[];
  records: AdminFaceIndexRecord[];
}

export async function getAdminFaceIndexReport(options?: {
  eventSlug?: string;
  threshold?: number;
}): Promise<AdminFaceIndexResponse> {
  const params = new URLSearchParams();
  if (options?.eventSlug) params.set('eventSlug', options.eventSlug);
  if (typeof options?.threshold === 'number') params.set('threshold', String(options.threshold));
  const qs = params.toString();
  const res = await fetch(`${API_BASE}/api/system/face-index${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memuat laporan indeks wajah.');
  return data;
}

export async function assignFaceIndexToLanyard(params: {
  faceIds: number[];
  participantId: number;
  syncEmbedding?: boolean;
}): Promise<{
  success: boolean;
  assignedCount: number;
  embeddingSynced: boolean;
  participant: {
    id: number;
    nim: string;
    name: string;
    division: string;
    email: string | null;
    lanyardStatus: string;
    userId: string | null;
  };
}> {
  const res = await fetch(`${API_BASE}/api/system/face-index/assign`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal menandai wajah ke data Lanyard.');
  return data;
}

export async function unassignFaceIndex(faceIds: number[]): Promise<{
  success: boolean;
  unassignedCount: number;
}> {
  const res = await fetch(`${API_BASE}/api/system/face-index/unassign`, {
    method: 'POST',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ faceIds }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal melepas tautan manual wajah.');
  return data;
}

// ==========================================
// ADMIN GALLERY & MEDIA ANALYTICS REPORT
// ==========================================

export interface GalleryViewerMediaItem {
  mediaId: number;
  originalName: string | null;
  type: 'PHOTO' | 'VIDEO' | string;
  thumbnailUrl: string;
  eventSlug: string | null;
  viewCount: number;
  downloadCount: number;
  zoomCount: number;
  videoPlayCount: number;
  favoriteCount: number;
  shareCount: number;
  lastSeenAt: string;
}

export interface AdminGalleryAccountViewer {
  userId: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  avatarUrl: string | null;
  role: string;
  nim: string | null;
  division: string | null;
  lanyardStatus: string | null;
  ipAddresses: string[];
  lastIp: string;
  deviceSummary: string;
  galleryViews: number;
  mediaViews: number;
  uniqueMediaViewedCount: number;
  downloads: number;
  zipDownloads: number;
  zooms: number;
  videoPlays: number;
  favorites: number;
  shares: number;
  driveOpens: number;
  infoOpens: number;
  folderOpens: number;
  searches: number;
  studioEdits?: number;
  boothUnlocks?: number;
  totalInteractions: number;
  flushedEventsCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  topMedia: GalleryViewerMediaItem[];
}

export interface AdminGalleryGuestIpViewer {
  ipAddress: string;
  visitorIdsCount: number;
  deviceType: string;
  browser: string;
  os: string;
  deviceSummary: string;
  galleryViews: number;
  mediaViews: number;
  uniqueMediaViewedCount: number;
  downloads: number;
  zipDownloads: number;
  zooms: number;
  videoPlays: number;
  favorites: number;
  shares: number;
  driveOpens: number;
  infoOpens: number;
  folderOpens: number;
  searches: number;
  studioEdits?: number;
  boothUnlocks?: number;
  totalInteractions: number;
  firstSeenAt: string;
  lastSeenAt: string;
  topMedia: GalleryViewerMediaItem[];
}

export interface AdminGalleryMediaViewerRow {
  key: string;
  kind: 'USER' | 'GUEST_IP';
  userId: string | null;
  name: string;
  email: string | null;
  nim: string | null;
  division: string | null;
  avatarUrl: string | null;
  ipAddress: string;
  deviceSummary: string;
  viewCount: number;
  downloadCount: number;
  zoomCount: number;
  videoPlayCount: number;
  shareCount: number;
  flushedFromGuest: boolean;
  lastSeenAt: string;
}

export interface AdminGalleryTopMediaItem {
  mediaId: number;
  originalName: string | null;
  type: 'PHOTO' | 'VIDEO' | string;
  isBoothMedia?: boolean;
  thumbnailUrl: string;
  eventSlug: string | null;
  eventTitle: string | null;
  views: number;
  uniqueAccounts: number;
  uniqueIps: number;
  downloads: number;
  zooms: number;
  videoPlays: number;
  favorites: number;
  shares: number;
  driveOpens: number;
  infoOpens: number;
  totalInteractions: number;
  viewers: AdminGalleryMediaViewerRow[];
}

export interface AdminGalleryActivityLogRow {
  id: string;
  occurredAt: string;
  action: string;
  ipAddress: string;
  deviceType: string | null;
  browser: string | null;
  os: string | null;
  flushedFromGuest: boolean;
  metadata: Record<string, any> | null;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    nim: string | null;
    division: string | null;
  } | null;
  media: {
    id: number;
    type: string;
    isBoothMedia?: boolean;
    thumbnailUrl: string;
    originalName: string | null;
  } | null;
  event: {
    id: string;
    slug: string;
    title: string;
  } | null;
}

export interface AdminGalleryBoothViewerRow {
  key: string;
  kind: 'USER' | 'GUEST_IP';
  userId: string | null;
  name: string;
  email: string | null;
  nim: string | null;
  division: string | null;
  ipAddress: string;
  deviceSummary: string;
  viewCount: number;
  unlockCount: number;
  downloadCount: number;
  videoPlayCount: number;
  editCount: number;
  shareCount: number;
  flushedFromGuest: boolean;
  lastSeenAt: string;
}

export interface AdminGalleryBoothSessionItem {
  sessionKey: string;
  shortCode: string;
  style: string;
  layout: string;
  eventSlug: string | null;
  eventTitle: string | null;
  channels: string[];
  views: number;
  qrUnlocks: number;
  downloads: number;
  zipDownloads: number;
  videoPlays: number;
  studioEdits: number;
  sharesAndLinks: number;
  uniqueAccounts: number;
  uniqueIps: number;
  totalInteractions: number;
  firstSeenAt: string;
  lastSeenAt: string;
  viewers: AdminGalleryBoothViewerRow[];
}

export interface AdminGalleryAnalyticsReport {
  success: boolean;
  range: string;
  scope?: 'all' | 'gallery' | 'photobooth' | string;
  eventSlug: string | null;
  summary: {
    totalEvents: number;
    totalGalleryViews: number;
    totalMediaViews: number;
    totalCombinedViews: number;
    uniqueAccountsCount: number;
    uniqueIpsCount: number;
    guestOnlyIpsCount: number;
    totalDownloads: number;
    totalZooms: number;
    totalVideoPlays: number;
    totalFavorites: number;
    totalSharesAndLinks: number;
    totalInfoOpens: number;
    totalFolderAndSearches: number;
    totalBoothStudioEdits?: number;
    totalBoothUnlocks?: number;
    uniqueBoothSessionsCount?: number;
    flushedFromGuestCount: number;
  };
  events: Array<{
    id: string;
    slug: string;
    title: string;
    totalActivities: number;
    mediaViews: number;
  }>;
  actionBreakdown: Array<{ action: string; count: number }>;
  deviceBreakdown: { MOBILE: number; TABLET: number; DESKTOP: number; OTHER: number };
  browserBreakdown: Array<{ browser: string; count: number }>;
  dailyTrends: Array<{
    date: string;
    galleryViews: number;
    mediaViews: number;
    downloads: number;
    zooms: number;
    videoPlays: number;
    totalInteractions: number;
    uniqueIps: number;
    uniqueUsers: number;
  }>;
  accountViewers: AdminGalleryAccountViewer[];
  guestIpViewers: AdminGalleryGuestIpViewer[];
  topMedia: AdminGalleryTopMediaItem[];
  boothSessions?: AdminGalleryBoothSessionItem[];
  recentLogs: AdminGalleryActivityLogRow[];
}

export async function getAdminGalleryAnalyticsReport(options?: {
  eventSlug?: string;
  range?: '24h' | '7d' | '30d' | 'all';
  action?: string;
  scope?: 'all' | 'gallery' | 'photobooth';
}): Promise<AdminGalleryAnalyticsReport> {
  const params = new URLSearchParams();
  if (options?.eventSlug) params.set('eventSlug', options.eventSlug);
  if (options?.range) params.set('range', options.range);
  if (options?.action) params.set('action', options.action);
  if (options?.scope && options.scope !== 'all') params.set('scope', options.scope);
  const qs = params.toString();
  const res = await fetch(`${API_BASE}/api/gallery-analytics/admin/report${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Gagal memuat laporan analitik galeri.');
  return data;
}

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { prisma } from '../prisma.js';
import {
  GDRIVE_API_BASE,
  GDRIVE_API_KEY,
  GDRIVE_CLIENT_ID,
  GDRIVE_CLIENT_SECRET,
  GDRIVE_ENABLED,
  GDRIVE_PRUNE_ORIGINAL,
  GDRIVE_PRUNE_VIDEOS,
  GDRIVE_PUBLIC_LINK,
  GDRIVE_REFRESH_TOKEN,
  GDRIVE_ROOT_FOLDER_ID,
  GDRIVE_SERVICE_ACCOUNT_JSON,
  GDRIVE_SERVICE_ACCOUNT_PATH,
  GDRIVE_TOKEN_URL,
  GOOGLE_CLIENT_ID,
  ORIGINALS_DIR,
  STORAGE_DIR,
} from '../config.js';
import {
  DEFAULT_RESOURCE_GUARD_THRESHOLDS,
  normalizeGuardThresholds,
  ResourceGuardThresholds,
} from './resourceGuard.js';

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

type StoredGDriveConfig = {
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
  connectedEmail?: string | null;
  videoAiGuard?: Partial<ResourceGuardThresholds>;
  updatedAt?: string;
};

type EffectiveGDriveConfig = {
  enabled: boolean;
  rootFolderId: string;
  publicLink: boolean;
  pruneOriginalPhotos: boolean;
  pruneOriginalVideos: boolean;
  apiKey: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  serviceAccountJson: string;
  serviceAccountPath: string;
  connectedEmail: string | null;
  videoAiGuard: ResourceGuardThresholds;
};

const GDRIVE_CONFIG_FILE = path.join(STORAGE_DIR, 'gdrive-config.json');

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;
let cachedFileConfig: StoredGDriveConfig | null | undefined = undefined;
let sweeperRunning = false;
let sweeperInterval: NodeJS.Timeout | null = null;
const eventFolderLocks = new Map<string, Promise<string | null>>();

export function extractDriveFolderId(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

export const extractDriveFileOrFolderId = extractDriveFolderId;

function readStoredConfig(): StoredGDriveConfig {
  if (cachedFileConfig !== undefined) return cachedFileConfig || {};
  try {
    if (fs.existsSync(GDRIVE_CONFIG_FILE)) {
      const raw = fs.readFileSync(GDRIVE_CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        cachedFileConfig = parsed;
        return parsed;
      }
    }
  } catch (err: any) {
    console.warn('[GDrive] Failed to read runtime config:', err.message);
  }
  cachedFileConfig = {};
  return {};
}

function writeStoredConfig(next: StoredGDriveConfig): void {
  try {
    if (!fs.existsSync(STORAGE_DIR)) {
      fs.mkdirSync(STORAGE_DIR, { recursive: true });
    }
    const payload = { ...next, updatedAt: new Date().toISOString() };
    fs.writeFileSync(GDRIVE_CONFIG_FILE, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    cachedFileConfig = payload;
  } catch (err: any) {
    throw new Error(`Gagal menyimpan konfigurasi Google Drive: ${err.message}`);
  }
}

export function getEffectiveGDriveConfig(): EffectiveGDriveConfig {
  const stored = readStoredConfig();
  return {
    enabled: stored.enabled !== undefined ? Boolean(stored.enabled) : GDRIVE_ENABLED,
    rootFolderId: extractDriveFolderId(
      stored.rootFolderId !== undefined ? stored.rootFolderId : GDRIVE_ROOT_FOLDER_ID
    ),
    publicLink: stored.publicLink !== undefined ? Boolean(stored.publicLink) : GDRIVE_PUBLIC_LINK,
    pruneOriginalPhotos:
      stored.pruneOriginalPhotos !== undefined ? Boolean(stored.pruneOriginalPhotos) : GDRIVE_PRUNE_ORIGINAL,
    pruneOriginalVideos:
      stored.pruneOriginalVideos !== undefined ? Boolean(stored.pruneOriginalVideos) : GDRIVE_PRUNE_VIDEOS,
    apiKey: (stored.apiKey !== undefined ? stored.apiKey : GDRIVE_API_KEY).trim(),
    clientId: (stored.clientId !== undefined ? stored.clientId : (GDRIVE_CLIENT_ID || GOOGLE_CLIENT_ID)).trim(),
    clientSecret: (stored.clientSecret !== undefined ? stored.clientSecret : GDRIVE_CLIENT_SECRET).trim(),
    refreshToken: (stored.refreshToken !== undefined ? stored.refreshToken : GDRIVE_REFRESH_TOKEN).trim(),
    serviceAccountJson: (
      stored.serviceAccountJson !== undefined ? stored.serviceAccountJson : GDRIVE_SERVICE_ACCOUNT_JSON
    ).trim(),
    serviceAccountPath: GDRIVE_SERVICE_ACCOUNT_PATH,
    connectedEmail: stored.connectedEmail ?? null,
    videoAiGuard: normalizeGuardThresholds(stored.videoAiGuard || DEFAULT_RESOURCE_GUARD_THRESHOLDS),
  };
}

function loadServiceAccount(): ServiceAccountCredentials | null {
  const cfg = getEffectiveGDriveConfig();
  try {
    if (cfg.serviceAccountJson) {
      const parsed = JSON.parse(cfg.serviceAccountJson);
      if (parsed?.client_email && parsed?.private_key) return parsed;
    }
    if (cfg.serviceAccountPath && fs.existsSync(cfg.serviceAccountPath)) {
      const raw = fs.readFileSync(cfg.serviceAccountPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.client_email && parsed?.private_key) return parsed;
    }
  } catch (err: any) {
    console.warn('[GDrive] Failed to parse service account credentials:', err.message);
  }
  return null;
}

export function getGDriveAuthMode(): 'oauth2' | 'service_account' | 'unconfigured' {
  const cfg = getEffectiveGDriveConfig();
  if (!cfg.enabled) return 'unconfigured';
  if (cfg.clientId && cfg.clientSecret && cfg.refreshToken) {
    return 'oauth2';
  }
  if (loadServiceAccount()) {
    return 'service_account';
  }
  return 'unconfigured';
}

export function getGDriveReadAuthMode(): 'oauth2' | 'service_account' | 'api_key' | 'unconfigured' {
  const cfg = getEffectiveGDriveConfig();
  if (cfg.clientId && cfg.clientSecret && cfg.refreshToken) {
    return 'oauth2';
  }
  if (loadServiceAccount()) {
    return 'service_account';
  }
  if (cfg.apiKey) {
    return 'api_key';
  }
  return 'unconfigured';
}

export type GDriveReadCredentials =
  | { mode: 'oauth2' | 'service_account'; accessToken: string }
  | { mode: 'api_key'; apiKey: string };

export async function getGDriveReadCredentials(): Promise<GDriveReadCredentials> {
  const cfg = getEffectiveGDriveConfig();
  if (cfg.clientId && cfg.clientSecret && cfg.refreshToken) {
    const accessToken = await getAccessTokenForMode('oauth2');
    return { mode: 'oauth2', accessToken };
  }
  if (loadServiceAccount()) {
    const accessToken = await getAccessTokenForMode('service_account');
    return { mode: 'service_account', accessToken };
  }
  if (cfg.apiKey) {
    return { mode: 'api_key', apiKey: cfg.apiKey };
  }
  throw new Error(
    'Akses Google Drive belum dikonfigurasi. Isi Google Drive API Key (untuk folder publik dari akun mana saja) atau hubungkan OAuth2/Service Account di /portal/settings.'
  );
}

export function getVideoAiGuardThresholds(): ResourceGuardThresholds {
  return getEffectiveGDriveConfig().videoAiGuard;
}

export function isGDriveConfigured(): boolean {
  return getGDriveAuthMode() !== 'unconfigured';
}

export async function saveGDriveConfig(patch: {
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
  connectedEmail?: string | null;
  videoAiGuard?: Partial<ResourceGuardThresholds>;
}) {
  const prevEffective = getEffectiveGDriveConfig();
  const prevStored = readStoredConfig();
  const next: StoredGDriveConfig = { ...prevStored };

  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.rootFolderId !== undefined) next.rootFolderId = extractDriveFolderId(patch.rootFolderId);
  if (patch.publicLink !== undefined) next.publicLink = Boolean(patch.publicLink);
  if (patch.pruneOriginalPhotos !== undefined) next.pruneOriginalPhotos = Boolean(patch.pruneOriginalPhotos);
  if (patch.pruneOriginalVideos !== undefined) next.pruneOriginalVideos = Boolean(patch.pruneOriginalVideos);
  if (patch.apiKey !== undefined) {
    const trimmedKey = patch.apiKey.trim();
    if (trimmedKey !== '' || patch.apiKey === '') {
      next.apiKey = trimmedKey;
    }
  }
  if (patch.clientId !== undefined) next.clientId = patch.clientId.trim();
  if (patch.clientSecret !== undefined && patch.clientSecret.trim() !== '') {
    next.clientSecret = patch.clientSecret.trim();
  }
  if (patch.refreshToken !== undefined && patch.refreshToken.trim() !== '') {
    next.refreshToken = patch.refreshToken.trim();
  }
  if (patch.videoAiGuard !== undefined && patch.videoAiGuard !== null) {
    next.videoAiGuard = normalizeGuardThresholds({
      ...(prevStored.videoAiGuard || DEFAULT_RESOURCE_GUARD_THRESHOLDS),
      ...patch.videoAiGuard,
    });
  }
  if (patch.serviceAccountJson !== undefined) {
    const trimmedSa = patch.serviceAccountJson.trim();
    if (trimmedSa) {
      let parsed: any;
      try {
        parsed = JSON.parse(trimmedSa);
      } catch {
        throw new Error('Format Service Account JSON tidak valid.');
      }
      if (!parsed?.client_email || !parsed?.private_key) {
        throw new Error('Service Account JSON harus memuat client_email dan private_key.');
      }
      next.serviceAccountJson = trimmedSa;
      next.connectedEmail = parsed.client_email;
    } else if (patch.serviceAccountJson === '') {
      // Explicit clear
      next.serviceAccountJson = '';
    }
  }
  if (patch.connectedEmail !== undefined) {
    next.connectedEmail = patch.connectedEmail;
  }

  writeStoredConfig(next);
  cachedAccessToken = null;

  const updatedEffective = getEffectiveGDriveConfig();
  if (prevEffective.rootFolderId !== updatedEffective.rootFolderId) {
    await prisma.event.updateMany({ data: { driveFolderId: null } }).catch(() => {});
  }

  return updatedEffective;
}

export async function disconnectGDrive(): Promise<void> {
  const prevStored = readStoredConfig();
  writeStoredConfig({
    ...prevStored,
    apiKey: '',
    refreshToken: '',
    serviceAccountJson: '',
    connectedEmail: null,
  });
  cachedAccessToken = null;
}

export function buildGDriveOAuthUrl(params: { callbackUrl: string; state: string }): string {
  const cfg = getEffectiveGDriveConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error(
      'Isi Google Client ID dan Client Secret terlebih dahulu, lalu klik Simpan sebelum menghubungkan Google Drive.'
    );
  }
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', cfg.clientId);
  authUrl.searchParams.set('redirect_uri', params.callbackUrl);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly');
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', params.state);
  return authUrl.toString();
}

export async function exchangeGDriveOAuthCode(params: {
  code: string;
  callbackUrl: string;
}): Promise<{ email: string | null }> {
  const cfg = getEffectiveGDriveConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Client ID / Client Secret Google Drive belum tersimpan.');
  }

  const tokenResp = await fetch(GDRIVE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: params.callbackUrl,
      grant_type: 'authorization_code',
    }).toString(),
  });

  const tokenData = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!tokenResp.ok) {
    throw new Error(tokenData.error_description || tokenData.error || 'Gagal menukar kode OAuth Google.');
  }

  const refreshToken = tokenData.refresh_token || cfg.refreshToken;
  if (!refreshToken) {
    throw new Error('Google tidak mengembalikan refresh_token. Coba cabut akses lama di myaccount.google.com/permissions lalu hubungkan ulang.');
  }

  let email: string | null = null;
  if (tokenData.access_token) {
    cachedAccessToken = {
      token: tokenData.access_token,
      expiresAtMs: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
    };
    try {
      const aboutResp = await fetch(`${GDRIVE_API_BASE}/drive/v3/about?fields=user(emailAddress,displayName)`, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (aboutResp.ok) {
        const about = (await aboutResp.json().catch(() => ({}))) as { user?: { emailAddress?: string } };
        email = about?.user?.emailAddress || null;
      }
    } catch {}
  }

  await saveGDriveConfig({
    enabled: true,
    refreshToken,
    connectedEmail: email,
  });

  return { email };
}

export async function testGDriveConnection(): Promise<{
  ok: boolean;
  authMode: 'oauth2' | 'service_account' | 'api_key';
  email: string | null;
  displayName: string | null;
  rootFolderId: string | null;
  rootFolderName: string | null;
  storageQuota?: { usageBytes: number; limitBytes: number };
}> {
  const writeMode = getGDriveAuthMode();
  const readMode = getGDriveReadAuthMode();
  const cfg = getEffectiveGDriveConfig();

  if (writeMode === 'unconfigured' && readMode === 'api_key' && cfg.apiKey) {
    // Test Google Drive API Key against configured rootFolderId (if set) or Drive files endpoint
    let rootFolderName: string | null = null;
    if (cfg.rootFolderId) {
      const folderResp = await fetch(
        `${GDRIVE_API_BASE}/drive/v3/files/${encodeURIComponent(cfg.rootFolderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true&key=${encodeURIComponent(cfg.apiKey)}`
      );
      if (!folderResp.ok) {
        const errText = await folderResp.text().catch(() => '');
        throw new Error(
          `Uji API Key gagal pada Folder ID '${cfg.rootFolderId}' (${folderResp.status}): Pastikan Google Drive API aktif & folder dibagikan "Siapa saja yang memiliki link". ${errText.slice(0, 160)}`
        );
      }
      const fdata = (await folderResp.json().catch(() => ({}))) as { name?: string; trashed?: boolean };
      if (fdata.trashed) {
        throw new Error(`Folder '${fdata.name || cfg.rootFolderId}' berada di Trash Google Drive.`);
      }
      rootFolderName = fdata.name || null;
    } else {
      // Probe Drive API key validity using a lightweight query
      const probeResp = await fetch(
        `${GDRIVE_API_BASE}/drive/v3/files?pageSize=1&fields=files(id)&key=${encodeURIComponent(cfg.apiKey)}`
      );
      if (!probeResp.ok) {
        const errData = (await probeResp.json().catch(() => ({}))) as any;
        const msg = errData?.error?.message || `HTTP ${probeResp.status}`;
        throw new Error(`Google Drive API Key tidak valid atau Google Drive API belum diaktifkan: ${msg}`);
      }
    }
    return {
      ok: true,
      authMode: 'api_key',
      email: 'API Key (Scan Folder Publik)',
      displayName: 'Google Drive API Key',
      rootFolderId: cfg.rootFolderId || null,
      rootFolderName,
    };
  }

  const mode = writeMode;
  if (mode === 'unconfigured') {
    throw new Error('Google Drive belum dikonfigurasi atau sedang dinonaktifkan.');
  }

  const accessToken = await getAccessToken();
  const aboutResp = await fetch(
    `${GDRIVE_API_BASE}/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(usage,limit)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!aboutResp.ok) {
    const errText = await aboutResp.text().catch(() => '');
    throw new Error(`Gagal verifikasi akses Google Drive (${aboutResp.status}): ${errText.slice(0, 220)}`);
  }

  const about = (await aboutResp.json().catch(() => ({}))) as {
    user?: { emailAddress?: string; displayName?: string };
    storageQuota?: { usage?: string; limit?: string };
  };

  let rootFolderName: string | null = null;
  if (cfg.rootFolderId) {
    const folderResp = await fetch(
      `${GDRIVE_API_BASE}/drive/v3/files/${encodeURIComponent(cfg.rootFolderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!folderResp.ok) {
      throw new Error(
        `Akun terhubung, namun Folder ID '${cfg.rootFolderId}' tidak dapat diakses (${folderResp.status}). Pastikan folder ada & dibagikan ke akun ini.`
      );
    }
    const fdata = (await folderResp.json().catch(() => ({}))) as { name?: string; mimeType?: string; trashed?: boolean };
    if (fdata.trashed) {
      throw new Error(`Folder '${fdata.name || cfg.rootFolderId}' berada di Trash Google Drive.`);
    }
    rootFolderName = fdata.name || null;
  }

  const email = about.user?.emailAddress || cfg.connectedEmail || null;
  if (email && email !== cfg.connectedEmail) {
    const prevStored = readStoredConfig();
    writeStoredConfig({ ...prevStored, connectedEmail: email });
  }

  return {
    ok: true,
    authMode: mode,
    email,
    displayName: about.user?.displayName || null,
    rootFolderId: cfg.rootFolderId || null,
    rootFolderName,
    storageQuota: about.storageQuota
      ? {
          usageBytes: Number(about.storageQuota.usage || 0),
          limitBytes: Number(about.storageQuota.limit || 0),
        }
      : undefined,
  };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken(): Promise<string> {
  const mode = getGDriveAuthMode();
  if (mode === 'unconfigured') {
    throw new Error('Google Drive is not configured.');
  }
  return getAccessTokenForMode(mode);
}

async function getAccessTokenForMode(mode: 'oauth2' | 'service_account'): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return cachedAccessToken.token;
  }

  const cfg = getEffectiveGDriveConfig();
  if (mode === 'oauth2') {
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: 'refresh_token',
    });

    const resp = await fetch(GDRIVE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!resp.ok || !data.access_token) {
      throw new Error(
        `Google OAuth2 token refresh failed (${resp.status}): ${data.error_description || data.error || 'Unknown error'}`
      );
    }

    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in || 3600) * 1000),
    };
    return data.access_token;
  }

  if (mode === 'service_account') {
    const sa = loadServiceAccount();
    if (!sa) throw new Error('Google Drive service account credentials unavailable.');

    const nowSec = Math.floor(Date.now() / 1000);
    const tokenUri = GDRIVE_TOKEN_URL || sa.token_uri || 'https://oauth2.googleapis.com/token';
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claimSet = base64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive',
        aud: tokenUri,
        iat: nowSec,
        exp: nowSec + 3600,
      })
    );

    const unsignedJwt = `${header}.${claimSet}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsignedJwt);
    const signature = base64UrlEncode(signer.sign(sa.private_key));
    const assertion = `${unsignedJwt}.${signature}`;

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    const resp = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!resp.ok || !data.access_token) {
      throw new Error(
        `Google Service Account auth failed (${resp.status}): ${data.error_description || data.error || 'Unknown error'}`
      );
    }

    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in || 3600) * 1000),
    };
    return data.access_token;
  }

  throw new Error('Google Drive is not configured.');
}

function guessMimeType(filename: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.heic': 'image/heic',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
  };
  return map[ext] || fallback;
}

function escapeDriveQueryString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function ensurePublicReaderPermission(accessToken: string, fileId: string): Promise<void> {
  if (!getEffectiveGDriveConfig().publicLink) return;
  try {
    const resp = await fetch(
      `${GDRIVE_API_BASE}/drive/v3/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      }
    );
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.warn(`[GDrive] Could not apply public link permission for ${fileId} (${resp.status}): ${text.slice(0, 200)}`);
    }
  } catch (err: any) {
    console.warn(`[GDrive] Permission warning for ${fileId}:`, err.message);
  }
}

async function ensureEventDriveFolderInternal(eventId: string): Promise<string | null> {
  const cfg = getEffectiveGDriveConfig();
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, title: true, slug: true, driveFolderId: true },
  });
  if (!event) return cfg.rootFolderId || null;
  if (event.driveFolderId) return event.driveFolderId;

  const accessToken = await getAccessToken();
  const folderName = (event.title || event.slug || `Event-${event.id.slice(0, 8)}`).trim().slice(0, 120);

  // Check if folder already exists inside root folder to avoid duplicates
  const parentFilter = cfg.rootFolderId
    ? ` and '${escapeDriveQueryString(cfg.rootFolderId)}' in parents`
    : '';
  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQueryString(folderName)}' and trashed = false${parentFilter}`;

  const searchUrl = `${GDRIVE_API_BASE}/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const searchResp = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (searchResp.ok) {
    const searchData = (await searchResp.json().catch(() => ({}))) as { files?: Array<{ id: string }> };
    if (searchData.files && searchData.files.length > 0) {
      const existingId = searchData.files[0].id;
      await prisma.event.update({
        where: { id: event.id },
        data: { driveFolderId: existingId },
      });
      return existingId;
    }
  }

  // Create new folder for this event
  const createResp = await fetch(
    `${GDRIVE_API_BASE}/drive/v3/files?supportsAllDrives=true&fields=id,name`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(cfg.rootFolderId ? { parents: [cfg.rootFolderId] } : {}),
      }),
    }
  );

  if (!createResp.ok) {
    const errText = await createResp.text().catch(() => '');
    throw new Error(`Failed to create Drive folder '${folderName}' (${createResp.status}): ${errText.slice(0, 200)}`);
  }

  const created = (await createResp.json()) as { id: string };
  await ensurePublicReaderPermission(accessToken, created.id);
  await prisma.event.update({
    where: { id: event.id },
    data: { driveFolderId: created.id },
  });
  return created.id;
}

async function ensureEventDriveFolder(eventId: string | null): Promise<string | null> {
  if (!eventId) return getEffectiveGDriveConfig().rootFolderId || null;
  const inflight = eventFolderLocks.get(eventId);
  if (inflight) return inflight;
  const promise = ensureEventDriveFolderInternal(eventId).finally(() => {
    eventFolderLocks.delete(eventId);
  });
  eventFolderLocks.set(eventId, promise);
  return promise;
}

/**
 * Resolves the local full-resolution file path inside storage/originals/ for a media record.
 */
export function resolveOriginalDiskFile(media: {
  originalFilename?: string | null;
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
}): string | null {
  if (media.originalFilename) {
    const direct = path.join(ORIGINALS_DIR, path.basename(media.originalFilename));
    if (fs.existsSync(direct)) return direct;
  }

  // Fallback for legacy media records uploaded before originalFilename was tracked
  if (media.previewUrl && media.previewUrl.includes('/stream/')) {
    const streamCandidate = path.join(ORIGINALS_DIR, path.basename(media.previewUrl));
    if (fs.existsSync(streamCandidate)) return streamCandidate;
  }

  const refUrl = media.thumbnailUrl || media.previewUrl;
  if (refUrl && fs.existsSync(ORIGINALS_DIR)) {
    const stem = path.parse(path.basename(refUrl)).name;
    if (stem) {
      const entries = fs.readdirSync(ORIGINALS_DIR);
      const match = entries.find((f) => path.parse(f).name === stem);
      if (match) return path.join(ORIGINALS_DIR, match);
    }
  }

  return null;
}

async function uploadFileToDriveResumable(params: {
  filePath: string;
  fileName: string;
  mimeType: string;
  parentFolderId: string | null;
}): Promise<{ fileId: string; driveUrl: string; driveDownloadUrl: string }> {
  const accessToken = await getAccessToken();
  const stat = fs.statSync(params.filePath);

  // 1. Initiate Google Drive v3 resumable upload session
  const metadata = {
    name: params.fileName,
    ...(params.parentFolderId ? { parents: [params.parentFolderId] } : {}),
  };

  const initResp = await fetch(
    `${GDRIVE_API_BASE}/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink,webContentLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': params.mimeType,
        'X-Upload-Content-Length': String(stat.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initResp.ok) {
    const errText = await initResp.text().catch(() => '');
    throw new Error(`Google Drive upload init failed (${initResp.status}): ${errText.slice(0, 300)}`);
  }

  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl) {
    throw new Error('Google Drive resumable upload did not return a Location header.');
  }

  // 2. Stream full-resolution file bytes to the resumable session URL
  const fileStream = fs.createReadStream(params.filePath);
  const webStream = Readable.toWeb(fileStream) as any;

  const uploadResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': params.mimeType,
      'Content-Length': String(stat.size),
    },
    body: webStream,
    // Required by Node.js undici fetch when sending a readable stream body
    duplex: 'half',
  } as any);

  if (!uploadResp.ok) {
    const errText = await uploadResp.text().catch(() => '');
    throw new Error(`Google Drive upload transfer failed (${uploadResp.status}): ${errText.slice(0, 300)}`);
  }

  const uploaded = (await uploadResp.json()) as {
    id?: string;
    webViewLink?: string;
    webContentLink?: string;
  };

  if (!uploaded.id) {
    throw new Error('Google Drive upload response did not include a file ID.');
  }

  // 3. Set public read-only link permission so attendees can open full-size directly
  await ensurePublicReaderPermission(accessToken, uploaded.id);

  const driveUrl =
    uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view?usp=sharing`;
  const driveDownloadUrl =
    uploaded.webContentLink || `https://drive.google.com/uc?export=download&id=${uploaded.id}`;

  return {
    fileId: uploaded.id,
    driveUrl,
    driveDownloadUrl,
  };
}

/**
 * Syncs a single face-detected (aiStatus === 'DONE') media record to Google Drive
 * and safely prunes the large original file from server storage once confirmed.
 */
export async function syncMediaItemToDrive(
  mediaId: number
): Promise<{ synced: boolean; status: string; driveUrl?: string | null; pruned?: boolean; message?: string }> {
  if (!isGDriveConfigured()) {
    return { synced: false, status: 'UNCONFIGURED', message: 'Google Drive credentials not configured.' };
  }

  // Atomically claim the media item ONLY after AI face detection is DONE
  const claimed = await prisma.media.updateMany({
    where: {
      id: mediaId,
      aiStatus: 'DONE',
      driveSyncStatus: { in: ['PENDING', 'FAILED', 'NONE'] },
    },
    data: {
      driveSyncStatus: 'UPLOADING',
      driveSyncError: null,
    },
  });

  if (claimed.count === 0) {
    const current = await prisma.media.findUnique({
      where: { id: mediaId },
      select: { aiStatus: true, driveSyncStatus: true, driveUrl: true },
    });
    return {
      synced: current?.driveSyncStatus === 'UPLOADED',
      status: current ? `${current.aiStatus}/${current.driveSyncStatus}` : 'NOT_FOUND',
      driveUrl: current?.driveUrl ?? null,
    };
  }

  try {
    const media = await prisma.media.findUnique({
      where: { id: mediaId },
      select: {
        id: true,
        type: true,
        eventId: true,
        thumbnailUrl: true,
        previewUrl: true,
        originalFilename: true,
        originalName: true,
        originalMimeType: true,
        originalSize: true,
      },
    });

    if (!media) {
      return { synced: false, status: 'NOT_FOUND' };
    }

    const originalPath = resolveOriginalDiskFile(media);
    if (!originalPath || !fs.existsSync(originalPath)) {
      await prisma.media.update({
        where: { id: mediaId },
        data: {
          driveSyncStatus: 'SKIPPED',
          driveSyncError: 'Original full-size file no longer present on server disk.',
        },
      });
      return { synced: false, status: 'SKIPPED', message: 'Original file missing on disk.' };
    }

    const stat = fs.statSync(originalPath);
    const parentFolderId = await ensureEventDriveFolder(media.eventId);
    const displayFileName =
      media.originalName?.trim() ||
      `powerplay-media-${media.id}${path.extname(originalPath) || (media.type === 'VIDEO' ? '.mp4' : '.jpg')}`;
    const mimeType = media.originalMimeType || guessMimeType(originalPath);

    const { fileId, driveUrl, driveDownloadUrl } = await uploadFileToDriveResumable({
      filePath: originalPath,
      fileName: displayFileName,
      mimeType,
      parentFolderId,
    });

    // Save confirmed Google Drive metadata to PostgreSQL FIRST before deleting local file
    await prisma.media.update({
      where: { id: mediaId },
      data: {
        driveFileId: fileId,
        driveUrl,
        driveDownloadUrl,
        driveSyncStatus: 'UPLOADED',
        driveSyncError: null,
        driveSyncedAt: new Date(),
        originalSize: media.originalSize ?? stat.size,
      },
    });

    // Safely delete full-size original from server disk so only lightweight preview/thumbnail remain
    let pruned = false;
    const cfg = getEffectiveGDriveConfig();
    const shouldPrune =
      (media.type === 'PHOTO' && cfg.pruneOriginalPhotos) ||
      (media.type === 'VIDEO' && cfg.pruneOriginalVideos);

    if (shouldPrune) {
      try {
        if (fs.existsSync(originalPath)) {
          fs.unlinkSync(originalPath);
          pruned = true;
          await prisma.media.update({
            where: { id: mediaId },
            data: { originalPrunedAt: new Date() },
          });
        }
      } catch (unlinkErr: any) {
        console.warn(`[GDrive] Uploaded media #${mediaId} but failed to prune local original:`, unlinkErr.message);
      }
    }

    console.log(
      `[GDrive] Synced media #${mediaId} (${displayFileName}, ${(stat.size / (1024 * 1024)).toFixed(2)} MB) -> ${driveUrl}` +
        (pruned ? ' [local original pruned]' : ' [local original kept]')
    );

    return { synced: true, status: 'UPLOADED', driveUrl, pruned };
  } catch (err: any) {
    const errMsg = String(err?.message || err).slice(0, 500);
    console.error(`[GDrive] Failed to sync media #${mediaId}:`, errMsg);
    await prisma.media.update({
      where: { id: mediaId },
      data: {
        driveSyncStatus: 'FAILED',
        driveSyncError: errMsg,
      },
    });
    return { synced: false, status: 'FAILED', message: errMsg };
  }
}

/**
 * Sweeps queued media items whose AI face detection has finished (aiStatus = 'DONE').
 */
export async function processPendingDriveUploads(limit = 5): Promise<{ processed: number; uploaded: number; failed: number }> {
  if (!isGDriveConfigured() || sweeperRunning) {
    return { processed: 0, uploaded: 0, failed: 0 };
  }

  sweeperRunning = true;
  let processed = 0;
  let uploaded = 0;
  let failed = 0;

  try {
    const candidates = await prisma.media.findMany({
      where: {
        aiStatus: 'DONE',
        driveSyncStatus: 'PENDING',
      },
      orderBy: [{ processedAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select: { id: true },
    });

    for (const row of candidates) {
      processed++;
      const res = await syncMediaItemToDrive(row.id);
      if (res.synced) uploaded++;
      else if (res.status === 'FAILED') failed++;
    }
  } catch (err: any) {
    console.error('[GDrive] Sweeper error:', err.message);
  } finally {
    sweeperRunning = false;
  }

  return { processed, uploaded, failed };
}

/**
 * Starts the standing post-face-detection Google Drive sync sweeper inside apps/api.
 */
export function startDriveSyncWorker(intervalMs = 8000): void {
  if (sweeperInterval) return;

  // Recover any uploads interrupted mid-transfer during a prior server crash/restart
  prisma.media
    .updateMany({
      where: { driveSyncStatus: 'UPLOADING' },
      data: { driveSyncStatus: 'PENDING' },
    })
    .catch(() => {});

  sweeperInterval = setInterval(() => {
    if (isGDriveConfigured()) {
      void processPendingDriveUploads(5);
    }
  }, intervalMs);

  // Run an initial check shortly after boot
  setTimeout(() => {
    if (isGDriveConfigured()) {
      void processPendingDriveUploads(5);
    }
  }, 2000);
}

export function stopDriveSyncWorker(): void {
  if (sweeperInterval) {
    clearInterval(sweeperInterval);
    sweeperInterval = null;
  }
}

export async function getDriveSyncSummary(oauthCallbackUrl?: string) {
  const cfg = getEffectiveGDriveConfig();
  const authMode = getGDriveAuthMode();
  const readAuthMode = getGDriveReadAuthMode();
  const sa = loadServiceAccount();
  const [uploaded, pending, uploading, failed, skipped, none, waitingAi, prunedAgg] = await Promise.all([
    prisma.media.count({ where: { driveSyncStatus: 'UPLOADED' } }),
    prisma.media.count({ where: { aiStatus: 'DONE', driveSyncStatus: 'PENDING' } }),
    prisma.media.count({ where: { driveSyncStatus: 'UPLOADING' } }),
    prisma.media.count({ where: { driveSyncStatus: 'FAILED' } }),
    prisma.media.count({ where: { driveSyncStatus: 'SKIPPED' } }),
    prisma.media.count({ where: { aiStatus: 'DONE', driveSyncStatus: 'NONE' } }),
    prisma.media.count({ where: { aiStatus: { in: ['PENDING', 'PROCESSING'] }, driveSyncStatus: 'PENDING' } }),
    prisma.media.aggregate({
      where: { originalPrunedAt: { not: null } },
      _sum: { originalSize: true },
      _count: { id: true },
    }),
  ]);

  return {
    configured: authMode !== 'unconfigured',
    canScanDrive: readAuthMode !== 'unconfigured',
    enabled: cfg.enabled,
    authMode,
    readAuthMode,
    connectedEmail: cfg.connectedEmail || sa?.client_email || null,
    rootFolderId: cfg.rootFolderId || null,
    rootFolderUrl: cfg.rootFolderId ? `https://drive.google.com/drive/folders/${cfg.rootFolderId}` : null,
    hasApiKey: Boolean(cfg.apiKey),
    clientId: cfg.clientId || null,
    hasClientSecret: Boolean(cfg.clientSecret),
    hasRefreshToken: Boolean(cfg.refreshToken),
    hasServiceAccount: Boolean(sa),
    oauthCallbackUrl: oauthCallbackUrl || null,
    publicLink: cfg.publicLink,
    pruneOriginalPhotos: cfg.pruneOriginalPhotos,
    pruneOriginalVideos: cfg.pruneOriginalVideos,
    videoAiGuard: cfg.videoAiGuard,
    counts: {
      uploaded,
      pending,
      uploading,
      failed,
      skipped,
      unqueuedDone: none,
      waitingFaceDetection: waitingAi,
    },
    storageSaved: {
      prunedFilesCount: prunedAgg._count.id || 0,
      bytesFreed: Number(prunedAgg._sum.originalSize || 0),
    },
  };
}

export async function requeueDriveSync(options?: {
  includeFailed?: boolean;
  includeUnqueued?: boolean;
  eventSlug?: string;
}) {
  if (!isGDriveConfigured()) {
    throw new Error('Google Drive belum terhubung. Atur koneksi di Pengaturan Portal (/portal/settings).');
  }

  const statuses: string[] = ['PENDING'];
  if (options?.includeFailed !== false) statuses.push('FAILED');
  if (options?.includeUnqueued !== false) statuses.push('NONE');

  let eventIdFilter: string | undefined;
  if (options?.eventSlug) {
    const ev = await prisma.event.findUnique({ where: { slug: options.eventSlug }, select: { id: true } });
    if (ev) eventIdFilter = ev.id;
  }

  const updated = await prisma.media.updateMany({
    where: {
      aiStatus: 'DONE',
      driveSyncStatus: { in: statuses },
      ...(eventIdFilter ? { eventId: eventIdFilter } : {}),
    },
    data: {
      driveSyncStatus: 'PENDING',
      driveSyncError: null,
    },
  });

  // Trigger an immediate batch right away; remaining items will continue on the 8s sweeper
  const batch = await processPendingDriveUploads(10);
  return {
    queuedCount: updated.count,
    immediateBatch: batch,
  };
}

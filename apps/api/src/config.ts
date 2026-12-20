import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load apps/api/.env FIRST (process environment wins; never let stale repo-root .env override apps/api/.env)
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env.doku.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const NODE_ENV = process.env.NODE_ENV || 'development';
export const PORT = Number(process.env.API_PORT || process.env.PORT || 4000);
export const DATABASE_URL = process.env.DATABASE_URL || '';
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.resolve(__dirname, '../../../storage');
export const AI_WORKER_URL = process.env.AI_WORKER_URL || 'http://127.0.0.1:8000';
export const JWT_SECRET = process.env.JWT_SECRET || '';
export const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();

// Security & Production Policies
export const ALLOW_DEMO_AUTH = process.env.ALLOW_DEMO_AUTH === 'true';
export const WEB_ORIGIN = (process.env.WEB_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
export const CLIENT_VAULT_URL = (
  process.env.CLIENT_VAULT_URL ||
  process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '');
export const POWERPLAY_WEB_ORIGIN = (process.env.POWERPLAY_WEB_ORIGIN || '').replace(/\/+$/, '');
export const POWERPLAY_ADMIN_PASSWORD = process.env.POWERPLAY_ADMIN_PASSWORD || '';
export const CORS_ORIGINS = (
  process.env.CORS_ORIGIN ||
  process.env.CORS_ORIGINS ||
  'http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001,http://localhost:3002,http://127.0.0.1:3002'
)
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);
export const RESET_TOKEN_EXPIRY_MINUTES = Number(process.env.RESET_TOKEN_EXPIRY_MINUTES || 60);

// Payment Gateway Hybrid Default ("doku" | "midtrans")
export const PAYMENT_GATEWAY = (process.env.PAYMENT_GATEWAY === 'doku' ? 'doku' : 'midtrans') as 'doku' | 'midtrans';

// Midtrans Payment Gateway
export const MIDTRANS_IS_PRODUCTION = process.env.MIDTRANS_IS_PRODUCTION === 'true';
export const MIDTRANS_FLOW = (process.env.MIDTRANS_FLOW === 'snap' ? 'snap' : 'qris') as 'snap' | 'qris';
export const MIDTRANS_QRIS_ACQUIRER = process.env.MIDTRANS_QRIS_ACQUIRER as 'gopay' | 'airpay shopee' | undefined;
export const MIDTRANS_SANDBOX_SERVER_KEY = process.env.MIDTRANS_SANDBOX_SERVER_KEY || '';
export const MIDTRANS_SANDBOX_CLIENT_KEY = process.env.MIDTRANS_SANDBOX_CLIENT_KEY || '';
export const MIDTRANS_PROD_SERVER_KEY = process.env.MIDTRANS_PROD_SERVER_KEY || '';
export const MIDTRANS_PROD_CLIENT_KEY = process.env.MIDTRANS_PROD_CLIENT_KEY || '';
export const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
export const MIDTRANS_CLIENT_KEY = process.env.MIDTRANS_CLIENT_KEY || '';

// DOKU Payment Gateway
export const DOKU_MODE = process.env.DOKU_MODE || 'disabled'; // 'sandbox' | 'production' | 'disabled'
export const DOKU_SANDBOX_CLIENT_ID = process.env.DOKU_SANDBOX_CLIENT_ID || '';
export const DOKU_SANDBOX_SECRET_KEY = process.env.DOKU_SANDBOX_SECRET_KEY || '';
export const DOKU_SANDBOX_MERCHANT_ID = process.env.DOKU_SANDBOX_MERCHANT_ID || '';
export const DOKU_SANDBOX_TERMINAL_ID = process.env.DOKU_SANDBOX_TERMINAL_ID || '';
export const DOKU_SANDBOX_POSTAL_CODE = process.env.DOKU_SANDBOX_POSTAL_CODE || '';
export const DOKU_SANDBOX_PRIVATE_KEY_PATH = process.env.DOKU_SANDBOX_PRIVATE_KEY_PATH
  ? path.resolve(process.env.DOKU_SANDBOX_PRIVATE_KEY_PATH)
  : path.resolve(__dirname, '../../../private-key/private.key');
export const DOKU_SANDBOX_PUBLIC_KEY_PATH = process.env.DOKU_SANDBOX_PUBLIC_KEY_PATH
  ? path.resolve(process.env.DOKU_SANDBOX_PUBLIC_KEY_PATH)
  : path.resolve(__dirname, '../../../private-key/doku-sandbox-public.pem');

export const DOKU_PROD_CLIENT_ID = process.env.DOKU_PROD_CLIENT_ID || '';
export const DOKU_PROD_SECRET_KEY = process.env.DOKU_PROD_SECRET_KEY || '';
export const DOKU_PROD_MERCHANT_ID = process.env.DOKU_PROD_MERCHANT_ID || '';
export const DOKU_PROD_TERMINAL_ID = process.env.DOKU_PROD_TERMINAL_ID || '';
export const DOKU_PROD_POSTAL_CODE = process.env.DOKU_PROD_POSTAL_CODE || '';
export const DOKU_PROD_PRIVATE_KEY_PATH = process.env.DOKU_PROD_PRIVATE_KEY_PATH ? path.resolve(path.resolve(__dirname, '../../..'), process.env.DOKU_PROD_PRIVATE_KEY_PATH) : '';
export const DOKU_PROD_PUBLIC_KEY_PATH = process.env.DOKU_PROD_PUBLIC_KEY_PATH ? path.resolve(path.resolve(__dirname, '../../..'), process.env.DOKU_PROD_PUBLIC_KEY_PATH) : '';

// Email Services (SMTP)
export const MAIL_MODE = process.env.MAIL_MODE || 'smtp'; // 'smtp' | 'log' | 'disabled'
export const SMTP_HOST = process.env.SMTP_HOST || 'mx3.mailspace.id';
export const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
export const SMTP_USER = process.env.SMTP_USER || 'noreply@tierkun.com';
export const SMTP_PASSWORD = process.env.SMTP_PASSWORD || '';
export const MAIL_FROM = process.env.MAIL_FROM || 'PowerPlay 3.0 <noreply@tierkun.com>';

export const ORIGINALS_DIR = path.join(STORAGE_DIR, 'originals');
export const PREVIEWS_DIR = path.join(STORAGE_DIR, 'previews');
export const THUMBNAILS_DIR = path.join(STORAGE_DIR, 'thumbnails');
export const FACE_CROPS_DIR = path.join(STORAGE_DIR, 'face_crops');
export const CHUNKS_DIR = path.join(STORAGE_DIR, 'chunks');
export const EXPORTS_DIR = path.join(STORAGE_DIR, 'exports');
export const BACKUPS_DIR = path.join(STORAGE_DIR, 'backups');
export const EVENTS_STORAGE_DIR = path.join(STORAGE_DIR, 'events');
export const MUSIC_CACHE_DIR = path.join(STORAGE_DIR, 'music-cache');

// Google Drive Full-Res Offload & Folder Scanner
export const GDRIVE_ENABLED = process.env.GDRIVE_ENABLED !== 'false';
export const GDRIVE_API_KEY = (process.env.GDRIVE_API_KEY || '').trim();
export const GDRIVE_CLIENT_ID = process.env.GDRIVE_CLIENT_ID || '';
export const GDRIVE_CLIENT_SECRET = process.env.GDRIVE_CLIENT_SECRET || '';
export const GDRIVE_REFRESH_TOKEN = process.env.GDRIVE_REFRESH_TOKEN || '';
export const GDRIVE_SERVICE_ACCOUNT_JSON = process.env.GDRIVE_SERVICE_ACCOUNT_JSON || '';
export const GDRIVE_SERVICE_ACCOUNT_PATH = process.env.GDRIVE_SERVICE_ACCOUNT_PATH
  ? path.resolve(process.env.GDRIVE_SERVICE_ACCOUNT_PATH)
  : '';
export const GDRIVE_ROOT_FOLDER_ID = (process.env.GDRIVE_ROOT_FOLDER_ID || '').trim();
export const GDRIVE_PUBLIC_LINK = process.env.GDRIVE_PUBLIC_LINK !== 'false';
export const GDRIVE_PRUNE_ORIGINAL = process.env.GDRIVE_PRUNE_ORIGINAL !== 'false';
export const GDRIVE_PRUNE_VIDEOS = process.env.GDRIVE_PRUNE_VIDEOS === 'true';
export const GDRIVE_API_BASE = (process.env.GDRIVE_API_BASE || 'https://www.googleapis.com').replace(/\/+$/, '');
export const GDRIVE_TOKEN_URL = (process.env.GDRIVE_TOKEN_URL || 'https://oauth2.googleapis.com/token').replace(/\/+$/, '');
export const INTERNAL_API_SECRET = process.env.INTERNAL_API_SECRET || '';

// Video AI Scanning Security & Resource Guard Thresholds
export const VIDEO_AI_MIN_DISK_FREE_GB = Math.max(2, Number(process.env.VIDEO_AI_MIN_DISK_FREE_GB || 6));
export const VIDEO_AI_MAX_CPU_PERCENT = Math.min(95, Math.max(30, Number(process.env.VIDEO_AI_MAX_CPU_PERCENT || 80)));
export const VIDEO_AI_MAX_RAM_PERCENT = Math.min(95, Math.max(40, Number(process.env.VIDEO_AI_MAX_RAM_PERCENT || 82)));
export const VIDEO_AI_MIN_RAM_FREE_MB = Math.max(512, Number(process.env.VIDEO_AI_MIN_RAM_FREE_MB || 1200));
export const VIDEO_AI_MAX_FILE_MB = Math.min(2048, Math.max(25, Number(process.env.VIDEO_AI_MAX_FILE_MB || 350)));

if (NODE_ENV === 'production' && (!DATABASE_URL || JWT_SECRET.length < 32)) {
  throw new Error('Production requires DATABASE_URL and a JWT_SECRET with at least 32 characters.');
}

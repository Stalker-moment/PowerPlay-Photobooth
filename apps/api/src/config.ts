import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const NODE_ENV = process.env.NODE_ENV || 'development';
export const PORT = Number(process.env.API_PORT || process.env.PORT || 4000);
export const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:TierKun123@localhost:5432/event_gallery?schema=public';
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.resolve(__dirname, '../../../storage');
export const AI_WORKER_URL = process.env.AI_WORKER_URL || 'http://127.0.0.1:8000';
export const JWT_SECRET = process.env.JWT_SECRET || 'event-ai-gallery-super-secret-jwt-key-2026';
export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '922993970082-r10o6drjjklpv81rmn85nueioaresa0r.apps.googleusercontent.com';

// Security & Production Policies
export const ALLOW_DEMO_AUTH = process.env.ALLOW_DEMO_AUTH === 'true';
export const CLIENT_VAULT_URL = (process.env.CLIENT_VAULT_URL || process.env.NEXT_PUBLIC_CLIENT_VAULT_URL || '').replace(/\/+$/, '');
export const CORS_ORIGINS = (process.env.CORS_ORIGIN || process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
export const RESET_TOKEN_EXPIRY_MINUTES = Number(process.env.RESET_TOKEN_EXPIRY_MINUTES || 60);

export const ORIGINALS_DIR = path.join(STORAGE_DIR, 'originals');
export const PREVIEWS_DIR = path.join(STORAGE_DIR, 'previews');
export const THUMBNAILS_DIR = path.join(STORAGE_DIR, 'thumbnails');
export const CHUNKS_DIR = path.join(STORAGE_DIR, 'chunks');
export const EXPORTS_DIR = path.join(STORAGE_DIR, 'exports');
export const BACKUPS_DIR = path.join(STORAGE_DIR, 'backups');
export const EVENTS_STORAGE_DIR = path.join(STORAGE_DIR, 'events');

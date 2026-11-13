import express from 'express';
import cors from 'cors';
import { PORT, CORS_ORIGINS, CLIENT_VAULT_URL } from './config.js';
import { ensureStorageDirs } from './services/storage.js';
import authRouter from './routes/auth.js';
import userRouter from './routes/user.js';
import mediaRouter from './routes/media.js';
import eventsRouter from './routes/events.js';
import collectionsRouter from './routes/collections.js';
import kiosksRouter from './routes/kiosks.js';
import privacyRouter from './routes/privacy.js';
import uploadsRouter from './routes/uploads.js';
import exportsRouter from './routes/exports.js';
import claimsRouter from './routes/claims.js';
import systemRouter from './routes/system.js';
import notificationsRouter from './routes/notifications.js';
import albumsRouter from './routes/albums.js';
import boothRouter from './routes/booth.js';
import { getSystemReadiness } from './services/systemService.js';
import { cleanupExpiredMedia } from './services/retention.js';

const app = express();

// Ensure local disk storage exists
ensureStorageDirs();

// Standing periodic retention sweep (every 6 hours)
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000;
setInterval(async () => {
  try {
    const res = await cleanupExpiredMedia({ executedBy: 'SYSTEM_PERIODIC' });
    if (res.deletedMediaCount > 0 || res.deletedFilesCount > 0) {
      console.log(`[Retention Job] Cleaned up ${res.deletedMediaCount} expired records, ${res.deletedFilesCount} files.`);
    }
  } catch (err: any) {
    console.error('[Retention Job] Error running periodic cleanup:', err.message);
  }
}, RETENTION_INTERVAL_MS);

// Explicit CORS Origins
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. server-to-server, curl, local scripts, hardware bridge)
      if (!origin) return callback(null, true);

      let clientVaultOrigin: string | null = null;
      try {
        if (CLIENT_VAULT_URL) clientVaultOrigin = new URL(CLIENT_VAULT_URL).origin;
      } catch {}

      const isAllowed =
        CORS_ORIGINS.includes('*') ||
        CORS_ORIGINS.includes(origin) ||
        (clientVaultOrigin !== null && origin === clientVaultOrigin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        origin.endsWith('.vercel.app') ||
        CORS_ORIGINS.some((allowed) => {
          if (allowed.startsWith('*.')) {
            return origin.endsWith(allowed.slice(2));
          }
          if (allowed.includes('://*.')) {
            return origin.endsWith(allowed.split('://*.')[1]);
          }
          return false;
        });

      if (isAllowed) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '200mb' })); // High-resolution dual-asset booth payload (min limit: '50mb')
app.use(express.urlencoded({ limit: '200mb', extended: true }));

// Routes
app.use('/api/auth', authRouter);
app.use('/api/user', userRouter);
app.use('/api/media', mediaRouter);
// Also support direct /api/gallery endpoint
app.use('/api/gallery', mediaRouter);

// Events, Collections, and Offline Kiosks routes
app.use('/api/events', eventsRouter);
app.use('/api/collections', collectionsRouter);
app.use('/api/kiosks', kiosksRouter);
app.use('/api/privacy', privacyRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/exports', exportsRouter);
app.use('/api/claims', claimsRouter);
app.use('/api/booth', boothRouter);
app.use('/api/system', systemRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/albums', albumsRouter);

// Public Liveness & Readiness Probes
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'UP',
    service: 'CAM. API',
    version: '2.4.0',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/ready', async (_req, res) => {
  try {
    const readiness = await getSystemReadiness();
    const statusCode = readiness.status === 'NOT_READY' ? 503 : 200;
    res.status(statusCode).json(readiness);
  } catch (err: any) {
    res.status(503).json({
      status: 'NOT_READY',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[API Server] Running on http://localhost:${PORT}`);
});

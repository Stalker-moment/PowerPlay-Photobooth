import express from 'express';
import cors from 'cors';
import { PORT, CORS_ORIGINS, CLIENT_VAULT_URL, WEB_ORIGIN, POWERPLAY_WEB_ORIGIN, NODE_ENV } from './config.js';
import { prisma } from './prisma.js';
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
import paymentRouter from './routes/payment.js';
import powerplayRouter from './routes/powerplay.js';
import galleryAnalyticsRouter from './routes/galleryAnalytics.js';
import { getSystemReadiness } from './services/systemService.js';
import { cleanupExpiredMedia } from './services/retention.js';
import { startDriveSyncWorker, stopDriveSyncWorker } from './services/gdriveService.js';

const app = express();

// Trust first reverse proxy (Cloudflare Tunnel, Nginx, Railway, Render) so req.ip and rate limiting stay accurate
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Production security response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

// Ensure local disk storage exists
ensureStorageDirs();

// Start post-face-detection Google Drive auto-offload sweeper
startDriveSyncWorker();

// Standing periodic retention sweep (every 6 hours)
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000;
const retentionTimer = setInterval(async () => {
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

      let webOrigin: string | null = null;
      try {
        if (WEB_ORIGIN) webOrigin = new URL(WEB_ORIGIN).origin;
      } catch {}

      let clientVaultOrigin: string | null = null;
      try {
        if (CLIENT_VAULT_URL) clientVaultOrigin = new URL(CLIENT_VAULT_URL).origin;
      } catch {}

      let powerplayWebOrigin: string | null = null;
      try {
        if (POWERPLAY_WEB_ORIGIN) powerplayWebOrigin = new URL(POWERPLAY_WEB_ORIGIN).origin;
      } catch {}

      const isAllowed =
        (process.env.NODE_ENV !== 'production' && CORS_ORIGINS.includes('*')) ||
        CORS_ORIGINS.includes(origin) ||
        (webOrigin !== null && origin === webOrigin) ||
        (clientVaultOrigin !== null && origin === clientVaultOrigin) ||
        (powerplayWebOrigin !== null && origin === powerplayWebOrigin) ||
        (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
        (process.env.NODE_ENV !== 'production' && origin.endsWith('.vercel.app')) ||
        CORS_ORIGINS.some((allowed) => {
          if (process.env.NODE_ENV !== 'production' && allowed.startsWith('*.')) {
            return origin.endsWith(allowed.slice(2));
          }
          if (process.env.NODE_ENV !== 'production' && allowed.includes('://*.')) {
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
app.use('/api/gallery-analytics', galleryAnalyticsRouter);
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
app.use('/api/payment', paymentRouter);
app.use('/api/powerplay', powerplayRouter);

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

// Centralized error handler (prevents raw HTML/stack trace leaks in production)
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.message?.startsWith('CORS blocked')) {
    return res.status(403).json({ error: err.message });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload too large. Reduce file size or use chunked upload.' });
  }
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error('[API Error]', err);
  return res.status(err?.status || 500).json({
    error: NODE_ENV === 'production' ? 'Internal server error.' : err?.message || 'Internal server error.',
  });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[API Server] Running in ${NODE_ENV} mode on http://localhost:${PORT}`);
});

let shuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[API Server] Received ${signal}. Closing connections gracefully...`);
  clearInterval(retentionTimer);
  stopDriveSyncWorker();

  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch {}
    process.exit(0);
  });

  // Force exit safeguard if keep-alive sockets linger beyond 10s
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));

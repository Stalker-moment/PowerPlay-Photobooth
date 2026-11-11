import express from 'express';
import cors from 'cors';
import { PORT, CORS_ORIGINS } from './config.js';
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

const app = express();

// Ensure local disk storage exists
ensureStorageDirs();

// Explicit CORS Origins
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. server-to-server, curl, local scripts)
      if (!origin) return callback(null, true);
      if (CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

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

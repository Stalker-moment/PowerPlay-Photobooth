import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma.js';
import {
  PORT,
  NODE_ENV,
  DATABASE_URL,
  AI_WORKER_URL,
  STORAGE_DIR,
  ORIGINALS_DIR,
  PREVIEWS_DIR,
  THUMBNAILS_DIR,
  CHUNKS_DIR,
  EXPORTS_DIR,
  BACKUPS_DIR,
  CORS_ORIGINS,
} from '../config.js';
import { getDirectorySize } from './storage.js';

export interface AuditLogOptions {
  userId?: string | null;
  userEmail?: string | null;
  ipAddress?: string | null;
  details?: any;
  status?: 'SUCCESS' | 'FAILURE';
}

/**
 * Record a sensitive security or administrative action to system_audit_logs.
 */
export async function recordAuditLog(action: string, options?: AuditLogOptions) {
  try {
    return await prisma.systemAuditLog.create({
      data: {
        action,
        userId: options?.userId || null,
        userEmail: options?.userEmail || null,
        ipAddress: options?.ipAddress || null,
        details: options?.details ? JSON.parse(JSON.stringify(options.details)) : null,
        status: options?.status || 'SUCCESS',
      },
    });
  } catch (err: any) {
    console.error(`[AuditLog] Failed to record audit log for action ${action}:`, err.message);
    return null;
  }
}

/**
 * Service Readiness Check: Verifies DB, Storage, and AI Worker.
 */
export async function getSystemReadiness(): Promise<{
  status: 'READY' | 'DEGRADED' | 'NOT_READY';
  database: 'UP' | 'DOWN';
  storage: 'UP' | 'DOWN';
  aiWorker: 'UP' | 'DOWN';
  aiWorkerDetails?: any;
  latencyMs: { database: number; aiWorker: number };
  remediation?: string;
  timestamp: string;
}> {
  const timestamp = new Date().toISOString();
  let dbStatus: 'UP' | 'DOWN' = 'DOWN';
  let dbLatency = -1;

  // 1. Check Database
  const dbStart = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = 'UP';
    dbLatency = Date.now() - dbStart;
  } catch {
    dbStatus = 'DOWN';
  }

  // 2. Check Storage accessibility & writability
  let storageStatus: 'UP' | 'DOWN' = 'DOWN';
  try {
    if (fs.existsSync(STORAGE_DIR)) {
      const probeFile = path.join(STORAGE_DIR, `.probe_${Date.now()}`);
      fs.writeFileSync(probeFile, 'ok');
      fs.unlinkSync(probeFile);
      storageStatus = 'UP';
    }
  } catch {
    storageStatus = 'DOWN';
  }

  // 3. Check AI Worker Heartbeat
  let workerStatus: 'UP' | 'DOWN' = 'DOWN';
  let workerLatency = -1;
  let workerDetails: any = null;
  const workerStart = Date.now();
  try {
    const res = await fetch(`${AI_WORKER_URL}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      workerDetails = await res.json();
      workerStatus = workerDetails?.status === 'ok' ? 'UP' : 'DOWN';
      workerLatency = Date.now() - workerStart;
    }
  } catch {
    workerStatus = 'DOWN';
  }

  let status: 'READY' | 'DEGRADED' | 'NOT_READY' = 'READY';
  let remediation: string | undefined = undefined;

  if (dbStatus === 'DOWN' || storageStatus === 'DOWN') {
    status = 'NOT_READY';
    remediation = dbStatus === 'DOWN'
      ? 'Database connectivity failure: Verify PostgreSQL server on port 5432.'
      : 'Storage volume inaccessible or read-only: Verify disk permissions for storage directory.';
  } else if (workerStatus === 'DOWN') {
    status = 'DEGRADED';
    remediation = 'AI Face indexing worker is unresponsive: Start or restart worker process on port 8000.';
  }

  return {
    status,
    database: dbStatus,
    storage: storageStatus,
    aiWorker: workerStatus,
    aiWorkerDetails: workerDetails,
    latencyMs: { database: dbLatency, aiWorker: workerLatency },
    remediation,
    timestamp,
  };
}

/**
 * Redacts secrets from database connection strings.
 */
export function redactDatabaseUrl(rawUrl: string): string {
  try {
    return rawUrl.replace(/(postgresql:\/\/[^:]+:)([^@]+)(@.+)/, '$1[REDACTED]$3');
  } catch {
    return 'postgresql://[REDACTED]@localhost:5432/event_gallery';
  }
}

/**
 * System Diagnostics for Administrators.
 */
export async function getSystemDiagnostics(reqUser?: { userId: string; email?: string } | null, ipAddress?: string) {
  const readiness = await getSystemReadiness();

  // 1. Filesystem & Disk Metrics via native statfs
  let diskMetrics = {
    totalGB: '0',
    freeGB: '0',
    usedGB: '0',
    percentUsed: 0,
    state: 'HEALTHY' as 'HEALTHY' | 'WARNING' | 'CRITICAL',
    warningMessage: null as string | null,
  };

  try {
    const stats = fs.statfsSync(STORAGE_DIR);
    const totalBytes = Number(stats.bsize) * Number(stats.blocks);
    const freeBytes = Number(stats.bsize) * Number(stats.bavail);
    const usedBytes = totalBytes - freeBytes;
    const percentUsed = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
    const freeGB = freeBytes / 1024 ** 3;

    let state: 'HEALTHY' | 'WARNING' | 'CRITICAL' = 'HEALTHY';
    let warningMessage: string | null = null;

    // Target 8 GB capacity constraints
    if (freeGB < 1.0 || percentUsed >= 90) {
      state = 'CRITICAL';
      warningMessage = `Critically low disk capacity: only ${freeGB.toFixed(2)} GB free (${percentUsed}% used). Immediate retention cleanup required.`;
    } else if (freeGB < 2.0 || percentUsed >= 80) {
      state = 'WARNING';
      warningMessage = `Low disk capacity warning: ${freeGB.toFixed(2)} GB free (${percentUsed}% used). Consider purging expired chunks and export archives.`;
    }

    diskMetrics = {
      totalGB: (totalBytes / 1024 ** 3).toFixed(2),
      freeGB: freeGB.toFixed(2),
      usedGB: (usedBytes / 1024 ** 3).toFixed(2),
      percentUsed,
      state,
      warningMessage,
    };
  } catch (err: any) {
    console.warn('[Diagnostics] Failed to read statfs:', err.message);
  }

  // 2. Storage Subdirectory Usage
  const storageBreakdown = {
    originalsBytes: getDirectorySize(ORIGINALS_DIR),
    previewsBytes: getDirectorySize(PREVIEWS_DIR),
    thumbnailsBytes: getDirectorySize(THUMBNAILS_DIR),
    chunksBytes: getDirectorySize(CHUNKS_DIR),
    exportsBytes: getDirectorySize(EXPORTS_DIR),
    backupsBytes: getDirectorySize(BACKUPS_DIR),
  };

  // 3. Queue & Worker Health Metrics
  const [totalPending, totalProcessing, totalDone, totalFailed] = await Promise.all([
    prisma.media.count({ where: { aiStatus: 'PENDING' } }),
    prisma.media.count({ where: { aiStatus: 'PROCESSING' } }),
    prisma.media.count({ where: { aiStatus: 'DONE' } }),
    prisma.media.count({ where: { aiStatus: 'FAILED' } }),
  ]);

  const oldestPending = await prisma.media.findFirst({
    where: { aiStatus: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  });
  const oldestPendingAgeSeconds = oldestPending
    ? Math.max(0, Math.floor((Date.now() - oldestPending.createdAt.getTime()) / 1000))
    : 0;

  // Stale processing jobs (lease expired or pending > 15 min without completion)
  const staleProcessingCount = await prisma.media.count({
    where: {
      aiStatus: 'PROCESSING',
      OR: [
        { leaseExpiresAt: { lt: new Date() } },
        { createdAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } },
      ],
    },
  });

  // Recent upload failures in the last 24 hours
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const uploadFailuresLast24h = await prisma.media.count({
    where: {
      aiStatus: 'FAILED',
      createdAt: { gte: oneDayAgo },
    },
  });

  // Processing Latency (average elapsed time from creation to completion for recent items)
  const recentCompleted = await prisma.media.findMany({
    where: { aiStatus: 'DONE', processedAt: { not: null } },
    orderBy: { processedAt: 'desc' },
    take: 20,
    select: { createdAt: true, processedAt: true },
  });

  let averageLatencyMs = 0;
  if (recentCompleted.length > 0) {
    const totalMs = recentCompleted.reduce((acc, m) => {
      const duration = m.processedAt ? m.processedAt.getTime() - m.createdAt.getTime() : 0;
      return acc + Math.max(0, duration);
    }, 0);
    averageLatencyMs = Math.round(totalMs / recentCompleted.length);
  }

  // 4. Overall Health State & Actionable Remediations
  const remediations: string[] = [];
  let overallStatus: 'HEALTHY' | 'DEGRADED' | 'CRITICAL' = 'HEALTHY';

  if (readiness.database === 'DOWN' || readiness.storage === 'DOWN' || diskMetrics.state === 'CRITICAL') {
    overallStatus = 'CRITICAL';
  } else if (readiness.aiWorker === 'DOWN' || diskMetrics.state === 'WARNING' || staleProcessingCount > 0 || oldestPendingAgeSeconds > 900) {
    overallStatus = 'DEGRADED';
  }

  if (readiness.database === 'DOWN') {
    remediations.push('Restore PostgreSQL database connection on port 5432.');
  }
  if (readiness.storage === 'DOWN') {
    remediations.push('Verify storage directory write permissions and filesystem mount.');
  }
  if (readiness.aiWorker === 'DOWN') {
    remediations.push('AI Worker daemon is unreachable: Restart Python worker (python apps/ai-worker/main.py).');
  }
  if (diskMetrics.state === 'CRITICAL') {
    remediations.push('Disk space critically depleted (< 1 GB): Execute retention cleanup or expand storage volume.');
  } else if (diskMetrics.state === 'WARNING') {
    remediations.push('Disk space warning (< 2 GB): Prune temporary upload chunks and expired export ZIP archives.');
  }
  if (staleProcessingCount > 0) {
    remediations.push(`Detected ${staleProcessingCount} stale processing job(s): Stale leases will be auto-recovered to PENDING, or use /retry-failed.`);
  }
  if (oldestPendingAgeSeconds > 900) {
    remediations.push(`Queue backlog accumulated: Oldest pending job is ${Math.round(oldestPendingAgeSeconds / 60)} minutes old.`);
  }

  // 5. Redacted Security Configuration
  const sanitizedConfig = {
    nodeEnv: NODE_ENV,
    apiPort: PORT,
    databaseUrl: redactDatabaseUrl(DATABASE_URL),
    aiWorkerUrl: AI_WORKER_URL,
    storageDirectory: STORAGE_DIR,
    corsAllowedOrigins: CORS_ORIGINS,
    hardwareProfile: {
      targetCapacity: 'i5 Gen 7, 8GB RAM (CPU/iGPU only)',
      aiConcurrencyLimit: 1,
      videoTranscoding: 'DISABLED (HTTP 206 Range Streaming)',
      faceModel: 'InsightFace Buffalo_S (512-d ArcFace ONNX)',
    },
    secretsRedacted: true,
    biometricsExposed: false,
  };

  // Record audit log
  await recordAuditLog('VIEW_DIAGNOSTICS', {
    userId: reqUser?.userId,
    userEmail: reqUser?.email,
    ipAddress,
    details: { overallStatus, remediationsCount: remediations.length },
    status: 'SUCCESS',
  });

  return {
    overallStatus,
    readiness,
    disk: diskMetrics,
    storageBreakdown,
    queue: {
      pending: totalPending,
      processing: totalProcessing,
      done: totalDone,
      failed: totalFailed,
      staleProcessingJobs: staleProcessingCount,
      oldestPendingJobAgeSeconds: oldestPendingAgeSeconds,
      recentUploadFailuresLast24h: uploadFailuresLast24h,
      averageProcessingLatencyMs: averageLatencyMs,
      concurrency: 1,
    },
    remediations,
    configuration: sanitizedConfig,
    timestamp: new Date().toISOString(),
  };
}

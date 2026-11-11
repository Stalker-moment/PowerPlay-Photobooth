import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { authMiddleware, requireRole, AuthRequest } from '../middleware/auth.js';
import { prisma } from '../prisma.js';
import { BACKUPS_DIR } from '../config.js';
import { getSystemReadiness, getSystemDiagnostics, recordAuditLog } from '../services/systemService.js';
import { createSystemBackup, restoreSystemBackup } from '../services/backupRestore.js';

const router = Router();

// 1. PUBLIC LIVENESS PROBE (GET /api/system/health or /api/health)
router.get('/health', (_req, res) => {
  res.json({
    status: 'UP',
    service: 'CAM. API',
    version: '2.4.0',
    timestamp: new Date().toISOString(),
  });
});

// 2. SERVICE READINESS PROBE (GET /api/system/ready or /api/health/ready)
router.get('/ready', async (_req, res) => {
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

// 3. SYSTEM DIAGNOSTICS (Admin Only)
// Redacts all secrets and biometrics; provides disk capacity, queue lag, latency, and actionable remediations.
router.get('/diagnostics', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const diagnostics = await getSystemDiagnostics(
      req.user ? { userId: req.user.userId, email: req.user.email } : null,
      req.ip
    );
    res.json({
      success: true,
      diagnostics,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. SYSTEM AUDIT LOGS (Admin Only)
// Lists sensitive security and administrative actions with bounded log retention.
router.get('/audit-logs', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const action = req.query.action as string | undefined;

    const where: any = {};
    if (action) {
      where.action = action;
    }

    const [total, logs] = await Promise.all([
      prisma.systemAuditLog.count({ where }),
      prisma.systemAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      success: true,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      logs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. TRIGGER BACKUP (Admin Only)
router.post('/backup', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const result = await createSystemBackup({
      executedBy: {
        userId: req.user?.userId,
        email: req.user?.email,
        ipAddress: req.ip,
      },
    });

    res.status(201).json({
      success: true,
      message: 'System backup created successfully.',
      backup: result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. TRIGGER RESTORE (Admin Only)
router.post('/restore', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  const { backupFilename, backupFilePath } = req.body;
  const targetPath = backupFilePath || (backupFilename ? path.join(BACKUPS_DIR, path.basename(backupFilename)) : null);

  if (!targetPath) {
    return res.status(400).json({ error: 'Valid backupFilename or backupFilePath required.' });
  }

  try {
    const result = await restoreSystemBackup(targetPath, {
      executedBy: {
        userId: req.user?.userId,
        email: req.user?.email,
        ipAddress: req.ip,
      },
    });

    res.json({
      success: true,
      message: 'System backup restored successfully and verified for retention compliance.',
      restore: result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;


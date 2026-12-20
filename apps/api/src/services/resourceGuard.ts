import fs from 'fs';
import os from 'os';
import {
  STORAGE_DIR,
  VIDEO_AI_MAX_CPU_PERCENT,
  VIDEO_AI_MAX_FILE_MB,
  VIDEO_AI_MAX_RAM_PERCENT,
  VIDEO_AI_MIN_DISK_FREE_GB,
  VIDEO_AI_MIN_RAM_FREE_MB,
} from '../config.js';

export interface ResourceGuardThresholds {
  minDiskFreeGb: number;
  maxCpuPercent: number;
  maxRamPercent: number;
  minRamFreeMb: number;
  maxVideoFileMb: number;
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
  thresholds: ResourceGuardThresholds;
  guard: {
    safeForPhotoImport: boolean;
    safeForVideoAi: boolean;
    severity: 'HEALTHY' | 'CAUTION' | 'BLOCKED';
    reasons: string[];
    retryable: boolean;
  };
}

export const DEFAULT_RESOURCE_GUARD_THRESHOLDS: ResourceGuardThresholds = {
  minDiskFreeGb: VIDEO_AI_MIN_DISK_FREE_GB,
  maxCpuPercent: VIDEO_AI_MAX_CPU_PERCENT,
  maxRamPercent: VIDEO_AI_MAX_RAM_PERCENT,
  minRamFreeMb: VIDEO_AI_MIN_RAM_FREE_MB,
  maxVideoFileMb: VIDEO_AI_MAX_FILE_MB,
};

// Lightweight non-blocking CPU delta sampler (updates every 3 seconds)
type CpuTotals = { idle: number; total: number };
let prevCpuSample: CpuTotals | null = null;
let lastMeasuredCpuPercent = 0;

function readCpuTotals(): CpuTotals {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

function sampleCpuPercent(): number {
  const now = readCpuTotals();
  if (!prevCpuSample) {
    prevCpuSample = now;
    const cores = Math.max(1, os.cpus().length);
    const load1m = os.loadavg()[0] || 0;
    lastMeasuredCpuPercent = Math.min(100, Math.max(0, Math.round((load1m / cores) * 100)));
    return lastMeasuredCpuPercent;
  }
  const idleDelta = now.idle - prevCpuSample.idle;
  const totalDelta = now.total - prevCpuSample.total;
  prevCpuSample = now;
  if (totalDelta > 0) {
    const busy = 1 - idleDelta / totalDelta;
    lastMeasuredCpuPercent = Math.min(100, Math.max(0, Math.round(busy * 100)));
  }
  return lastMeasuredCpuPercent;
}

// Prime sampler & refresh every 3s without keeping process alive on shutdown
sampleCpuPercent();
const cpuTimer = setInterval(() => {
  try {
    sampleCpuPercent();
  } catch {
    // ignore
  }
}, 3000);
if (typeof cpuTimer.unref === 'function') {
  cpuTimer.unref();
}

function readRamMetrics(): { totalMb: number; availableMb: number; usedMb: number; usedPercent: number } {
  const totalBytesFallback = os.totalmem();
  const freeBytesFallback = os.freemem();

  // On Linux, /proc/meminfo MemAvailable reflects true reclaimable memory (excluding disk cache)
  if (process.platform === 'linux') {
    try {
      const content = fs.readFileSync('/proc/meminfo', 'utf8');
      const totalMatch = content.match(/^MemTotal:\s+(\d+)\s+kB/m);
      const availMatch = content.match(/^MemAvailable:\s+(\d+)\s+kB/m);
      if (totalMatch && availMatch) {
        const totalMb = Math.round(Number(totalMatch[1]) / 1024);
        const availableMb = Math.round(Number(availMatch[1]) / 1024);
        const usedMb = Math.max(0, totalMb - availableMb);
        const usedPercent = totalMb > 0 ? Math.round((usedMb / totalMb) * 100) : 0;
        return { totalMb, availableMb, usedMb, usedPercent };
      }
    } catch {
      // fall through to os.* fallback
    }
  }

  const totalMb = Math.round(totalBytesFallback / (1024 * 1024));
  const availableMb = Math.round(freeBytesFallback / (1024 * 1024));
  const usedMb = Math.max(0, totalMb - availableMb);
  const usedPercent = totalMb > 0 ? Math.round((usedMb / totalMb) * 100) : 0;
  return { totalMb, availableMb, usedMb, usedPercent };
}

function readDiskMetrics(): {
  totalGb: number;
  freeGb: number;
  usedGb: number;
  usedPercent: number;
  freeBytes: number;
} {
  try {
    const target = fs.existsSync(STORAGE_DIR) ? STORAGE_DIR : process.cwd();
    const stats = fs.statfsSync(target);
    const totalBytes = Number(stats.blocks) * Number(stats.bsize);
    const freeBytes = Number(stats.bavail) * Number(stats.bsize);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const totalGb = Number((totalBytes / 1024 ** 3).toFixed(2));
    const freeGb = Number((freeBytes / 1024 ** 3).toFixed(2));
    const usedGb = Number((usedBytes / 1024 ** 3).toFixed(2));
    const usedPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
    return { totalGb, freeGb, usedGb, usedPercent, freeBytes };
  } catch {
    return { totalGb: 0, freeGb: 0, usedGb: 0, usedPercent: 0, freeBytes: 0 };
  }
}

export function normalizeGuardThresholds(
  overrides?: Partial<ResourceGuardThresholds> | null
): ResourceGuardThresholds {
  const base = DEFAULT_RESOURCE_GUARD_THRESHOLDS;
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    minDiskFreeGb: clamp(overrides?.minDiskFreeGb, base.minDiskFreeGb, 2, 100),
    maxCpuPercent: clamp(overrides?.maxCpuPercent, base.maxCpuPercent, 35, 95),
    maxRamPercent: clamp(overrides?.maxRamPercent, base.maxRamPercent, 45, 95),
    minRamFreeMb: clamp(overrides?.minRamFreeMb, base.minRamFreeMb, 512, 8192),
    maxVideoFileMb: clamp(overrides?.maxVideoFileMb, base.maxVideoFileMb, 25, 2048),
  };
}

/**
 * Evaluates live server Disk, CPU, and RAM health for photo preview import and guarded video AI scanning.
 */
export function getSystemResourceSnapshot(options?: {
  requiredExtraDiskBytes?: number;
  thresholds?: Partial<ResourceGuardThresholds> | null;
}): SystemResourceSnapshot {
  const thresholds = normalizeGuardThresholds(options?.thresholds);
  const requiredExtraDiskBytes = Math.max(0, Number(options?.requiredExtraDiskBytes || 0));

  const cores = Math.max(1, os.cpus().length);
  const loadAvg1m = Number((os.loadavg()[0] || 0).toFixed(2));
  const loadPercent = Math.min(100, Math.round((loadAvg1m / cores) * 100));
  // Combine instantaneous CPU delta & 1m load average (on Windows loadavg is 0, so delta governs)
  const usagePercent = process.platform === 'linux'
    ? Math.max(lastMeasuredCpuPercent, Math.round(loadPercent * 0.85))
    : lastMeasuredCpuPercent;

  const ram = readRamMetrics();
  const disk = readDiskMetrics();

  const reasons: string[] = [];
  let diskBlocked = false;
  let transientBusy = false;

  // 1. Disk safety check
  const minDiskBytes = thresholds.minDiskFreeGb * 1024 ** 3;
  const projectedFreeAfterBytes = disk.freeBytes - requiredExtraDiskBytes;
  if (disk.totalGb > 0) {
    if (disk.freeBytes < minDiskBytes) {
      diskBlocked = true;
      reasons.push(
        `Sisa storage ${disk.freeGb.toFixed(1)} GB di bawah batas aman ${thresholds.minDiskFreeGb} GB`
      );
    } else if (requiredExtraDiskBytes > 0 && projectedFreeAfterBytes < minDiskBytes * 0.85) {
      diskBlocked = true;
      reasons.push(
        `Sisa storage tidak cukup untuk mengunduh sementara video (${(requiredExtraDiskBytes / (1024 * 1024)).toFixed(0)} MB dibutuhkan)`
      );
    }
  }

  // 2. RAM safety check
  if (ram.totalMb > 0) {
    if (ram.usedPercent >= thresholds.maxRamPercent || ram.availableMb < thresholds.minRamFreeMb) {
      transientBusy = true;
      reasons.push(
        `RAM terpakai ${ram.usedPercent}% (tersedia ${ram.availableMb} MB < batas ${thresholds.minRamFreeMb} MB)`
      );
    }
  }

  // 3. CPU safety check
  if (usagePercent >= thresholds.maxCpuPercent) {
    transientBusy = true;
    reasons.push(`Beban CPU tinggi (${usagePercent}% >= batas ${thresholds.maxCpuPercent}%)`);
  }

  // Photos only need ~150 KB previews, so safe as long as disk > 1.5 GB free
  const safeForPhotoImport = disk.totalGb === 0 || disk.freeGb >= 1.5;
  const safeForVideoAi = !diskBlocked && !transientBusy;

  let severity: 'HEALTHY' | 'CAUTION' | 'BLOCKED' = 'HEALTHY';
  if (!safeForVideoAi) {
    severity = diskBlocked ? 'BLOCKED' : 'CAUTION';
  } else if (
    usagePercent >= thresholds.maxCpuPercent - 12 ||
    ram.usedPercent >= thresholds.maxRamPercent - 10 ||
    (disk.totalGb > 0 && disk.freeGb < thresholds.minDiskFreeGb + 3)
  ) {
    severity = 'CAUTION';
  }

  return {
    timestamp: new Date().toISOString(),
    cpu: {
      cores,
      usagePercent,
      loadAvg1m,
      loadPercent,
    },
    ram,
    disk,
    thresholds,
    guard: {
      safeForPhotoImport,
      safeForVideoAi,
      severity,
      reasons,
      retryable: !diskBlocked && transientBusy,
    },
  };
}

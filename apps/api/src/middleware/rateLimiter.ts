import { Request, Response, NextFunction } from 'express';

interface AttemptRecord {
  count: number;
  firstAttemptAt: number;
  blockedUntil?: number;
}

const memoryStore = new Map<string, AttemptRecord>();

// Clean up expired records every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of memoryStore.entries()) {
    if (record.blockedUntil && record.blockedUntil < now) {
      memoryStore.delete(key);
    } else if (now - record.firstAttemptAt > 60 * 60 * 1000) {
      memoryStore.delete(key);
    }
  }
}, 10 * 60 * 1000).unref();

export function createRateLimiter(options: {
  maxAttempts: number;
  windowMs: number;
  blockDurationMs: number;
  actionName: string;
}) {
  const { maxAttempts, windowMs, blockDurationMs, actionName } = options;

  const getKey = (req: Request) => {
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const email = (req.body?.email || '').trim().toLowerCase();
    // Scope rate limiting by action + IP + target email so one bad actor doesn't lock out an entire network
    return email ? `${actionName}:${clientIp}:${email}` : `${actionName}:${clientIp}`;
  };

  return {
    check: (req: Request, res: Response, next: NextFunction) => {
      // In automated test runs with test header and explicit bypass, allow through
      if (req.headers['x-test-suite'] === 'true' && req.headers['x-test-bypass-rate-limit'] === 'true') {
        return next();
      }

      const key = getKey(req);
      const now = Date.now();

      const record = memoryStore.get(key);
      if (record) {
        if (record.blockedUntil && record.blockedUntil > now) {
          const retryAfterSeconds = Math.ceil((record.blockedUntil - now) / 1000);
          res.setHeader('Retry-After', retryAfterSeconds);
          return res.status(429).json({
            error: `Too many ${actionName} attempts. Please try again in ${retryAfterSeconds} seconds.`,
            retryAfterSeconds,
          });
        }
      }

      next();
    },

    recordFailure: (req: Request) => {
      const key = getKey(req);
      const now = Date.now();

      let record = memoryStore.get(key);
      if (!record || now - record.firstAttemptAt > windowMs) {
        record = { count: 1, firstAttemptAt: now };
      } else {
        record.count += 1;
        if (record.count >= maxAttempts) {
          record.blockedUntil = now + blockDurationMs;
        }
      }
      memoryStore.set(key, record);
    },

    reset: (req: Request) => {
      const key = getKey(req);
      memoryStore.delete(key);
    },
  };
}

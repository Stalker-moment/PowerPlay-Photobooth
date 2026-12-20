import express from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../prisma.js';

const router = express.Router();
// IP comes from Express's configured proxy policy, never a caller-supplied body/header.
const attempts = new Map<string, { count: number; until: number }>();
const dummyHash = bcrypt.hashSync('non-account-timing-placeholder', 10);

router.post('/authorize-exit', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const now = Date.now();
  for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
  const key = req.ip || req.socket.remoteAddress || 'local';
  const entry = attempts.get(key) || { count: 0, until: now + 5 * 60_000 };
  if (entry.count >= 5) {
    res.setHeader('Retry-After', Math.ceil((entry.until - now) / 1000));
    return res.status(429).json({ error: 'Terlalu banyak percobaan. Tunggu 5 menit. / Too many attempts. Please wait 5 minutes.' });
  }
  entry.count++; attempts.set(key, entry);
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || !password || password.length > 1024) {
    return res.status(400).json({ error: 'Masukkan email dan kata sandi admin. / Enter admin email and password.' });
  }
  try {
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { role: true, passwordHash: true } });
    const valid = await bcrypt.compare(password, user?.passwordHash || dummyHash);
    if (!valid || user?.role !== 'ADMIN' || !user.passwordHash) {
      return res.status(401).json({ error: 'Akun admin atau kata sandi tidak sesuai. / Invalid admin credentials.' });
    }
    attempts.delete(key);
    // This authorizes terminal exit only; it never grants a login session or resource access.
    return res.json({ authorized: true });
  } catch {
    return res.status(503).json({ error: 'Verifikasi belum tersedia. Tetap di terminal. / Verification unavailable. Stay in terminal.' });
  }
});
export default router;

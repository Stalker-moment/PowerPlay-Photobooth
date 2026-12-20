import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../prisma.js';
import {
  JWT_SECRET,
  GOOGLE_CLIENT_ID,
  ALLOW_DEMO_AUTH,
  RESET_TOKEN_EXPIRY_MINUTES,
  NODE_ENV,
  CORS_ORIGINS,
  WEB_ORIGIN,
  POWERPLAY_WEB_ORIGIN,
} from '../config.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { recordAuditLog } from '../services/systemService.js';
import { sendPasswordResetEmail } from '../services/mailer.js';

const router = Router();

const USER_SELECT_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatarUrl: true,
  hasScannedFace: true,
  isEmailVerified: true,
  phoneNumber: true,
  gender: true,
  dateOfBirth: true,
  bio: true,
  createdAt: true,
};

// Rate Limiters
const loginLimiter = createRateLimiter({
  actionName: 'login',
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes window
  blockDurationMs: 15 * 60 * 1000, // 15 minutes block
});

const forgotPasswordLimiter = createRateLimiter({
  actionName: 'forgot-password',
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
});

const ssoExchangeLimiter = createRateLimiter({
  actionName: 'sso-exchange',
  maxAttempts: 30,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 10 * 60 * 1000,
});

const ALLOW_PUBLIC_REGISTER = process.env.ALLOW_PUBLIC_REGISTER === 'true';
const ALLOW_GOOGLE_REGISTER = process.env.ALLOW_GOOGLE_REGISTER !== 'false';

function generateToken(user: { id: string; email: string; role?: string; tokenVersion?: number }) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role || 'ATTENDEE',
      tokenVersion: user.tokenVersion ?? 1,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// 1. REGISTER with Email + Password (Disabled by default — Login-Only policy; accounts provisioned via Lanyard/Admin)
router.post('/register', async (req: Request, res: Response) => {
  if (!ALLOW_PUBLIC_REGISTER) {
    return res.status(403).json({
      error:
        'Pendaftaran akun publik ditutup. Akun peserta PowerPlay 3.0 dibuat otomatis saat mendaftar Lanyard — silakan langsung masuk menggunakan email & sandi akunmu.',
    });
  }
  try {
    const { name, email, password, phoneNumber, gender, dateOfBirth, bio } = req.body;

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = (name || cleanEmail.split('@')[0]).trim();

    // Check if user already exists
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existing) {
      // Security: never overwrite or adopt an existing account without proof of ownership
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in or reset your password.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Public registration is strictly for guests/attendees; Organizers/Admins are promoted exclusively by an Admin.
    const assignedRole = 'ATTENDEE';

    let parsedDob: Date | null = null;
    if (dateOfBirth) {
      const d = new Date(dateOfBirth);
      if (!isNaN(d.getTime())) parsedDob = d;
    }

    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        passwordHash,
        role: assignedRole,
        phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
        gender: gender ? String(gender).trim() : null,
        dateOfBirth: parsedDob,
        bio: bio ? String(bio).trim() : null,
        hasScannedFace: false,
        isEmailVerified: false,
        tokenVersion: 1,
      },
      select: USER_SELECT_FIELDS,
    });

    await recordAuditLog('AUTH_REGISTER', {
      userId: user.id,
      userEmail: user.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { role: user.role, hasPhone: !!user.phoneNumber, hasGender: !!user.gender },
    });

    const token = generateToken({ ...user, tokenVersion: 1 });
    res.status(201).json({ user, token });
  } catch (error: any) {
    console.error('Error in /register:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// 2. LOGIN with Email + Password
router.post('/login', loginLimiter.check, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      loginLimiter.recordFailure(req);
      await recordAuditLog('AUTH_LOGIN_FAILED', {
        userEmail: cleanEmail,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
        status: 'FAILURE',
        details: { reason: 'User not found' },
      });
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    if (!user.passwordHash) {
      // User registered with Google or legacy passwordless
      return res.status(400).json({
        error: 'This account was created with Google. Please sign in with Google or use forgot password.',
        canUseGoogle: !!user.googleId,
      });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      loginLimiter.recordFailure(req);
      await recordAuditLog('AUTH_LOGIN_FAILED', {
        userId: user.id,
        userEmail: cleanEmail,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
        status: 'FAILURE',
        details: { reason: 'Password mismatch' },
      });
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    // Success: reset rate limit attempts
    loginLimiter.reset(req);

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
      hasScannedFace: user.hasScannedFace,
      isEmailVerified: user.isEmailVerified,
      phoneNumber: user.phoneNumber,
      gender: user.gender,
      dateOfBirth: user.dateOfBirth,
      bio: user.bio,
      createdAt: user.createdAt,
    };

    await recordAuditLog('AUTH_LOGIN', {
      userId: user.id,
      userEmail: user.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      status: 'SUCCESS',
    });

    const token = generateToken({ ...safeUser, tokenVersion: user.tokenVersion });
    res.json({ user: safeUser, token });
  } catch (error: any) {
    console.error('Error in /login:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// 2b. PUBLIC GOOGLE OAUTH CLIENT ID (runtime source of truth from apps/api/.env)
router.get('/google-config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ clientId: GOOGLE_CLIENT_ID || null });
});

// 3. GOOGLE AUTHENTICATION (Server-side Verified)
router.post('/google', async (req: Request, res: Response) => {
  try {
    const { credential, accessToken, profile } = req.body;

    let googleEmail: string | undefined;
    let googleName: string | undefined;
    let googlePicture: string | undefined;
    let googleSub: string | undefined;

    if (credential) {
      // Production path: Verify Google ID token using Google Tokeninfo endpoint
      try {
        const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
        if (verifyRes.ok) {
          const payload = (await verifyRes.json()) as any;
          // Validate token audience when GOOGLE_CLIENT_ID is configured
          if (GOOGLE_CLIENT_ID && payload.aud && GOOGLE_CLIENT_ID !== 'your-google-oauth-client-id.apps.googleusercontent.com') {
            if (payload.aud !== GOOGLE_CLIENT_ID) {
              console.warn('Google token aud mismatch:', payload.aud, 'expected:', GOOGLE_CLIENT_ID);
              return res.status(400).json({ error: 'Google token audience mismatch.' });
            }
          }
          if (payload.email_verified !== 'true' && payload.email_verified !== true) {
            return res.status(400).json({ error: 'Google email is not verified.' });
          }
          googleEmail = payload.email;
          googleName = payload.name;
          googlePicture = payload.picture;
          googleSub = payload.sub;
        } else {
          console.warn('Google token verification failed with status:', verifyRes.status);
          return res.status(400).json({ error: 'Google token verification failed.' });
        }
      } catch (verifyErr) {
        console.warn('Failed contacting Google tokeninfo:', verifyErr);
        return res.status(502).json({ error: 'Unable to reach Google authentication service.' });
      }
    } else if (accessToken) {
      // Production path 2: Verify Google OAuth2 Access Token via userinfo endpoint
      try {
        const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (userinfoRes.ok) {
          const payload = (await userinfoRes.json()) as any;
          if (payload.email_verified !== true && payload.email_verified !== 'true') {
            return res.status(400).json({ error: 'Google email is not verified.' });
          }
          googleEmail = payload.email;
          googleName = payload.name;
          googlePicture = payload.picture;
          googleSub = payload.sub;
        } else {
          return res.status(400).json({ error: 'Google access token verification failed.' });
        }
      } catch (userinfoErr) {
        return res.status(502).json({ error: 'Unable to reach Google userinfo service.' });
      }
    } else if (profile && ALLOW_DEMO_AUTH) {
      // Local dev/test fallback ONLY when ALLOW_DEMO_AUTH is explicitly enabled
      googleEmail = profile.email;
      googleName = profile.name || profile.displayName;
      googlePicture = profile.picture || profile.avatarUrl;
      googleSub = profile.googleId || profile.sub || `google-mock-${Date.now()}`;
    } else {
      return res.status(400).json({ error: 'Valid Google credential token is required.' });
    }

    if (!googleEmail) {
      return res.status(400).json({ error: 'Invalid Google identity payload.' });
    }

    const cleanEmail = googleEmail.trim().toLowerCase();
    const cleanName = (googleName || cleanEmail.split('@')[0]).trim();

    // Upsert user by verified Google email
    const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });

    let user;
    if (existing) {
      user = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: cleanName || existing.name,
          googleId: googleSub || existing.googleId,
          avatarUrl: googlePicture || existing.avatarUrl,
          isEmailVerified: true,
        },
        select: { ...USER_SELECT_FIELDS, tokenVersion: true },
      });
      console.log(`[AUTH-GOOGLE] Existing user signed in: ${user.email}, picture synced: ${!!googlePicture}`);
    } else {
      if (!ALLOW_GOOGLE_REGISTER) {
        return res.status(403).json({
          error:
            'Pendaftaran akun Google sedang dinonaktifkan sementara oleh administrator.',
        });
      }
      user = await prisma.user.create({
        data: {
          name: cleanName,
          email: cleanEmail,
          googleId: googleSub,
          avatarUrl: googlePicture || null,
          role: 'ATTENDEE',
          hasScannedFace: false,
          isEmailVerified: true,
          tokenVersion: 1,
        },
        select: { ...USER_SELECT_FIELDS, tokenVersion: true },
      });

      // Automatically link to PowerPlay participant card if same email exists (without overwriting existing links)
      try {
        const matchingParticipant = await prisma.powerplayParticipant.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' }, userId: null },
          select: { id: true },
        });
        if (matchingParticipant) {
          await prisma.powerplayParticipant.update({
            where: { id: matchingParticipant.id },
            data: { userId: user.id },
          });
        }
      } catch (linkErr) {
        console.warn('[AUTH-GOOGLE] Optional participant auto-link skipped:', linkErr);
      }

      console.log(`[AUTH-GOOGLE] New user auto-registered via Google: ${user.email}, picture saved: ${!!googlePicture}`);
    }

    await recordAuditLog('AUTH_GOOGLE_LOGIN', {
      userId: user.id,
      userEmail: user.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: {
        isExisting: !!existing,
        hasAvatar: !!user.avatarUrl,
      },
    });

    const token = generateToken(user);
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        hasScannedFace: user.hasScannedFace,
        isEmailVerified: user.isEmailVerified,
        phoneNumber: user.phoneNumber,
        gender: user.gender,
        dateOfBirth: user.dateOfBirth,
        bio: user.bio,
        createdAt: user.createdAt,
      },
      token,
    });
  } catch (error: any) {
    console.error('Error in /google auth:', error);
    res.status(500).json({ error: error.message || 'Google authentication failed' });
  }
});

// 4. GET CURRENT AUTHENTICATED USER (/me)
router.get('/me', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...USER_SELECT_FIELDS,
        powerplayParticipant: {
          select: {
            id: true,
            nim: true,
            alias: true,
            name: true,
            division: true,
            role: true,
            lanyardStatus: true,
            photo: { select: { participantId: true } },
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { powerplayParticipant, ...baseUser } = user;
    res.json({
      ...baseUser,
      powerplayParticipant: powerplayParticipant
        ? {
            id: powerplayParticipant.id,
            nim: powerplayParticipant.nim,
            alias: powerplayParticipant.alias,
            name: powerplayParticipant.name,
            division: powerplayParticipant.division,
            role: powerplayParticipant.role,
            lanyardStatus: powerplayParticipant.lanyardStatus,
            hasPhoto: Boolean(powerplayParticipant.photo),
          }
        : null,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// 4a. CROSS-APP SSO TICKET ISSUANCE (Main PowerPlay Web <-> Photobooth Web)
router.post('/sso/ticket', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }

    const rawTarget = typeof req.body?.targetApp === 'string' ? req.body.targetApp.trim().toLowerCase() : 'photobooth';
    const targetApp = rawTarget === 'powerplay' ? 'powerplay' : 'photobooth';
    const rawRedirect = typeof req.body?.redirectPath === 'string' ? req.body.redirectPath.trim() : '';
    const redirectPath =
      rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && rawRedirect.length <= 240 ? rawRedirect : '';

    // Prune expired/used tickets for this user opportunistically
    await prisma.ssoTicket.deleteMany({
      where: {
        userId,
        OR: [{ expiresAt: { lt: new Date() } }, { usedAt: { not: null } }],
      },
    });

    const rawCode = crypto.randomBytes(32).toString('base64url');
    const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 1000); // 60 seconds single-use ticket

    await prisma.ssoTicket.create({
      data: {
        codeHash,
        userId,
        targetApp,
        redirectPath,
        expiresAt,
      },
    });

    const baseUrl = (
      targetApp === 'powerplay'
        ? POWERPLAY_WEB_ORIGIN || 'http://localhost:3002'
        : WEB_ORIGIN || 'http://localhost:3000'
    ).replace(/\/+$/, '');

    const qs = new URLSearchParams({ code: rawCode });
    if (redirectPath) qs.set('redirect', redirectPath);

    return res.json({
      ok: true,
      code: rawCode,
      targetApp,
      ssoUrl: `${baseUrl}/sso?${qs.toString()}`,
      expiresInSeconds: 60,
    });
  } catch (error: any) {
    console.error('[Auth SSO] Ticket error:', error);
    return res.status(500).json({ error: 'Gagal membuat tiket SSO.' });
  }
});

// 4a-2. CROSS-APP SSO TICKET EXCHANGE (Strictly single-use, atomic consumption)
router.post('/sso/exchange', ssoExchangeLimiter.check, async (req: Request, res: Response) => {
  try {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!rawCode || rawCode.length < 20 || rawCode.length > 160) {
      return res.status(400).json({ error: 'Kode SSO tidak valid.' });
    }

    const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    const now = new Date();

    // Atomic single-use check & consume
    const consumed = await prisma.ssoTicket.updateMany({
      where: {
        codeHash,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (consumed.count === 0) {
      ssoExchangeLimiter.recordFailure(req);
      return res.status(401).json({ error: 'Kode SSO sudah kedaluwarsa atau sudah digunakan. Coba buka kembali.' });
    }

    const ticket = await prisma.ssoTicket.findUnique({
      where: { codeHash },
      include: {
        user: {
          select: {
            ...USER_SELECT_FIELDS,
            tokenVersion: true,
          },
        },
      },
    });

    if (!ticket?.user) {
      return res.status(401).json({ error: 'Pengguna SSO tidak ditemukan.' });
    }

    ssoExchangeLimiter.reset(req);
    const { tokenVersion, ...safeUser } = ticket.user;
    const token = generateToken({ ...safeUser, tokenVersion });

    await recordAuditLog('AUTH_SSO_EXCHANGE', {
      userId: safeUser.id,
      userEmail: safeUser.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { targetApp: ticket.targetApp, redirectPath: ticket.redirectPath || null },
    });

    return res.json({
      ok: true,
      token,
      expiresInSeconds: 60 * 60 * 24 * 7,
      user: safeUser,
      targetApp: ticket.targetApp,
      redirectPath: ticket.redirectPath || '',
    });
  } catch (error: any) {
    console.error('[Auth SSO] Exchange error:', error);
    return res.status(500).json({ error: 'Gagal memverifikasi tiket SSO.' });
  }
});

// 4b. UPDATE USER PROFILE (/profile)
const handleProfileUpdate = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { name, phoneNumber, gender, dateOfBirth, bio, avatarUrl } = req.body;

    const dataToUpdate: any = {};
    if (name !== undefined) dataToUpdate.name = String(name).trim();
    if (phoneNumber !== undefined) dataToUpdate.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
    if (gender !== undefined) dataToUpdate.gender = gender ? String(gender).trim() : null;
    if (bio !== undefined) dataToUpdate.bio = bio ? String(bio).trim() : null;
    if (avatarUrl !== undefined) dataToUpdate.avatarUrl = avatarUrl ? String(avatarUrl).trim() : null;
    if (dateOfBirth !== undefined) {
      if (!dateOfBirth) {
        dataToUpdate.dateOfBirth = null;
      } else {
        const d = new Date(dateOfBirth);
        if (!isNaN(d.getTime())) {
          dataToUpdate.dateOfBirth = d;
        }
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
      select: USER_SELECT_FIELDS,
    });

    await recordAuditLog('USER_PROFILE_UPDATE', {
      userId,
      userEmail: updated.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { updatedFields: Object.keys(dataToUpdate) },
    });

    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error updating user profile:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
};

router.patch('/profile', authMiddleware, handleProfileUpdate);
router.put('/profile', authMiddleware, handleProfileUpdate);

// 4c. CHANGE PASSWORD (/change-password)
router.post('/change-password', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Kata sandi saat ini dan kata sandi baru diperlukan.' });
    }

    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Kata sandi baru minimal harus 8 karakter.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }

    if (!user.passwordHash) {
      return res.status(400).json({ error: 'Akun ini terdaftar lewat Google Auth. Tidak dapat mengganti password manual.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Kata sandi saat ini salah.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    await recordAuditLog('USER_PASSWORD_CHANGE', {
      userId,
      userEmail: user.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { timestamp: new Date().toISOString() },
    });

    res.json({ success: true, message: 'Kata sandi berhasil diperbarui.' });
  } catch (error: any) {
    console.error('Error changing password:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

const FORGOT_PASSWORD_COOLDOWN_SECONDS = 60;

// 5. PASSWORD RECOVERY: FORGOT PASSWORD (API-Validated + 60s Per-Email Cooldown + 5x/15m IP Rate Limiter)
router.post('/forgot-password', forgotPasswordLimiter.check, async (req: Request, res: Response) => {
  try {
    const { email, sourceApp, website } = req.body || {};

    // Honeypot anti-bot field (humans leave it empty)
    if (typeof website === 'string' && website.trim().length > 0) {
      return res.json({
        success: true,
        cooldownSeconds: FORGOT_PASSWORD_COOLDOWN_SECONDS,
        message: 'Permintaan diproses.',
      });
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 160) {
      return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    }

    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (!user) {
      return res.status(404).json({
        error:
          'Email belum terdaftar. Pastikan kamu memakai email yang sama dengan pendaftaran lanyard yang sudah dikonfirmasi panitia.',
      });
    }

    // Per-email anti-spam cooldown timer (60 seconds between reset emails)
    const latestToken = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (latestToken) {
      const elapsedSec = Math.floor((Date.now() - latestToken.createdAt.getTime()) / 1000);
      if (elapsedSec < FORGOT_PASSWORD_COOLDOWN_SECONDS) {
        const retryAfterSeconds = Math.max(1, FORGOT_PASSWORD_COOLDOWN_SECONDS - elapsedSec);
        res.setHeader('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          error: `Tunggu ${retryAfterSeconds} detik sebelum meminta tautan reset lagi.`,
          retryAfterSeconds,
        });
      }
    }

    // In-memory test token exposure only when in test mode or demo allowed
    let testToken: string | undefined = undefined;

    // Invalidate any existing unused tokens for this user
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    // Generate cryptographically secure random token (32 bytes = 64 hex chars)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);

    await prisma.passwordResetToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt,
      },
    });

    const isLocalOrigin = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(u);
    const reqOrigin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
    const ppOrigin = (POWERPLAY_WEB_ORIGIN || '').replace(/\/+$/, '');
    const boothOrigin = (WEB_ORIGIN || '').replace(/\/+$/, '');

    let baseOrigin: string;
    if (sourceApp === 'powerplay') {
      baseOrigin = ppOrigin || (!isLocalOrigin(reqOrigin) && CORS_ORIGINS.includes(reqOrigin) ? reqOrigin : 'https://powerplay.my.id');
    } else if (reqOrigin && CORS_ORIGINS.includes(reqOrigin) && (!isLocalOrigin(reqOrigin) || isLocalOrigin(boothOrigin))) {
      baseOrigin = reqOrigin;
    } else {
      baseOrigin = boothOrigin || 'https://cam.powerplay.my.id';
    }

    const resetUrl = `${baseOrigin}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const mailRes = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      expiryMinutes: RESET_TOKEN_EXPIRY_MINUTES,
    });

    if (!mailRes.success) {
      console.error(`[Auth] Failed to send password reset email to ${user.email}:`, mailRes.error);
      return res.status(502).json({
        error: 'Gagal mengirim email pemulihan saat ini. Silakan coba lagi sebentar lagi.',
      });
    }

    console.log(`[Auth] Dispatched password reset email to ${user.email} via ${baseOrigin} (msgId=${mailRes.messageId || 'ok'})`);

    if (NODE_ENV === 'test' || ALLOW_DEMO_AUTH) {
      testToken = rawToken;
    }

    return res.json({
      success: true,
      maskedEmail: maskEmailAddress(user.email),
      cooldownSeconds: FORGOT_PASSWORD_COOLDOWN_SECONDS,
      expiryMinutes: RESET_TOKEN_EXPIRY_MINUTES,
      message: `Tautan atur ulang kata sandi telah dikirim ke ${maskEmailAddress(user.email)}. Cek Inbox atau folder Spam.`,
      ...(testToken ? { debugToken: testToken } : {}),
    });
  } catch (error: any) {
    console.error('Error in /forgot-password:', error);
    res.status(500).json({ error: 'Gagal memproses permintaan pemulihan kata sandi.' });
  }
});

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(5, Math.max(2, local.length - 2)))}${local[local.length - 1]}@${domain}`;
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 8) return 'Kata sandi baru minimal harus 8 karakter.';
  if (!/[A-Z]/.test(password)) return 'Kata sandi harus mengandung minimal 1 huruf besar (A–Z).';
  if (!/[a-z]/.test(password)) return 'Kata sandi harus mengandung minimal 1 huruf kecil (a–z).';
  if (!/[0-9]/.test(password)) return 'Kata sandi harus mengandung minimal 1 angka (0–9).';
  return null;
}

// 5b. PASSWORD RECOVERY: PRE-VALIDATE RESET TOKEN (Read-Only)
router.get('/reset-password/verify', async (req: Request, res: Response) => {
  try {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({
        valid: false,
        reason: 'INVALID',
        error: 'Tautan pemulihan tidak valid atau tidak lengkap.',
      });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { email: true, name: true } } },
    });

    if (!resetRecord) {
      return res.status(400).json({
        valid: false,
        reason: 'INVALID',
        error: 'Tautan pemulihan kata sandi tidak ditemukan atau tidak valid.',
      });
    }

    if (resetRecord.usedAt !== null) {
      return res.status(400).json({
        valid: false,
        reason: 'USED',
        error: 'Tautan pemulihan ini sudah pernah digunakan.',
      });
    }

    if (resetRecord.expiresAt < new Date()) {
      return res.status(400).json({
        valid: false,
        reason: 'EXPIRED',
        error: 'Tautan pemulihan ini sudah kedaluwarsa. Silakan minta tautan baru.',
      });
    }

    return res.json({
      valid: true,
      maskedEmail: maskEmailAddress(resetRecord.user.email),
      expiresAt: resetRecord.expiresAt.toISOString(),
    });
  } catch (error: any) {
    console.error('Error in /reset-password/verify:', error);
    return res.status(500).json({ valid: false, reason: 'ERROR', error: 'Gagal memverifikasi tautan pemulihan.' });
  }
});

// 6. PASSWORD RECOVERY: RESET PASSWORD (Expiring & Single-Use)
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Tautan pemulihan tidak valid.' });
    }
    if (!newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'Kata sandi baru wajib diisi.' });
    }
    const pwdIssue = validateStrongPassword(newPassword);
    if (pwdIssue) {
      return res.status(400).json({ error: pwdIssue });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord) {
      return res.status(400).json({ error: 'Tautan pemulihan tidak valid atau sudah kedaluwarsa.' });
    }

    if (resetRecord.usedAt !== null) {
      return res.status(400).json({ error: 'Tautan pemulihan ini sudah pernah digunakan.' });
    }

    if (resetRecord.expiresAt < new Date()) {
      return res.status(400).json({ error: 'Tautan pemulihan ini sudah kedaluwarsa.' });
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, 10);

    // Atomically claim the reset token and update user password + tokenVersion in transaction
    const [tokenUpdate] = await prisma.$transaction([
      prisma.passwordResetToken.updateMany({
        where: { id: resetRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      }),
    ]);

    if (tokenUpdate.count === 0) {
      return res.status(400).json({ error: 'This password reset token has already been used or is currently being processed.' });
    }

    res.json({
      success: true,
      message: 'Password successfully reset. Please sign in with your new password.',
    });
  } catch (error: any) {
    console.error('Error in /reset-password:', error);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// 6b. EMAIL VERIFICATION: SEND VERIFICATION EMAIL
router.post('/send-verification', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    let targetEmail: string | undefined = email;

    // If caller provided a bearer token, check authenticated user
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(authHeader.split(' ')[1], JWT_SECRET) as any;
        if (payload?.userId) {
          const authed = await prisma.user.findUnique({ where: { id: payload.userId } });
          if (authed) targetEmail = authed.email;
        }
      } catch {
        // Fall back to body email if token is invalid
      }
    }

    if (!targetEmail || !targetEmail.includes('@')) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    const cleanEmail = targetEmail.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });

    let testVerificationToken: string | undefined = undefined;

    if (user && !user.isEmailVerified) {
      // Invalidate existing unused tokens for this user
      await prisma.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours expiry

      await prisma.emailVerificationToken.create({
        data: {
          tokenHash,
          userId: user.id,
          expiresAt,
        },
      });

      if (NODE_ENV === 'test' || ALLOW_DEMO_AUTH) {
        testVerificationToken = rawToken;
      }

      await recordAuditLog('AUTH_VERIFICATION_SENT', {
        userId: user.id,
        userEmail: cleanEmail,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      });
    }

    res.json({
      success: true,
      message: 'If an unverified account exists with this email, verification instructions have been dispatched.',
      ...(testVerificationToken ? { debugToken: testVerificationToken } : {}),
    });
  } catch (error: any) {
    console.error('Error in /send-verification:', error);
    res.status(500).json({ error: 'Failed to process email verification request.' });
  }
});

// 6c. EMAIL VERIFICATION: CONFIRM VERIFICATION
router.post('/verify-email', async (req: Request, res: Response) => {
  try {
    const { token } = req.body;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Verification token is required.' });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const verifyRecord = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!verifyRecord) {
      return res.status(400).json({ error: 'Invalid or expired verification token.' });
    }

    if (verifyRecord.usedAt !== null) {
      return res.status(400).json({ error: 'This verification token has already been used.' });
    }

    if (verifyRecord.expiresAt < new Date()) {
      return res.status(400).json({ error: 'This verification token has expired.' });
    }

    // Atomically mark token as used and set isEmailVerified = true
    const [tokenUpdate, updatedUser] = await prisma.$transaction([
      prisma.emailVerificationToken.updateMany({
        where: { id: verifyRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: verifyRecord.userId },
        data: { isEmailVerified: true },
        select: USER_SELECT_FIELDS,
      }),
    ]);

    if (tokenUpdate.count === 0) {
      return res.status(400).json({ error: 'This verification token has already been used or is currently being processed.' });
    }

    await recordAuditLog('AUTH_EMAIL_VERIFIED', {
      userId: updatedUser.id,
      userEmail: updatedUser.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    });

    res.json({
      success: true,
      message: 'Email address has been successfully verified.',
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('Error in /verify-email:', error);
    res.status(500).json({ error: 'Failed to verify email.' });
  }
});

// 7. LOGOUT (Client-side token removal & validation)
router.post('/logout', authMiddleware, async (_req: AuthRequest, res: Response) => {
  res.json({ success: true, message: 'Logged out successfully.' });
});

// 8. LOGOUT ALL DEVICES (Session Invalidation)
router.post('/logout-all', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Increment tokenVersion so all existing JWT tokens fail verification immediately
    await prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });

    res.json({
      success: true,
      message: 'All active sessions on all devices have been invalidated.',
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 9. ADMIN: LIST REGISTERED USERS FOR ROLE MANAGEMENT
router.get('/admin/users', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const requester = req.user!;
    if (requester.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Akses ditolak. Hanya Admin yang dapat melihat daftar pengguna.' });
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : '';

    const where: any = {};
    if (['ATTENDEE', 'ORGANIZER', 'ADMIN'].includes(roleFilter)) {
      where.role = roleFilter;
    }
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { phoneNumber: { contains: q, mode: 'insensitive' } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      select: USER_SELECT_FIELDS,
      take: 300,
    });

    return res.json({ users });
  } catch (error: any) {
    console.error('Error in GET /admin/users:', error);
    return res.status(500).json({ error: error.message || 'Gagal memuat daftar pengguna.' });
  }
});

// 10. UPDATE USER ROLE (Strictly Admin-Only)
router.post('/role', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { userId, role } = req.body;
    const requester = req.user!;

    if (requester.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Hanya Admin yang dapat mengubah peran pengguna.',
      });
    }

    if (!userId || !role || !['ATTENDEE', 'ORGANIZER', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Valid userId and role (ATTENDEE, ORGANIZER, ADMIN) required.' });
    }

    if (requester.userId === userId && role !== 'ADMIN') {
      return res.status(400).json({
        error: 'Admin tidak dapat menurunkan perannya sendiri.',
      });
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: { ...USER_SELECT_FIELDS, tokenVersion: true },
    });

    await recordAuditLog('AUTH_ROLE_UPDATED', {
      userId: requester.userId,
      userEmail: requester.email,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      details: { targetUserId: userId, targetEmail: updatedUser.email, newRole: role },
    });

    // Only return a refreshed JWT when the Admin updated their own record
    const token = requester.userId === userId ? generateToken(updatedUser) : undefined;
    const { tokenVersion: _tv, ...safeUpdated } = updatedUser;
    res.json({ success: true, user: safeUpdated, ...(token ? { token } : {}) });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 10. LEGACY ENDPOINTS (Gated behind ALLOW_DEMO_AUTH)
router.post('/register-or-login', async (req: Request, res: Response) => {
  if (!ALLOW_DEMO_AUTH) {
    return res.status(403).json({
      error: 'Legacy passwordless login is disabled in production. Please use /register, /login, or /google.',
    });
  }

  try {
    const { name, email } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = (name || cleanEmail.split('@')[0]).trim();

    const user = await prisma.user.upsert({
      where: { email: cleanEmail },
      update: { name: cleanName },
      create: {
        name: cleanName,
        email: cleanEmail,
        hasScannedFace: false,
      },
      select: { ...USER_SELECT_FIELDS, tokenVersion: true },
    });

    const token = generateToken(user);
    res.json({ ...user, token });
  } catch (error: any) {
    console.error('Error in register-or-login:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

router.get('/users', async (_req: Request, res: Response) => {
  if (!ALLOW_DEMO_AUTH) {
    return res.status(403).json({
      error: 'Public user listing is disabled in production.',
    });
  }

  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: USER_SELECT_FIELDS,
    });
    res.json(users);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

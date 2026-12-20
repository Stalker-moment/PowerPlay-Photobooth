import express, { Request } from 'express';
import crypto from 'node:crypto';
import { prisma } from '../prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { generateQris, checkQrisStatus, verifyNotification, dokuConfiguration, dokuReady, dokuSettings } from '../services/doku.js';
import {
  createMidtransQris,
  createMidtransSnap,
  expireMidtransTransaction,
  isMidtransPaidStatus,
  matchesDokuRupiah,
  matchesMidtransRupiah,
  midtransConfiguration,
  midtransReady,
  midtransSettings,
  parseMidtransTime,
  queryMidtransStatus,
  verifyMidtransSignature,
} from '../services/midtrans.js';
import {
  activeDefaultGateway,
  expectedProviderForGateway,
  gatewayFromProvider,
  getActiveOperatorPin,
  isAuthorizedBoothProvider,
  paymentProvider,
  type PaymentGatewayId,
  readPaymentTicket,
} from '../services/boothPaymentAccess.js';
import { sendPaymentReceiptEmail } from '../services/mailer.js';

const router = express.Router();
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const creating = new Set<string>();
const querying = new Map<string, Promise<void>>();
const lastQuery = new Map<string, number>();
const pinFailures = new Map<string, { count: number; lockedUntil: number }>();

function safePinMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

const owned = (req: Request, payment: { sessionId: string }) =>
  req.headers['x-booth-session'] === payment.sessionId;

function summary(payment: any) {
  const meta = (payment.metadata as Record<string, any> | null) || {};
  const gateway: PaymentGatewayId = meta.gateway === 'MIDTRANS' || String(payment.provider).startsWith('MIDTRANS')
    ? 'MIDTRANS'
    : 'DOKU';
  const channel = meta.channel === 'snap' ? 'snap' : 'qris';
  const environment =
    meta.environment ||
    (String(payment.provider).endsWith('PRODUCTION') ? 'production' : 'sandbox');
  const ms = midtransSettings();

  return {
    success: true,
    isPaid: true,
    status: payment.status,
    orderId: payment.orderId,
    amount: payment.amount,
    currency: payment.currency,
    provider: payment.provider,
    gateway,
    channel,
    environment,
    qrContent: payment.qrContent || null,
    paymentUrl: meta.paymentUrl || null,
    snapToken: meta.snapToken || null,
    ...(gateway === 'MIDTRANS' && channel === 'snap' && meta.snapToken
      ? {
          midtrans: {
            clientKey: ms.clientKey || null,
            snapJsUrl: ms.snapJsUrl,
          },
        }
      : {}),
    expiresAt: payment.expiresAt,
    paidAt: payment.paidAt,
  };
}

// Notifications trigger reconciliation; only a matching provider query settles.
export async function reconcilePayment(payment: any) {
  if (payment.status === 'PAID' || payment.provider !== paymentProvider()) return;

  const gateway = gatewayFromProvider(payment.provider);
  const meta = (payment.metadata as Record<string, any> | null) || {};
  const isSnap = gateway === 'MIDTRANS' && meta.channel === 'snap';

  if (gateway === 'DOKU') {
    if (!payment.providerReference || !dokuReady()) return;
  } else {
    if (!midtransReady()) return;
    if (!isSnap && !payment.providerReference) return;
    if (isSnap && !meta.snapToken && !payment.providerReference) return;
  }

  if (querying.has(payment.orderId)) return querying.get(payment.orderId);
  if ((lastQuery.get(payment.orderId) || 0) > Date.now() - 4000) return;
  if (lastQuery.size > 5000) {
    for (const [key, time] of lastQuery) {
      if (time < Date.now() - 60000) lastQuery.delete(key);
    }
  }

  const work = (async () => {
    if (gateway === 'MIDTRANS') {
      const result = await queryMidtransStatus(payment.orderId);
      if (!result.found) {
        if (payment.expiresAt && new Date(payment.expiresAt) <= new Date()) {
          await prisma.boothPayment.updateMany({
            where: { orderId: payment.orderId, status: 'PENDING', provider: payment.provider },
            data: { status: 'EXPIRED' },
          });
        }
        return;
      }

      if (result.order_id !== payment.orderId) return;

      if (result.transaction_id && !payment.providerReference) {
        await prisma.boothPayment.updateMany({
          where: { orderId: payment.orderId, providerReference: null },
          data: { providerReference: result.transaction_id },
        });
      }

      if (isMidtransPaidStatus(result)) {
        if (
          (payment.providerReference && result.transaction_id !== payment.providerReference) ||
          (result.currency && result.currency !== payment.currency) ||
          !matchesMidtransRupiah(result.gross_amount, payment.amount)
        ) {
          return;
        }
        const paidTimeMs = parseMidtransTime(result.settlement_time || result.transaction_time);
        await prisma.boothPayment.updateMany({
          where: {
            orderId: payment.orderId,
            status: { not: 'PAID' },
            provider: payment.provider,
          },
          data: {
            status: 'PAID',
            paidAt: Number.isFinite(paidTimeMs) ? new Date(paidTimeMs) : new Date(),
            ...(result.transaction_id ? { providerReference: result.transaction_id } : {}),
          },
        });
        return;
      }

      if (['expire', 'cancel', 'deny', 'failure'].includes(result.transaction_status || '')) {
        await prisma.boothPayment.updateMany({
          where: { orderId: payment.orderId, status: 'PENDING', provider: payment.provider },
          data: { status: 'EXPIRED' },
        });
      }
      return;
    }

    // DOKU SNAP QRIS Reconciliation
    const result = await checkQrisStatus(payment.orderId, payment.providerReference);
    if (
      result.originalPartnerReferenceNo !== payment.orderId ||
      result.originalReferenceNo !== payment.providerReference
    ) {
      return;
    }

    if (
      result.responseCode?.startsWith('200') &&
      result.latestTransactionStatus === '00' &&
      result.amount?.currency === payment.currency &&
      matchesDokuRupiah(result.amount?.value, payment.amount)
    ) {
      await prisma.boothPayment.updateMany({
        where: { orderId: payment.orderId, status: { not: 'PAID' }, provider: payment.provider },
        data: { status: 'PAID', paidAt: new Date() },
      });
      return;
    }

    if (['05', '06'].includes(result.latestTransactionStatus || '')) {
      await prisma.boothPayment.updateMany({
        where: { orderId: payment.orderId, status: 'PENDING', provider: payment.provider },
        data: { status: 'EXPIRED' },
      });
    }
  })();

  querying.set(payment.orderId, work);
  try {
    await work;
    lastQuery.set(payment.orderId, Date.now());
  } finally {
    querying.delete(payment.orderId);
  }
}

router.get('/config', async (_req, res) => {
  try {
    const setting = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
    const gateway = activeDefaultGateway();
    const dokuCfg = dokuConfiguration();
    const midCfg = midtransConfiguration();
    const ms = midtransSettings();

    const activeReady = gateway === 'MIDTRANS' ? midCfg.ready : dokuCfg.ready;
    const activeEnv = gateway === 'MIDTRANS' ? midCfg.mode : dokuCfg.mode;
    const activeChannel = gateway === 'MIDTRANS' ? midCfg.flow : 'qris';

    res.json({
      success: true,
      isPaid: setting?.isPaid ?? false,
      price: setting?.price ?? 25000,
      ready: activeReady,
      environment: activeEnv,
      channel: activeChannel,
      midtransClientKey: gateway === 'MIDTRANS' && activeChannel === 'snap' ? (ms.clientKey || null) : null,
      midtransSnapJsUrl: gateway === 'MIDTRANS' && activeChannel === 'snap' ? ms.snapJsUrl : undefined,
    });
  } catch {
    res.status(503).json({ error: 'Pengaturan pembayaran belum dapat dimuat.' });
  }
});

router.get('/readiness', authMiddleware, requireRole(['ADMIN']), (_req, res) => {
  const gateway = activeDefaultGateway();
  const dokuCfg = dokuConfiguration();
  const midCfg = midtransConfiguration();

  if (gateway === 'MIDTRANS') {
    return res.json({
      mode: midCfg.mode,
      ready: midCfg.ready,
      missing: midCfg.missing,
      flow: midCfg.flow,
      merchantId: '',
      terminalId: '',
      production: midtransConfiguration(true),
    });
  }

  return res.json({
    ...dokuCfg,
    flow: 'qris',
    production: dokuConfiguration('production'),
  });
});

router.post('/create-order', async (req, res) => {
  const { sessionId, paymentTicket, payerEmail } = req.body || {};
  const ticket = typeof sessionId === 'string' && readPaymentTicket(paymentTicket, sessionId);
  if (!ticket) return res.status(403).json({ error: 'Sesi tidak valid. Mulai sesi foto kembali.' });
  if (creating.has(sessionId)) return res.status(409).json({ error: 'Kode pembayaran sedang disiapkan. Coba sebentar lagi.' });
  if (creating.size >= 100) return res.status(503).json({ error: 'Pembayaran sedang sibuk. Coba sebentar lagi.' });

  creating.add(sessionId);
  try {
    const setting = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
    if (!setting?.isPaid) return res.json({ success: true, isPaid: false, status: 'NOT_REQUIRED' });
    if (!Number.isSafeInteger(setting.price) || setting.price < 1000) {
      return res.status(503).json({ error: 'Tarif sesi belum valid. Silakan hubungi petugas.' });
    }

    // Active gateway is strictly controlled by developer via .env (PAYMENT_GATEWAY)
    const gateway = activeDefaultGateway();
    const isReady = gateway === 'MIDTRANS' ? midtransReady() : dokuReady();
    if (!isReady) {
      return res.status(503).json({
        error: 'Pembayaran belum tersedia. Silakan hubungi petugas.',
      });
    }

    const ms = midtransSettings();
    const channel: 'qris' | 'snap' = gateway === 'MIDTRANS' ? ms.flow : 'qris';

    if (gateway === 'MIDTRANS' && channel === 'snap' && !ms.clientKey) {
      return res.status(503).json({ error: 'Konfigurasi pembayaran belum lengkap. Hubungi petugas.' });
    }

    const targetProvider = paymentProvider();
    const existing = await prisma.boothPayment.findUnique({ where: { sessionId } });

    if (existing) {
      if (existing.provider !== targetProvider) {
        return res.status(409).json({ error: 'Mode pembayaran berubah. Mulai sesi baru bersama petugas.' });
      }
      try {
        await reconcilePayment(existing);
      } catch {
        return res.status(503).json({ error: 'Status pembayaran belum dapat diperiksa. Coba kembali.' });
      }

      const refreshed = await prisma.boothPayment.findUnique({ where: { sessionId } });
      if (!refreshed) {
        return res.status(503).json({ error: 'Status pembayaran tidak ditemukan. Mulai sesi baru.' });
      }
      if (refreshed.status === 'PAID') {
        return res.json(summary(refreshed));
      }

      const existingMeta = (refreshed.metadata as Record<string, any> | null) || {};
      const hasHandle = Boolean(refreshed.qrContent || existingMeta.snapToken);
      const notExpired = refreshed.expiresAt ? new Date(refreshed.expiresAt) > new Date() : true;

      if (!hasHandle && refreshed.status === 'PENDING') {
        return res.status(503).json({
          error: 'Pesanan tersimpan, tetapi kode pembayaran belum tersedia. Hubungi petugas sebelum memulai sesi baru.',
        });
      }

      if (refreshed.status === 'PENDING' && notExpired) {
        return res.json(summary(refreshed));
      }

      // Expired attempt -> expire old Midtrans handle if needed before issuing a fresh orderId
      if (gateway === 'MIDTRANS' && refreshed.status === 'PENDING') {
        await expireMidtransTransaction(refreshed.orderId).catch(() => {});
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60000);
    const orderId = `CAM-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const envName =
      gateway === 'MIDTRANS'
        ? ms.environment
        : dokuSettings().base.includes('sandbox')
          ? 'sandbox'
          : 'production';

    if (existing) {
      await prisma.boothPayment.update({
        where: { sessionId },
        data: {
          orderId,
          amount: setting.price,
          currency: 'IDR',
          status: 'PENDING',
          provider: targetProvider,
          providerReference: null,
          qrContent: null,
          payerEmail: typeof payerEmail === 'string' && payerEmail.includes('@') ? payerEmail : existing.payerEmail,
          paidAt: null,
          expiresAt,
          metadata: { gateway, channel, environment: envName },
        },
      });
    } else {
      await prisma.boothPayment.create({
        data: {
          id: crypto.randomUUID(),
          sessionId,
          eventId: ticket.eventId,
          orderId,
          amount: setting.price,
          currency: 'IDR',
          status: 'PENDING',
          provider: targetProvider,
          payerEmail: typeof payerEmail === 'string' && payerEmail.includes('@') ? payerEmail : null,
          expiresAt,
          metadata: { gateway, channel, environment: envName },
        },
      });
    }

    if (gateway === 'MIDTRANS') {
      const orderInput = {
        orderId,
        amount: setting.price,
        unitPrice: setting.price,
        quantity: 1,
        itemName: 'Sesi Photobooth CAM. PowerPlay 3.0',
        createdAt: now,
        expiryMinutes: 15,
        customer: {
          email: typeof payerEmail === 'string' && payerEmail.includes('@') ? payerEmail : null,
        },
      };

      if (channel === 'snap') {
        const snap = await createMidtransSnap(orderInput);
        const payment = await prisma.boothPayment.update({
          where: { sessionId },
          data: {
            metadata: {
              gateway: 'MIDTRANS',
              channel: 'snap',
              environment: envName,
              snapToken: snap.token,
              paymentUrl: snap.redirectUrl,
            },
          },
        });
        return res.json(summary(payment));
      } else {
        const qris = await createMidtransQris(orderInput);
        const parsedExpiry = parseMidtransTime(qris.expiryTime);
        const payment = await prisma.boothPayment.update({
          where: { sessionId },
          data: {
            providerReference: qris.transactionId,
            qrContent: qris.qrString,
            ...(Number.isFinite(parsedExpiry) ? { expiresAt: new Date(parsedExpiry) } : {}),
            metadata: {
              gateway: 'MIDTRANS',
              channel: 'qris',
              environment: envName,
              paymentUrl: qris.qrUrl,
            },
          },
        });
        return res.json(summary(payment));
      }
    }

    // DOKU SNAP QRIS
    const result = await generateQris(orderId, setting.price, 15);
    const payment = await prisma.boothPayment.update({
      where: { sessionId },
      data: {
        providerReference: result.referenceNo!,
        qrContent: result.qrContent!,
        metadata: {
          gateway: 'DOKU',
          channel: 'qris',
          environment: envName,
        },
      },
    });
    return res.json(summary(payment));
  } catch (err) {
    console.error('[Payment Create Error]:', err);
    return res.status(503).json({
      error: 'Kode pembayaran belum berhasil dibuat. Coba kembali atau hubungi petugas.',
    });
  } finally {
    creating.delete(sessionId);
  }
});

router.get('/status/:orderId', async (req, res) => {
  try {
    let payment = await prisma.boothPayment.findUnique({ where: { orderId: req.params.orderId } });
    if (!payment || payment.provider !== paymentProvider() || !owned(req, payment)) {
      return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
    }
    try {
      await reconcilePayment(payment);
    } catch {
      return res.status(503).json({ error: 'Status belum dapat diperiksa. Kami akan mencoba lagi.' });
    }
    payment = await prisma.boothPayment.findUnique({ where: { orderId: payment.orderId } });
    return res.json(summary(payment));
  } catch {
    return res.status(500).json({ error: 'Status pembayaran belum dapat dimuat.' });
  }
});

router.post('/simulate/:orderId', (_req, res) =>
  res.status(410).json({ error: 'Simulasi lokal dinonaktifkan. Gunakan simulator resmi sandbox.' }),
);

router.post('/notify', async (req, res) => {
  if (!verifyNotification(req.headers, req.originalUrl.split('?')[0], req.body)) {
    return res.status(401).json({ responseCode: '4015100', responseMessage: 'Unauthorized' });
  }
  const orderId = req.body?.originalPartnerReferenceNo || req.body?.partnerReferenceNo;
  if (typeof orderId !== 'string') {
    return res.status(400).json({ responseCode: '4005100', responseMessage: 'Invalid payload' });
  }
  try {
    const payment = await prisma.boothPayment.findUnique({ where: { orderId } });
    if (!payment || payment.provider !== expectedProviderForGateway('DOKU')) {
      return res.status(404).json({ responseCode: '4045100', responseMessage: 'Not found' });
    }
    await reconcilePayment(payment);
    return res.json({ responseCode: '2005100', responseMessage: 'Successful' });
  } catch {
    return res.status(503).json({ responseCode: '5035100', responseMessage: 'Please retry' });
  }
});

router.post('/midtrans/notify', async (req, res) => {
  if (!verifyMidtransSignature(req.body)) {
    return res.status(401).json({ error: 'Signature tidak valid.' });
  }
  const orderId = req.body?.order_id;
  if (typeof orderId !== 'string') {
    return res.status(400).json({ error: 'Payload tidak valid.' });
  }
  try {
    const payment = await prisma.boothPayment.findUnique({ where: { orderId } });
    if (!payment || payment.provider !== expectedProviderForGateway('MIDTRANS')) {
      return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
    }
    await reconcilePayment(payment);
    return res.json({ status: 'ok' });
  } catch {
    return res.status(503).json({ error: 'Status belum dapat diproses.' });
  }
});

// Operator PIN-protected Cash / Voucher payment override (for QRIS/venue network fallback)
router.post('/operator-bypass', async (req, res) => {
  const { sessionId, paymentTicket, pin, method, note } = req.body || {};
  if (typeof sessionId !== 'string' || sessionId.length < 16 || sessionId.length > 80) {
    return res.status(400).json({ error: 'ID sesi photobooth tidak valid.' });
  }
  const ticket = readPaymentTicket(paymentTicket, sessionId);
  if (!ticket) {
    return res.status(403).json({ error: 'Tiket sesi tidak valid. Mulai sesi photobooth ulang.' });
  }
  if (typeof pin !== 'string' || pin.trim().length < 4 || pin.trim().length > 16) {
    return res.status(400).json({ error: 'Masukkan PIN Operator (4-8 digit).' });
  }

  const clientKey = req.ip || 'booth-local';
  const failState = pinFailures.get(clientKey);
  if (failState && failState.lockedUntil > Date.now()) {
    const secs = Math.ceil((failState.lockedUntil - Date.now()) / 1000);
    return res.status(429).json({ error: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${secs} detik.` });
  }

  try {
    const settings = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
    const expectedPin = getActiveOperatorPin();
    if (!safePinMatch(pin, expectedPin)) {
      const nextCount = (failState?.count || 0) + 1;
      pinFailures.set(clientKey, {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 3 * 60 * 1000 : 0,
      });
      return res.status(401).json({ error: 'PIN Operator salah.' });
    }
    pinFailures.delete(clientKey);

    const normalizedMethod = String(method || 'CASH').toUpperCase() === 'VOUCHER' ? 'VOUCHER' : 'CASH';
    const provider = normalizedMethod === 'VOUCHER' ? 'OPERATOR_VOUCHER' : 'OPERATOR_CASH';
    const amount = normalizedMethod === 'VOUCHER' ? 0 : Math.max(1000, Number(settings?.price || 25000));
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 120) : '';
    const now = new Date();
    const orderId = `CAM-${normalizedMethod === 'VOUCHER' ? 'VCH' : 'CSH'}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const existing = await prisma.boothPayment.findUnique({ where: { sessionId } });
    const metadata = {
      gateway: normalizedMethod,
      channel: 'operator_bypass',
      environment: 'onsite',
      note: cleanNote || (normalizedMethod === 'VOUCHER' ? 'Voucher / Gratis Panitia' : 'Pembayaran Tunai di Booth'),
      bypassedAt: now.toISOString(),
    };

    const record = existing
      ? await prisma.boothPayment.update({
          where: { sessionId },
          data: {
            status: 'PAID',
            provider,
            amount,
            currency: 'IDR',
            paidAt: now,
            providerReference: `OP-${normalizedMethod}-${Date.now()}`,
            metadata,
          },
        })
      : await prisma.boothPayment.create({
          data: {
            sessionId,
            eventId: String(ticket.eventId),
            orderId,
            amount,
            currency: 'IDR',
            status: 'PAID',
            provider,
            providerReference: `OP-${normalizedMethod}-${Date.now()}`,
            paidAt: now,
            expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
            metadata,
          },
        });

    return res.json({
      success: true,
      status: 'PAID',
      orderId: record.orderId,
      provider: record.provider,
      amount: record.amount,
      paidAt: record.paidAt,
    });
  } catch (err) {
    console.error('[Payment Operator Bypass Error]', err);
    return res.status(503).json({ error: 'Gagal mencatat konfirmasi panitia. Coba kembali.' });
  }
});

router.post('/send-receipt', authMiddleware, requireRole(['ADMIN']), async (req, res) => {
  const { orderId, email } = req.body || {};
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof orderId !== 'string') {
    return res.status(400).json({ error: 'Alamat email tidak valid.' });
  }
  try {
    const payment = await prisma.boothPayment.findUnique({ where: { orderId } });
    if (!payment || payment.status !== 'PAID' || payment.provider !== paymentProvider() || !payment.paidAt) {
      return res.status(409).json({ error: 'Kuitansi tersedia setelah pembayaran terkonfirmasi.' });
    }
    const result = await sendPaymentReceiptEmail({
      to: email,
      orderId,
      amount: payment.amount,
      paidAt: payment.paidAt,
      sessionId: payment.sessionId,
    });
    return result.success
      ? res.json({ success: true, message: 'Kuitansi terkirim.' })
      : res.status(503).json({ error: 'Kuitansi belum terkirim. Coba kembali.' });
  } catch {
    return res.status(503).json({ error: 'Kuitansi belum terkirim. Coba kembali.' });
  }
});

router.get('/transactions', authMiddleware, requireRole(['ADMIN']), async (_req, res) => {
  try {
    const transactions = await prisma.boothPayment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        sessionId: true,
        eventId: true,
        orderId: true,
        amount: true,
        currency: true,
        status: true,
        provider: true,
        metadata: true,
        paidAt: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
      },
    });
    const paid = transactions.filter((p) => p.status === 'PAID' && isAuthorizedBoothProvider(p.provider));
    res.json({
      success: true,
      totalRevenue: paid.reduce((sum, p) => sum + p.amount, 0),
      totalTransactions: transactions.length,
      paidCount: paid.length,
      scope: 'latest-100',
      transactions,
    });
  } catch {
    res.status(503).json({ error: 'Transaksi belum dapat dimuat. Coba kembali.' });
  }
});

export default router;

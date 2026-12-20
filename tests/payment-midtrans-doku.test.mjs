import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express');

process.env.NODE_ENV = 'test';
process.env.PAYMENT_GATEWAY = 'midtrans';
process.env.MIDTRANS_IS_PRODUCTION = 'false';
process.env.MIDTRANS_FLOW = 'qris';
process.env.MIDTRANS_SANDBOX_SERVER_KEY = 'SB-Mid-server-fixture-test';
process.env.MIDTRANS_SANDBOX_CLIENT_KEY = 'SB-Mid-client-fixture-test';
process.env.MIDTRANS_PROD_SERVER_KEY = 'Mid-server-fixture-prod';
process.env.MIDTRANS_PROD_CLIENT_KEY = 'Mid-client-fixture-prod';

const {
  formatMidtransTime,
  parseMidtransTime,
  matchesMidtransRupiah,
  matchesDokuRupiah,
  verifyMidtransSignature,
  midtransConfiguration,
  midtransReady,
} = await import('../apps/api/dist/services/midtrans.js');
const {
  issuePaymentTicket,
  hasRequiredBoothPayment,
  expectedProviderForGateway,
} = await import('../apps/api/dist/services/boothPaymentAccess.js');
const { default: paymentRouter } = await import('../apps/api/dist/routes/payment.js');
const { prisma } = await import('../apps/api/dist/prisma.js');

const originalFetch = globalThis.fetch;
const createdSessionIds = [];
let prevSetting = null;

test.before(async () => {
  prevSetting = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
  await prisma.boothSetting.upsert({
    where: { id: 'default' },
    update: { isPaid: true, price: 25000, paymentGateway: 'BOTH' },
    create: { id: 'default', isPaid: true, price: 25000, paymentGateway: 'BOTH' },
  });
});

test.after(async () => {
  globalThis.fetch = originalFetch;
  try {
    if (createdSessionIds.length > 0) {
      await prisma.boothPayment.deleteMany({
        where: { sessionId: { in: createdSessionIds } },
      });
    }
    if (prevSetting) {
      await prisma.boothSetting.update({
        where: { id: 'default' },
        data: {
          isPaid: prevSetting.isPaid,
          price: prevSetting.price,
          paymentGateway: prevSetting.paymentGateway,
        },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
});

test('1. Midtrans time formatting, rupiah matchers, and signature verification', () => {
  const sampleDate = new Date('2026-11-18T01:02:03.000Z');
  assert.equal(formatMidtransTime(sampleDate), '2026-11-18 08:02:03 +0700');
  assert.equal(parseMidtransTime('2026-11-18 08:02:03'), sampleDate.getTime());
  assert.equal(parseMidtransTime('2026-11-18 08:02:03 +0700'), sampleDate.getTime());

  assert.equal(matchesMidtransRupiah('25000.00', 25000), true);
  assert.equal(matchesMidtransRupiah('25000', 25000), true);
  assert.equal(matchesMidtransRupiah(25000, 25000), true);
  assert.equal(matchesMidtransRupiah('24999.00', 25000), false);

  assert.equal(matchesDokuRupiah('25000.00', 25000), true);
  assert.equal(matchesDokuRupiah('25000', 25000), false);

  assert.equal(midtransReady(), true);
  assert.equal(midtransConfiguration().mode, 'sandbox');
  assert.equal(midtransConfiguration().flow, 'qris');

  const sig = createHash('sha512')
    .update('CAM-TEST-120025000.00SB-Mid-server-fixture-test')
    .digest('hex');

  assert.equal(
    verifyMidtransSignature({
      order_id: 'CAM-TEST-1',
      status_code: '200',
      gross_amount: '25000.00',
      signature_key: sig,
    }),
    true,
  );
  assert.equal(
    verifyMidtransSignature({
      order_id: 'CAM-TEST-1',
      status_code: '200',
      gross_amount: '10000.00',
      signature_key: sig,
    }),
    false,
  );
  assert.equal(
    verifyMidtransSignature({
      order_id: 'CAM-TEST-1',
      status_code: '200',
      gross_amount: '25000.00',
      signature_key: 'bad',
    }),
    false,
  );
});

test('2. Dual payment flow: Midtrans QRIS creation, status query, and signed webhook settlement', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/payment', paymentRouter);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  const BASE = `http://127.0.0.1:${port}/api/payment`;

  try {
    // Check /config exposes active .env readiness without client-selectable platform names
    const cfgRes = await originalFetch(`${BASE}/config`);
    assert.equal(cfgRes.status, 200);
    const cfgData = await cfgRes.json();
    assert.equal(cfgData.ready, true);
    assert.equal(cfgData.environment, 'sandbox');
    assert.equal(cfgData.channel, 'qris');

    let txState = 'pending';
    let lastChargedOrderId = '';
    const midTxId = `mid-tx-${randomUUID()}`;

    globalThis.fetch = async (url, init) => {
      const targetUrl = String(url);
      if (targetUrl.startsWith(`http://127.0.0.1:${port}`)) {
        return originalFetch(url, init);
      }
      if (targetUrl.endsWith('/v2/charge')) {
        const body = JSON.parse(String(init?.body || '{}'));
        lastChargedOrderId = body.transaction_details.order_id;
        return new Response(
          JSON.stringify({
            status_code: '201',
            transaction_id: midTxId,
            order_id: lastChargedOrderId,
            gross_amount: '25000.00',
            currency: 'IDR',
            payment_type: 'qris',
            transaction_status: 'pending',
            qr_string: '00020101021226680016ID.CO.MIDTRANS.WWW',
            actions: [
              {
                name: 'generate-qr-code',
                method: 'GET',
                url: `https://api.sandbox.midtrans.com/v2/qris/${midTxId}/qr-code`,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (targetUrl.includes('/v2/') && targetUrl.endsWith('/status')) {
        return new Response(
          JSON.stringify({
            status_code: txState === 'settlement' ? '200' : '201',
            transaction_id: midTxId,
            order_id: lastChargedOrderId,
            gross_amount: '25000.00',
            currency: 'IDR',
            payment_type: 'qris',
            transaction_status: txState,
            settlement_time: txState === 'settlement' ? '2026-11-18 08:05:00' : undefined,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected external fetch call: ${targetUrl}`);
    };

    const sessionId = `camsess_test_${randomUUID()}`;
    const eventId = `evt_test_${randomUUID()}`;
    createdSessionIds.push(sessionId);
    const ticket = issuePaymentTicket(sessionId, eventId);

    // Unpaid before order
    assert.equal(await hasRequiredBoothPayment(sessionId, eventId), false);

    // Create Midtrans QRIS order (even if client supplies gateway: 'DOKU', .env PAYMENT_GATEWAY wins)
    const createRes = await originalFetch(`${BASE}/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, paymentTicket: ticket, gateway: 'DOKU' }),
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.gateway, 'MIDTRANS');
    assert.equal(created.channel, 'qris');
    assert.equal(created.provider, expectedProviderForGateway('MIDTRANS'));
    assert.equal(created.status, 'PENDING');
    assert.ok(created.qrContent.includes('MIDTRANS'));
    assert.ok(created.paymentUrl.includes(midTxId));

    // Tampered webhook must be rejected
    const badNotify = await originalFetch(`${BASE}/midtrans/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: created.orderId,
        status_code: '200',
        gross_amount: '25000.00',
        signature_key: '0'.repeat(128),
      }),
    });
    assert.equal(badNotify.status, 401);

    // Valid Midtrans settlement triggers reconciliation and unlocks booth session
    txState = 'settlement';
    const validSig = createHash('sha512')
      .update(`${created.orderId}20025000.00SB-Mid-server-fixture-test`)
      .digest('hex');

    const okNotify = await originalFetch(`${BASE}/midtrans/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: created.orderId,
        status_code: '200',
        gross_amount: '25000.00',
        signature_key: validSig,
      }),
    });
    assert.equal(okNotify.status, 200);

    const statusRes = await originalFetch(`${BASE}/status/${created.orderId}`, {
      headers: { 'X-Booth-Session': sessionId },
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.status, 'PAID');
    assert.equal(statusBody.gateway, 'MIDTRANS');

    assert.equal(await hasRequiredBoothPayment(sessionId, eventId), true);
  } finally {
    server.close();
  }
});

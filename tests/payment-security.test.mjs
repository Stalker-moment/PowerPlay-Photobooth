import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express'); const jwt = require('jsonwebtoken');
const directory = mkdtempSync(path.join(tmpdir(), 'cam-payment-fixture-'));
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
writeFileSync(path.join(directory, 'fixture.key'), key);
Object.assign(process.env, { NODE_ENV: 'test', DOKU_MODE: 'sandbox', JWT_SECRET: 'disposable-session-signing-key-for-payment-tests',
  DOKU_SANDBOX_CLIENT_ID: 'fixture-client', DOKU_SANDBOX_SECRET_KEY: 'disposable-doku-secret', DOKU_SANDBOX_MERCHANT_ID: 'fixture-merchant',
  DOKU_SANDBOX_TERMINAL_ID: 'T01', DOKU_SANDBOX_POSTAL_CODE: '12345', DOKU_SANDBOX_PRIVATE_KEY_PATH: path.join(directory, 'fixture.key') });
const { prisma } = await import('../apps/api/dist/prisma.js');
const { issuePaymentTicket, hasRequiredBoothPayment } = await import('../apps/api/dist/services/boothPaymentAccess.js');
const { snapSignature } = await import('../apps/api/dist/services/doku.js');
const { default: router } = await import('../apps/api/dist/routes/payment.js');
let payment = null, writes = 0, failGenerate = false, queryOverride = {}, role = 'ADMIN', queryCount = 0;
prisma.boothSetting.findUnique = async () => ({ isPaid: true, price: 25000 });
prisma.boothPayment.findUnique = async () => payment && { ...payment };
prisma.boothPayment.create = async ({ data }) => { writes++; payment = { ...data }; return payment; };
prisma.boothPayment.update = async ({ data }) => { writes++; Object.assign(payment, data); return { ...payment }; };
prisma.boothPayment.updateMany = async ({ data }) => { writes++; Object.assign(payment, data); return { count: 1 }; };
prisma.boothPayment.findMany = async () => payment ? [payment] : [];
prisma.user.findUnique = async () => ({ id: 'fixture-admin', email: 'staff@example.invalid', role, tokenVersion: 0 });
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api-sandbox.doku.com')) return realFetch(url, options);
  if (String(url).includes('access-token')) return Response.json({ responseCode: '2007300', accessToken: 'disposable-provider-token', expiresIn: 900 });
  assert.match(options.headers['X-EXTERNAL-ID'], /^\d+$/);
  if (String(url).endsWith('qr-mpm-generate')) {
    if (failGenerate) throw new Error('fixture network failure');
    return Response.json({ responseCode: '2004700', referenceNo: 'fixture-reference', qrContent: 'fixture-not-a-payable-qr' });
  }
  queryCount++;
  return Response.json({ responseCode: '2005100', originalPartnerReferenceNo: payment.orderId, originalReferenceNo: payment.providerReference,
    latestTransactionStatus: '00', amount: { value: '25000.00', currency: 'IDR' }, ...queryOverride });
};
const app = express(); app.use(express.json()); app.use('/api/payment', router);
const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}/api/payment`;
const request = (route, body, headers = {}) => fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const sessionId = 'camsess_fixture_high_entropy_session'; const ticket = issuePaymentTicket(sessionId, 'fixture-event');
const auth = () => ({ Authorization: 'Bearer ' + jwt.sign({ userId: 'fixture-admin', email: 'staff@example.invalid', tokenVersion: 0 }, process.env.JWT_SECRET) });
test.after(() => { globalThis.fetch = realFetch; server.close(); rmSync(directory, { recursive: true }); });

test('orders need a server-issued ticket bound to the session', async () => {
  assert.equal((await request('/create-order', { sessionId })).status, 403);
  assert.equal((await request('/create-order', { sessionId: 'different', paymentTicket: ticket })).status, 403);
  assert.equal(writes, 0);
});
test('provider failure preserves the intent without a fabricated QR or duplicate order', async () => {
  failGenerate = true;
  const response = await request('/create-order', { sessionId, paymentTicket: ticket });
  assert.equal(response.status, 503); assert.equal(writes, 1); assert.equal(payment.status, 'PENDING'); assert.equal(payment.qrContent, undefined);
  const retry = await request('/create-order', { sessionId, paymentTicket: ticket }); assert.equal(retry.status, 503); assert.equal(writes, 1);
  payment = null; writes = 0;
  failGenerate = false;
});
test('server price and ticket event override client-supplied values', async () => {
  const response = await request('/create-order', { sessionId, paymentTicket: ticket, amount: 1, eventId: 'attacker-event' });
  assert.equal(response.status, 200); assert.equal(payment.amount, 25000); assert.equal(payment.eventId, 'fixture-event');
  assert.equal(payment.provider, 'DOKU_SANDBOX'); assert.equal(response.headers.get('cache-control'), 'no-store');
});
test('simulator cannot settle, and private endpoints enforce server roles', async () => {
  assert.equal((await request('/simulate/' + payment.orderId, {})).status, 410);
  assert.equal(payment.status, 'PENDING');
  assert.equal((await request('/transactions')).status, 401);
  role = 'ATTENDEE'; assert.equal((await request('/transactions', undefined, auth())).status, 403);
  assert.equal((await request('/send-receipt', { orderId: payment.orderId, email: 'fixture@example.invalid' }, auth())).status, 403);
  role = 'ADMIN'; assert.equal((await request('/readiness', undefined, auth())).status, 200);
});
test('order ID alone cannot read or trigger a provider query', async () => {
  assert.equal((await request('/status/' + payment.orderId)).status, 404); assert.equal(queryCount, 0);
});
test('unsigned notification cannot mutate a payment', async () => {
  const before = writes;
  assert.equal((await request('/notify', { originalPartnerReferenceNo: payment.orderId })).status, 401);
  assert.equal(writes, before);
});
test('stale or wrong-path signatures fail before reconciliation', async () => {
  const body = { originalPartnerReferenceNo: payment.orderId };
  for (const [stamp, signedPath] of [[new Date(Date.now() - 600000).toISOString(), '/api/payment/notify'], [new Date().toISOString(), '/different-path']]) {
    const headers = { 'x-partner-id': 'fixture-client', authorization: 'Bearer fixture-notification-token', 'x-timestamp': stamp,
      'x-signature': snapSignature('disposable-doku-secret', signedPath, 'fixture-notification-token', body, stamp) };
    const before = writes;
    assert.equal((await request('/notify', body, headers)).status, 401); assert.equal(writes, before);
  }
});
test('signed notification with mismatched provider amount cannot settle', async () => {
  queryOverride = { amount: { value: '1.00', currency: 'IDR' } };
  const body = { originalPartnerReferenceNo: payment.orderId }; const stamp = new Date().toISOString();
  const headers = { 'x-partner-id': 'fixture-client', authorization: 'Bearer fixture-notification-token', 'x-timestamp': stamp,
    'x-signature': snapSignature('disposable-doku-secret', '/api/payment/notify', 'fixture-notification-token', body, stamp) };
  assert.equal((await request('/notify', body, headers)).status, 200); assert.equal(payment.status, 'PENDING');
});
test('wrong currency, wrong reference and success text without success code cannot settle', async () => {
  const before = writes;
  for (const override of [{ amount: { value: '25000.00', currency: 'USD' } }, { originalReferenceNo: 'another-reference' }, { latestTransactionStatus: '03', transactionStatusDesc: 'success' }]) {
    payment.orderId += '-mismatch'; queryOverride = override;
    const response = await request('/status/' + payment.orderId, undefined, { 'X-Booth-Session': sessionId });
    assert.equal(response.status, 200); assert.equal((await response.json()).status, 'PENDING');
  }
  assert.equal(writes, before);
});
test('matching provider query settles once, even with duplicate notifications', async () => {
  // A separate reference avoids sleeping through the bounded query cache.
  payment.orderId += '-next'; queryOverride = {}; const body = { originalPartnerReferenceNo: payment.orderId }; const stamp = new Date().toISOString();
  const headers = { 'x-partner-id': 'fixture-client', authorization: 'Bearer fixture-notification-token', 'x-timestamp': stamp,
    'x-signature': snapSignature('disposable-doku-secret', '/api/payment/notify', 'fixture-notification-token', body, stamp) };
  const before = writes;
  assert.equal((await request('/notify', body, headers)).status, 200); assert.equal(payment.status, 'PAID');
  assert.equal((await request('/notify', body, headers)).status, 200); assert.equal(writes, before + 1);
});
test('paid-mode persistence rejects wrong event and legacy simulated payments', async () => {
  assert.equal(await hasRequiredBoothPayment(sessionId, 'fixture-event'), true);
  assert.equal(await hasRequiredBoothPayment(sessionId, 'another-event'), false);
  payment.provider = 'DOKU'; assert.equal(await hasRequiredBoothPayment(sessionId, 'fixture-event'), false);
  payment.provider = 'DOKU_PRODUCTION'; assert.equal(await hasRequiredBoothPayment(sessionId, 'fixture-event'), false);
});

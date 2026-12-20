import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'fs';
import path from 'path';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';

const { default: boothRouter } = await import('../apps/api/dist/routes/booth.js');
const { prisma } = await import('../apps/api/dist/prisma.js');
const { JWT_SECRET } = await import('../apps/api/dist/config.js');
const { expectedProviderForGateway } = await import('../apps/api/dist/services/boothPaymentAccess.js');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use('/api/booth', boothRouter);

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}/api/booth`;

test.after(async () => {
  try {
    if (orgAPrivateSessionId) {
      await prisma.boothPayment.deleteMany({ where: { sessionId: orgAPrivateSessionId } });
    }
    const ids = [publicEvent?.id, privateEventA?.id].filter(Boolean);
    if (ids.length > 0) {
      await prisma.sessionClaim.deleteMany({ where: { eventId: { in: ids } } });
      await prisma.event.deleteMany({ where: { id: { in: ids } } });
    }
    const userIds = [orgA?.id, orgB?.id].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } catch (err) {
    console.error('Test cleanup error:', err);
  } finally {
    server.close();
    await prisma.$disconnect();
  }
});

// Fixtures
const suffix = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
let orgA, orgB;
let publicEvent, privateEventA;
let tokenOrgA = '';
let tokenOrgB = '';

test.before(async () => {
  // Create test organizers
  orgA = await prisma.user.create({
    data: {
      name: `Org A ${suffix}`,
      email: `orga_${suffix}@lifecycle.test.local`,
      role: 'ORGANIZER',
      tokenVersion: 1,
    },
  });
  orgB = await prisma.user.create({
    data: {
      name: `Org B ${suffix}`,
      email: `orgb_${suffix}@lifecycle.test.local`,
      role: 'ORGANIZER',
      tokenVersion: 1,
    },
  });

  tokenOrgA = jwt.sign({ userId: orgA.id, email: orgA.email, role: 'ORGANIZER', tokenVersion: 1 }, JWT_SECRET);
  tokenOrgB = jwt.sign({ userId: orgB.id, email: orgB.email, role: 'ORGANIZER', tokenVersion: 1 }, JWT_SECRET);

  // Create public event
  publicEvent = await prisma.event.create({
    data: {
      title: `Public Event ${suffix}`,
      slug: `public-evt-${suffix}`,
      organizerId: orgA.id,
      isPublic: true,
      accessMode: 'PUBLIC',
      date: new Date(),
    },
  });

  // Create private event owned by Org A
  privateEventA = await prisma.event.create({
    data: {
      title: `Private Event A ${suffix}`,
      slug: `private-evt-${suffix}`,
      organizerId: orgA.id,
      isPublic: false,
      accessMode: 'INVITED_ONLY',
      date: new Date(),
    },
  });
});

test('1. Anonymous user can start booth session for public event', async () => {
  const res = await fetch(`${BASE}/session/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventSlug: publicEvent.slug }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.sessionId.startsWith('camsess_'));
});

test('2. Anonymous user cannot start booth session for private event (403 Forbidden)', async () => {
  const res = await fetch(`${BASE}/session/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventSlug: privateEventA.slug }),
  });
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.match(data.error, /akses ditolak/i);
});

test('3. Non-owner Organizer B cannot start booth session for Org A private event (403 Forbidden)', async () => {
  const res = await fetch(`${BASE}/session/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgB}`,
    },
    body: JSON.stringify({ eventSlug: privateEventA.slug }),
  });
  assert.equal(res.status, 403);
});

let orgAPrivateSessionId = '';

test('4. Event Owner Org A can start booth session for their own private event', async () => {
  const res = await fetch(`${BASE}/session/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({ eventSlug: privateEventA.slug }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  orgAPrivateSessionId = data.sessionId;
});

test('5. Finalize payload exceeding upload budget is rejected with 413 Payload Too Large', async () => {
  // 52MB string exceeds MAX_STRIP_SIZE (50MB)
  const hugePayload = 'data:image/png;base64,' + 'A'.repeat(52 * 1024 * 1024);
  const res = await fetch(`${BASE}/session/finalize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({
      sessionId: orgAPrivateSessionId,
      eventSlug: privateEventA.slug,
      finalStripBase64: hugePayload,
    }),
  });
  assert.equal(res.status, 413);
  const text = await res.text();
  assert.match(text, /too large|payload|melebihi/i);
});

test('6. Finalize payload with invalid file signature (non-PNG) is rejected with 400 Bad Request', async () => {
  const fakePayload = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD...';
  const res = await fetch(`${BASE}/session/finalize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({
      sessionId: orgAPrivateSessionId,
      eventSlug: privateEventA.slug,
      finalStripBase64: fakePayload,
    }),
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /format berkas.*png/i);
});

test('7. Finalize payload with excessive raw takes (> 20) is rejected with 413', async () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const excessiveTakes = Array.from({ length: 22 }, () => ({
    slot: 1,
    stillBase64: validPng,
  }));

  const res = await fetch(`${BASE}/session/finalize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({
      sessionId: orgAPrivateSessionId,
      eventSlug: privateEventA.slug,
      finalStripBase64: validPng,
      rawTakes: excessiveTakes,
    }),
  });
  assert.equal(res.status, 413);
  const data = await res.json();
  assert.match(data.error, /melebihi batas maksimum/i);
});

test('8. Legitimate finalize saves session and produces cryptographic claim token', async () => {
  const setting = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
  const gw = setting?.paymentGateway === 'DOKU' ? 'DOKU' : 'MIDTRANS';
  await prisma.boothPayment.upsert({
    where: { sessionId: orgAPrivateSessionId },
    update: { status: 'PAID', provider: expectedProviderForGateway(gw), eventId: privateEventA.id, amount: 25000, currency: 'IDR' },
    create: {
      sessionId: orgAPrivateSessionId,
      eventId: privateEventA.id,
      orderId: `TEST-${suffix}`,
      amount: 25000,
      currency: 'IDR',
      status: 'PAID',
      provider: expectedProviderForGateway(gw),
      paidAt: new Date(),
    },
  });
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const res = await fetch(`${BASE}/session/finalize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({
      sessionId: orgAPrivateSessionId,
      eventSlug: privateEventA.slug,
      finalStripBase64: validPng,
      rawTakes: [{ slot: 1, stillBase64: validPng }],
    }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.claimToken);
});

test('9. Finalize idempotency: Re-submitting an already finalized session is rejected with 409 Conflict', async () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const res = await fetch(`${BASE}/session/finalize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: JSON.stringify({
      sessionId: orgAPrivateSessionId,
      eventSlug: privateEventA.slug,
      finalStripBase64: validPng,
    }),
  });
  assert.equal(res.status, 409);
  const data = await res.json();
  assert.match(data.error, /sudah disimpan/i);
});


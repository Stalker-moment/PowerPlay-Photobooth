import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
import { prisma } from '../apps/api/dist/prisma.js';
import { JWT_SECRET } from '../apps/api/dist/config.js';

const API_BASE = 'http://127.0.0.1:4000/api';
const BRIDGE_BASE = 'http://127.0.0.1:8765';

describe('PP-ADMIN & Hardware Operations Verification Suite', () => {
  let adminToken;
  let organizerToken;
  let attendeeToken;
  let adminUser;
  let orgUser;
  let attendeeUser;
  let testEvent;

  before(async () => {
    const timestamp = Date.now();

    adminUser = await prisma.user.create({
      data: {
        email: `admin-ops-${timestamp}@example.com`,
        name: 'Admin Ops',
        role: 'ADMIN',
        isEmailVerified: true,
      },
    });
    adminToken = jwt.sign({ userId: adminUser.id, email: adminUser.email, role: adminUser.role, tokenVersion: adminUser.tokenVersion }, JWT_SECRET);

    orgUser = await prisma.user.create({
      data: {
        email: `org-ops-${timestamp}@example.com`,
        name: 'Org Ops',
        role: 'ORGANIZER',
        isEmailVerified: true,
      },
    });
    organizerToken = jwt.sign({ userId: orgUser.id, email: orgUser.email, role: orgUser.role, tokenVersion: orgUser.tokenVersion }, JWT_SECRET);

    attendeeUser = await prisma.user.create({
      data: {
        email: `attendee-ops-${timestamp}@example.com`,
        name: 'Attendee Ops',
        role: 'ATTENDEE',
        isEmailVerified: true,
      },
    });
    attendeeToken = jwt.sign({ userId: attendeeUser.id, email: attendeeUser.email, role: attendeeUser.role, tokenVersion: attendeeUser.tokenVersion }, JWT_SECRET);

    testEvent = await prisma.event.create({
      data: {
        title: `Admin Ops Event ${timestamp}`,
        slug: `admin-ops-${timestamp}`,
        organizerId: orgUser.id,
        isPublic: true,
        accessMode: 'PUBLIC',
      },
    });
  });

  after(async () => {
    try {
      if (testEvent) await prisma.event.delete({ where: { id: testEvent.id } }).catch(() => {});
      if (adminUser) await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
      if (orgUser) await prisma.user.delete({ where: { id: orgUser.id } }).catch(() => {});
      if (attendeeUser) await prisma.user.delete({ where: { id: attendeeUser.id } }).catch(() => {});
    } catch {}
  });

  it('1. Rejects unauthenticated or non-admin attempts to update booth settings', async () => {
    const resAnon = await fetch(`${API_BASE}/booth/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ captureDuration: 45 }),
    });
    assert.equal(resAnon.status, 401);

    const resAttendee = await fetch(`${API_BASE}/booth/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendeeToken}`,
      },
      body: JSON.stringify({ captureDuration: 45 }),
    });
    assert.equal(resAttendee.status, 403);
  });

  it('2. Enforces numeric boundary checks on station settings', async () => {
    const res = await fetch(`${API_BASE}/booth/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ captureDuration: 9999 }),
    });
    assert.equal(res.status, 400);
  });

  it('3. Persists durable station settings into PostgreSQL and re-reads cleanly', async () => {
    const payload = {
      mode: 'MODEL_2',
      captureDuration: 75,
      stylingDuration: 150,
      autoBurstInterval: 5,
      printerCopies: 3,
      silentPrintEnabled: true,
    };

    const updateRes = await fetch(`${API_BASE}/booth/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload),
    });
    assert.equal(updateRes.status, 200);
    const updateData = await updateRes.json();
    assert.equal(updateData.success, true);
    assert.equal(updateData.settings.mode, 'MODEL_2');
    assert.equal(updateData.settings.captureDuration, 75);
    assert.equal(updateData.settings.stylingDuration, 150);
    assert.equal(updateData.settings.printerCopies, 3);

    // Verify GET endpoint returns the durably stored settings
    const getRes = await fetch(`${API_BASE}/booth/settings`);
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.equal(getData.mode, 'MODEL_2');
    assert.equal(getData.captureDuration, 75);
    assert.equal(getData.printerCopies, 3);
  });

  it('4. Rejects print-job requests without authorized operator session', async () => {
    const resAnon = await fetch(`${API_BASE}/booth/print-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'camsess_mock_test_123', copies: 2 }),
    });
    assert.equal(resAnon.status, 401);

    const resAttendee = await fetch(`${API_BASE}/booth/print-job`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendeeToken}`,
      },
      body: JSON.stringify({ sessionId: 'camsess_mock_test_123', copies: 2 }),
    });
    assert.equal(resAttendee.status, 403);
  });

  it('5. Authorizes reprint for an existing session and tracks audit count in metadata', async () => {
    const sessionId = `camsess_${Date.now()}_rep1234567890abcdef1234567890abcdef12345678`;
    const token = 'tok_reprint_' + Date.now();
    const tokenHash = (await import('crypto')).default.createHash('sha256').update(token).digest('hex');

    const claim = await prisma.sessionClaim.create({
      data: {
        eventId: testEvent.id,
        tokenHash,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 86400000),
        metadata: {
          sessionId,
          mode: 'MODEL_1',
          layout: '4-cut',
          style: 'signature',
          printCount: 1,
        },
      },
    });

    const printRes = await fetch(`${API_BASE}/booth/print-job`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${organizerToken}`,
      },
      body: JSON.stringify({ sessionId, copies: 2 }),
    });
    assert.equal(printRes.status, 200);
    const printData = await printRes.json();
    assert.equal(printData.success, true);
    assert.equal(printData.sessionId, sessionId);
    assert.equal(printData.copies, 2);
    assert.equal(printData.printCount, 3); // 1 initial + 2 reprint = 3

    // Verify metadata updated in database
    const updatedClaim = await prisma.sessionClaim.findUnique({ where: { id: claim.id } });
    assert.equal(updatedClaim.metadata.printCount, 3);

    // Cleanup claim
    await prisma.sessionClaim.delete({ where: { id: claim.id } }).catch(() => {});
  });

  it('6. Hardware bridge exposes camera device enumeration and capability flags', async () => {
    const res = await fetch(`${BRIDGE_BASE}/api/camera/devices`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.devices));
    assert.ok(data.devices.length >= 1);

    const firstDevice = data.devices[0];
    assert.ok(firstDevice.id);
    assert.ok(firstDevice.name);
    assert.ok(firstDevice.adapter);
    assert.equal(typeof firstDevice.can_live_view, 'boolean');
    assert.equal(typeof firstDevice.can_capture_high_res, 'boolean');
    assert.equal(typeof firstDevice.supports_burst, 'boolean');
  });

  it('7. Hardware bridge exposes detected OS printer spoolers', async () => {
    const res = await fetch(`${BRIDGE_BASE}/api/print/status`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'READY');
    assert.ok(Array.isArray(data.available));
    assert.ok(data.available.length >= 1);
  });
});

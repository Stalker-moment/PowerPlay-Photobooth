import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
import { prisma } from '../apps/api/dist/prisma.js';
import { JWT_SECRET } from '../apps/api/dist/config.js';

const API_BASE = 'http://127.0.0.1:4000/api';

describe('PP-GALLERY & Lead Verification Suite', () => {
  let adminToken;
  let organizerToken;
  let attendeeIncompleteToken;
  let attendeeCompleteToken;

  let testEvent;
  let privateEvent;
  let testUserIncomplete;
  let testUserComplete;

  before(async () => {
    // 1. Create unique disposable test users
    const timestamp = Date.now();

    // Admin
    const adminUser = await prisma.user.create({
      data: {
        email: `gallery-admin-${timestamp}@example.com`,
        name: 'Gallery Admin',
        role: 'ADMIN',
        isEmailVerified: true,
      },
    });
    adminToken = jwt.sign({ userId: adminUser.id, email: adminUser.email, role: adminUser.role, tokenVersion: adminUser.tokenVersion }, JWT_SECRET);

    // Organizer
    const orgUser = await prisma.user.create({
      data: {
        email: `gallery-org-${timestamp}@example.com`,
        name: 'Gallery Organizer',
        role: 'ORGANIZER',
        isEmailVerified: true,
      },
    });
    organizerToken = jwt.sign({ userId: orgUser.id, email: orgUser.email, role: orgUser.role, tokenVersion: orgUser.tokenVersion }, JWT_SECRET);

    // Incomplete attendee (missing phoneNumber)
    testUserIncomplete = await prisma.user.create({
      data: {
        email: `attendee-incomplete-${timestamp}@example.com`,
        name: 'Incomplete User',
        phoneNumber: null,
        role: 'ATTENDEE',
        hasScannedFace: true,
      },
    });
    attendeeIncompleteToken = jwt.sign({ userId: testUserIncomplete.id, email: testUserIncomplete.email, role: testUserIncomplete.role, tokenVersion: testUserIncomplete.tokenVersion }, JWT_SECRET);

    // Complete attendee
    testUserComplete = await prisma.user.create({
      data: {
        email: `attendee-complete-${timestamp}@example.com`,
        name: 'Complete User',
        phoneNumber: '08123456789',
        role: 'ATTENDEE',
        hasScannedFace: true,
      },
    });
    attendeeCompleteToken = jwt.sign({ userId: testUserComplete.id, email: testUserComplete.email, role: testUserComplete.role, tokenVersion: testUserComplete.tokenVersion }, JWT_SECRET);

    // Grant FACE_ENROLLMENT consent to complete user
    await prisma.consentRecord.create({
      data: {
        userId: testUserComplete.id,
        purpose: 'FACE_ENROLLMENT',
        granted: true,
        grantedAt: new Date(),
      },
    });

    // 2. Create public and private events
    testEvent = await prisma.event.create({
      data: {
        title: `Public Gallery Event ${timestamp}`,
        slug: `pub-gal-evt-${timestamp}`,
        organizerId: orgUser.id,
        isPublic: true,
        accessMode: 'PUBLIC',
      },
    });

    privateEvent = await prisma.event.create({
      data: {
        title: `Private Gallery Event ${timestamp}`,
        slug: `priv-gal-evt-${timestamp}`,
        organizerId: orgUser.id,
        isPublic: false,
        accessMode: 'PRIVATE',
      },
    });
  });

  after(async () => {
    // Clean up disposable records
    try {
      if (testEvent) await prisma.event.delete({ where: { id: testEvent.id } }).catch(() => {});
      if (privateEvent) await prisma.event.delete({ where: { id: privateEvent.id } }).catch(() => {});
      if (testUserIncomplete) await prisma.user.delete({ where: { id: testUserIncomplete.id } }).catch(() => {});
      if (testUserComplete) await prisma.user.delete({ where: { id: testUserComplete.id } }).catch(() => {});
    } catch {}
  });

  it('1. Rejects face search when participant profile details are incomplete (event-scoped)', async () => {
    const res = await fetch(`${API_BASE}/events/${testEvent.slug}/my-media?userId=${testUserIncomplete.id}`, {
      headers: { Authorization: `Bearer ${attendeeIncompleteToken}` },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.code, 'PROFILE_REQUIRED');
  });

  it('2. Rejects face search when participant profile details are incomplete (global /my-media)', async () => {
    const res = await fetch(`${API_BASE}/media/my-media`, {
      headers: { Authorization: `Bearer ${attendeeIncompleteToken}` },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.code, 'PROFILE_REQUIRED');
  });

  it('3. Allows face search query when participant details are complete', async () => {
    const res = await fetch(`${API_BASE}/events/${testEvent.slug}/my-media?userId=${testUserComplete.id}`, {
      headers: { Authorization: `Bearer ${attendeeCompleteToken}` },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.eventSlug, testEvent.slug);
  });

  it('4. Rejects face search when FACE_ENROLLMENT consent is revoked', async () => {
    // Revoke consent
    await prisma.consentRecord.updateMany({
      where: { userId: testUserComplete.id, purpose: 'FACE_ENROLLMENT' },
      data: { revokedAt: new Date() },
    });

    const res = await fetch(`${API_BASE}/events/${testEvent.slug}/my-media?userId=${testUserComplete.id}`, {
      headers: { Authorization: `Bearer ${attendeeCompleteToken}` },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.consentRevoked, true);

    // Re-grant consent for subsequent checks
    await prisma.consentRecord.create({
      data: {
        userId: testUserComplete.id,
        purpose: 'FACE_ENROLLMENT',
        granted: true,
        grantedAt: new Date(),
      },
    });
  });

  it('5. Protects private event permalink media from unauthorized attendees', async () => {
    const res = await fetch(`${API_BASE}/events/${privateEvent.slug}`, {
      headers: { Authorization: `Bearer ${attendeeCompleteToken}` },
    });
    assert.equal(res.status, 403);
  });

  it('6. Allows event owner and admin to access private event details', async () => {
    const resOrg = await fetch(`${API_BASE}/events/${privateEvent.slug}`, {
      headers: { Authorization: `Bearer ${organizerToken}` },
    });
    assert.equal(resOrg.status, 200);

    const resAdmin = await fetch(`${API_BASE}/events/${privateEvent.slug}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(resAdmin.status, 200);
  });

  it('7. Records consent version and timestamp when unlocking a booth session', async () => {
    // Create disposable claim
    const sessionId = `camsess_${Date.now()}_a1b2c3d4e5f60718293a4b5c6d7e8f901234567890abcdef`;
    const token = 'tok_test_gallery_unlock_' + Date.now();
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
        },
      },
    });

    const unlockRes = await fetch(`${API_BASE}/booth/session/${token}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Lead Attendee',
        phone: '081298765432',
        email: 'lead.attendee@example.com',
        gender: 'Laki-laki',
      }),
    });
    assert.equal(unlockRes.status, 200);
    const unlockData = await unlockRes.json();
    assert.equal(unlockData.success, true);
    assert.equal(unlockData.isUnlocked, true);
    assert.equal(unlockData.lead.consentVersion, '2026.1');
    assert.ok(unlockData.lead.consentTimestamp);

    // 8. Lead report endpoint returns consentVersion & consentTimestamp in JSON
    const leadsRes = await fetch(`${API_BASE}/booth/leads/${testEvent.id}`, {
      headers: { Authorization: `Bearer ${organizerToken}` },
    });
    assert.equal(leadsRes.status, 200);
    const leadsData = await leadsRes.json();
    assert.ok(leadsData.leads.length >= 1);
    const matchingLead = leadsData.leads.find((l) => l.sessionId === sessionId);
    assert.ok(matchingLead, 'Unlocked session must be present in organizer leads');
    assert.equal(matchingLead.consentVersion, '2026.1');
    assert.ok(matchingLead.consentTimestamp);

    // 9. Lead CSV export includes consent version and consent timestamp columns
    const csvRes = await fetch(`${API_BASE}/booth/leads/${testEvent.id}?format=csv`, {
      headers: { Authorization: `Bearer ${organizerToken}` },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Versi Persetujuan'));
    assert.ok(csvText.includes('Waktu Persetujuan'));
    assert.ok(csvText.includes('2026.1'));

    // Cleanup claim
    await prisma.sessionClaim.delete({ where: { id: claim.id } }).catch(() => {});
  });
});

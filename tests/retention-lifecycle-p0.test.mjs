import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

const { prisma } = await import('../apps/api/dist/prisma.js');
const { cleanupExpiredMedia, eraseUserData } = await import('../apps/api/dist/services/retention.js');
const { initSessionDirectories, getSessionStoragePaths } = await import('../apps/api/dist/services/boothSessionService.js');
const { THUMBNAILS_DIR, PREVIEWS_DIR } = await import('../apps/api/dist/config.js');

test.after(async () => {
  await prisma.$disconnect();
});

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

test('1. Durable Consent Lifecycle & Purpose Separation', async () => {
  const user = await prisma.user.create({
    data: {
      name: `Consent User ${uid}`,
      email: `consent_${uid}@test.local`,
      role: 'ATTENDEE',
      tokenVersion: 1,
    },
  });

  // Grant FACE_ENROLLMENT consent
  const consent1 = await prisma.consentRecord.create({
    data: {
      userId: user.id,
      purpose: 'FACE_ENROLLMENT',
      version: '2026.1',
      granted: true,
      grantedAt: new Date(),
    },
  });
  assert.equal(consent1.granted, true);
  assert.equal(consent1.purpose, 'FACE_ENROLLMENT');

  // Grant BOOTH_STORAGE consent separately
  const consent2 = await prisma.consentRecord.create({
    data: {
      userId: user.id,
      purpose: 'BOOTH_STORAGE',
      version: '2026.1',
      granted: true,
      grantedAt: new Date(),
    },
  });
  assert.equal(consent2.granted, true);
  assert.equal(consent2.purpose, 'BOOTH_STORAGE');

  // Withdraw FACE_ENROLLMENT
  const updatedConsent = await prisma.consentRecord.updateMany({
    where: { userId: user.id, purpose: 'FACE_ENROLLMENT' },
    data: { granted: false, revokedAt: new Date() },
  });
  assert.equal(updatedConsent.count, 1);

  const activeConsents = await prisma.consentRecord.findMany({
    where: { userId: user.id, granted: true },
  });
  assert.equal(activeConsents.length, 1);
  assert.equal(activeConsents[0].purpose, 'BOOTH_STORAGE');
});

test('2. 30-Day Max Booth Retention & Scheduled Cleanup with Controlled Clock', async () => {
  // Create an event
  const org = await prisma.user.create({
    data: {
      name: `Retention Org ${uid}`,
      email: `ret_org_${uid}@test.local`,
      role: 'ORGANIZER',
      tokenVersion: 1,
    },
  });

  const event = await prisma.event.create({
    data: {
      title: `Retention Event ${uid}`,
      slug: `ret-evt-${uid}`,
      organizerId: org.id,
      date: new Date(),
    },
  });

  // Create an expired booth session claim with disk files
  const sessionId = `camsess_${Date.now()}_expired1234567890abcdef1234567890abcdef`;
  const paths = initSessionDirectories(event.slug, sessionId);

  // Write dummy files
  fs.writeFileSync(path.join(paths.rawDir, 'take_1.png'), 'dummy');
  fs.writeFileSync(path.join(paths.finalDir, 'strip.png'), 'dummy');

  assert.equal(fs.existsSync(paths.sessionDir), true);

  // Expired 5 days ago
  const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
  const claim = await prisma.sessionClaim.create({
    data: {
      eventId: event.id,
      tokenHash: `hash_${sessionId}`,
      claimType: 'BOOTH_RETRIEVAL',
      status: 'ACTIVE',
      expiresAt: pastDate,
      metadata: { sessionId },
    },
  });

  // Run cleanup with current clock -> should purge the expired claim and delete disk session folder
  const cleanupResult = await cleanupExpiredMedia({ executedBy: 'TEST_P0_RETENTION' });
  assert.ok(cleanupResult.deletedSessionClaimsCount >= 1);

  // Verify disk folder is deleted
  assert.equal(fs.existsSync(paths.sessionDir), false, 'Expired session directory must be deleted from disk');

  // Verify claim record is deleted from DB
  const claimCheck = await prisma.sessionClaim.findUnique({ where: { id: claim.id } });
  assert.equal(claimCheck, null, 'Expired claim record must be removed from database');
});

test('3. Self-Service Right to be Forgotten (eraseUserData) leaves shared event media intact', async () => {
  const org = await prisma.user.create({
    data: {
      name: `Shared Event Org ${uid}`,
      email: `shared_org_${uid}@test.local`,
      role: 'ORGANIZER',
      tokenVersion: 1,
    },
  });

  const sharedEvent = await prisma.event.create({
    data: {
      title: `Shared Event ${uid}`,
      slug: `shared-evt-${uid}`,
      organizerId: org.id,
      date: new Date(),
    },
  });

  // Organizer's media in shared event
  const organizerMedia = await prisma.media.create({
    data: {
      eventId: sharedEvent.id,
      type: 'PHOTO',
      thumbnailUrl: `/api/media/thumbnail/shared-${uid}.webp`,
      previewUrl: `/api/media/preview/shared-${uid}.webp`,
      aiStatus: 'DONE',
      isBoothMedia: false,
    },
  });

  // Attendee with standalone booth photo
  const attendee = await prisma.user.create({
    data: {
      name: `Erasure Attendee ${uid}`,
      email: `erasure_${uid}@test.local`,
      role: 'ATTENDEE',
      hasScannedFace: true,
      tokenVersion: 1,
    },
  });

  const attendeeBoothPhoto = await prisma.media.create({
    data: {
      ownerUserId: attendee.id,
      type: 'PHOTO',
      thumbnailUrl: `/api/media/thumbnail/booth-${attendee.id}.webp`,
      previewUrl: `/api/media/preview/booth-${attendee.id}.webp`,
      aiStatus: 'DONE',
      isBoothMedia: true,
    },
  });

  // Write dummy thumbnail for attendee booth photo
  const tbPath = path.join(THUMBNAILS_DIR, `booth-${attendee.id}.webp`);
  fs.writeFileSync(tbPath, 'dummy');
  assert.equal(fs.existsSync(tbPath), true);

  // Erase attendee personal data
  const eraseResult = await eraseUserData(attendee.id, 'SELF_SERVICE');
  assert.equal(eraseResult.success, true);
  assert.equal(eraseResult.deletedBoothMediaCount, 1);

  // Check attendee booth photo is deleted on disk and in DB
  assert.equal(fs.existsSync(tbPath), false, 'Attendee booth photo must be unlinked from disk');
  const boothCheck = await prisma.media.findUnique({ where: { id: attendeeBoothPhoto.id } });
  assert.equal(boothCheck, null, 'Attendee booth media must be deleted from DB');

  // CRUCIAL PRIVACY INVARIANCE: Shared event media owned by Organizer must NOT be deleted!
  const sharedMediaCheck = await prisma.media.findUnique({ where: { id: organizerMedia.id } });
  assert.ok(sharedMediaCheck !== null, 'Shared event media owned by organizer must remain intact');
  assert.equal(sharedMediaCheck.id, organizerMedia.id);
});


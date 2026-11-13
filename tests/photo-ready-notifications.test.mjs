import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../apps/api/dist/prisma.js';

const API_BASE = 'http://localhost:4000';

const VEC = '[' + Array(512).fill('0.04419').join(',') + ']';

async function enrollTestFace(userId, mediaId) {
  await prisma.$executeRawUnsafe(`UPDATE users SET has_scanned_face = true, face_embedding = '${VEC}'::vector WHERE id = '${userId}'`);
  await prisma.$executeRawUnsafe(`INSERT INTO media_faces (media_id, embedding) VALUES (${mediaId}, '${VEC}'::vector)`);
  await prisma.media.update({ where: { id: mediaId }, data: { aiStatus: 'DONE' } });
}

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgData = {
  name: `Org Notif ${uid}`,
  email: `org_notif_${uid}@cam-test.local`,
  password: 'Password123!',
};

const aliceData = {
  name: `Alice Notif ${uid}`,
  email: `alice_notif_${uid}@cam-test.local`,
  password: 'Password123!',
};

const bobData = {
  name: `Bob Notif ${uid}`,
  email: `bob_notif_${uid}@cam-test.local`,
  password: 'Password123!',
};

const charlieData = {
  name: `Charlie Notif ${uid}`,
  email: `charlie_notif_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrg = '';
let userOrg = null;

let tokenAlice = '';
let userAlice = null;

let tokenBob = '';
let userBob = null;

let tokenCharlie = '';
let userCharlie = null;

let eventA = null;
let eventPrivateB = null;

let photoA1Id = null;
let photoA2Id = null;
let photoPrivId = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Org, Alice (verified), Bob, Charlie (unverified), create events & media', async () => {
  // Reset any leftover scanned face embeddings from previous test suites on mock test accounts
  try {
    await prisma.$executeRawUnsafe(`UPDATE users SET has_scanned_face = false, face_embedding = NULL WHERE email LIKE '%_notif_%@cam-test.local'`);
  } catch {}

  // 1. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'notifications' },
    body: JSON.stringify(orgData),
  });
  assert.equal(resOrg.status, 201);
  const dataOrg = await resOrg.json();
  tokenOrg = dataOrg.token;
  userOrg = dataOrg.user;

  const resRoleOrg = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ userId: userOrg.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleOrg.status, 200);

  // 2. Alice (Mark email verified in db fixture)
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'notifications' },
    body: JSON.stringify(aliceData),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  await prisma.user.update({
    where: { id: userAlice.id },
    data: { isEmailVerified: true },
  });

  // 3. Bob
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'notifications' },
    body: JSON.stringify(bobData),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;

  // 4. Charlie (unverified email)
  const resCharlie = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'notifications' },
    body: JSON.stringify(charlieData),
  });
  assert.equal(resCharlie.status, 201);
  const dataCharlie = await resCharlie.json();
  tokenCharlie = dataCharlie.token;
  userCharlie = dataCharlie.user;

  // 5. Create Public Event A
  const resEvA = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Festival Event A ${uid}`,
      description: 'Public festival for notification testing',
      date: '2026-11-28',
      location: 'Bandung',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvA.status, 201);
  eventA = (await resEvA.json()).event;

  // 6. Create Private Invited-Only Event B
  const resEvB = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `VIP Gala Event B ${uid}`,
      description: 'Private gala for permission checking',
      date: '2026-11-29',
      location: 'Jakarta',
      isPublic: false,
      accessMode: 'INVITED_ONLY',
    }),
  });
  assert.equal(resEvB.status, 201);
  eventPrivateB = (await resEvB.json()).event;

  // 7. Upload Photo 1 and Photo 2 to Event A
  const boundary = '----WebKitFormBoundaryNotifTest' + uid;
  const bodyBuffer1 = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photos"; filename="p1.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    ONE_PIXEL_PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resUp1 = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUp1.status, 201);
  photoA1Id = (await resUp1.json()).items[0].id;

  const resUp2 = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUp2.status, 201);
  photoA2Id = (await resUp2.json()).items[0].id;

  // 8. Upload Photo to Private Event B
  const resUpPriv = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUpPriv.status, 201);
  photoPrivId = (await resUpPriv.json()).items[0].id;
});

test('1. Consent Verification: Only users with active FACE_ENROLLMENT consent receive match notifications', async () => {
  // Alice grants FACE_ENROLLMENT consent
  const resConsentAlice = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: true }),
  });
  assert.equal(resConsentAlice.status, 200);

  // Bob explicitly revokes FACE_ENROLLMENT consent
  const resConsentBob = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: false }),
  });
  assert.equal(resConsentBob.status, 200);

  // Enroll Alice's synthetic face on photoA1 and photoA2
  await enrollTestFace(userAlice.id, photoA1Id);
  await enrollTestFace(userAlice.id, photoA2Id);

  // Enroll Bob's face on photoA1 as well
  await enrollTestFace(userBob.id, photoA1Id);

  // Trigger match notification evaluation for Event A
  const resTrigger = await fetch(`${API_BASE}/api/notifications/events/${eventA.slug}/trigger-matches`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: JSON.stringify({ mediaIds: [photoA1Id, photoA2Id] }),
  });
  assert.equal(resTrigger.status, 200);
  const dataTrigger = await resTrigger.json();

  assert.equal(dataTrigger.success, true);
  assert.equal(dataTrigger.notificationsCreated, 1, 'Only 1 notification created for Alice');
  assert.ok(dataTrigger.recipientUserIds.includes(userAlice.id));
  assert.equal(dataTrigger.recipientUserIds.includes(userBob.id), false, 'Bob should not receive notification due to revoked consent');
});

test('2. Batching and Deduplication: Groups candidate matches into a single notification without duplicates', async () => {
  // Alice queries her notifications
  const resNotifs = await fetch(`${API_BASE}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resNotifs.status, 200);
  const dataNotifs = await resNotifs.json();

  assert.equal(dataNotifs.notifications.length, 1);
  const notif = dataNotifs.notifications[0];

  // Verify batching: 2 photos grouped in 1 notification
  assert.equal(notif.type, 'PHOTO_MATCH_BATCH');
  assert.match(notif.title, /2 new photo candidates/i);
  assert.match(notif.message, /2 candidate photos matching your face/i);
  assert.equal(notif.activeMediaCount, 2);

  // Re-trigger candidate matching with the exact same media items
  const resReTrigger = await fetch(`${API_BASE}/api/notifications/events/${eventA.slug}/trigger-matches`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: JSON.stringify({ mediaIds: [photoA1Id, photoA2Id] }),
  });
  assert.equal(resReTrigger.status, 200);
  const dataReTrigger = await resReTrigger.json();

  // Deduplication guarantee: should NOT create duplicate notifications
  assert.equal(dataReTrigger.notificationsCreated, 0, 'Deduplication must prevent duplicate notifications for already-notified media');
});

test('3. In-App Notification Lifecycle: Unread count, Mark as Read, and Read-All', async () => {
  // 3a. Check unread count
  const resCount1 = await fetch(`${API_BASE}/api/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resCount1.status, 200);
  const dataCount1 = await resCount1.json();
  assert.equal(dataCount1.unreadCount, 1);

  // 3b. Fetch notifications list
  const resNotifs = await fetch(`${API_BASE}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataNotifs = await resNotifs.json();
  const notifId = dataNotifs.notifications[0].id;
  assert.equal(dataNotifs.notifications[0].isRead, false);

  // 3c. Mark single notification as read
  const resRead = await fetch(`${API_BASE}/api/notifications/${notifId}/read`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resRead.status, 200);

  // 3d. Unread count drops to 0
  const resCount2 = await fetch(`${API_BASE}/api/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataCount2 = await resCount2.json();
  assert.equal(dataCount2.unreadCount, 0);

  // 3e. Mark all as read works cleanly
  const resReadAll = await fetch(`${API_BASE}/api/notifications/read-all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resReadAll.status, 200);
});

test('4. Email Notification Preferences and Verified Email Enforcement', async () => {
  // 4a. Charlie (unverified email) tries to enable email notifications -> 400 Bad Request
  const resCharliePref = await fetch(`${API_BASE}/api/notifications/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenCharlie}` },
    body: JSON.stringify({ emailNotificationsEnabled: true }),
  });
  assert.equal(resCharliePref.status, 400);
  const dataCharliePref = await resCharliePref.json();
  assert.match(dataCharliePref.error, /not verified/i);

  // 4b. Alice (verified email) enables email notifications -> 200 OK
  const resAlicePref = await fetch(`${API_BASE}/api/notifications/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ emailNotificationsEnabled: true }),
  });
  assert.equal(resAlicePref.status, 200);
  const dataAlicePref = await resAlicePref.json();
  assert.equal(dataAlicePref.preferences.emailNotificationsEnabled, true);
  assert.ok(dataAlicePref.preferences.unsubscribeToken, 'Unsubscribe token must be generated');
});

test('5. Public One-Click Unsubscribe via Opaque Token', async () => {
  // Get Alice's unsubscribe token
  const resGetPref = await fetch(`${API_BASE}/api/notifications/preferences`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resGetPref.status, 200);
  const { preferences } = await resGetPref.json();
  const token = preferences.unsubscribeToken;
  assert.ok(token);

  // Public POST to /unsubscribe (no auth headers required)
  const resUnsub = await fetch(`${API_BASE}/api/notifications/unsubscribe?token=${token}`, {
    method: 'POST',
  });
  assert.equal(resUnsub.status, 200);
  const dataUnsub = await resUnsub.json();
  assert.equal(dataUnsub.success, true);
  assert.match(dataUnsub.message, /successfully unsubscribed/i);

  // Verify emailNotificationsEnabled is now false
  const resVerify = await fetch(`${API_BASE}/api/notifications/preferences`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataVerify = await resVerify.json();
  assert.equal(dataVerify.preferences.emailNotificationsEnabled, false);

  // Calling with invalid token returns 400
  const resInvalid = await fetch(`${API_BASE}/api/notifications/unsubscribe?token=non_existent_token_xyz`, {
    method: 'POST',
  });
  assert.equal(resInvalid.status, 400);
});

test('6. Permission and Retention Checks at Send Time and View Time', async () => {
  // 6a. Send-time permission check:
  // Alice is NOT a member of Private Event B.
  // Index Alice's face on photoPrivId in Event B.
  await enrollTestFace(userAlice.id, photoPrivId);

  // Trigger match evaluation for Private Event B
  const resTriggerB = await fetch(`${API_BASE}/api/notifications/events/${eventPrivateB.slug}/trigger-matches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ mediaIds: [photoPrivId] }),
  });
  assert.equal(resTriggerB.status, 200);
  const dataTriggerB = await resTriggerB.json();

  // Alice is NOT a member -> 0 notifications created
  assert.equal(dataTriggerB.notificationsCreated, 0, 'Non-member must NOT receive candidate notification for private event');

  // 6b. Add Alice as member of Event B
  const resInvite = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ email: userAlice.email, role: 'ATTENDEE' }),
  });
  assert.equal(resInvite.status, 201);
  const inviteData = await resInvite.json();
  const inviteToken = inviteData.inviteToken || inviteData.token;

  // Alice accepts invitation
  const resAccept = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: inviteToken }),
  });
  assert.equal(resAccept.status, 201);

  // Re-trigger for Event B -> Now Alice is a member!
  const resTriggerB2 = await fetch(`${API_BASE}/api/notifications/events/${eventPrivateB.slug}/trigger-matches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ mediaIds: [photoPrivId] }),
  });
  assert.equal(resTriggerB2.status, 200);
  const dataTriggerB2 = await resTriggerB2.json();
  assert.equal(dataTriggerB2.notificationsCreated, 1, 'Member receives notification');

  // 6c. View-time permission check:
  // Org removes Alice from Event B
  const resRemove = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/members/${userAlice.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resRemove.status, 200);

  // Alice queries her notifications -> Event B notification reports isAccessible = false
  const resNotifs = await fetch(`${API_BASE}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataNotifs = await resNotifs.json();
  const notifEventB = dataNotifs.notifications.find((n) => n.event?.slug === eventPrivateB.slug);
  assert.ok(notifEventB);
  assert.equal(notifEventB.isAccessible, false, 'Notification must detect revoked event access at view time');
  assert.equal(notifEventB.hasAvailablePhotos, false);
});

test('7. Retention & Deleted Media View-Time Handling', async () => {
  // Org deletes photoA1 from Event A
  const resDel = await fetch(`${API_BASE}/api/media/${photoA1Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resDel.status, 200);

  // Alice queries notifications -> activeMediaCount reflects surviving photo (photoA2)
  const resNotifs = await fetch(`${API_BASE}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataNotifs = await resNotifs.json();
  const notifEventA = dataNotifs.notifications.find((n) => n.event?.slug === eventA.slug);
  assert.ok(notifEventA);
  assert.equal(notifEventA.activeMediaCount, 1, 'Active media count must reflect surviving media only');
  assert.equal(notifEventA.hasAvailablePhotos, true);
});

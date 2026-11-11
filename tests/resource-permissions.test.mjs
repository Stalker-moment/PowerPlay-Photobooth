import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org Alpha ${uid}`,
  email: `org_a_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org Beta ${uid}`,
  email: `org_b_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attAData = {
  name: `Attendee Alpha ${uid}`,
  email: `att_a_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attBData = {
  name: `Attendee Beta ${uid}`,
  email: `att_b_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAttA = '';
let userAttA = null;

let tokenAttB = '';
let userAttB = null;

let publicEvent = null;
let privateEvent = null;
let collectionA = null;
let uploadedMediaA = null;
let privateMediaB = null;

// Helper 1x1 transparent PNG blob for upload tests
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register 2 Organizers and 2 Attendees with explicit role onboarding', async () => {
  // 1. Register Org A and switch to ORGANIZER
  const res1 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'permissions' },
    body: JSON.stringify(orgAData),
  });
  assert.equal(res1.status, 201);
  const data1 = await res1.json();
  tokenOrgA = data1.token;
  userOrgA = data1.user;

  const roleRes1 = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
    body: JSON.stringify({ userId: userOrgA.id, role: 'ORGANIZER' }),
  });
  assert.equal(roleRes1.status, 200);

  // 2. Register Org B and switch to ORGANIZER
  const res2 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'permissions' },
    body: JSON.stringify(orgBData),
  });
  assert.equal(res2.status, 201);
  const data2 = await res2.json();
  tokenOrgB = data2.token;
  userOrgB = data2.user;

  const roleRes2 = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'permissions' },
    body: JSON.stringify({ userId: userOrgB.id, role: 'ORGANIZER' }),
  });
  assert.equal(roleRes2.status, 200);

  // 3. Register Attendee A (default ATTENDEE)
  const res3 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'permissions' },
    body: JSON.stringify(attAData),
  });
  assert.equal(res3.status, 201);
  const data3 = await res3.json();
  tokenAttA = data3.token;
  userAttA = data3.user;

  // 4. Register Attendee B (default ATTENDEE)
  const res4 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'permissions' },
    body: JSON.stringify(attBData),
  });
  assert.equal(res4.status, 201);
  const data4 = await res4.json();
  tokenAttB = data4.token;
  userAttB = data4.user;

  assert.ok(tokenOrgA && tokenOrgB && tokenAttA && tokenAttB);
});

test('1. Identity derivation: Client-supplied organizerId is ignored in favor of verified session', async () => {
  // Org A sends request with organizerId spoofed as Org B
  const res = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({
      title: `Public Event A ${uid}`,
      description: 'Testing public event creation',
      isPublic: true,
      organizerId: userOrgB.id, // TAMPER ATTEMPT
    }),
  });

  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  // Must be derived from Org A's token, NOT the tampered organizerId
  assert.equal(data.event.organizerId, userOrgA.id);
  publicEvent = data.event;
});

test('2. Public listings & event endpoints expose only sanitized public fields (no organizer email)', async () => {
  // Check GET /api/events
  const listRes = await fetch(`${API_BASE}/api/events`, {
    headers: { 'x-test-suite': 'permissions' },
  });
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  const matched = listData.items.find((e) => e.slug === publicEvent.slug);
  assert.ok(matched);
  assert.equal(matched.organizer?.email, undefined, 'Organizer email must not leak in public events listing');

  // Check GET /api/events/:slug
  const singleRes = await fetch(`${API_BASE}/api/events/${publicEvent.slug}`, {
    headers: { 'x-test-suite': 'permissions' },
  });
  assert.equal(singleRes.status, 200);
  const singleData = await singleRes.json();
  assert.equal(singleData.event.organizer?.email, undefined, 'Organizer email must not leak in single event endpoint');
});

test('3. Private event protection: Non-owners cannot access private event', async () => {
  // Org A creates a private event
  const createRes = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({
      title: `Private Event B ${uid}`,
      description: 'Exclusive private event',
      isPublic: false,
    }),
  });
  assert.equal(createRes.status, 201);
  const createData = await createRes.json();
  privateEvent = createData.event;
  assert.equal(privateEvent.isPublic, false);

  // Guest access -> 403
  const guestRes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}`, {
    headers: { 'x-test-suite': 'permissions' },
  });
  assert.equal(guestRes.status, 403);

  // Attendee A access -> 403
  const attRes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(attRes.status, 403);

  // Organizer B (not owner) access -> 403
  const orgBRes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(orgBRes.status, 403);

  // Organizer A (owner) access -> 200
  const orgARes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(orgARes.status, 200);
});

test('4. Event update and delete permissions: Non-owners are denied (403)', async () => {
  // Org B attempts to update Event A
  const putRes = await fetch(`${API_BASE}/api/events/${publicEvent.slug}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({ title: 'Hacked by Org B' }),
  });
  assert.equal(putRes.status, 403);

  // Org B attempts to delete Event A
  const delRes = await fetch(`${API_BASE}/api/events/${publicEvent.slug}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'permissions',
    },
  });
  assert.equal(delRes.status, 403);

  // Attendee A attempts to update Event A
  const attPutRes = await fetch(`${API_BASE}/api/events/${publicEvent.slug}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAttA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({ title: 'Hacked by Attendee' }),
  });
  assert.equal(attPutRes.status, 403);
});

test('5. Media upload permissions: Only event owner can upload to event', async () => {
  const formOrgB = new FormData();
  formOrgB.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'test.png');

  // Org B attempts to upload to Event A (owned by Org A) -> 403
  const resOrgB = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'permissions' },
    body: formOrgB,
  });
  assert.equal(resOrgB.status, 403);

  // Attendee A attempts to upload to Event A -> 403
  const formAtt = new FormData();
  formAtt.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'test.png');
  const resAtt = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
    body: formAtt,
  });
  assert.equal(resAtt.status, 403);

  // Org A uploads to Event A -> 200/201
  const formOrgA = new FormData();
  formOrgA.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'photo-a.png');
  const resOrgA = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
    body: formOrgA,
  });
  assert.equal(resOrgA.status, 201);
  const dataOrgA = await resOrgA.json();
  assert.equal(dataOrgA.success, true);
  uploadedMediaA = dataOrgA.items[0];
  assert.ok(uploadedMediaA.id);

  // Org A uploads to private Event B for media privacy checks
  const formPrivateB = new FormData();
  formPrivateB.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'private-b.png');
  const resPrivateB = await fetch(`${API_BASE}/api/events/${privateEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
    body: formPrivateB,
  });
  assert.equal(resPrivateB.status, 201);
  const dataPrivateB = await resPrivateB.json();
  privateMediaB = dataPrivateB.items[0];
  assert.ok(privateMediaB.id);
});

test('6. Media deletion permissions: Non-owners cannot delete other organizers media', async () => {
  // Org B attempts to delete Org A's uploaded media
  const delResOrgB = await fetch(`${API_BASE}/api/media/${uploadedMediaA.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(delResOrgB.status, 403);

  // Attendee A attempts to delete Org A's uploaded media
  const delResAtt = await fetch(`${API_BASE}/api/media/${uploadedMediaA.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(delResAtt.status, 403);
});

test('7. Collection permissions: Ownership check and cross-organizer isolation', async () => {
  // Org A creates Collection A
  const createColRes = await fetch(`${API_BASE}/api/collections`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({
      title: `Collection A ${uid}`,
      description: 'Alpha Collection',
    }),
  });
  assert.equal(createColRes.status, 201);
  const colData = await createColRes.json();
  collectionA = colData.collection;
  assert.equal(collectionA.organizerId, userOrgA.id);

  // Org B attempts to update Collection A -> 403
  const updateColRes = await fetch(`${API_BASE}/api/collections/${collectionA.slug}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({ title: 'Hacked Collection' }),
  });
  assert.equal(updateColRes.status, 403);

  // Org B attempts to attach Org A's Event A to an event created by Org B -> 403
  const hackEventRes = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify({
      title: `Event with stolen collection ${uid}`,
      collectionId: collectionA.id, // Belongs to Org A
    }),
  });
  assert.equal(hackEventRes.status, 403);
});

test('8. Private event media protection: Thumbnails, previews & streams are gated', async () => {
  const thumbnailFilename = privateMediaB.thumbnailUrl.split('/').pop();
  const previewFilename = privateMediaB.previewUrl.split('/').pop();

  // Attendee A tries to access private thumbnail -> 403
  const attThumbRes = await fetch(`${API_BASE}/api/media/thumbnail/${thumbnailFilename}`, {
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(attThumbRes.status, 403);

  // Unauthenticated guest tries to access private preview -> 403
  const guestPrevRes = await fetch(`${API_BASE}/api/media/preview/${previewFilename}`, {
    headers: { 'x-test-suite': 'permissions' },
  });
  assert.equal(guestPrevRes.status, 403);

  // Org A (owner) accesses private thumbnail -> 200
  const ownerThumbRes = await fetch(`${API_BASE}/api/media/thumbnail/${thumbnailFilename}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(ownerThumbRes.status, 200);

  // Attendee A attempts to browse private event media list -> 403
  const attMediaListRes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(attMediaListRes.status, 403);
});

test('9. Face search & biometric isolation: Cannot tamper with other users biometrics', async () => {
  // Attendee A attempts to reset Attendee B's biometrics -> 403
  const resetRes = await fetch(`${API_BASE}/api/user/${userAttB.id}/reset-face`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(resetRes.status, 403);

  // Attendee A attempts to upload selfie for Attendee B -> 403
  const formSelfie = new FormData();
  formSelfie.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'selfie.png');
  const selfieRes = await fetch(`${API_BASE}/api/user/${userAttB.id}/selfie`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
    body: formSelfie,
  });
  assert.equal(selfieRes.status, 403);

  // Attendee A resets own face -> 200
  const ownResetRes = await fetch(`${API_BASE}/api/user/${userAttA.id}/reset-face`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAttA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(ownResetRes.status, 200);
});

test('10. Kiosk creation restriction: Only ADMIN can register kiosks', async () => {
  const kioskPayload = {
    name: 'UNS Solo Photobooth #1',
    city: 'Surakarta',
    address: 'Jl. Ir. Sutami No.36A',
  };

  // Attendee attempts to create kiosk -> 403
  const attKioskRes = await fetch(`${API_BASE}/api/kiosks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAttA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify(kioskPayload),
  });
  assert.equal(attKioskRes.status, 403);

  // Organizer attempts to create kiosk -> 403
  const orgKioskRes = await fetch(`${API_BASE}/api/kiosks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify(kioskPayload),
  });
  assert.equal(orgKioskRes.status, 403);

  // Unauthenticated attempts to create kiosk -> 401
  const guestKioskRes = await fetch(`${API_BASE}/api/kiosks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-test-suite': 'permissions',
    },
    body: JSON.stringify(kioskPayload),
  });
  assert.equal(guestKioskRes.status, 401);
});

test('11. Cleanup: Org A can cleanly delete own media and events', async () => {
  // Org A deletes own media
  const delMediaRes = await fetch(`${API_BASE}/api/media/${uploadedMediaA.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  if (delMediaRes.status !== 200) {
    console.error('delMediaRes error:', await delMediaRes.json());
  }
  assert.equal(delMediaRes.status, 200);

  // Org A deletes own public event
  const delEventRes = await fetch(`${API_BASE}/api/events/${publicEvent.slug}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(delEventRes.status, 200);

  // Org A deletes own private event
  const delPrivateRes = await fetch(`${API_BASE}/api/events/${privateEvent.slug}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(delPrivateRes.status, 200);

  // Org A deletes own collection
  const delColRes = await fetch(`${API_BASE}/api/collections/${collectionA.slug}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'permissions' },
  });
  assert.equal(delColRes.status, 200);
});

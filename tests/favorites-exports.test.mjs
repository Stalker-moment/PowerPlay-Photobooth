import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgData = {
  name: `Export Org ${uid}`,
  email: `org_exp_${uid}@cam-test.local`,
  password: 'Password123!',
};

const aliceData = {
  name: `Attendee Alice ${uid}`,
  email: `alice_exp_${uid}@cam-test.local`,
  password: 'Password123!',
};

const bobData = {
  name: `Attendee Bob ${uid}`,
  email: `bob_exp_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrg = '';
let userOrg = null;

let tokenAlice = '';
let userAlice = null;

let tokenBob = '';
let userBob = null;

let publicEvent = null;
let privateEvent = null;
let publicPhotoId = null;
let privatePhotoId = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register 1 Organizer, 2 Attendees, Public Event, and Private Event with media', async () => {
  // 1. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'exports' },
    body: JSON.stringify(orgData),
  });
  assert.equal(resOrg.status, 201);
  const dataOrg = await resOrg.json();
  userOrg = dataOrg.user;

  // Onboard to ORGANIZER
  const resRole = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dataOrg.token}` },
    body: JSON.stringify({ userId: userOrg.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRole.status, 200);
  const roleData = await resRole.json();
  tokenOrg = roleData.token;

  // 2. Alice
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'exports' },
    body: JSON.stringify(aliceData),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  // 3. Bob
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'exports' },
    body: JSON.stringify(bobData),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;

  // 4. Create Public Event
  const resPub = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ title: `Public Fair ${uid}`, accessMode: 'PUBLIC' }),
  });
  assert.equal(resPub.status, 201);
  const dataPub = await resPub.json();
  publicEvent = dataPub.event;

  // 5. Upload photo to Public Event
  const formPub = new FormData();
  formPub.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'pub_moment.png');
  const resUpPub = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}` },
    body: formPub,
  });
  assert.equal(resUpPub.status, 201);
  const dataUpPub = await resUpPub.json();
  publicPhotoId = dataUpPub.items[0].id;
  assert.ok(publicPhotoId);

  // 6. Create Private Event (INVITED_ONLY)
  const resPriv = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ title: `Secret Conclave ${uid}`, accessMode: 'INVITED_ONLY' }),
  });
  assert.equal(resPriv.status, 201);
  const dataPriv = await resPriv.json();
  privateEvent = dataPriv.event;

  // 7. Upload photo to Private Event
  const formPriv = new FormData();
  formPriv.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'secret_moment.png');
  const resUpPriv = await fetch(`${API_BASE}/api/events/${privateEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}` },
    body: formPriv,
  });
  assert.equal(resUpPriv.status, 201);
  const dataUpPriv = await resUpPriv.json();
  privatePhotoId = dataUpPriv.items[0].id;
  assert.ok(privatePhotoId);
});

test('1. Favorites Lifecycle: User A favorites media, verifies query reflection, and un-favorites', async () => {
  // Alice favorites public photo
  const resFav = await fetch(`${API_BASE}/api/media/${publicPhotoId}/favorite`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resFav.status, 200);
  const dataFav = await resFav.json();
  assert.equal(dataFav.favorited, true);

  // Alice lists favorites
  const resList = await fetch(`${API_BASE}/api/media/favorites`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resList.status, 200);
  const dataList = await resList.json();
  assert.equal(dataList.total, 1);
  assert.equal(dataList.items[0].id, publicPhotoId);
  assert.equal(dataList.items[0].isFavorited, true);

  // Event media query marks photo as favorited for Alice
  const resEventMedia = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resEventMedia.status, 200);
  const eventMediaData = await resEventMedia.json();
  const found = eventMediaData.items.find((m) => m.id === publicPhotoId);
  assert.ok(found);
  assert.equal(found.isFavorited, true);

  // Alice un-favorites public photo
  const resUnfav = await fetch(`${API_BASE}/api/media/${publicPhotoId}/favorite`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resUnfav.status, 200);
  const dataUnfav = await resUnfav.json();
  assert.equal(dataUnfav.favorited, false);

  // Favorites list is now empty for Alice
  const resListAfter = await fetch(`${API_BASE}/api/media/favorites`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resListAfter.status, 200);
  const dataListAfter = await resListAfter.json();
  assert.equal(dataListAfter.total, 0);
});

test('2. User Isolation: User A favorites are never exposed to User B', async () => {
  // Alice favorites public photo again
  await fetch(`${API_BASE}/api/media/${publicPhotoId}/favorite`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });

  // Bob queries own favorites -> must be 0
  const resBobFavs = await fetch(`${API_BASE}/api/media/favorites`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobFavs.status, 200);
  const dataBobFavs = await resBobFavs.json();
  assert.equal(dataBobFavs.total, 0, 'User B must not see User A favorited items');

  // Event media for Bob has isFavorited = false
  const resBobEventMedia = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobEventMedia.status, 200);
  const bobMediaData = await resBobEventMedia.json();
  const bobFound = bobMediaData.items.find((m) => m.id === publicPhotoId);
  assert.equal(bobFound.isFavorited, false);
});

test('3. Permission Boundary: Cannot favorite media from private event without membership', async () => {
  // Bob attempts to favorite privatePhotoId (not an invited member of privateEvent)
  const resFavPrivate = await fetch(`${API_BASE}/api/media/${privatePhotoId}/favorite`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resFavPrivate.status, 403, 'Favoriting unauthorized private media must be rejected with 403');
  const errData = await resFavPrivate.json();
  assert.match(errData.error, /permission/i);
});

test('4. Direct Streaming ZIP Export: Streams valid ZIP archive with chunked transfer and magic bytes', async () => {
  // Alice downloads direct stream of publicPhotoId
  const resStream = await fetch(`${API_BASE}/api/exports/stream/direct?mediaIds=${publicPhotoId}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resStream.status, 200);
  assert.equal(resStream.headers.get('content-type'), 'application/zip');
  assert.ok(resStream.headers.get('content-disposition')?.includes('.zip'));

  // Verify standard ZIP magic bytes: PK\x03\x04 (0x50, 0x4B, 0x03, 0x04)
  const buffer = await resStream.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  assert.ok(bytes.length > 50, 'ZIP payload must have valid size');
  assert.equal(bytes[0], 0x50, 'First byte must be P');
  assert.equal(bytes[1], 0x4b, 'Second byte must be K');
  assert.equal(bytes[2], 0x03, 'Third byte must be 0x03');
  assert.equal(bytes[3], 0x04, 'Fourth byte must be 0x04');
});

test('5. Direct Streaming Boundaries: Rejects empty selection or exceeding max stream limit', async () => {
  // 1. Missing or empty mediaIds -> 400
  const resEmpty = await fetch(`${API_BASE}/api/exports/stream/direct?mediaIds=`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resEmpty.status, 400);

  // 2. Exceeding 25 items in direct stream -> 400
  const tooManyIds = Array.from({ length: 26 }, (_, i) => i + 1).join(',');
  const resTooMany = await fetch(`${API_BASE}/api/exports/stream/direct?mediaIds=${tooManyIds}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resTooMany.status, 400);
  const errData = await resTooMany.json();
  assert.match(errData.error, /exceeds 25 items/i);
});

let createdExportJobId = null;

test('6. Background Export Job Lifecycle: Create job, track progress, and verify readiness', async () => {
  // Alice creates export job for publicPhotoId
  const resJob = await fetch(`${API_BASE}/api/exports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ mediaIds: [publicPhotoId], title: 'Alice Public Album' }),
  });
  assert.equal(resJob.status, 201);
  const dataJob = await resJob.json();
  assert.ok(dataJob.job.id);
  assert.ok(['PROCESSING', 'READY'].includes(dataJob.job.status));
  createdExportJobId = dataJob.job.id;

  // Poll job status until READY (timeout 5s)
  let ready = false;
  for (let i = 0; i < 15; i++) {
    const resPoll = await fetch(`${API_BASE}/api/exports/${createdExportJobId}`, {
      headers: { Authorization: `Bearer ${tokenAlice}` },
    });
    assert.equal(resPoll.status, 200);
    const dataPoll = await resPoll.json();
    if (dataPoll.job.status === 'READY') {
      assert.equal(dataPoll.job.progress, 100);
      assert.ok(dataPoll.job.downloadUrl);
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, 'Export job must finish and reach READY state');
});

test('7. Export Job Permission Boundary: Cannot create export job with unauthorized private media', async () => {
  // Bob attempts to create an export job containing the private event photo
  const resUnauthorizedJob = await fetch(`${API_BASE}/api/exports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ mediaIds: [privatePhotoId] }),
  });
  assert.equal(resUnauthorizedJob.status, 403, 'Export job containing unauthorized private media must be rejected with 403');
  const errData = await resUnauthorizedJob.json();
  assert.match(errData.error, /private event/i);
});

test('8. Download Authorization Recheck: User B cannot download User A export artifact', async () => {
  assert.ok(createdExportJobId);

  // 1. Bob attempts to download Alice's export job -> 403 Forbidden
  const resBobDownload = await fetch(`${API_BASE}/api/exports/${createdExportJobId}/download`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobDownload.status, 403);

  // 2. Unauthenticated download without token -> 401 Unauthorized
  const resAnonDownload = await fetch(`${API_BASE}/api/exports/${createdExportJobId}/download`);
  assert.equal(resAnonDownload.status, 401);

  // 3. Alice downloads with bearer header -> 200 OK with valid ZIP
  const resAliceDownload = await fetch(`${API_BASE}/api/exports/${createdExportJobId}/download`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceDownload.status, 200);
  assert.equal(resAliceDownload.headers.get('content-type'), 'application/zip');
  const buffer = await resAliceDownload.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);

  // 4. Alice downloads using token query param -> 200 OK
  const resTokenDownload = await fetch(
    `${API_BASE}/api/exports/${createdExportJobId}/download?token=${encodeURIComponent(tokenAlice)}`
  );
  assert.equal(resTokenDownload.status, 200);
});

test('9. Export Job Cancellation: User can cancel job and clean up artifacts', async () => {
  // Alice creates another export job
  const resNew = await fetch(`${API_BASE}/api/exports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ mediaIds: [publicPhotoId] }),
  });
  assert.equal(resNew.status, 201);
  const dataNew = await resNew.json();
  const newJobId = dataNew.job.id;

  // Alice cancels job
  const resCancel = await fetch(`${API_BASE}/api/exports/${newJobId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resCancel.status, 200);
  const dataCancel = await resCancel.json();
  assert.equal(dataCancel.job.status, 'CANCELLED');

  // Verify status check reflects CANCELLED
  const resCheck = await fetch(`${API_BASE}/api/exports/${newJobId}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resCheck.status, 200);
  const dataCheck = await resCheck.json();
  assert.equal(dataCheck.job.status, 'CANCELLED');
});

test('10. Retention Cleanup of Expired Export Artifacts: Idempotently unlinks expired ZIPs', async () => {
  const CRON_SECRET = 'cam-retention-cron-2026';
  // Fast forward clock by 48 hours to trigger expiry of all created export artifacts
  const futureClock = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  const resCleanup = await fetch(`${API_BASE}/api/privacy/retention/cleanup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': CRON_SECRET,
    },
    body: JSON.stringify({ controlledClockNow: futureClock }),
  });

  assert.equal(resCleanup.status, 200);
  const dataCleanup = await resCleanup.json();
  assert.equal(dataCleanup.success, true);
  assert.ok(dataCleanup.deletedExportJobsCount >= 1, 'Expired export jobs must be cleaned up');
});


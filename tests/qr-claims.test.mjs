import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org A Claims ${uid}`,
  email: `orga_claim_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org B Claims ${uid}`,
  email: `orgb_claim_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeAlice = {
  name: `Alice Claims ${uid}`,
  email: `alice_claim_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeBob = {
  name: `Bob Claims ${uid}`,
  email: `bob_claim_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAlice = '';
let userAlice = null;

let tokenBob = '';
let userBob = null;

let eventA = null;
let eventB = null;
let mediaAId = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Org A, Org B, Alice, Bob, and create events with media', async () => {
  // 1. Org A
  const resOrgA = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'qr-claims' },
    body: JSON.stringify(orgAData),
  });
  assert.equal(resOrgA.status, 201);
  const dataOrgA = await resOrgA.json();
  tokenOrgA = dataOrgA.token;
  userOrgA = dataOrgA.user;

  const resRoleA = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ userId: userOrgA.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleA.status, 200);

  // 2. Org B
  const resOrgB = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'qr-claims' },
    body: JSON.stringify(orgBData),
  });
  assert.equal(resOrgB.status, 201);
  const dataOrgB = await resOrgB.json();
  tokenOrgB = dataOrgB.token;
  userOrgB = dataOrgB.user;

  const resRoleB = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({ userId: userOrgB.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleB.status, 200);

  // 3. Attendee Alice
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'qr-claims' },
    body: JSON.stringify(attendeeAlice),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  // 4. Attendee Bob
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'qr-claims' },
    body: JSON.stringify(attendeeBob),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;

  // 5. Create Event A by Org A
  const resEvA = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      title: `Event A Claims ${uid}`,
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvA.status, 201);
  const dataEvA = await resEvA.json();
  eventA = dataEvA.event;

  // 6. Create Event B by Org B
  const resEvB = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({
      title: `Event B Claims ${uid}`,
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvB.status, 201);
  const dataEvB = await resEvB.json();
  eventB = dataEvB.event;

  // 7. Upload photo to Event A
  const formData = new FormData();
  formData.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'booth-strip.png');
  const resUpload = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}` },
    body: formData,
  });
  assert.equal(resUpload.status, 201);
  const dataUpload = await resUpload.json();
  assert.ok(dataUpload.items && dataUpload.items.length > 0);
  mediaAId = dataUpload.items[0].id;
});

test('Test 1: Cryptographically random opaque claim tokens contain NO PII or credentials', async () => {
  const res = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      claimType: 'OWNERSHIP_CLAIM',
      expiresInHours: 24,
    }),
  });

  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.claimToken, 'Must issue claimToken');
  assert.ok(data.claimToken.length >= 24, 'Must have high cryptographic entropy');

  // Verify zero PII or credentials leaked in token or qrPayload
  assert.doesNotMatch(data.claimToken, /@/, 'Must not contain email');
  assert.doesNotMatch(data.claimToken, /Bearer/i, 'Must not contain bearer credentials');
  assert.doesNotMatch(data.qrPayload, /@/, 'QR payload must not contain email');
  assert.doesNotMatch(data.qrPayload, /eyJ/i, 'QR payload must not contain raw JWT');
  assert.doesNotMatch(data.qrPayload, /embedding/i, 'QR payload must not contain embeddings');
});

test('Test 2: Token resolution resolves active claim with non-sensitive details', async () => {
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      claimType: 'OWNERSHIP_CLAIM',
      expiresInHours: 24,
    }),
  });
  const dataGen = await resGen.json();
  const rawToken = dataGen.claimToken;

  const resResolve = await fetch(`${API_BASE}/api/claims/resolve?token=${rawToken}`);
  assert.equal(resResolve.status, 200);
  const dataResolve = await resResolve.json();
  assert.equal(dataResolve.success, true);
  assert.equal(dataResolve.alreadyClaimed, false);
  assert.equal(dataResolve.event.slug, eventA.slug);
  assert.equal(dataResolve.media.id, mediaAId);
  assert.equal(dataResolve.claim.claimType, 'OWNERSHIP_CLAIM');
});

test('Test 3: Replay Protection - Single-use ownership claim cannot be claimed a second time (409 Conflict)', async () => {
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      claimType: 'OWNERSHIP_CLAIM',
      expiresInHours: 24,
    }),
  });
  const dataGen = await resGen.json();
  const rawToken = dataGen.claimToken;

  // Alice claims the session first
  const resClaim1 = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: rawToken }),
  });
  assert.equal(resClaim1.status, 200);
  const dataClaim1 = await resClaim1.json();
  assert.equal(dataClaim1.success, true);

  // Bob attempts to claim the same session -> REPLAY ATTEMPT MUST BE REJECTED WITH 409 CONFLICT
  const resClaim2 = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ token: rawToken }),
  });
  assert.equal(resClaim2.status, 409);
  const dataClaim2 = await resClaim2.json();
  assert.match(dataClaim2.error, /already been claimed/i);

  // Subsequent resolve returns alreadyClaimed: true
  const resResolveAfter = await fetch(`${API_BASE}/api/claims/resolve?token=${rawToken}`);
  assert.equal(resResolveAfter.status, 200);
  const dataResolveAfter = await resResolveAfter.json();
  assert.equal(dataResolveAfter.alreadyClaimed, true);
});

test('Test 4: Expiration - Expired claim token returns 410 Gone', async () => {
  // Generate claim with 1 hour expiry
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      expiresInHours: 1,
    }),
  });
  const dataGen = await resGen.json();
  const rawToken = dataGen.claimToken;
  const claimId = dataGen.claimId;

  // Fast-forward expiry in database to past date via test helper endpoint or direct query
  // Here we update via raw SQL or expired status in database
  const crypto_tokenHash = (await import('crypto'))
    .createHash('sha256')
    .update(rawToken)
    .digest('hex');

  const { prisma } = await import('../apps/api/dist/prisma.js');
  await prisma.sessionClaim.update({
    where: { tokenHash: crypto_tokenHash },
    data: { expiresAt: new Date(Date.now() - 3600 * 1000) },
  });

  // Resolve expired token -> 410 Gone
  const resResolve = await fetch(`${API_BASE}/api/claims/resolve?token=${rawToken}`);
  assert.equal(resResolve.status, 410);

  // Claim expired token -> 410 Gone
  const resClaim = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: rawToken }),
  });
  assert.equal(resClaim.status, 410);
});

test('Test 5: Revocation - Organizer can revoke claim; subsequent operations return 403 Forbidden', async () => {
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      expiresInHours: 24,
    }),
  });
  const dataGen = await resGen.json();
  const rawToken = dataGen.claimToken;
  const claimId = dataGen.claimId;

  // Org A revokes the claim
  const resRevoke = await fetch(`${API_BASE}/api/claims/${claimId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(resRevoke.status, 200);

  // Resolve revoked token -> 403 Forbidden
  const resResolve = await fetch(`${API_BASE}/api/claims/resolve?token=${rawToken}`);
  assert.equal(resResolve.status, 403);
  const dataResolve = await resResolve.json();
  assert.match(dataResolve.error, /revoked/i);

  // Attempt to claim revoked token -> 403 Forbidden
  const resClaim = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: rawToken }),
  });
  assert.equal(resClaim.status, 403);
});

test('Test 6: Cross-event Mismatch - Token from Event A cannot be claimed against Event B', async () => {
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      expiresInHours: 24,
    }),
  });
  const dataGen = await resGen.json();
  const rawToken = dataGen.claimToken;

  // Alice attempts to claim with eventSlug = eventB.slug -> 400 Mismatch
  const resClaimMismatch = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({
      token: rawToken,
      eventSlug: eventB.slug,
    }),
  });

  assert.equal(resClaimMismatch.status, 400);
  const dataMismatch = await resClaimMismatch.json();
  assert.match(dataMismatch.error, /Token mismatch/i);
});

test('Test 7: Permission Boundary - Non-owner Organizer B is forbidden from managing Org A claims', async () => {
  // Org B attempts to generate claim for Org A's event -> 403 Forbidden
  const resGenOrgB = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      expiresInHours: 24,
    }),
  });
  assert.equal(resGenOrgB.status, 403);

  // Org B attempts to list claims for Org A's event -> 403 Forbidden
  const resListOrgB = await fetch(`${API_BASE}/api/claims/event/${eventA.slug}`, {
    headers: { Authorization: `Bearer ${tokenOrgB}` },
  });
  assert.equal(resListOrgB.status, 403);
});

test('Test 8: Non-Enrollment Invariance - Claiming session does NOT silently enroll face biometrics', async () => {
  // Ensure Alice has no face scanned before claiming
  const { prisma } = await import('../apps/api/dist/prisma.js');
  const userBefore = await prisma.user.findUnique({ where: { id: userAlice.id } });
  assert.equal(userBefore.hasScannedFace, false);

  // Alice claims an active claim token
  const resGen = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      mediaId: mediaAId,
      expiresInHours: 24,
    }),
  });
  const dataGen = await resGen.json();

  const resClaim = await fetch(`${API_BASE}/api/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: dataGen.claimToken }),
  });
  assert.equal(resClaim.status, 200);

  // Verify Alice still has NO biometric enrollment after claim (strict consent boundary)
  const userAfter = await prisma.user.findUnique({ where: { id: userAlice.id } });
  assert.equal(userAfter.hasScannedFace, false, 'Claiming must not bypass consent or silently enroll face');
});

test('Test 9: Event claim listing reports accurate counts and statuses to Organizer', async () => {
  const resList = await fetch(`${API_BASE}/api/claims/event/${eventA.slug}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(resList.status, 200);
  const dataList = await resList.json();
  assert.equal(dataList.success, true);
  assert.ok(dataList.count >= 3);
  assert.ok(Array.isArray(dataList.claims));
});

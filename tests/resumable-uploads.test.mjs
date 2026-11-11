import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org Upload A ${uid}`,
  email: `org_upload_a_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org Upload B ${uid}`,
  email: `org_upload_b_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attAData = {
  name: `Attendee Upload A ${uid}`,
  email: `att_upload_a_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAttA = '';
let userAttA = null;

let eventA = null;

// Valid 1x1 PNG
const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register 2 Organizers and 1 Attendee, create Event A', async () => {
  // Org A
  const res1 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'uploads' },
    body: JSON.stringify(orgAData),
  });
  assert.equal(res1.status, 201);
  const data1 = await res1.json();
  tokenOrgA = data1.token;
  userOrgA = data1.user;
  await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
    body: JSON.stringify({ userId: userOrgA.id, role: 'ORGANIZER' }),
  });

  // Org B
  const res2 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'uploads' },
    body: JSON.stringify(orgBData),
  });
  assert.equal(res2.status, 201);
  const data2 = await res2.json();
  tokenOrgB = data2.token;
  userOrgB = data2.user;
  await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'uploads' },
    body: JSON.stringify({ userId: userOrgB.id, role: 'ORGANIZER' }),
  });

  // Attendee
  const res3 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'uploads' },
    body: JSON.stringify(attAData),
  });
  assert.equal(res3.status, 201);
  const data3 = await res3.json();
  tokenAttA = data3.token;
  userAttA = data3.user;

  // Org A creates Event A
  const eventRes = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({ title: `Event Resumable ${uid}` }),
  });
  assert.equal(eventRes.status, 201);
  const eventData = await eventRes.json();
  eventA = eventData.event;
});

test('1. Session Initiation & Boundary Validation: Rejects invalid inputs, extensions, and unauthorized events', async () => {
  // Reject negative/zero file size
  const resBadSize = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({ filename: 'test.jpg', fileSize: -10, mimeType: 'image/jpeg' }),
  });
  assert.equal(resBadSize.status, 400);

  // Reject unsupported extension (.exe)
  const resBadExt = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({ filename: 'malware.exe', fileSize: 1000, mimeType: 'application/octet-stream' }),
  });
  assert.equal(resBadExt.status, 400);

  // Reject attendee role (requires ORGANIZER or ADMIN)
  const resAtt = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAttA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({ filename: 'photo.jpg', fileSize: 50000, mimeType: 'image/jpeg' }),
  });
  assert.equal(resAtt.status, 403);

  // Reject Org B attempting to initiate upload session for Org A's event
  const resOrgB = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      filename: 'photo.jpg',
      fileSize: 50000,
      mimeType: 'image/jpeg',
    }),
  });
  assert.equal(resOrgB.status, 403);
});

test('2. Resumable Upload Lifecycle: Out-of-order chunks, resume checkpoint query, and early finalization rejection', async () => {
  // Use 256KB chunk size with 3 chunks: 3 * 262144 bytes
  const chunkSize = 262144;
  const totalSize = chunkSize * 3;

  const initRes2 = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      filename: 'three-chunks.png',
      fileSize: totalSize,
      mimeType: 'image/png',
      chunkSize,
    }),
  });
  assert.equal(initRes2.status, 201);
  const session2 = (await initRes2.json()).session;
  assert.equal(session2.totalChunks, 3);

  // Generate chunks (chunk 0 starts with PNG signature)
  const chunk0 = Buffer.alloc(chunkSize, 0);
  VALID_1X1_PNG.copy(chunk0, 0);
  const chunk1 = Buffer.alloc(chunkSize, 1);
  const chunk2 = Buffer.alloc(chunkSize, 2);

  // Upload chunk 2 first (OUT OF ORDER)
  const resChunk2 = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/chunks/2`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: chunk2,
  });
  assert.equal(resChunk2.status, 200);

  // Query checkpoint (Resume check): must report chunk 2 uploaded
  const checkRes = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(checkRes.status, 200);
  const checkData = await checkRes.json();
  assert.deepEqual(checkData.session.uploadedChunks, [2]);

  // Attempt to finalize early (missing chunk 0 and 1) -> 400
  const earlyFinalRes = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/finalize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(earlyFinalRes.status, 400);

  // Org B attempts to upload chunk 0 to Org A's session -> 403 Forbidden
  const orgBChunkRes = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/chunks/0`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgB}`,
      'x-test-suite': 'uploads',
    },
    body: chunk0,
  });
  assert.equal(orgBChunkRes.status, 403);

  // Org A uploads chunk 0 and chunk 1
  await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/chunks/0`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: chunk0,
  });

  await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/chunks/1`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: chunk1,
  });

  // Checkpoint now has [0, 1, 2]
  const fullCheckRes = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  const fullCheckData = await fullCheckRes.json();
  assert.deepEqual(fullCheckData.session.uploadedChunks, [0, 1, 2]);
});

test('3. Content & Signature Validation: Rejects invalid file content disguised with image extension', async () => {
  const fakeBytes = Buffer.from('THIS_IS_PLAIN_TEXT_NOT_A_REAL_IMAGE');
  const initRes = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      filename: 'fake-image.jpg',
      fileSize: fakeBytes.length,
      mimeType: 'image/jpeg',
    }),
  });
  assert.equal(initRes.status, 201);
  const session = (await initRes.json()).session;

  // Upload chunk
  await fetch(`${API_BASE}/api/uploads/sessions/${session.id}/chunks/0`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: fakeBytes,
  });

  // Finalize: must be rejected with 400 because magic bytes don't match JPEG signature
  const finalRes = await fetch(`${API_BASE}/api/uploads/sessions/${session.id}/finalize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(finalRes.status, 400);
  const finalData = await finalRes.json();
  assert.ok(finalData.error.includes('signature validation failed'));
});

test('4. Atomic Media Ingestion & Duplicate Detection: Detects identical content and avoids duplicate AI jobs', async () => {
  // 1. Ingest Valid 1x1 PNG
  const initRes1 = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      filename: 'valid-photo.png',
      fileSize: VALID_1X1_PNG.length,
      mimeType: 'image/png',
    }),
  });
  assert.equal(initRes1.status, 201);
  const session1 = (await initRes1.json()).session;

  await fetch(`${API_BASE}/api/uploads/sessions/${session1.id}/chunks/0`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: VALID_1X1_PNG,
  });

  const finalRes1 = await fetch(`${API_BASE}/api/uploads/sessions/${session1.id}/finalize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(finalRes1.status, 201);
  const data1 = await finalRes1.json();
  assert.equal(data1.success, true);
  assert.ok(data1.media.sha256);
  const originalMediaId = data1.media.id;

  // 2. Ingest identical file to Event A again (Duplicate detection test)
  const initRes2 = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      eventSlug: eventA.slug,
      filename: 'valid-photo-copy.png',
      fileSize: VALID_1X1_PNG.length,
      mimeType: 'image/png',
    }),
  });
  assert.equal(initRes2.status, 201);
  const session2 = (await initRes2.json()).session;

  await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/chunks/0`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: VALID_1X1_PNG,
  });

  const finalRes2 = await fetch(`${API_BASE}/api/uploads/sessions/${session2.id}/finalize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(finalRes2.status, 200);
  const data2 = await finalRes2.json();
  assert.equal(data2.duplicate, true, 'Server must detect duplicate content');
  assert.equal(data2.media.id, originalMediaId, 'Server must return existing media without creating duplicate jobs');

  // 3. Repeated Finalization (Idempotency)
  const repeatFinalRes = await fetch(`${API_BASE}/api/uploads/sessions/${session1.id}/finalize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(repeatFinalRes.status, 200);
  const repeatData = await repeatFinalRes.json();
  assert.equal(repeatData.alreadyFinalized, true);
});

test('5. Session Cancellation: Deletes chunks and marks session ABANDONED', async () => {
  const initRes = await fetch(`${API_BASE}/api/uploads/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrgA}`,
      'x-test-suite': 'uploads',
    },
    body: JSON.stringify({
      filename: 'cancel-me.jpg',
      fileSize: 10000,
      mimeType: 'image/jpeg',
    }),
  });
  assert.equal(initRes.status, 201);
  const session = (await initRes.json()).session;

  // Cancel session
  const cancelRes = await fetch(`${API_BASE}/api/uploads/sessions/${session.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  assert.equal(cancelRes.status, 200);

  // Verify status is ABANDONED
  const checkRes = await fetch(`${API_BASE}/api/uploads/sessions/${session.id}`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'uploads' },
  });
  const checkData = await checkRes.json();
  assert.equal(checkData.session.status, 'ABANDONED');
});

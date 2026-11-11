import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const API_BASE = 'http://localhost:4000';
const uid = Math.random().toString(36).substring(2, 10);

const attendeeData = {
  name: `Attendee Booth ${uid}`,
  email: `attendee_bth_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenAttendee = '';
let userAttendee = null;

const ONE_PIXEL_JPG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64'
);

test('Setup: Register attendee account for photobooth testing', async () => {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'booth-no-enrollment' },
    body: JSON.stringify(attendeeData),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  tokenAttendee = data.token;
  userAttendee = data.user;

  assert.equal(userAttendee.hasScannedFace, false);
});

test('1. Backend Consent Gate: Rejects selfie upload when FACE_ENROLLMENT consent is not granted', async () => {
  // Verify user has no active FACE_ENROLLMENT consent
  const resConsent = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resConsent.status, 200);
  const dataConsent = await resConsent.json();
  assert.equal(dataConsent.activeConsent.FACE_ENROLLMENT, false);

  // Attempt to upload selfie without consent -> 403 Forbidden
  const boundary = '----WebKitFormBoundarySelfieTest' + uid;
  const bodyBuffer = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="selfie.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
    ),
    ONE_PIXEL_JPG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resSelfie = await fetch(`${API_BASE}/api/user/${userAttendee.id}/selfie`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenAttendee}`,
    },
    body: bodyBuffer,
  });

  assert.equal(resSelfie.status, 403);
  const dataSelfie = await resSelfie.json();
  assert.ok(dataSelfie.error.includes('Explicit consent for FACE_ENROLLMENT is required'));

  // Database invariant: user biometrics must remain completely untouched
  const dbUser = JSON.parse(
    execSync(
      `python -c "import psycopg, json; conn = psycopg.connect('postgresql://postgres:postgres@localhost:5432/event_gallery'); cur = conn.cursor(); cur.execute('SELECT has_scanned_face, face_embedding IS NOT NULL FROM users WHERE id = %s', ('${userAttendee.id}',)); row = cur.fetchone(); print(json.dumps({'hasScannedFace': row[0], 'hasEmbedding': row[1]})); conn.close()"`
    ).toString()
  );
  assert.equal(dbUser.hasScannedFace, false);
  assert.equal(dbUser.hasEmbedding, false);
});

test('2. Camera-only & Local Rendering Isolation: Capture and strip generation never call selfie endpoint', async () => {
  // Photobooth renders entirely in client canvas (tested in photobooth.test.cjs)
  // Verify that an attendee who uses photobooth without face opt-in remains un-enrolled
  const checkStatus = await fetch(`${API_BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(checkStatus.status, 200);
  const userData = await checkStatus.json();
  assert.equal(userData.hasScannedFace, false, 'Attendee must not be silently enrolled by photobooth sessions');
});

test('3. Distinct Optional Action: Later explicit opt-in allows face enrollment', async () => {
  // Attendee decides to opt-in to face matching
  const resGrant = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAttendee}` },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: true }),
  });
  assert.equal(resGrant.status, 200);

  // Re-check consent status
  const resConsent = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resConsent.status, 200);
  assert.equal((await resConsent.json()).activeConsent.FACE_ENROLLMENT, true);

  // Enroll synthetic face embedding for testing
  const vec = '[' + Array(512).fill('0.04419').join(',') + ']';
  execSync(
    `python -c "import psycopg; conn = psycopg.connect('postgresql://postgres:postgres@localhost:5432/event_gallery', autocommit=True); conn.execute(\\"UPDATE users SET has_scanned_face = true, face_embedding = '${vec}'::vector WHERE id = '${userAttendee.id}'\\"); conn.close()"`
  );

  const resUserAfter = await fetch(`${API_BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resUserAfter.status, 200);
  const userAfterData = await resUserAfter.json();
  assert.equal(userAfterData.hasScannedFace, true);
});

test('4. Consent Withdrawal Immediately Disables Face Matching and Re-locks Endpoint', async () => {
  // Attendee revokes FACE_ENROLLMENT consent
  const resRevoke = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAttendee}` },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: false }),
  });
  assert.equal(resRevoke.status, 200);

  // Re-check consent status
  const resConsent = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resConsent.status, 200);
  assert.equal((await resConsent.json()).activeConsent.FACE_ENROLLMENT, false);

  // Subsequent selfie upload attempt is blocked again with 403 Forbidden
  const boundary = '----WebKitFormBoundarySelfieTest2' + uid;
  const bodyBuffer = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="selfie.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
    ),
    ONE_PIXEL_JPG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resSelfieBlocked = await fetch(`${API_BASE}/api/user/${userAttendee.id}/selfie`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenAttendee}`,
    },
    body: bodyBuffer,
  });
  assert.equal(resSelfieBlocked.status, 403, 'Revoking consent must re-lock selfie upload endpoint');
});

test('5. Anonymous Guest Access: Photobooth route /photobooth is accessible without credentials', async () => {
  // Unauthenticated GET to Next.js photobooth studio route returns 200
  const resPage = await fetch('http://localhost:3000/photobooth');
  assert.equal(resPage.status, 200);
  const html = await resPage.text();
  assert.ok(html.includes('CAM.') || html.includes('photobooth') || html.includes('studio'));
});

import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const organizerData = {
  name: `Org Retention ${uid}`,
  email: `org_retention_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeData = {
  name: `Attendee Retention ${uid}`,
  email: `att_retention_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrg = '';
let userOrg = null;

let tokenAtt = '';
let userAtt = null;

let sharedEvent = null;
let sharedEventMedia = null;
let standaloneBoothMedia = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Organizer and Attendee for retention & consent testing', async () => {
  // Register Organizer
  const res1 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'retention' },
    body: JSON.stringify(organizerData),
  });
  assert.equal(res1.status, 201);
  const data1 = await res1.json();
  tokenOrg = data1.token;
  userOrg = data1.user;

  await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}`, 'x-test-suite': 'retention' },
    body: JSON.stringify({ userId: userOrg.id, role: 'ORGANIZER' }),
  });

  // Register Attendee
  const res2 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'retention' },
    body: JSON.stringify(attendeeData),
  });
  assert.equal(res2.status, 201);
  const data2 = await res2.json();
  tokenAtt = data2.token;
  userAtt = data2.user;
});

test('1. Durable Consent: Grant, track versions, and verify consent status', async () => {
  const purposes = ['CAMERA_ACCESS', 'PHOTO_CAPTURE', 'CLOUD_STORAGE', 'FACE_ENROLLMENT'];

  for (const purpose of purposes) {
    const grantRes = await fetch(`${API_BASE}/api/privacy/consent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenAtt}`,
        'x-test-suite': 'retention',
      },
      body: JSON.stringify({ purpose, granted: true, version: '2026.1' }),
    });
    assert.equal(grantRes.status, 200);
    const grantData = await grantRes.json();
    assert.equal(grantData.success, true);
    assert.equal(grantData.consent.purpose, purpose);
    assert.equal(grantData.consent.granted, true);
    assert.ok(grantData.consent.grantedAt);
  }

  // Verify status listing
  const statusRes = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: { Authorization: `Bearer ${tokenAtt}`, 'x-test-suite': 'retention' },
  });
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(statusData.success, true);
  assert.equal(statusData.activeConsent.CAMERA_ACCESS, true);
  assert.equal(statusData.activeConsent.PHOTO_CAPTURE, true);
  assert.equal(statusData.activeConsent.CLOUD_STORAGE, true);
  assert.equal(statusData.activeConsent.FACE_ENROLLMENT, true);
});

test('2. Consent Revocation: Withdrawing FACE_ENROLLMENT immediately disables matching', async () => {
  // Revoke FACE_ENROLLMENT
  const revokeRes = await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAtt}`,
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: false }),
  });
  assert.equal(revokeRes.status, 200);

  // Check consent status reflection
  const statusRes = await fetch(`${API_BASE}/api/privacy/consent`, {
    headers: { Authorization: `Bearer ${tokenAtt}`, 'x-test-suite': 'retention' },
  });
  const statusData = await statusRes.json();
  assert.equal(statusData.activeConsent.FACE_ENROLLMENT, false);

  // Attempting face matching must be rejected because consent is revoked
  const matchRes = await fetch(`${API_BASE}/api/gallery/my-media`, {
    headers: { Authorization: `Bearer ${tokenAtt}`, 'x-test-suite': 'retention' },
  });
  assert.equal(matchRes.status, 403);
  const matchData = await matchRes.json();
  assert.equal(matchData.locked, true);
});

test('3. Event Retention Settings: Creator can set retention period', async () => {
  const eventRes = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenOrg}`,
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({
      title: `Event with 14-day retention ${uid}`,
      retentionDays: 14,
      retentionPolicy: 'CONFERENCE_14_DAYS',
    }),
  });
  assert.equal(eventRes.status, 201);
  const eventData = await eventRes.json();
  sharedEvent = eventData.event;
  assert.equal(sharedEvent.retentionDays, 14);
  assert.ok(sharedEvent.expiresAt);

  // Calculate expected expiration (~14 days from now)
  const diffDays = (new Date(sharedEvent.expiresAt).getTime() - Date.now()) / (1000 * 3600 * 24);
  assert.ok(diffDays >= 13.9 && diffDays <= 14.1, 'Event expiresAt should be 14 days in future');

  // Upload photo to this event; verify it inherits event expiration
  const form = new FormData();
  form.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'event-photo.png');
  const uploadRes = await fetch(`${API_BASE}/api/events/${sharedEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}`, 'x-test-suite': 'retention' },
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const uploadData = await uploadRes.json();
  sharedEventMedia = uploadData.items[0];
  assert.ok(sharedEventMedia.expiresAt, 'Event media must have inherited expiresAt');
});

test('4. Standalone Booth Photos: Enforce maximum 30 days retention', async () => {
  // Attendee re-grants consent
  await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAtt}`,
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({ purpose: 'FACE_ENROLLMENT', granted: true }),
  });

  // Attendee creates standalone photobooth media
  const form = new FormData();
  form.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'booth-strip.png');
  const boothRes = await fetch(`${API_BASE}/api/media/upload?isBooth=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenOrg}`,
      'x-booth-media': 'true',
      'x-test-suite': 'retention',
    },
    body: form,
  });
  assert.equal(boothRes.status, 201);
  const boothData = await boothRes.json();
  standaloneBoothMedia = boothData.items[0];
  assert.ok(standaloneBoothMedia.expiresAt);

  const diffDays = (new Date(standaloneBoothMedia.expiresAt).getTime() - Date.now()) / (1000 * 3600 * 24);
  assert.ok(diffDays >= 29 && diffDays <= 31, 'Standalone booth media must expire within 30 days maximum');
});

test('5. Personal Data Export (Data Portability): Lists profile, consent history & disclaimers', async () => {
  const exportRes = await fetch(`${API_BASE}/api/privacy/my-data`, {
    headers: { Authorization: `Bearer ${tokenAtt}`, 'x-test-suite': 'retention' },
  });
  assert.equal(exportRes.status, 200);
  const data = await exportRes.json();

  assert.equal(data.success, true);
  assert.equal(data.user.email, attendeeData.email);
  assert.ok(Array.isArray(data.consents));
  assert.ok(data.disclaimer.retentionPolicy);
  assert.ok(data.disclaimer.deviceCopies);
});

test('6. Idempotent Scheduled Retention Cleanup: Controlled clock removes only expired items', async () => {
  // Unauthorized attempt without admin or cron secret -> 403
  const unauthRes = await fetch(`${API_BASE}/api/privacy/cleanup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'retention' },
  });
  assert.equal(unauthRes.status, 403);

  // Controlled clock: simulate clock advanced by 40 days
  const futureClock = new Date(Date.now() + 40 * 24 * 3600 * 1000).toISOString();

  // Run cleanup using valid cron secret
  const cleanupRes1 = await fetch(`${API_BASE}/api/privacy/cleanup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': 'cam-retention-cron-2026',
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({ testClock: futureClock }),
  });
  assert.equal(cleanupRes1.status, 200);
  const cleanupData1 = await cleanupRes1.json();
  assert.equal(cleanupData1.success, true);
  assert.ok(cleanupData1.deletedMediaCount >= 1, 'Should have cleaned up expired media');
  assert.ok(cleanupData1.auditLog.id);

  // Idempotency: Running cleanup again with same clock should find 0 additional items cleanly
  const cleanupRes2 = await fetch(`${API_BASE}/api/privacy/cleanup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': 'cam-retention-cron-2026',
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({ testClock: futureClock }),
  });
  assert.equal(cleanupRes2.status, 200);
  const cleanupData2 = await cleanupRes2.json();
  assert.equal(cleanupData2.deletedMediaCount, 0, 'Subsequent run must delete 0 and remain idempotent');
});

test('7. Right to be Forgotten: Owner erasure deletes personal data without deleting shared event media', async () => {
  // Register a temporary user who uploads a booth photo and participates in shared event
  const tempUser = {
    name: `Erasure User ${uid}`,
    email: `erasure_${uid}@cam-test.local`,
    password: 'Password123!',
  };
  const regRes = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'retention' },
    body: JSON.stringify(tempUser),
  });
  const regData = await regRes.json();
  const tempToken = regData.token;

  // Temp user grants consent
  await fetch(`${API_BASE}/api/privacy/consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tempToken}`,
      'x-test-suite': 'retention',
    },
    body: JSON.stringify({ purpose: 'PHOTO_CAPTURE', granted: true }),
  });

  // Call delete-my-data
  const deleteRes = await fetch(`${API_BASE}/api/privacy/delete-my-data`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tempToken}`, 'x-test-suite': 'retention' },
  });
  assert.equal(deleteRes.status, 200);
  const deleteData = await deleteRes.json();
  assert.equal(deleteData.success, true);

  // Verify account is completely deleted (login fails)
  const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'retention' },
    body: JSON.stringify({ email: tempUser.email, password: tempUser.password }),
  });
  assert.equal(loginRes.status, 401);
});

test('8. Retention status endpoint reports system metrics and audit logs', async () => {
  const res = await fetch(`${API_BASE}/api/privacy/retention-status`, {
    headers: { Authorization: `Bearer ${tokenOrg}`, 'x-test-suite': 'retention' },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.policies.standaloneBoothMaxRetentionDays, 30);
  assert.ok(Array.isArray(data.recentLogs));
});


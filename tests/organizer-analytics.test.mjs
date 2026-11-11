import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org A Analytics ${uid}`,
  email: `orga_analytics_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org B Analytics ${uid}`,
  email: `orgb_analytics_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeData = {
  name: `Attendee Analytics ${uid}`,
  email: `attendee_analytics_${uid}@cam-test.local`,
  password: 'Password123!',
};

const adminData = {
  name: `Admin Analytics ${uid}`,
  email: `admin_analytics_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAttendee = '';
let userAttendee = null;

let tokenAdmin = '';
let userAdmin = null;

let eventA = null;
let eventB = null;
let eventPrivate = null;
let mediaAId = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Org A, Org B, Attendee, Admin, and create events', async () => {
  // 1. Org A
  const resOrgA = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'analytics' },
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
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'analytics' },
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

  // 3. Attendee
  const resAtt = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'analytics' },
    body: JSON.stringify(attendeeData),
  });
  assert.equal(resAtt.status, 201);
  const dataAtt = await resAtt.json();
  tokenAttendee = dataAtt.token;
  userAttendee = dataAtt.user;

  // 4. Admin
  const resAdmin = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'analytics' },
    body: JSON.stringify(adminData),
  });
  assert.equal(resAdmin.status, 201);
  const dataAdmin = await resAdmin.json();
  tokenAdmin = dataAdmin.token;
  userAdmin = dataAdmin.user;

  // Promote Admin directly in test database fixture
  execSync(
    `python -c "import psycopg; conn = psycopg.connect('postgresql://postgres:postgres@localhost:5432/event_gallery'); conn.execute(\\"UPDATE users SET role = 'ADMIN' WHERE id = '${userAdmin.id}'\\"); conn.commit()"`
  );

  const resLoginAdmin = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminData.email, password: adminData.password }),
  });
  assert.equal(resLoginAdmin.status, 200);
  const dataLoginAdmin = await resLoginAdmin.json();
  tokenAdmin = dataLoginAdmin.token;
  userAdmin = dataLoginAdmin.user;
  assert.equal(userAdmin.role, 'ADMIN');

  // 5. Create Event A
  const resEvA = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      title: `Event A Analytics ${uid}`,
      description: 'Analytics Event A for testing',
      date: '2026-11-20',
      location: 'Bandung',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvA.status, 201);
  const dataEvA = await resEvA.json();
  eventA = dataEvA.event;

  // Upload sample photo to Event A
  const boundary = '----WebKitFormBoundaryAnalyticsTest' + uid;
  const bodyBuffer = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photos"; filename="test1.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    ONE_PIXEL_PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resUpload = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrgA}`,
    },
    body: bodyBuffer,
  });
  assert.equal(resUpload.status, 201);
  const dataUpload = await resUpload.json();
  mediaAId = dataUpload.items[0].id;

  // 6. Create Event B (Org B)
  const resEvB = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({
      title: `Event B Analytics ${uid}`,
      description: 'Analytics Event B for testing',
      date: '2026-11-21',
      location: 'Jakarta',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvB.status, 201);
  const dataEvB = await resEvB.json();
  eventB = dataEvB.event;

  // 7. Create Private Unlisted Event (Org A)
  const resEvPriv = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      title: `Private Event Analytics ${uid}`,
      description: 'Private unlisted event for analytics permission testing',
      date: '2026-11-22',
      location: 'Surabaya',
      isPublic: false,
      accessMode: 'UNLISTED',
      accessKey: `secret-key-${uid}`,
    }),
  });
  assert.equal(resEvPriv.status, 201);
  const dataEvPriv = await resEvPriv.json();
  eventPrivate = dataEvPriv.event;
});

test('1. Metric recording validation and atomic increment', async () => {
  // Reject invalid metric name
  const resInvalid = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metric: 'INVALID_METRIC_FOOBAR' }),
  });
  assert.equal(resInvalid.status, 400);
  const dataInvalid = await resInvalid.json();
  assert.match(dataInvalid.error, /Invalid metric name/i);

  // Record valid metric VISIT
  const resVisit1 = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metric: 'VISIT' }),
  });
  assert.equal(resVisit1.status, 200);
  const dataVisit1 = await resVisit1.json();
  assert.equal(dataVisit1.success, true);
  assert.equal(dataVisit1.metric, 'VISIT');

  // Record second VISIT on same day - should increment atomically
  const resVisit2 = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metric: 'VISIT' }),
  });
  assert.equal(resVisit2.status, 200);

  // Record SEARCH_ATTEMPT 5 times
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'SEARCH_ATTEMPT' }),
    });
    assert.equal(res.status, 200);
  }

  // Record SEARCH_MATCH 4 times
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'SEARCH_MATCH' }),
    });
    assert.equal(res.status, 200);
  }

  // Record DOWNLOAD 3 times
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'DOWNLOAD' }),
    });
    assert.equal(res.status, 200);
  }

  // Record BOOTH_COMPLETE 2 times
  for (let i = 0; i < 2; i++) {
    const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'BOOTH_COMPLETE' }),
    });
    assert.equal(res.status, 200);
  }
});

test('2. Unlisted/private event access control on telemetry recording', async () => {
  // Telemetry recording without accessKey on unlisted event should be forbidden (403)
  const resNoKey = await fetch(`${API_BASE}/api/events/${eventPrivate.slug}/analytics/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metric: 'VISIT' }),
  });
  assert.equal(resNoKey.status, 403);

  // Telemetry recording with valid accessKey should succeed (200)
  const resWithKey = await fetch(
    `${API_BASE}/api/events/${eventPrivate.slug}/analytics/record?accessKey=${eventPrivate.accessKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'VISIT' }),
    }
  );
  assert.equal(resWithKey.status, 200);
  const dataWithKey = await resWithKey.json();
  assert.equal(dataWithKey.success, true);
});

test('3. Authorization boundary on GET /api/events/:slug/analytics', async () => {
  // 3a. Unauthenticated request rejected with 401
  const resUnauth = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`);
  assert.equal(resUnauth.status, 401);

  // 3b. Regular Attendee rejected with 403
  const resAtt = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resAtt.status, 403);

  // 3c. Non-owner Organizer B rejected with 403
  const resOrgB = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenOrgB}` },
  });
  assert.equal(resOrgB.status, 403);

  // 3d. Event Owner Organizer A granted 200 OK
  const resOwner = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(resOwner.status, 200);
  const dataOwner = await resOwner.json();
  assert.equal(dataOwner.success, true);
  assert.equal(dataOwner.event.id, eventA.id);

  // 3e. System ADMIN granted 200 OK
  const resAdmin = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(resAdmin.status, 200);
  const dataAdmin = await resAdmin.json();
  assert.equal(dataAdmin.success, true);
});

test('4. Metric calculation and aggregation accuracy', async () => {
  const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(res.status, 200);
  const data = await res.json();

  // Summary validation
  assert.equal(data.summary.visits.total, 2, 'Visits total should equal 2');
  assert.equal(data.summary.visits.today, 2, 'Visits today should equal 2');

  assert.equal(data.summary.searches.attempts, 5, 'Search attempts should equal 5');
  assert.equal(data.summary.searches.matches, 4, 'Search matches should equal 4');
  assert.equal(data.summary.searches.completionRate, 80, 'Completion rate should equal 80% (4 / 5)');

  assert.equal(data.summary.downloads.total, 3, 'Downloads should equal 3');
  assert.equal(data.summary.booth.completedSessions, 2, 'Booth completed sessions should equal 2');

  // Daily trends validation
  assert.ok(Array.isArray(data.dailyTrends), 'Daily trends should be an array');
  assert.equal(data.dailyTrends.length, 14, 'Should contain 14 daily trend points');

  const todayStr = new Date().toISOString().split('T')[0];
  const todayPoint = data.dailyTrends.find((p) => p.date === todayStr);
  assert.ok(todayPoint, 'Today point should exist in daily trends');
  assert.equal(todayPoint.visits, 2);
  assert.equal(todayPoint.searches, 5);
  assert.equal(todayPoint.matches, 4);
  assert.equal(todayPoint.downloads, 3);
  assert.equal(todayPoint.boothSessions, 2);
});

test('5. Feedback summary and QR session claim aggregation', async () => {
  // 5a. Submit participant feedback on mediaA
  const resFeedback = await fetch(`${API_BASE}/api/media/${mediaAId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAttendee}` },
    body: JSON.stringify({ feedback: 'CONFIRMED', similarityScore: 94, distance: 0.22 }),
  });
  assert.equal(resFeedback.status, 200);

  // 5b. Generate QR claim token for Event A
  const resClaim = await fetch(`${API_BASE}/api/claims/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      eventId: eventA.id,
      mediaId: mediaAId,
      claimType: 'OWNERSHIP_CLAIM',
      expiresInHours: 24,
    }),
  });
  assert.equal(resClaim.status, 201);

  // 5c. Fetch analytics and verify integration
  const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.summary.feedback.total, 1);
  assert.equal(data.summary.feedback.confirmed, 1);
  assert.equal(data.summary.feedback.rejected, 0);
  assert.equal(data.summary.feedback.confirmationRate, 100);

  assert.ok(data.summary.claims.total >= 1);
  assert.ok(data.summary.claims.active >= 1);
});

test('6. CSV Export endpoint format and structure', async () => {
  const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics?format=csv`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/csv/);
  assert.match(res.headers.get('content-disposition') || '', new RegExp(`${eventA.slug}-analytics.csv`));

  const csvText = await res.text();
  const lines = csvText.trim().split(/\r?\n/);
  assert.equal(lines[0], 'Date,Visits,Search Attempts,Search Matches,Downloads,Booth Sessions');
  assert.ok(lines.length >= 14, 'Should contain at least 14 days of CSV rows');
});

test('7. Biometric privacy guarantee: zero biometric vectors or attendee PII leaked', async () => {
  const res = await fetch(`${API_BASE}/api/events/${eventA.slug}/analytics`, {
    headers: { Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(res.status, 200);
  const jsonStr = await res.text();

  // Biometric and PII isolation checks
  assert.equal(jsonStr.includes('embedding'), false, 'Should not contain raw embedding vectors');
  assert.equal(jsonStr.includes('faceVector'), false, 'Should not contain face vectors');
  assert.equal(jsonStr.includes('pgvector'), false, 'Should not contain pgvector terminology');
  assert.equal(jsonStr.includes('cosineDistance'), false, 'Should not contain raw distance math');
  assert.equal(jsonStr.includes(attendeeData.email), false, 'Should not contain attendee email in aggregate analytics');

  // Verify documented definitions exist
  const data = JSON.parse(jsonStr);
  assert.ok(data.definitions, 'Definitions should be included in analytics response');
  assert.ok(data.definitions.visits, 'Visits definition should be documented');
  assert.ok(data.definitions.searches, 'Searches definition should be documented');
  assert.ok(data.definitions.privacyNote, 'Privacy note should be documented');
});

import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgData = {
  name: `Org Similar ${uid}`,
  email: `org_sim_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeAlice = {
  name: `Attendee Alice ${uid}`,
  email: `alice_sim_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeBob = {
  name: `Attendee Bob ${uid}`,
  email: `bob_sim_${uid}@cam-test.local`,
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

test('Setup: Register Organizer, Alice, Bob, and create public & private events with media', async () => {
  // 1. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'similarity' },
    body: JSON.stringify(orgData),
  });
  assert.equal(resOrg.status, 201);
  const dataOrg = await resOrg.json();

  const resRole = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dataOrg.token}` },
    body: JSON.stringify({ userId: dataOrg.user.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRole.status, 200);
  const roleData = await resRole.json();
  tokenOrg = roleData.token;
  userOrg = roleData.user;

  // 2. Alice
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'similarity' },
    body: JSON.stringify(attendeeAlice),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  // 3. Bob
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'similarity' },
    body: JSON.stringify(attendeeBob),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;

  // 4. Create Public Event
  const resPub = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ title: `Public Showcase ${uid}`, accessMode: 'PUBLIC' }),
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

  // 6. Create Private Event
  const resPriv = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ title: `Confidential Gala ${uid}`, accessMode: 'INVITED_ONLY' }),
  });
  assert.equal(resPriv.status, 201);
  const dataPriv = await resPriv.json();
  privateEvent = dataPriv.event;

  // 7. Upload photo to Private Event
  const formPriv = new FormData();
  formPriv.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'confidential_moment.png');
  const resUpPriv = await fetch(`${API_BASE}/api/events/${privateEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}` },
    body: formPriv,
  });
  assert.equal(resUpPriv.status, 201);
  const dataUpPriv = await resUpPriv.json();
  privatePhotoId = dataUpPriv.items[0].id;

  // 8. Enroll synthetic face embedding for Alice and index face on publicPhotoId
  const { execSync } = await import('child_process');
  execSync(`python scratch/enroll_test_face.py ${userAlice.id} ${publicPhotoId}`);
});

test('1. Similarity Score Metric: Calibrated non-negative visual similarity scores', async () => {
  // Query public event personal media with enrolled face
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/my-media?sensitivity=0.50`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(typeof data.stats === 'object');
  assert.ok('topSimilarity' in data.stats, 'Response stats must include topSimilarity');
  assert.ok('avgSimilarity' in data.stats, 'Response stats must include avgSimilarity');
  assert.ok('topConfidence' in data.stats, 'Backward-compatible topConfidence alias must be present');
  assert.ok(data.items.length >= 1, 'Matched media item must be returned');
  assert.ok(data.items[0].similarityScore >= 95, 'Similarity score must be >= 95 for identical vector');
  assert.equal(data.items[0].confidenceScore, data.items[0].similarityScore);
});

test('2. Match Feedback Lifecycle: Submit "This is me" (CONFIRMED) and verify persistence', async () => {
  // Alice submits "This is me" on public photo
  const resFeedback = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ feedback: 'CONFIRMED' }),
  });
  assert.equal(resFeedback.status, 200);
  const dataFeedback = await resFeedback.json();
  assert.equal(dataFeedback.success, true);
  assert.equal(dataFeedback.feedback.feedback, 'CONFIRMED');

  // Verify feedback status endpoint
  const resGet = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resGet.status, 200);
  const dataGet = await resGet.json();
  assert.equal(dataGet.feedback, 'CONFIRMED');
});

test('3. Feedback Update & Clear: Change to "Not me" (REJECTED) and then clear feedback', async () => {
  // Alice changes feedback to "Not me"
  const resUpdate = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ feedback: 'REJECTED' }),
  });
  assert.equal(resUpdate.status, 200);
  const dataUpdate = await resUpdate.json();
  assert.equal(dataUpdate.feedback.feedback, 'REJECTED');

  // Verify status is now REJECTED
  const resCheck = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataCheck = await resCheck.json();
  assert.equal(dataCheck.feedback, 'REJECTED');

  // Alice deletes / clears feedback
  const resDel = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resDel.status, 200);

  // Status is now null (neutral)
  const resCheckAfter = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  const dataCheckAfter = await resCheckAfter.json();
  assert.equal(dataCheckAfter.feedback, null);
});

test('4. Participant Isolation: User A feedback is never exposed to or overwritten by User B', async () => {
  // Alice confirms photo
  await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ feedback: 'CONFIRMED' }),
  });

  // Bob checks his own feedback on that same photo -> must be null
  const resBobCheck = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobCheck.status, 200);
  const dataBobCheck = await resBobCheck.json();
  assert.equal(dataBobCheck.feedback, null, 'User B must not see User A feedback');

  // Bob marks it as REJECTED for himself
  await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ feedback: 'REJECTED' }),
  });

  // Alice checks her feedback again -> must still be CONFIRMED
  const resAliceCheck = await fetch(`${API_BASE}/api/media/${publicPhotoId}/feedback`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceCheck.status, 200);
  const dataAliceCheck = await resAliceCheck.json();
  assert.equal(dataAliceCheck.feedback, 'CONFIRMED', 'User B submission must not overwrite User A feedback');
});

test('5. Permission Boundary: Cannot submit feedback on private event media without membership', async () => {
  // Bob attempts to submit feedback on privatePhotoId (not a member of privateEvent)
  const resPrivateFeedback = await fetch(`${API_BASE}/api/media/${privatePhotoId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ feedback: 'CONFIRMED' }),
  });
  assert.equal(resPrivateFeedback.status, 403, 'Submitting feedback on unauthorized private media must return 403');
  const errData = await resPrivateFeedback.json();
  assert.match(errData.error, /permission/i);
});

test('6. Non-Ownership Invariance: Confirming a match does NOT transfer media ownership', async () => {
  // Alice has CONFIRMED publicPhotoId. Alice now attempts to delete the organizer\'s media.
  const resDeleteAttempt = await fetch(`${API_BASE}/api/media/${publicPhotoId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  // Must be rejected with 403 Forbidden (or 401 if role requirement fails)
  assert.ok([401, 403].includes(resDeleteAttempt.status), 'Attendee cannot delete organizer media even if confirmed');

  // Confirm media record still exists
  const resCheckStillExists = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/media`);
  assert.equal(resCheckStillExists.status, 200);
  const dataEventMedia = await resCheckStillExists.json();
  const exists = dataEventMedia.items.some((m) => m.id === publicPhotoId);
  assert.equal(exists, true, 'Organizer media must remain intact');
});

test('7. Organizer Feedback Summary: Aggregate counts without biometric leakage', async () => {
  // 1. Organizer queries feedback summary for publicEvent
  const resSummary = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/feedback-summary`, {
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resSummary.status, 200);
  const dataSummary = await resSummary.json();
  assert.equal(dataSummary.success, true);
  assert.equal(dataSummary.eventId, publicEvent.id);
  assert.ok(dataSummary.totalFeedback >= 2, 'Must count both Alice (CONFIRMED) and Bob (REJECTED)');
  assert.ok(dataSummary.confirmedCount >= 1);
  assert.ok(dataSummary.rejectedCount >= 1);
  assert.ok(typeof dataSummary.confirmationRate === 'number');

  // 2. Non-organizer (Bob) is denied access to feedback summary -> 403 Forbidden
  const resBobSummary = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/feedback-summary`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobSummary.status, 403, 'Non-organizer must not access feedback summary');
});

test('8. Consented Evaluation Set Benchmark: Measure metric properties and calibration', async () => {
  // Dynamically import the calibrated scoring function
  const { computeSimilarityScore } = await import('../apps/api/dist/routes/media.js');

  // Test calibrated distance-to-similarity monotonic curve
  const dVeryClose = 0.10;
  const dStandardMatch = 0.30;
  const dThreshold = 0.50;
  const dDistant = 0.70;

  const scoreVeryClose = computeSimilarityScore(dVeryClose);
  const scoreStandard = computeSimilarityScore(dStandardMatch);
  const scoreThreshold = computeSimilarityScore(dThreshold);
  const scoreDistant = computeSimilarityScore(dDistant);

  assert.ok(scoreVeryClose >= 95, 'Distances <= 0.20 must yield high similarity >= 95%');
  assert.ok(scoreVeryClose > scoreStandard, 'Monotonic: smaller distance must produce higher score');
  assert.ok(scoreStandard > scoreThreshold, 'Monotonic: standard match must exceed threshold score');
  assert.ok(scoreThreshold > scoreDistant, 'Monotonic: threshold must exceed distant score');
  assert.ok(scoreDistant >= 0 && scoreDistant <= 60, 'Distant score must be bounded and low');

  // Boundary checks: negative distance clamped to 0
  assert.equal(computeSimilarityScore(-0.1), 99);
  // Extremely large distance clamped smoothly
  assert.ok(computeSimilarityScore(1.5) <= 40);
});

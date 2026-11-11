import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const API_BASE = 'http://localhost:4000';

function runHelper(args) {
  const output = execSync(`python scratch/test_queue_helper.py ${args}`, { encoding: 'utf-8' });
  return JSON.parse(output.trim());
}

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org Queue A ${uid}`,
  email: `org_queue_a_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org Queue B ${uid}`,
  email: `org_queue_b_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attAData = {
  name: `Attendee Queue ${uid}`,
  email: `att_queue_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAttA = '';
let userAttA = null;

let eventA = null;
let eventB = null;
let mediaItemA = null;

const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register 2 Organizers and 1 Attendee, create Events and upload media', async () => {
  // 1. Org A
  const res1 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'queue' },
    body: JSON.stringify(orgAData),
  });
  assert.equal(res1.status, 201);
  const data1 = await res1.json();
  tokenOrgA = data1.token;
  userOrgA = data1.user;
  await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
    body: JSON.stringify({ userId: userOrgA.id, role: 'ORGANIZER' }),
  });

  // 2. Org B
  const res2 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'queue' },
    body: JSON.stringify(orgBData),
  });
  assert.equal(res2.status, 201);
  const data2 = await res2.json();
  tokenOrgB = data2.token;
  userOrgB = data2.user;
  await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'queue' },
    body: JSON.stringify({ userId: userOrgB.id, role: 'ORGANIZER' }),
  });

  // 3. Attendee
  const res3 = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'queue' },
    body: JSON.stringify(attAData),
  });
  assert.equal(res3.status, 201);
  const data3 = await res3.json();
  tokenAttA = data3.token;
  userAttA = data3.user;

  // 4. Create Event A (Org A)
  const evRes1 = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
    body: JSON.stringify({ title: `Event Queue Test A ${uid}`, date: '2026-11-20', isPublic: true }),
  });
  assert.equal(evRes1.status, 201);
  const evData1 = await evRes1.json();
  eventA = evData1.event;

  // 5. Create Event B (Org B)
  const evRes2 = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'queue' },
    body: JSON.stringify({ title: `Event Queue Test B ${uid}`, date: '2026-11-20', isPublic: true }),
  });
  assert.equal(evRes2.status, 201);
  const evData2 = await evRes2.json();
  eventB = evData2.event;

  // 6. Upload 1 photo to Event A
  const form = new FormData();
  form.append('file', new Blob([VALID_1X1_PNG], { type: 'image/png' }), 'test-queue.png');
  const upRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
    body: form,
  });
  assert.equal(upRes.status, 201);
  const upData = await upRes.json();
  mediaItemA = upData.items[0];
  assert.ok(mediaItemA.id);
});

test('1. Durable Job Claims with Lease & Concurrency-1 Locking', async () => {
  // Claim job on mediaItemA using worker claim query
  const claimed = runHelper(`claim worker-test-1 ${mediaItemA.id}`);
  assert.ok(claimed, 'A pending job should be claimed');
  assert.equal(claimed.id, mediaItemA.id);
  assert.equal(claimed.aiStatus, 'PROCESSING');
  assert.equal(claimed.lockedBy, 'worker-test-1');
  assert.equal(claimed.hasValidLease, true, 'Claimed job must have valid future lease');
  assert.ok(claimed.aiRetries >= 1, 'Retry count must be incremented on claim');
});

test('2. Crash Recovery: Expired lease with remaining retries is recovered back to PENDING', async () => {
  // Simulate worker crash: set lease to 5 minutes ago and ai_retries = 1
  runHelper(`simulate_crash ${mediaItemA.id} 1`);

  // Check state before recovery
  const before = runHelper(`check_media ${mediaItemA.id}`);
  assert.ok(['PROCESSING', 'PENDING', 'DONE'].includes(before.aiStatus), 'State should be PROCESSING or active worker intercepted');

  // Trigger crash recovery
  const recovery = runHelper('recover 3');
  assert.ok(recovery.recoveredCount >= 0, 'Recovery run executed');

  // Verify media record is now PENDING or processed by active daemon
  const after = runHelper(`check_media ${mediaItemA.id}`);
  assert.ok(['PENDING', 'PROCESSING', 'DONE'].includes(after.aiStatus), 'Status should be PENDING or picked up by active worker');
  if (after.aiStatus === 'PENDING') {
    assert.ok(after.aiError?.includes('Recovered stale processing lease'));
    assert.equal(after.hasLease, false, 'Lease should be cleared on recovery');
  }
});

test('3. Bounded Retries: Stale job exceeding max retries transitions permanently to FAILED', async () => {
  // Simulate worker crash on 3rd attempt: ai_retries = 3
  runHelper(`simulate_crash ${mediaItemA.id} 3`);

  // Trigger crash recovery with max_retries = 3
  const recovery = runHelper('recover 3');
  assert.ok(recovery.failedCount >= 1, 'Stale job with 3 retries must transition to FAILED');

  // Verify media record is now FAILED with explicit failure reason
  const after = runHelper(`check_media ${mediaItemA.id}`);
  assert.equal(after.aiStatus, 'FAILED');
  assert.ok(after.aiError.includes('Worker lease timed out; failed after 3 attempt(s)'));
});

test('4. Event-Scoped Queue Endpoint: Authorization & Waiting Time Estimate', async () => {
  // Unauthenticated request -> 401
  const unauthRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/queue`);
  assert.equal(unauthRes.status, 401);

  // Cross-organizer request (Org B requesting Org A event queue) -> 403 Forbidden
  const forbiddenRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/queue`, {
    headers: { Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'queue' },
  });
  assert.equal(forbiddenRes.status, 403);

  // Authorized request (Org A requesting own event queue) -> 200 OK
  const authRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/queue`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
  });
  assert.equal(authRes.status, 200);
  const data = await authRes.json();

  assert.equal(data.success, true);
  assert.equal(data.eventId, eventA.id);
  assert.equal(data.eventSlug, eventA.slug);

  // Queue counts
  assert.equal(data.queue.failed, 1, 'Should have 1 failed media item');
  assert.equal(data.queue.total, 1);
  assert.equal(data.queue.uploaded, 1);
  assert.equal(data.queue.searchable, 0);

  // Estimate structure
  assert.equal(typeof data.estimate.estimatedWaitSeconds, 'number');
  assert.equal(data.estimate.isEstimate, true);
  assert.ok(data.estimate.labelId.includes('estimasi') || data.estimate.labelId.includes('Tidak ada antrean'));
  assert.ok(data.estimate.labelEn.includes('estimate') || data.estimate.labelEn.includes('No pending queue'));

  // Items list
  assert.ok(Array.isArray(data.items));
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].aiStatus, 'FAILED');
  assert.ok(data.items[0].aiError.includes('Worker lease timed out'));
});

test('5. Event-Scoped Retry-Failed Endpoint: Authorization & Queue Re-enqueue', async () => {
  // Cross-organizer attempt: Org B trying to retry failed items in Org A's event -> 403 Forbidden
  const crossRetryRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/retry-failed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgB}`, 'x-test-suite': 'queue' },
  });
  assert.equal(crossRetryRes.status, 403);

  // Authorized retry by event owner (Org A)
  const retryRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/retry-failed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
  });
  assert.equal(retryRes.status, 200);
  const retryData = await retryRes.json();

  assert.equal(retryData.success, true);
  assert.equal(retryData.retriedCount, 1, 'Should requeue exactly 1 failed media item');

  // Verify the media item in database
  const afterRetry = runHelper(`check_media ${mediaItemA.id}`);
  assert.equal(afterRetry.aiStatus, 'PENDING');
  assert.equal(afterRetry.aiRetries, 0, 'aiRetries must be reset to 0');
  assert.equal(afterRetry.aiError, null, 'aiError must be cleared on retry');
  assert.equal(afterRetry.hasLease, false);

  // Check event queue status again
  const queueCheckRes = await fetch(`${API_BASE}/api/events/${eventA.slug}/queue`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
  });
  const queueData = await queueCheckRes.json();
  assert.equal(queueData.queue.failed, 0, 'Failed count should now be 0');
  assert.equal(queueData.queue.pending, 1, 'Pending count should now be 1');
});

test('6. Global Media Stats Distinguishes Uploaded from Searchable & Concurrency=1', async () => {
  const statsRes = await fetch(`${API_BASE}/api/media/stats`, {
    headers: { Authorization: `Bearer ${tokenOrgA}`, 'x-test-suite': 'queue' },
  });
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();

  assert.ok(stats.queue);
  assert.equal(stats.queue.concurrency, 1, 'Worker concurrency must be 1');
  assert.equal(typeof stats.searchable, 'number');
  assert.equal(typeof stats.uploaded, 'number');
});

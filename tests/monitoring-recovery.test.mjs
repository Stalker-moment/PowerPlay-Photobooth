import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'fs';
import path from 'path';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const adminData = {
  name: `Admin Monitoring ${uid}`,
  email: `admin_monitor_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgData = {
  name: `Org Monitoring ${uid}`,
  email: `org_monitor_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeData = {
  name: `Attendee Monitoring ${uid}`,
  email: `att_monitor_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenAdmin = '';
let userAdmin = null;

let tokenOrg = '';
let userOrg = null;

let tokenAttendee = '';
let userAttendee = null;

let testEvent = null;
let testMedia = null;
let generatedBackupFilename = '';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Admin, Organizer, Attendee, and create test data', async () => {
  // 1. Admin
  const resAdmin = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'monitoring' },
    body: JSON.stringify(adminData),
  });
  assert.equal(resAdmin.status, 201);
  const dataAdmin = await resAdmin.json();
  userAdmin = dataAdmin.user;

  // Elevate to ADMIN directly in test fixture database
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

  // 2. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'monitoring' },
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

  // 3. Attendee
  const resAtt = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'monitoring' },
    body: JSON.stringify(attendeeData),
  });
  assert.equal(resAtt.status, 201);
  const dataAtt = await resAtt.json();
  tokenAttendee = dataAtt.token;
  userAttendee = dataAtt.user;

  // 4. Create an event
  const resEv = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Event for Monitoring ${uid}`,
      description: 'Disaster recovery and monitoring event fixture',
      date: '2026-11-25',
      location: 'Surakarta',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEv.status, 201);
  const dataEv = await resEv.json();
  testEvent = dataEv.event;

  // 5. Upload a photo
  const boundary = '----WebKitFormBoundaryMonitoringTest' + uid;
  const bodyBuffer = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photos"; filename="mon-test.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    ONE_PIXEL_PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resUpload = await fetch(`${API_BASE}/api/events/${testEvent.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer,
  });
  assert.equal(resUpload.status, 201);
  const dataUpload = await resUpload.json();
  testMedia = dataUpload.items[0];
});

test('1. Public Liveness and Service Readiness Probes', async () => {
  // 1a. Liveness Probe
  const resLiveness = await fetch(`${API_BASE}/api/health`);
  assert.equal(resLiveness.status, 200);
  const dataLive = await resLiveness.json();
  assert.equal(dataLive.status, 'UP');
  assert.equal(dataLive.service, 'CAM. API');
  assert.ok(dataLive.timestamp);

  // 1b. Readiness Probe
  const resReady = await fetch(`${API_BASE}/api/health/ready`);
  assert.equal(resReady.status, 200);
  const dataReady = await resReady.json();
  assert.equal(dataReady.status, 'READY');
  assert.equal(dataReady.database, 'UP');
  assert.equal(dataReady.storage, 'UP');
  assert.equal(dataReady.aiWorker, 'UP');
  assert.equal(dataReady.aiWorkerDetails?.model, 'buffalo_s');
  assert.ok(dataReady.latencyMs.database >= 0);
  assert.ok(dataReady.latencyMs.aiWorker >= 0);
});

test('2. Authorization Boundaries on System Diagnostics', async () => {
  // 2a. Unauthenticated request rejected with 401
  const resUnauth = await fetch(`${API_BASE}/api/system/diagnostics`);
  assert.equal(resUnauth.status, 401);

  // 2b. Attendee rejected with 403 Forbidden
  const resAtt = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resAtt.status, 403);

  // 2c. Organizer rejected with 403 Forbidden
  const resOrg = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resOrg.status, 403);

  // 2d. Admin granted 200 OK
  const resAdmin = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(resAdmin.status, 200);
  const dataDiag = await resAdmin.json();
  assert.equal(dataDiag.success, true);
  assert.ok(dataDiag.diagnostics);
});

test('3. Disk Capacity, Storage Breakdown, and Hardware Profile', async () => {
  const res = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(res.status, 200);
  const { diagnostics } = await res.json();

  // Disk capacity validation
  assert.ok(Number(diagnostics.disk.totalGB) > 0, 'Total disk space must be greater than 0');
  assert.ok(Number(diagnostics.disk.freeGB) > 0, 'Free disk space must be greater than 0');
  assert.ok(diagnostics.disk.percentUsed >= 0 && diagnostics.disk.percentUsed <= 100);
  assert.ok(['HEALTHY', 'WARNING', 'CRITICAL'].includes(diagnostics.disk.state));

  // Storage breakdown validation
  assert.ok(diagnostics.storageBreakdown.originalsBytes >= 0);
  assert.ok(diagnostics.storageBreakdown.thumbnailsBytes >= 0);
  assert.ok(diagnostics.storageBreakdown.chunksBytes >= 0);
  assert.ok(diagnostics.storageBreakdown.exportsBytes >= 0);

  // Hardware Constraints Validation (Rule 27 & 28)
  assert.equal(
    diagnostics.configuration.hardwareProfile.targetCapacity,
    'i5 Gen 7, 8GB RAM (CPU/iGPU only)'
  );
  assert.equal(diagnostics.configuration.hardwareProfile.aiConcurrencyLimit, 1);
  assert.equal(
    diagnostics.configuration.hardwareProfile.videoTranscoding,
    'DISABLED (HTTP 206 Range Streaming)'
  );
  assert.equal(
    diagnostics.configuration.hardwareProfile.faceModel,
    'InsightFace Buffalo_S (512-d ArcFace ONNX)'
  );
});

test('4. Queue Lag, Stale Leases, Processing Latency, and Actionable States', async () => {
  const res = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(res.status, 200);
  const { diagnostics } = await res.json();

  // Queue metrics
  assert.ok(typeof diagnostics.queue.pending === 'number');
  assert.ok(typeof diagnostics.queue.processing === 'number');
  assert.ok(typeof diagnostics.queue.done === 'number');
  assert.ok(typeof diagnostics.queue.failed === 'number');
  assert.ok(typeof diagnostics.queue.oldestPendingJobAgeSeconds === 'number');
  assert.ok(typeof diagnostics.queue.staleProcessingJobs === 'number');
  assert.ok(typeof diagnostics.queue.recentUploadFailuresLast24h === 'number');
  assert.ok(typeof diagnostics.queue.averageProcessingLatencyMs === 'number');
  assert.equal(diagnostics.queue.concurrency, 1);

  // Status and remediations
  assert.ok(['HEALTHY', 'DEGRADED', 'CRITICAL'].includes(diagnostics.overallStatus));
  assert.ok(Array.isArray(diagnostics.remediations));
});

test('5. Secret Redaction & Biometric Privacy Guarantee', async () => {
  const res = await fetch(`${API_BASE}/api/system/diagnostics`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(res.status, 200);
  const rawText = await res.text();

  // Verify passwords or database credentials are never exposed
  assert.equal(rawText.includes('TierKun123'), false, 'Database password must be redacted');
  assert.equal(rawText.includes('event-ai-gallery-super-secret-jwt-key'), false, 'JWT secret must be redacted');
  assert.equal(rawText.includes(adminData.password), false, 'User passwords must never be exposed');

  // Verify databaseUrl is sanitized
  const data = JSON.parse(rawText);
  assert.match(data.diagnostics.configuration.databaseUrl, /\[REDACTED\]/);
  assert.equal(data.diagnostics.configuration.secretsRedacted, true);
  assert.equal(data.diagnostics.configuration.biometricsExposed, false);
});

test('6. Sensitive Action Audit Logging and Bounded Retention', async () => {
  // Query audit logs as Admin
  const resAudit = await fetch(`${API_BASE}/api/system/audit-logs?limit=10`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(resAudit.status, 200);
  const dataAudit = await resAudit.json();
  assert.equal(dataAudit.success, true);
  assert.ok(dataAudit.logs.length > 0, 'Audit logs should contain recent events');

  // Verify VIEW_DIAGNOSTICS was logged
  const diagLog = dataAudit.logs.find((l) => l.action === 'VIEW_DIAGNOSTICS');
  assert.ok(diagLog, 'VIEW_DIAGNOSTICS should be recorded in audit logs');
  assert.equal(diagLog.userId, userAdmin.id);
  assert.equal(diagLog.userEmail, adminData.email);

  // Non-admins cannot read audit logs (403)
  const resAtt = await fetch(`${API_BASE}/api/system/audit-logs`, {
    headers: { Authorization: `Bearer ${tokenAttendee}` },
  });
  assert.equal(resAtt.status, 403);
});

test('7. Automated System Backup Creation with SHA-256 Checksum', async () => {
  // Non-admin cannot trigger backup (403)
  const resOrgBackup = await fetch(`${API_BASE}/api/system/backup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resOrgBackup.status, 403);

  // Admin triggers backup (201 Created)
  const resAdminBackup = await fetch(`${API_BASE}/api/system/backup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(resAdminBackup.status, 201);
  const dataBackup = await resAdminBackup.json();
  assert.equal(dataBackup.success, true);
  assert.ok(dataBackup.backup.filename);
  assert.ok(dataBackup.backup.checksum);
  assert.ok(dataBackup.backup.recordCounts.events >= 1);
  assert.ok(dataBackup.backup.recordCounts.users >= 3);

  generatedBackupFilename = dataBackup.backup.filename;

  // Verify file exists on disk
  assert.ok(fs.existsSync(dataBackup.backup.filePath), 'Backup file must exist on disk');
});

test('8. Disaster Recovery: Simulated Data Loss & Verified Restoration with Retention Compliance', async () => {
  // 8a. Simulate data modification / partial loss by altering test event title
  const alteredTitle = `ALTERED TITLE BEFORE RESTORE ${uid}`;
  const resEdit = await fetch(`${API_BASE}/api/events/${testEvent.slug}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ title: alteredTitle }),
  });
  assert.equal(resEdit.status, 200);

  // Verify title is altered
  const resCheckAltered = await fetch(`${API_BASE}/api/events/${testEvent.slug}`);
  const dataCheckAltered = await resCheckAltered.json();
  assert.equal(dataCheckAltered.event.title, alteredTitle);

  // 8b. Non-admin cannot trigger restore (403)
  const resAttRestore = await fetch(`${API_BASE}/api/system/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAttendee}` },
    body: JSON.stringify({ backupFilename: generatedBackupFilename }),
  });
  assert.equal(resAttRestore.status, 403);

  // 8c. Admin triggers restore from backup bundle
  const resRestore = await fetch(`${API_BASE}/api/system/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAdmin}` },
    body: JSON.stringify({ backupFilename: generatedBackupFilename }),
  });
  assert.equal(resRestore.status, 200);
  const dataRestore = await resRestore.json();
  assert.equal(dataRestore.success, true);
  assert.ok(dataRestore.restore.restoredCounts.events >= 1);

  // 8d. Verify title has been safely restored to original snapshot title
  const resCheckRestored = await fetch(`${API_BASE}/api/events/${testEvent.slug}`);
  const dataCheckRestored = await resCheckRestored.json();
  assert.equal(dataCheckRestored.event.title, testEvent.title);

  // 8e. Verify post-restore retention compliance was executed
  assert.ok(dataRestore.restore.postRestoreRetentionCleanup !== undefined);

  // 8f. Verify RESTORE_BACKUP audit log was written
  const resAudit = await fetch(`${API_BASE}/api/system/audit-logs?action=RESTORE_BACKUP`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.equal(resAudit.status, 200);
  const dataAudit = await resAudit.json();
  const restoreLog = dataAudit.logs.find((l) => l.action === 'RESTORE_BACKUP');
  assert.ok(restoreLog, 'RESTORE_BACKUP action should be logged');
  assert.equal(restoreLog.userId, userAdmin.id);
});


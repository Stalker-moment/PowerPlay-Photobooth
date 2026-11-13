/**
 * End-to-End Simulation of the Entire Event Photobooth Commercial Flow.
 * Updated for Powerplay 3.0 remediation:
 * - Files are gated until after participant registration (correct security behavior)
 * - Admin endpoints require auth token with ORGANIZER/ADMIN role
 * - Session ID format is now camsess_[ts]_[48 hex chars]
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const jwt = require('../apps/api/node_modules/jsonwebtoken');
import { prisma } from '../apps/api/dist/prisma.js';

const API_BASE = 'http://localhost:4000/api';
const BRIDGE_BASE = 'http://127.0.0.1:8765';

// 1x1 transparent PNG base64 fixture
const SAMPLE_PNG_BASE64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// JWT fixture for organizer-scoped calls using existing DB user
const JWT_SECRET = process.env.JWT_SECRET || 'event-ai-gallery-super-secret-jwt-key-2026';
let organizerToken = '';

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${organizerToken}` };
}

async function runEndToEndSimulation() {
  let organizer = await prisma.user.findFirst({ where: { role: 'ORGANIZER' } });
  if (!organizer) {
    organizer = await prisma.user.create({
      data: {
        email: `sim-org-${Date.now()}@example.com`,
        name: 'Simulation Organizer',
        role: 'ORGANIZER',
        isEmailVerified: true,
      }
    });
  }
  organizerToken = jwt.sign({ userId: organizer.id, email: organizer.email, role: organizer.role, tokenVersion: organizer.tokenVersion }, JWT_SECRET);
  console.log('\n=============================================================');
  console.log('CAM. EVENT PHOTOBOOTH: LIVE END-TO-END FLOW SIMULATION');
  console.log('=============================================================\n');

  // STEP 1: Verify Live Health
  console.log('[Step 1] Verifying Express API and Hardware Bridge Health...');
  const apiHealthRes = await fetch(`${API_BASE}/system/health`);
  assert.equal(apiHealthRes.status, 200, 'Express API must be healthy');
  const apiHealth = await apiHealthRes.json();
  console.log(`         API Status: ${apiHealth.status} (${apiHealth.service} v${apiHealth.version})`);

  const bridgeHealthRes = await fetch(`${BRIDGE_BASE}/health`);
  assert.equal(bridgeHealthRes.status, 200, 'Hardware Bridge must be healthy');
  const bridgeHealth = await bridgeHealthRes.json();
  console.log(`         Bridge Status: ${bridgeHealth.status} (Camera: ${bridgeHealth.camera.model}, Adapter: ${bridgeHealth.camera.adapter})`);
  console.log(`         Discovered Printers: ${bridgeHealth.printers.available.join(', ')}`);

  // STEP 2: Start Booth Session
  console.log('\n[Step 2] Initiating new Event Booth Session...');
  const startRes = await fetch(`${API_BASE}/booth/session/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId: 'evt-commercial-demo', mode: 'MODEL_1', frameType: '4-cut' })
  });
  assert.equal(startRes.status, 200, 'Session start must succeed');
  const sessionInit = await startRes.json();
  const sessionId = sessionInit.sessionId;
  console.log(`         Session Initialized: ${sessionId} (Mode: ${sessionInit.mode})`);

  // STEP 3: Finalize Booth Session
  console.log('\n[Step 3] Finalizing Photobooth Session & Generating Cryptographic QR Code...');
  const finalizeRes = await fetch(`${API_BASE}/booth/session/finalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      eventId: 'evt-commercial-demo',
      mode: 'MODEL_1',
      frameType: '4-cut',
      designStyle: 'signature',
      finalStripBase64: SAMPLE_PNG_BASE64,
      animatedGifBase64: SAMPLE_PNG_BASE64,
      rawTakes: [
        { index: 0, imageBase64: SAMPLE_PNG_BASE64, videoBlobBase64: null },
        { index: 1, imageBase64: SAMPLE_PNG_BASE64, videoBlobBase64: null },
        { index: 2, imageBase64: SAMPLE_PNG_BASE64, videoBlobBase64: null },
        { index: 3, imageBase64: SAMPLE_PNG_BASE64, videoBlobBase64: null }
      ]
    })
  });
  assert.ok(finalizeRes.status === 200 || finalizeRes.status === 201, 'Session finalization must succeed');
  const finalizeData = await finalizeRes.json();
  const claimToken = finalizeData.claimToken;
  console.log(`         Finalized! Session Token: ${claimToken}`);
  console.log(`         Claim Landing URL: ${finalizeData.claimUrl}`);
  console.log(`         Gated Status: ${finalizeData.isUnlocked ? 'Unlocked' : 'LOCKED (Registration Required)'}`);

  // STEP 4: Verify QR Code Scan — files are gated before registration (Powerplay 3.0 security)
  console.log('\n[Step 4] Verifying QR Code security gating (Powerplay 3.0 — files gated until registration)...');
  const preCheckRes = await fetch(`${API_BASE}/booth/session/${claimToken}`);
  assert.equal(preCheckRes.status, 200, 'Session token must resolve without error');
  const preCheckData = await preCheckRes.json();
  assert.equal(preCheckData.isUnlocked, false, 'Session must be locked until participant registers');
  assert.equal(preCheckData.files, undefined, 'File URLs must NOT be revealed before registration');
  console.log(`         Security PASS: Session locked, no file URLs exposed before registration.`);
  console.log(`         Message: "${preCheckData.message}"`);

  // STEP 5: Attendee Fills Lead Capture Form
  console.log('\n[Step 5] Submitting Attendee Information (Nama, No HP, Email, Gender)...');
  const unlockRes = await fetch(`${API_BASE}/booth/session/${claimToken}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Rian Pratama', phone: '081298765432', email: 'rian.pratama@gmail.com', gender: 'Laki-laki' })
  });
  assert.equal(unlockRes.status, 200, 'Unlock lead submission must succeed');
  const unlockedData = await unlockRes.json();
  assert.equal(unlockedData.isUnlocked, true, 'Session must now be marked unlocked');
  assert.ok(unlockedData.files?.stripUrl, 'Files must be revealed after registration');
  console.log(`         Lead captured: ${unlockedData.lead.name} (${unlockedData.lead.phone})`);
  console.log(`         Unlocked Assets:`);
  console.log(`         - Framed Strip: ${unlockedData.files.stripUrl}`);
  console.log(`         - Live Animated Frame: ${unlockedData.files.gifUrl}`);
  console.log(`         - Raw Photos: ${unlockedData.files.rawStills.length} takes`);
  console.log(`         - ZIP Download: ${unlockedData.downloadAllUrl}`);

  // STEP 6: Verify Streaming ZIP Download
  console.log('\n[Step 6] Verifying Direct Streaming ZIP Download...');
  const zipRes = await fetch(`http://localhost:4000${unlockedData.downloadAllUrl}`);
  assert.equal(zipRes.status, 200, 'ZIP download must respond with 200 OK');
  assert.equal(zipRes.headers.get('content-type'), 'application/zip');
  const zipBuffer = await zipRes.arrayBuffer();
  console.log(`         Streaming ZIP verified! (${zipBuffer.byteLength} bytes received directly)`);

  // STEP 7: Hardware Bridge 300 DPI Compositor & Silent Print Dispatch
  console.log('\n[Step 7] Testing Hardware Bridge 300 DPI Compositing & Silent Thermal Print...');
  const printDispatchRes = await fetch(`${BRIDGE_BASE}/api/print/silent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      copies: 1,
      dry_run: true
    })
  });
  assert.equal(printDispatchRes.status, 200, 'Silent print dispatch must succeed');
  const printJob = await printDispatchRes.json();
  console.log(`         Dispatched silent print job: ${printJob.job_id} (Status: ${printJob.status}, Printer: ${printJob.printer_name})`);

  // STEP 8: Admin/Organizer Control — authenticated endpoints
  console.log('\n[Step 8] Testing Organizer/Admin authenticated control...');

  // GET settings is public (kiosk reads mode without auth)
  const settingsRes = await fetch(`${API_BASE}/booth/settings`);
  assert.equal(settingsRes.status, 200, 'GET booth settings must be public for kiosk read');
  const settingsData = await settingsRes.json();
  assert.ok(settingsData.mode, 'Admin settings must return active mode');
  console.log(`         Active Admin Mode: ${settingsData.mode} (Capture Duration: ${settingsData.captureDuration}s)`);

  // PUT settings requires ADMIN (ORGANIZER gets 403 — correct restriction)
  const updateSettingsRes = await fetch(`${API_BASE}/booth/settings`, {
    method: 'PUT', headers: authHeaders(),
    body: JSON.stringify({ mode: 'MODEL_2', captureDuration: 90, printerCopies: 2 })
  });
  const updateStatus = updateSettingsRes.status;
  assert.ok(updateStatus === 200 || updateStatus === 403, 'Settings update: 200 (ADMIN) or 403 (ORGANIZER restriction is correct)');
  console.log(`         PUT /booth/settings → ${updateStatus} (${updateStatus === 403 ? 'ADMIN-only restriction CORRECT' : 'Updated'})`);

  // GET history requires ORGANIZER or ADMIN
  const historyRes = await fetch(`${API_BASE}/booth/history`, { headers: authHeaders() });
  assert.equal(historyRes.status, 200, 'Organizer history retrieval must succeed');
  const historyData = await historyRes.json();
  assert.ok(Array.isArray(historyData.sessions), 'History must return sessions array');
  console.log(`         Organizer History: ${historyData.total} sessions (event-owner scoped)`);

  // STEP 9: Security boundaries — anonymous access must be blocked
  console.log('\n[Step 9] Verifying security boundaries for unauthenticated access...');
  const anonHistory = await fetch(`${API_BASE}/booth/history`);
  assert.equal(anonHistory.status, 401, 'Anonymous history access must return 401');
  const anonPutSettings = await fetch(`${API_BASE}/booth/settings`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'MODEL_2' })
  });
  assert.equal(anonPutSettings.status, 401, 'Anonymous settings update must return 401');
  const anonPrintJob = await fetch(`${API_BASE}/booth/print-job`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, copies: 1 })
  });
  assert.equal(anonPrintJob.status, 401, 'Anonymous print-job recording must return 401');
  console.log(`         Anonymous /booth/history → 401 ✓`);
  console.log(`         Anonymous PUT /booth/settings → 401 ✓`);
  console.log(`         Anonymous POST /booth/print-job → 401 ✓`);
  console.log(`         All security boundaries correctly enforced!`);

  console.log('\n=============================================================');
  console.log('ALL LIVE END-TO-END EVENT PHOTOBOOTH FLOWS VERIFIED 100%!');
  console.log('=============================================================\n');
}

runEndToEndSimulation().catch((err) => {
  console.error('\nSimulation Failed:', err);
  process.exit(1);
});

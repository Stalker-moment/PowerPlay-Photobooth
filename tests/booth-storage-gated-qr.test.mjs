import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'crypto';
import { pathToFileURL } from 'node:url';

const projectRoot = process.cwd();

test('1. Session Storage Architecture: Isolated folders per session with raw/ and final/ subdirectories', async () => {
  const servicePath = path.join(projectRoot, 'apps/api/src/services/boothSessionService.ts');
  assert.ok(fs.existsSync(servicePath), 'boothSessionService.ts must exist');

  const distServiceUrl = pathToFileURL(path.join(projectRoot, 'apps/api/dist/services/boothSessionService.js')).href;
  const {
    getSessionStoragePaths,
    initSessionDirectories,
    saveSessionFilesToDisk,
  } = await import(distServiceUrl);

  // Test safe path resolution and directory traversal sanitization
  const normalPaths = getSessionStoragePaths('tech-conf-2026', 'camsess_123456_abcd');
  assert.ok(normalPaths.sessionDir.includes(path.join('events', 'tech-conf-2026', 'sessions', 'camsess_123456_abcd')));
  assert.ok(normalPaths.rawDir.endsWith('raw'));
  assert.ok(normalPaths.finalDir.endsWith('final'));

  // Test traversal sanitization
  const traversalPaths = getSessionStoragePaths('../../../etc', '../../secret');
  assert.ok(!traversalPaths.sessionDir.includes('..'), 'Path traversal characters must be stripped');

  // Test directory initialization on disk
  const testSessionId = `test_sess_${Date.now()}`;
  const testSlug = 'unit-test-event';
  const createdPaths = initSessionDirectories(testSlug, testSessionId);
  assert.ok(fs.existsSync(createdPaths.rawDir), 'rawDir must be created on disk');
  assert.ok(fs.existsSync(createdPaths.finalDir), 'finalDir must be created on disk');

  // Test saving session files
  const sample1PxPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const sample1PxJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

  const saved = await saveSessionFilesToDisk(
    {
      eventId: 'evt-test-1',
      eventSlug: testSlug,
      sessionId: testSessionId,
      mode: 'MODEL_1',
      layout: '4-cut',
      style: 'signature',
      finalStripBase64: sample1PxPng,
      finalGifBase64: sample1PxPng,
      rawTakes: [
        { index: 0, stillBase64: sample1PxJpg },
        { index: 1, stillBase64: sample1PxJpg },
      ],
    },
    createdPaths
  );

  assert.equal(saved.finalStrip, 'strip.png');
  assert.equal(saved.finalGif, 'strip.gif');
  assert.equal(saved.rawStills.length, 2);
  assert.ok(fs.existsSync(path.join(createdPaths.finalDir, 'strip.png')), 'strip.png must exist');
  assert.ok(fs.existsSync(path.join(createdPaths.finalDir, 'manifest.json')), 'manifest.json must exist');
  assert.ok(fs.existsSync(path.join(createdPaths.rawDir, 'take_01.jpg')), 'take_01.jpg must exist');

  // Cleanup unit test temp session folder
  try {
    fs.rmSync(createdPaths.sessionDir, { recursive: true, force: true });
  } catch {}
});

test('2. Cryptographic Token & Lead Validation: Base64url token, SHA-256 hash, Indonesian phone & email validation', async () => {
  const distServiceUrl = pathToFileURL(path.join(projectRoot, 'apps/api/dist/services/boothSessionService.js')).href;
  const {
    isValidPhoneNumber,
    isValidEmail,
    isValidGender,
  } = await import(distServiceUrl);

  // Test phone format (Indonesian mobile + international digits)
  assert.equal(isValidPhoneNumber('08123456789'), true);
  assert.equal(isValidPhoneNumber('+6281234567890'), true);
  assert.equal(isValidPhoneNumber('6281987654321'), true);
  assert.equal(isValidPhoneNumber('0812-3456-7890'), true);
  assert.equal(isValidPhoneNumber('12345'), false); // Too short
  assert.equal(isValidPhoneNumber('abcdefghijk'), false); // Non-digit

  // Test email format
  assert.equal(isValidEmail('tamu@event.id'), true);
  assert.equal(isValidEmail('attendee.vip@gmail.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail(''), false);

  // Test gender format
  assert.equal(isValidGender('Laki-laki'), true);
  assert.equal(isValidGender('Perempuan'), true);
  assert.equal(isValidGender('L'), true);
  assert.equal(isValidGender('P'), true);
  assert.equal(isValidGender('invalid_choice'), false);

  // Test cryptographic token entropy and hash
  const rawToken = crypto.randomBytes(24).toString('base64url');
  assert.equal(rawToken.length, 32, '24-byte base64url must produce 32 character opaque token');
  const hash1 = crypto.createHash('sha256').update(rawToken).digest('hex');
  const hash2 = crypto.createHash('sha256').update(rawToken).digest('hex');
  assert.equal(hash1, hash2, 'SHA-256 hash must be deterministic');
  assert.notEqual(rawToken, hash1, 'Raw token and hash must never be identical');
});

test('3. Kiosk Photobooth Completion Screen: Auto-reset countdown, QR code generation, and Next Visitor CTA', () => {
  const boothPath = path.join(projectRoot, 'apps/web/components/CamBoothModal.tsx');
  assert.ok(fs.existsSync(boothPath), 'CamBoothModal.tsx must exist');
  const content = fs.readFileSync(boothPath, 'utf8');

  // Verify finalize session handler
  assert.ok(content.includes('handleFinalizeAndShowQr'), 'Must implement handleFinalizeAndShowQr');
  assert.ok(content.includes('finalizeBoothSession'), 'Must call finalizeBoothSession API');

  // Verify dedicated complete screen with QR code
  assert.ok(content.includes("step === 'complete'") && content.includes('qrClaimResult'), 'Must render dedicated completion screen when step === complete');
  assert.ok(content.includes('qrserver.com') || content.includes('qrCodeData') || content.includes('LocalQRCode'), 'Must render dynamic QR code for mobile claim');

  // Verify auto-reset countdown
  assert.ok(content.includes('autoResetSeconds') && content.includes('Auto-reset sesi dalam'), 'Must render auto-reset timer');

  // Verify manual Next Visitor button
  assert.ok(content.includes('Pengunjung Berikutnya / Selesai'), 'Must render manual Pengunjung Berikutnya / Selesai CTA button');

  // Verify direct link and copy link button
  assert.ok(content.includes('copiedLink') && content.includes('Salin'), 'Must provide copy claim link button');
});

test('4. Mobile Gated Portal (/c/[token]): Lead capture gate, unlocked asset reveal & streaming ZIP', () => {
  const portalPath = path.join(projectRoot, 'apps/web/app/c/[token]/page.tsx');
  assert.ok(fs.existsSync(portalPath), 'Portal /c/[token]/page.tsx must exist');
  const content = fs.readFileSync(portalPath, 'utf8');

  // Verify gated view before submission
  assert.ok(content.includes('!isUnlocked'), 'Must check !isUnlocked for gated lead form');
  assert.ok(content.includes('Nama Lengkap') && content.includes('WhatsApp'), 'Must require Full Name and WhatsApp/Phone');
  assert.ok(content.includes('Email') && content.includes('Jenis Kelamin'), 'Must require Email and Gender');
  assert.ok(content.includes('unlockBoothSession'), 'Must call unlockBoothSession on form submission');

  // Verify unlocked view after submission
  assert.ok(content.includes('isUnlocked') && content.includes('Unduh Semua (ZIP)'), 'Must display one-click Unduh Semua (ZIP) button upon unlock');
  assert.ok(content.includes('Strip Foto Jadi') || content.includes('Framed Print'), 'Must display high-res framed strip');
  assert.ok(content.includes('Live Motion') || content.includes('Live Strip'), 'Must display animated live frame composite');
  assert.ok(content.includes('Foto Raw Satuan'), 'Must display raw photos grid with individual downloads');

  // Verify AI face search recommendation
  assert.ok(content.includes('Cari dengan Swafoto') || content.includes('Buka Galeri Acara'), 'Must link to event gallery for AI face search');
});

test('5. Backend API Endpoints: Booth routes mounted in Express with 50MB payload limit', () => {
  const indexPath = path.join(projectRoot, 'apps/api/src/index.ts');
  const indexContent = fs.readFileSync(indexPath, 'utf8');

  assert.ok(indexContent.includes("app.use('/api/booth', boothRouter)"), 'Must mount /api/booth router');
  assert.ok(indexContent.includes("limit: '50mb'"), 'Must configure 50MB body limit for base64 photo payloads');

  const boothRoutePath = path.join(projectRoot, 'apps/api/src/routes/booth.ts');
  assert.ok(fs.existsSync(boothRoutePath), 'routes/booth.ts must exist');
  const routeContent = fs.readFileSync(boothRoutePath, 'utf8');

  // Verify route endpoints
  assert.ok(routeContent.includes("router.post('/session/start'"), 'Must implement POST /session/start');
  assert.ok(routeContent.includes("router.post('/session/finalize'"), 'Must implement POST /session/finalize');
  assert.ok(routeContent.includes("router.get('/session/:token'"), 'Must implement GET /session/:token');
  assert.ok(routeContent.includes("router.post('/session/:token/unlock'"), 'Must implement POST /session/:token/unlock');
  assert.ok(routeContent.includes("router.get('/session/:token/file/:folder/:filename'"), 'Must implement GET /session/:token/file/:folder/:filename');
  assert.ok(routeContent.includes("router.get('/session/:token/download-all'"), 'Must implement GET /session/:token/download-all');
  assert.ok(routeContent.includes("router.get('/leads/:eventId'"), 'Must implement GET /leads/:eventId');
});

test('6. Organizer Lead Management & CSV Export: Organizer dashboard leads tab and CSV export', () => {
  const organizerPath = path.join(projectRoot, 'apps/web/app/organizer/page.tsx');
  assert.ok(fs.existsSync(organizerPath), 'organizer/page.tsx must exist');
  const content = fs.readFileSync(organizerPath, 'utf8');

  // Verify tab and state
  assert.ok(content.includes("'leads'"), "Must support 'leads' view tab in activeTab state");
  assert.ok(content.includes('Data Peserta & Leads'), 'Must render Data Peserta & Leads tab button');
  assert.ok(content.includes('loadLeadsData') && content.includes('getBoothLeads'), 'Must call getBoothLeads API');

  // Verify CSV export link
  assert.ok(content.includes('/api/booth/leads/') && content.includes('format=csv'), 'Must provide direct CSV export link');
  assert.ok(content.includes('Unduh CSV'), 'Must render Unduh CSV button');

  // Verify table columns
  assert.ok(content.includes('Nama Lengkap') && content.includes('WhatsApp / HP'), 'Must render table with Name and WhatsApp columns');
  assert.ok(content.includes('wa.me/'), 'Must render WhatsApp quick-chat link');
});

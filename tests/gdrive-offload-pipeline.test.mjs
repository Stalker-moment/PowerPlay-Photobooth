import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, '../apps/api');
const requireFromApi = createRequire(path.join(apiDir, 'package.json'));
const dotenv = requireFromApi('dotenv');
dotenv.config({ path: path.join(apiDir, '.env') });

const storageDir = process.env.STORAGE_DIR
  ? path.resolve(apiDir, process.env.STORAGE_DIR)
  : path.resolve(__dirname, '../storage');

const { PrismaClient } = requireFromApi('@prisma/client');
const sharp = requireFromApi('sharp');
const jwt = requireFromApi('jsonwebtoken');
const prisma = new PrismaClient();

function startMockGoogleDriveServer() {
  const state = {
    tokenCalls: 0,
    folderSearches: 0,
    foldersCreated: [],
    uploadInits: [],
    uploadedBuffers: new Map(),
    permissionsSet: [],
  };

  let fileCounter = 100;
  let folderCounter = 500;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1`);

    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyBuf = Buffer.concat(chunks);

    // 1. OAuth2 Token endpoint
    if (req.method === 'POST' && url.pathname === '/token') {
      state.tokenCalls++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock-gdrive-access-token', expires_in: 3600 }));
      return;
    }

    // 2. Folder search
    if (req.method === 'GET' && url.pathname === '/drive/v3/files') {
      state.folderSearches++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ files: [] }));
      return;
    }

    // 3. Create folder
    if (req.method === 'POST' && url.pathname === '/drive/v3/files') {
      const meta = JSON.parse(bodyBuf.toString('utf8') || '{}');
      const id = `mock-folder-${++folderCounter}`;
      state.foldersCreated.push({ id, ...meta });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id, name: meta.name }));
      return;
    }

    // 4. Resumable upload init
    if (req.method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      const meta = JSON.parse(bodyBuf.toString('utf8') || '{}');
      const sessionId = `upload-sess-${++fileCounter}`;
      state.uploadInits.push({
        sessionId,
        meta,
        contentType: req.headers['x-upload-content-type'],
        contentLength: Number(req.headers['x-upload-content-length'] || 0),
      });
      const port = server.address().port;
      res.writeHead(200, {
        Location: `http://127.0.0.1:${port}/resumable-put/${sessionId}`,
      });
      res.end();
      return;
    }

    // 5. Resumable upload PUT bytes
    if (req.method === 'PUT' && url.pathname.startsWith('/resumable-put/')) {
      const sessionId = url.pathname.split('/').pop();
      const fileId = `mock-drive-file-${sessionId}`;
      state.uploadedBuffers.set(fileId, bodyBuf);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: fileId,
          name: 'uploaded.jpg',
          webViewLink: `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
          webContentLink: `https://drive.google.com/uc?export=download&id=${fileId}`,
        })
      );
      return;
    }

    // 6. Permissions
    if (req.method === 'POST' && /^\/drive\/v3\/files\/[^/]+\/permissions$/.test(url.pathname)) {
      const fileId = url.pathname.split('/')[4];
      const body = JSON.parse(bodyBuf.toString('utf8') || '{}');
      state.permissionsSet.push({ fileId, ...body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'anyoneWithLink' }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Unhandled mock Drive route: ${req.method} ${url.pathname}` }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, state });
    });
  });
}

async function waitForHealth(apiUrl, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${apiUrl}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`API failed to start at ${apiUrl}`);
}

test('full event photo upload -> AI DONE -> Google Drive auto-offload -> prune original & keep small preview', async () => {
  const mockDrive = await startMockGoogleDriveServer();
  const mockBase = `http://127.0.0.1:${mockDrive.port}`;
  const testPort = 4099;
  const apiUrl = `http://127.0.0.1:${testPort}`;
  const jwtSecret = process.env.JWT_SECRET || 'event-ai-gallery-super-secret-jwt-key-2026';

  const apiProc = spawn(process.execPath, [path.join(apiDir, 'dist/index.js')], {
    cwd: apiDir,
    env: {
      ...process.env,
      PORT: String(testPort),
      API_PORT: String(testPort),
      GDRIVE_ENABLED: 'true',
      GDRIVE_CLIENT_ID: 'mock-client-id',
      GDRIVE_CLIENT_SECRET: 'mock-client-secret',
      GDRIVE_REFRESH_TOKEN: 'mock-refresh-token',
      GDRIVE_ROOT_FOLDER_ID: 'mock-root-folder',
      GDRIVE_PUBLIC_LINK: 'true',
      GDRIVE_PRUNE_ORIGINAL: 'true',
      GDRIVE_API_BASE: mockBase,
      GDRIVE_TOKEN_URL: `${mockBase}/token`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let createdUserId = null;
  let createdEventId = null;
  let createdMediaId = null;
  let previewFile = null;
  let thumbFile = null;
  let origFile = null;

  try {
    await waitForHealth(apiUrl);

    // Create temporary organizer user + event for this test
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        name: 'Drive Test Organizer',
        email: `drive-test-${suffix}@example.com`,
        role: 'ADMIN',
        tokenVersion: 1,
      },
    });
    createdUserId = user.id;

    const event = await prisma.event.create({
      data: {
        slug: `drive-offload-test-${suffix}`,
        title: `PowerPlay Drive Test ${suffix}`,
        organizerId: user.id,
        isPublic: true,
        accessMode: 'PUBLIC',
      },
    });
    createdEventId = event.id;

    const adminToken = jwt.sign(
      { userId: user.id, email: user.email, role: 'ADMIN', tokenVersion: 1 },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // Generate a realistic high-res test JPEG (2000x1500) so original > preview
    const jpegBuffer = await sharp({
      create: { width: 2000, height: 1500, channels: 3, background: { r: 132, g: 37, b: 79 } },
    })
      .jpeg({ quality: 96 })
      .toBuffer();

    const form = new FormData();
    form.append('files', new Blob([jpegBuffer], { type: 'image/jpeg' }), 'DSC_POWERPLAY_001.jpg');

    // 1. Upload event photo
    const uploadRes = await fetch(`${apiUrl}/api/events/${event.slug}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.count, 1);

    const media = uploadJson.items[0];
    createdMediaId = media.id;
    assert.equal(media.aiStatus, 'PENDING');
    assert.equal(media.driveSyncStatus, 'PENDING');
    assert.equal(media.originalName, 'DSC_POWERPLAY_001.jpg');
    assert.ok(media.originalFilename);

    origFile = path.join(storageDir, 'originals', path.basename(media.originalFilename));
    previewFile = path.join(storageDir, 'previews', path.basename(media.previewUrl));
    thumbFile = path.join(storageDir, 'thumbnails', path.basename(media.thumbnailUrl));

    assert.equal(fs.existsSync(origFile), true, 'Original file exists immediately after upload');
    assert.equal(fs.existsSync(previewFile), true, 'Lightweight WebP preview generated');
    assert.equal(fs.existsSync(thumbFile), true, 'Lightweight WebP thumbnail generated');

    // 2. Verify Drive sync does NOT run before face detection completes
    const earlySyncRes = await fetch(`${apiUrl}/api/media/internal/drive-sync/${media.id}`, {
      method: 'POST',
    });
    assert.equal(earlySyncRes.status, 200);
    const earlySyncJson = await earlySyncRes.json();
    assert.equal(earlySyncJson.synced, false);
    assert.equal(fs.existsSync(origFile), true, 'Original must NOT be pruned before AI face detection is DONE');
    assert.equal(mockDrive.state.uploadInits.length, 0);

    // 3. Simulate AI face detection completing (ai_status = 'DONE') and fire the post-AI Drive offload hook
    await prisma.media.update({
      where: { id: media.id },
      data: { aiStatus: 'DONE', processedAt: new Date() },
    });

    const syncRes = await fetch(`${apiUrl}/api/media/internal/drive-sync/${media.id}`, {
      method: 'POST',
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.synced, true);
    assert.equal(syncJson.status, 'UPLOADED');
    assert.equal(syncJson.pruned, true);
    assert.match(syncJson.driveUrl, /^https:\/\/drive\.google\.com\/file\/d\/mock-drive-file-/);

    // 4. Verify mock Google Drive received exact full-size bytes, created event folder, and set public reader permission
    assert.equal(mockDrive.state.foldersCreated.length, 1);
    assert.equal(mockDrive.state.foldersCreated[0].parents[0], 'mock-root-folder');
    assert.equal(mockDrive.state.uploadInits.length, 1);
    assert.equal(mockDrive.state.uploadInits[0].meta.name, 'DSC_POWERPLAY_001.jpg');
    assert.equal(mockDrive.state.uploadInits[0].meta.parents[0], mockDrive.state.foldersCreated[0].id);

    const uploadedFileId = [...mockDrive.state.uploadedBuffers.keys()][0];
    assert.equal(
      mockDrive.state.uploadedBuffers.get(uploadedFileId).length,
      jpegBuffer.length,
      'Google Drive received exact full-resolution original JPEG bytes'
    );
    assert.ok(
      mockDrive.state.permissionsSet.some((p) => p.fileId === uploadedFileId && p.type === 'anyone' && p.role === 'reader'),
      'Public anyone/reader permission applied on Drive file'
    );

    // 5. Verify server disk storage: giant original DELETED, lightweight preview & thumbnail KEPT!
    assert.equal(fs.existsSync(origFile), false, 'Giant original file pruned from server disk after Drive upload');
    assert.equal(fs.existsSync(previewFile), true, 'Lightweight WebP preview still exists on server');
    assert.equal(fs.existsSync(thumbFile), true, 'Lightweight WebP thumbnail still exists on server');

    // 6. Verify API exposes driveUrl in event media list & redirects /api/media/original/:id to Drive
    const listRes = await fetch(`${apiUrl}/api/events/${event.slug}/media`);
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const listed = listJson.items.find((x) => x.id === media.id);
    assert.ok(listed);
    assert.equal(listed.driveUrl, syncJson.driveUrl);
    assert.equal(listed.driveSyncStatus, 'UPLOADED');

    const origRedirect = await fetch(`${apiUrl}/api/media/original/${media.id}`, { redirect: 'manual' });
    assert.equal(origRedirect.status, 302);
    assert.equal(origRedirect.headers.get('location'), syncJson.driveUrl);

    // 7. Verify admin Drive status endpoint
    const statusRes = await fetch(`${apiUrl}/api/system/gdrive/status`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.gdrive.configured, true);
    assert.equal(statusJson.gdrive.authMode, 'oauth2');
    assert.ok(statusJson.gdrive.counts.uploaded >= 1);
    assert.ok(statusJson.gdrive.storageSaved.bytesFreed >= jpegBuffer.length);
  } finally {
    apiProc.kill();
    await new Promise((resolve) => mockDrive.server.close(resolve));
    if (createdMediaId) await prisma.media.deleteMany({ where: { id: createdMediaId } }).catch(() => {});
    if (createdEventId) await prisma.event.deleteMany({ where: { id: createdEventId } }).catch(() => {});
    if (createdUserId) await prisma.user.deleteMany({ where: { id: createdUserId } }).catch(() => {});
    for (const f of [origFile, previewFile, thumbFile]) {
      if (f && fs.existsSync(f)) fs.unlinkSync(f);
    }
    await prisma.$disconnect();
  }
});

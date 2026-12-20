import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const API_URL = process.env.API_URL || 'http://127.0.0.1:4000';
const WEB_URL = process.env.POWERPLAY_WEB_URL || 'http://127.0.0.1:3002';

function readApiAdminPassword() {
  if (process.env.POWERPLAY_ADMIN_PASSWORD) return process.env.POWERPLAY_ADMIN_PASSWORD;
  const envPath = path.resolve(__dirname, '../apps/api/.env');
  const raw = fs.readFileSync(envPath, 'utf8');
  const match = raw.match(/^POWERPLAY_ADMIN_PASSWORD=(.+)$/m);
  assert.ok(match && match[1].trim().length > 0, 'POWERPLAY_ADMIN_PASSWORD must be configured in apps/api/.env');
  return match[1].trim();
}

// 1x1 valid PNG pixel for upload verification
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8b8AAAAASUVORK5CYII=';

test('unified backend serves migrated PowerPlay participant, photo, auth, CRUD, and sticky QR slugs', async () => {
  const password = readApiAdminPassword();

  // 1. Health & auth status
  const healthRes = await fetch(`${API_URL}/api/health`);
  assert.equal(healthRes.status, 200);

  const statusRes = await fetch(`${API_URL}/api/powerplay/auth/status`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.configured, true);

  // 2. Migrated participant #1 & binary JPEG photo
  const migratedRes = await fetch(`${API_URL}/api/powerplay/participants/slug/21113032610047`);
  assert.equal(migratedRes.status, 200);
  const migratedJson = await migratedRes.json();
  assert.equal(migratedJson.participant.nim, '21113032610047');
  assert.equal(migratedJson.participant.hasPhoto, true);

  const migratedPhotoRes = await fetch(`${API_URL}/api/powerplay/participants/slug/21113032610047/photo`);
  assert.equal(migratedPhotoRes.status, 200);
  assert.equal(migratedPhotoRes.headers.get('content-type'), 'image/jpeg');
  const photoBuf = await migratedPhotoRes.arrayBuffer();
  assert.ok(photoBuf.byteLength > 100_000, 'migrated JPEG photo bytes preserved');

  // 3. Reject unauthenticated admin access
  const unauthRes = await fetch(`${API_URL}/api/powerplay/admin/participants`);
  assert.equal(unauthRes.status, 401);

  // 4. Reject wrong password & accept valid password
  const badLogin = await fetch(`${API_URL}/api/powerplay/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password-check' }),
  });
  assert.equal(badLogin.status, 401);

  const okLogin = await fetch(`${API_URL}/api/powerplay/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  assert.equal(okLogin.status, 200);
  const { token } = await okLogin.json();
  assert.ok(typeof token === 'string' && token.length > 20);

  const meRes = await fetch(`${API_URL}/api/powerplay/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(meRes.status, 200);

  // 5. Full CRUD + photo upload + sticky QR slug preservation on NIM update
  const suffix = String(Date.now()).slice(-6);
  const nimInitial = `h08test${suffix}`;
  const nimUpdated = `h08upd${suffix}`;
  const alias = `uji-terpadu-${suffix}`;

  let createdId = null;
  try {
    const createRes = await fetch(`${API_URL}/api/powerplay/admin/participants`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        nim: nimInitial.toUpperCase(),
        alias,
        name: 'Peserta Uji Terpadu',
        division: 'Acara',
        role: 'Staf',
        bio: 'Uji integrasi backend tunggal.',
        photoBase64: TINY_PNG_BASE64,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = await createRes.json();
    createdId = createdJson.participant.id;
    assert.equal(createdJson.participant.nim, nimInitial);
    assert.equal(createdJson.participant.hasPhoto, true);

    // Public lookup by custom alias + photo PNG check
    const byAliasRes = await fetch(`${API_URL}/api/powerplay/participants/slug/${alias}`);
    assert.equal(byAliasRes.status, 200);
    const byAliasPhotoRes = await fetch(`${API_URL}/api/powerplay/participants/slug/${alias}/photo`);
    assert.equal(byAliasPhotoRes.status, 200);
    assert.equal(byAliasPhotoRes.headers.get('content-type'), 'image/png');

    // Update NIM and remove photo -> OLD NIM slug must still resolve!
    const updateRes = await fetch(`${API_URL}/api/powerplay/admin/participants/${createdId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        nim: nimUpdated,
        alias,
        name: 'Peserta Uji Terpadu (Updated)',
        division: 'Humas',
        role: 'Koordinator',
        bio: 'Diperbarui lewat API terpadu.',
        removePhoto: true,
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = await updateRes.json();
    assert.equal(updatedJson.participant.nim, nimUpdated);
    assert.equal(updatedJson.participant.hasPhoto, false);

    // Sticky old NIM QR slug still resolves to updated participant!
    const stickyRes = await fetch(`${API_URL}/api/powerplay/participants/slug/${nimInitial}`);
    assert.equal(stickyRes.status, 200);
    const stickyJson = await stickyRes.json();
    assert.equal(stickyJson.participant.id, createdId);
    assert.equal(stickyJson.participant.nim, nimUpdated);
  } finally {
    if (createdId !== null) {
      const delRes = await fetch(`${API_URL}/api/powerplay/admin/participants/${createdId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delRes.status, 200);
    }
  }
});

test('Powerplay_web SSR routes render migrated profile, proxy photo, and connect to unified /admin auth', async () => {
  const profileRes = await fetch(`${WEB_URL}/p/21113032610047`);
  assert.equal(profileRes.status, 200);
  const profileHtml = await profileRes.text();
  assert.match(profileHtml, /muhammad Tier Sinyo Cahyo Utomo Suharjo/i);
  assert.match(profileHtml, /Media/);

  const fotoRes = await fetch(`${WEB_URL}/p/21113032610047/foto`);
  assert.equal(fotoRes.status, 200);
  assert.equal(fotoRes.headers.get('content-type'), 'image/jpeg');
  const bytes = await fotoRes.arrayBuffer();
  assert.ok(bytes.byteLength > 100_000);

  const missingRes = await fetch(`${WEB_URL}/p/tidak-ada-99999`);
  assert.equal(missingRes.status, 404);

  const adminRes = await fetch(`${WEB_URL}/admin`);
  assert.equal(adminRes.status, 200);
  const adminHtml = await adminRes.text();
  assert.match(adminHtml, /Masuk ke panel/);
  assert.doesNotMatch(adminHtml, /Server backend Photobooth belum terhubung/);
});

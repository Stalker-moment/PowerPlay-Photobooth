/**
 * Interactive 1-step Google Drive OAuth2 Setup Helper
 * Generates a GDRIVE_REFRESH_TOKEN for your personal or campus Google Drive
 * and writes it directly into apps/api/.env so uploaded event photos automatically
 * offload to Google Drive after AI face detection finishes.
 *
 * Usage:
 *   node scripts/setup-gdrive-oauth.mjs --client-id <ID> --client-secret <SECRET> [--folder-id <FOLDER_ID>]
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiEnvPath = path.resolve(__dirname, '../apps/api/.env');

function getArg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1].trim() : '';
}

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

function upsertEnvKeys(filePath, updates) {
  let content = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  for (const [key, value] of Object.entries(updates)) {
    if (!value) continue;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    if (pattern.test(content)) {
      content = content.replace(pattern, `${key}=${value}`);
    } else {
      content = content.replace(/\s*$/, '') + `\n${key}=${value}\n`;
    }
  }
  fs.writeFileSync(filePath, content, 'utf8');
}

const existingEnv = readEnvFile(apiEnvPath);
const clientId = getArg('client-id') || process.env.GDRIVE_CLIENT_ID || existingEnv.GDRIVE_CLIENT_ID || '';
const clientSecret = getArg('client-secret') || process.env.GDRIVE_CLIENT_SECRET || existingEnv.GDRIVE_CLIENT_SECRET || '';
const folderId = getArg('folder-id') || process.env.GDRIVE_ROOT_FOLDER_ID || existingEnv.GDRIVE_ROOT_FOLDER_ID || '';
const port = Number(getArg('port') || 53682);
const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;

if (!clientId || !clientSecret) {
  console.error('\nCara pakai:');
  console.error('  node scripts/setup-gdrive-oauth.mjs --client-id <GOOGLE_CLIENT_ID> --client-secret <GOOGLE_CLIENT_SECRET> [--folder-id <GDRIVE_FOLDER_ID>]\n');
  console.error('Tips: Buat OAuth Client ID bertipe "Desktop app" atau tambahkan redirect URI:');
  console.error(`  ${redirectUri}`);
  console.error('di Google Cloud Console -> APIs & Services -> Credentials, lalu aktifkan Google Drive API.\n');
  process.exit(1);
}

const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
authUrl.searchParams.set('client_id', clientId);
authUrl.searchParams.set('redirect_uri', redirectUri);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file');
authUrl.searchParams.set('access_type', 'offline');
authUrl.searchParams.set('prompt', 'consent');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  if (url.pathname !== '/oauth2callback') {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const code = url.searchParams.get('code');
  const err = url.searchParams.get('error');
  if (err || !code) {
    res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<h2>Gagal otorisasi Google Drive: ${err || 'Kode tidak diterima'}</h2>`);
    server.close(() => process.exit(1));
    return;
  }

  try {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.refresh_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Refresh token tidak dikembalikan oleh Google.');
    }

    upsertEnvKeys(apiEnvPath, {
      GDRIVE_ENABLED: 'true',
      GDRIVE_CLIENT_ID: clientId,
      GDRIVE_CLIENT_SECRET: clientSecret,
      GDRIVE_REFRESH_TOKEN: tokenData.refresh_token,
      ...(folderId ? { GDRIVE_ROOT_FOLDER_ID: folderId } : {}),
      GDRIVE_PUBLIC_LINK: 'true',
      GDRIVE_PRUNE_ORIGINAL: 'true',
    });

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h2>Google Drive berhasil terhubung ke PowerPlay Photobooth!</h2><p>Tab ini boleh ditutup. Restart backend <code>apps/api</code> untuk mengaktifkan auto-upload.</p>');
    console.log('\n[OK] GDRIVE_REFRESH_TOKEN berhasil disimpan ke apps/api/.env!');
    console.log('Restart backend apps/api, lalu foto event akan otomatis di-upload ke Google Drive setelah face detection selesai.\n');
    server.close(() => process.exit(0));
  } catch (exchangeErr) {
    res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<h2>Gagal menukar token: ${exchangeErr.message}</h2>`);
    console.error('[ERROR]', exchangeErr.message);
    server.close(() => process.exit(1));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('\nBuka tautan berikut di browser untuk menghubungkan akun Google Drive:\n');
  console.log(authUrl.toString());
  console.log(`\nMenunggu callback di ${redirectUri} ...\n`);
});

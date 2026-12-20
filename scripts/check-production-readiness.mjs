/**
 * PowerPlay 3.0 Unified Production Pre-Flight Readiness Checker
 * Validates Backend API, PostgreSQL + pgvector, Photobooth Kiosk, Google Drive Offload,
 * Client Web, and Powerplay_web before Event Day launch.
 *
 * Usage: node scripts/check-production-readiness.mjs [--strict]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'apps/api');
const powerplayWebDir = process.env.POWERPLAY_WEB_DIR
  ? path.resolve(process.env.POWERPLAY_WEB_DIR)
  : path.resolve(rootDir, '../KULIAH/Semester 1/Powerplay_web');
const strictMode = process.argv.includes('--strict');

function parseEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const results = [];
function record(status, area, message) {
  results.push({ status, area, message });
  const tag = status === 'PASS' ? '[PASS]' : status === 'WARN' ? '[WARN]' : '[FAIL]';
  console.log(`${tag} ${area.padEnd(20)} ${message}`);
}

console.log('\n==============================================================');
console.log('  POWERPLAY 3.0 — UNIFIED PRODUCTION PRE-FLIGHT CHECK');
console.log('==============================================================\n');

// 1. Runtime & Tooling
record('PASS', 'Node.js', `Runtime ${process.version}`);
try {
  const pyVer = execFileSync(process.env.PYTHON_BIN || 'python', ['--version'], { encoding: 'utf8' }).trim();
  record('PASS', 'Python', pyVer);
} catch {
  record('FAIL', 'Python', 'Python executable not found in PATH (required for AI Worker & Hardware Bridge).');
}
try {
  const ffVer = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split(/\r?\n/)[0];
  record('PASS', 'FFmpeg', ffVer);
} catch {
  record('WARN', 'FFmpeg', 'FFmpeg not found in PATH (required for video thumbnail & face tracking).');
}

// 2. Environment & Secrets
const apiEnv = {
  ...parseEnv(path.join(rootDir, '.env')),
  ...parseEnv(path.join(rootDir, '.env.doku.local')),
  ...parseEnv(path.join(apiDir, '.env')),
};
const webEnv = parseEnv(path.join(rootDir, 'apps/web/.env.local'));
const clientEnv = parseEnv(path.join(rootDir, 'apps/client-web/.env.local'));
const ppWebEnv = parseEnv(path.join(powerplayWebDir, '.env.local'));

if (!apiEnv.DATABASE_URL) {
  record('FAIL', 'Database Env', 'DATABASE_URL missing in apps/api/.env');
} else {
  record('PASS', 'Database Env', 'DATABASE_URL configured in apps/api/.env');
}

const jwtSecret = apiEnv.JWT_SECRET || '';
if (jwtSecret.length < 32) {
  record('FAIL', 'JWT Secret', 'JWT_SECRET must be at least 32 characters for production.');
} else if (jwtSecret === 'event-ai-gallery-super-secret-jwt-key-2026') {
  record('WARN', 'JWT Secret', 'Still using default repository JWT_SECRET — rotate to a unique random 48+ char secret before public launch.');
} else {
  record('PASS', 'JWT Secret', `Custom strong JWT_SECRET configured (${jwtSecret.length} chars).`);
}

const ppPw = apiEnv.POWERPLAY_ADMIN_PASSWORD || '';
if (!ppPw) {
  record('FAIL', 'PowerPlay Admin', 'POWERPLAY_ADMIN_PASSWORD missing in apps/api/.env.');
} else if (ppPw.length < 10) {
  record('WARN', 'PowerPlay Admin', `POWERPLAY_ADMIN_PASSWORD is short (${ppPw.length} chars) — strengthen to 12+ chars before public launch.`);
} else {
  record('PASS', 'PowerPlay Admin', `Strong POWERPLAY_ADMIN_PASSWORD configured (${ppPw.length} chars).`);
}

if (apiEnv.ALLOW_DEMO_AUTH === 'true') {
  record('FAIL', 'Auth Security', 'ALLOW_DEMO_AUTH=true must be disabled (false) in production!');
} else {
  record('PASS', 'Auth Security', 'Demo auth bypass is disabled.');
}

// 3. Storage Directory
const storageDir = apiEnv.STORAGE_DIR
  ? path.resolve(apiDir, apiEnv.STORAGE_DIR)
  : path.join(rootDir, 'storage');
try {
  fs.mkdirSync(storageDir, { recursive: true });
  fs.accessSync(storageDir, fs.constants.W_OK);
  record('PASS', 'Storage Disk', `Writable storage path: ${storageDir}`);
} catch (err) {
  record('FAIL', 'Storage Disk', `Storage path not writable (${storageDir}): ${err.message}`);
}

// 4. Google Drive Auto-Offload
const hasOAuth = Boolean(apiEnv.GDRIVE_CLIENT_ID && apiEnv.GDRIVE_CLIENT_SECRET && apiEnv.GDRIVE_REFRESH_TOKEN);
const hasSa = Boolean(
  apiEnv.GDRIVE_SERVICE_ACCOUNT_JSON ||
    (apiEnv.GDRIVE_SERVICE_ACCOUNT_PATH && fs.existsSync(path.resolve(apiDir, apiEnv.GDRIVE_SERVICE_ACCOUNT_PATH)))
);
if (apiEnv.GDRIVE_ENABLED === 'false') {
  record('WARN', 'Google Drive', 'GDRIVE_ENABLED=false (auto-offload explicitly disabled).');
} else if (hasOAuth || hasSa) {
  const mode = hasOAuth ? 'OAuth2' : 'Service Account';
  const folderNote = apiEnv.GDRIVE_ROOT_FOLDER_ID ? `root folder=${apiEnv.GDRIVE_ROOT_FOLDER_ID}` : 'Drive root';
  record('PASS', 'Google Drive', `Active (${mode}, ${folderNote}, prunePhotos=${apiEnv.GDRIVE_PRUNE_ORIGINAL !== 'false'}, pruneVideos=${apiEnv.GDRIVE_PRUNE_VIDEOS === 'true'}).`);
} else {
  record('WARN', 'Google Drive', 'Not connected yet. Run `node scripts/setup-gdrive-oauth.mjs` (or set Service Account) to enable automatic full-size offload.');
}

// 5. Public Domains & QR Links
const claimBase = webEnv.NEXT_PUBLIC_CLIENT_VAULT_URL || webEnv.NEXT_PUBLIC_CLAIM_BASE_URL || apiEnv.CLIENT_VAULT_URL || '';
if (!claimBase || /localhost|127\.0\.0\.1/.test(claimBase)) {
  record('WARN', 'Photobooth QR URL', `Claim QR URL is local (${claimBase || 'unset'}). Set CLIENT_VAULT_URL (API) & NEXT_PUBLIC_CLIENT_VAULT_URL (apps/web) to your public HTTPS Vercel domain before Event Day.`);
} else {
  record('PASS', 'Photobooth QR URL', `Public QR Claim Vault URL: ${claimBase}`);
}

if (!ppWebEnv.SITE_URL || /localhost|127\.0\.0\.1/.test(ppWebEnv.SITE_URL)) {
  record('WARN', 'PowerPlay QR URL', 'SITE_URL not set to HTTPS in Powerplay_web/.env.local — set SITE_URL before printing participant QR cards.');
} else {
  record('PASS', 'PowerPlay QR URL', `Participant QR origin: ${ppWebEnv.SITE_URL}`);
}

if (!ppWebEnv.POWERPLAY_API_URL) {
  record('WARN', 'Unified API Link', 'POWERPLAY_API_URL not explicitly set in Powerplay_web/.env.local (falls back to http://127.0.0.1:4000).');
} else {
  record('PASS', 'Unified API Link', `Powerplay_web -> ${ppWebEnv.POWERPLAY_API_URL}`);
}

if (clientEnv.NEXT_PUBLIC_API_URL && /localhost|127\.0\.0\.1/.test(clientEnv.NEXT_PUBLIC_API_URL)) {
  record('WARN', 'Client Web API', 'apps/client-web/.env.local still points to localhost:4000 — set public HTTPS API URL in Vercel Environment Variables.');
} else if (clientEnv.NEXT_PUBLIC_API_URL) {
  record('PASS', 'Client Web API', `Client web -> ${clientEnv.NEXT_PUBLIC_API_URL}`);
}

// 6. Payment Mode Info
const gw = apiEnv.PAYMENT_GATEWAY === 'doku' ? 'DOKU' : 'MIDTRANS';
const isProdPay = gw === 'MIDTRANS' ? apiEnv.MIDTRANS_IS_PRODUCTION === 'true' : apiEnv.DOKU_MODE === 'production';
record('PASS', 'Payment Gateway', `Active: ${gw} (${isProdPay ? 'PRODUCTION' : 'SANDBOX'}) — note: free booth mode works without payment.`);

// 7. Production Build Artifacts
const buildChecks = [
  ['Build: API', path.join(apiDir, 'dist/index.js')],
  ['Build: Booth Web', path.join(rootDir, 'apps/web/.next/BUILD_ID')],
  ['Build: Client Web', path.join(rootDir, 'apps/client-web/.next/BUILD_ID')],
  ['Build: PowerPlay', path.join(powerplayWebDir, '.next/BUILD_ID')],
];
for (const [label, artifact] of buildChecks) {
  if (fs.existsSync(artifact)) {
    record('PASS', label, `Built (${path.relative(rootDir, artifact)})`);
  } else {
    record('FAIL', label, `Missing production build artifact: ${artifact}`);
  }
}

// 8. Live PostgreSQL Schema & Extension Check
try {
  const requireFromApi = createRequire(path.join(apiDir, 'package.json'));
  const dotenv = requireFromApi('dotenv');
  dotenv.config({ path: path.join(apiDir, '.env') });
  const { PrismaClient } = requireFromApi('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const tables = await prisma.$queryRawUnsafe(`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `);
    const tableSet = new Set(tables.map((t) => t.tablename));
    const requiredTables = [
      'users',
      'events',
      'media',
      'media_faces',
      'booth_settings',
      'session_claims',
      'powerplay_participants',
      'powerplay_profile_links',
      'powerplay_participant_photos',
    ];
    const missingTables = requiredTables.filter((t) => !tableSet.has(t));
    if (missingTables.length > 0) {
      record('FAIL', 'PostgreSQL Schema', `Missing tables: ${missingTables.join(', ')}`);
    } else {
      record('PASS', 'PostgreSQL Schema', `All ${requiredTables.length} core + unified PowerPlay tables present.`);
    }

    const mediaCols = await prisma.$queryRawUnsafe(`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'media'
    `);
    const colSet = new Set(mediaCols.map((c) => c.column_name));
    const driveCols = ['original_filename', 'drive_file_id', 'drive_url', 'drive_sync_status', 'original_pruned_at'];
    const missingDriveCols = driveCols.filter((c) => !colSet.has(c));
    if (missingDriveCols.length > 0) {
      record('FAIL', 'Drive DB Columns', `Missing media columns: ${missingDriveCols.join(', ')}`);
    } else {
      record('PASS', 'Drive DB Columns', 'Google Drive offload columns verified on `media` table.');
    }

    try {
      const vecCheck = await prisma.$queryRawUnsafe(`SELECT ('[1,0]'::vector <=> '[1,0]'::vector) AS d`);
      const dist = Number(vecCheck?.[0]?.d);
      if (Number.isFinite(dist) && dist < 0.001) {
        const extRows = await prisma.$queryRawUnsafe(`SELECT extname FROM pg_extension WHERE extname = 'vector'`);
        const impl = extRows.length > 0 ? 'pgvector extension' : 'custom PL/pgSQL vector <=> operator';
        record('PASS', 'Face Vector Search', `Cosine operator <=> active (${impl}).`);
      } else {
        record('FAIL', 'Face Vector Search', 'Vector <=> operator returned unexpected distance.');
      }
    } catch (vecErr) {
      record('FAIL', 'Face Vector Search', `Vector <=> operator unavailable: ${vecErr.message}. Run setup_vector_operator.py or install pgvector.`);
    }

    const ppCount = await prisma.powerplayParticipant.count();
    record('PASS', 'Migrated Profiles', `${ppCount} PowerPlay participant profile(s) in unified PostgreSQL.`);
  } finally {
    await prisma.$disconnect();
  }
} catch (err) {
  record('FAIL', 'PostgreSQL Live', `Cannot connect to PostgreSQL: ${err.message}`);
}

const fails = results.filter((r) => r.status === 'FAIL').length;
const warns = results.filter((r) => r.status === 'WARN').length;
const passes = results.filter((r) => r.status === 'PASS').length;

console.log('\n--------------------------------------------------------------');
console.log(`Summary: ${passes} PASS | ${warns} WARN | ${fails} FAIL`);
console.log('--------------------------------------------------------------\n');

if (fails > 0 || (strictMode && warns > 0)) {
  process.exit(1);
}

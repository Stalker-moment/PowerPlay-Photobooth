const fs = require('fs');
const path = require('path');

/**
 * Loads KEY=VALUE pairs from an env file without hardcoding credentials in version control.
 */
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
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

const rootEnv = loadEnvFile(path.resolve(__dirname, '.env'));
const dokuEnv = loadEnvFile(path.resolve(__dirname, '.env.doku.local'));
const apiEnv = { ...rootEnv, ...dokuEnv, ...loadEnvFile(path.resolve(__dirname, 'apps/api/.env')) };
const webEnv = loadEnvFile(path.resolve(__dirname, 'apps/web/.env.local'));
const clientWebEnv = loadEnvFile(path.resolve(__dirname, 'apps/client-web/.env.local'));

const sharedStorageDir = apiEnv.STORAGE_DIR
  ? path.resolve(path.resolve(__dirname, 'apps/api'), apiEnv.STORAGE_DIR)
  : path.resolve(__dirname, 'storage');

const patchExfat = path.resolve(__dirname, 'apps/web/patch-exfat.cjs');
const nextNodeOptions = fs.existsSync(patchExfat) ? `--require ${patchExfat}` : undefined;

const apps = [
  {
    name: 'event-ai-worker',
    cwd: path.resolve(__dirname, 'apps/ai-worker'),
    script: 'main.py',
    interpreter: process.env.PYTHON_BIN || 'python',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 3000,
    kill_timeout: 10000,
    max_memory_restart: '1200M',
    time: true,
    env: {
      PYTHONPATH: path.resolve(__dirname, 'apps/ai-worker'),
      DATABASE_URL: apiEnv.DATABASE_URL || process.env.DATABASE_URL || '',
      STORAGE_DIR: sharedStorageDir,
      AI_WORKER_PORT: Number(apiEnv.AI_WORKER_PORT || 8000),
      API_INTERNAL_URL: `http://127.0.0.1:${Number(apiEnv.API_PORT || apiEnv.PORT || 4000)}`,
      ...(apiEnv.INTERNAL_API_SECRET ? { INTERNAL_API_SECRET: apiEnv.INTERNAL_API_SECRET } : {}),
    },
  },
  {
    name: 'event-api',
    cwd: path.resolve(__dirname, 'apps/api'),
    script: 'dist/index.js',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 2500,
    kill_timeout: 10000,
    max_memory_restart: '900M',
    time: true,
    env: {
      ...apiEnv,
      NODE_ENV: 'production',
      PORT: Number(apiEnv.API_PORT || apiEnv.PORT || 4000),
      STORAGE_DIR: sharedStorageDir,
      AI_WORKER_URL: apiEnv.AI_WORKER_URL || 'http://127.0.0.1:8000',
    },
  },
  {
    name: 'event-web',
    cwd: path.resolve(__dirname, 'apps/web'),
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3000',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 2500,
    kill_timeout: 10000,
    max_memory_restart: '900M',
    time: true,
    env: {
      ...webEnv,
      NODE_ENV: 'production',
      PORT: 3000,
      NEXT_PUBLIC_API_URL: webEnv.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
      ...(nextNodeOptions ? { NODE_OPTIONS: nextNodeOptions } : {}),
    },
  },
  {
    name: 'cam-hardware-bridge',
    cwd: path.resolve(__dirname, 'apps/hardware-bridge'),
    script: 'main.py',
    interpreter: process.env.PYTHON_BIN || 'python',
    args: '--port 8765 --host 127.0.0.1',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 2500,
    kill_timeout: 8000,
    max_memory_restart: '600M',
    time: true,
    env: {
      PYTHONPATH: path.resolve(__dirname, 'apps/hardware-bridge'),
      PORT: 8765,
      PHOTOBOOTH_MOCK_HARDWARE: '0',
      PHOTOBOOTH_ALLOW_SYNTHETIC: '0',
      USE_PHYSICAL_WEBCAM: process.env.USE_PHYSICAL_WEBCAM || '0',
    },
  },
  {
    name: 'event-client-web',
    cwd: path.resolve(__dirname, 'apps/client-web'),
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3001',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 2500,
    kill_timeout: 10000,
    max_memory_restart: '900M',
    time: true,
    env: {
      ...clientWebEnv,
      NODE_ENV: 'production',
      PORT: 3001,
      NEXT_PUBLIC_API_URL: clientWebEnv.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
      ...(nextNodeOptions ? { NODE_OPTIONS: nextNodeOptions } : {}),
    },
  },
];

// Optional: Also run Powerplay_web under PM2 on port 3002 when hosted on the same machine
const powerplayWebDir = process.env.POWERPLAY_WEB_DIR
  ? path.resolve(process.env.POWERPLAY_WEB_DIR)
  : path.resolve(__dirname, '../KULIAH/Semester 1/Powerplay_web');
if (process.env.INCLUDE_POWERPLAY_WEB === 'true' && fs.existsSync(path.join(powerplayWebDir, 'package.json'))) {
  const ppWebEnv = loadEnvFile(path.join(powerplayWebDir, '.env.local'));
  apps.push({
    name: 'powerplay-web',
    cwd: powerplayWebDir,
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3002',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 15,
    restart_delay: 2500,
    kill_timeout: 10000,
    max_memory_restart: '600M',
    time: true,
    env: {
      ...ppWebEnv,
      NODE_ENV: 'production',
      PORT: 3002,
      POWERPLAY_API_URL: ppWebEnv.POWERPLAY_API_URL || `http://127.0.0.1:${Number(apiEnv.API_PORT || apiEnv.PORT || 4000)}`,
    },
  });
}

module.exports = { apps };

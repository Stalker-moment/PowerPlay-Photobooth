import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

describe('CAM-E-07: Native Kiosk & Universal Camera Bridge Engine', () => {

  test('Subsystem 1: Python Hardware Bridge self-test runs and passes all checks', () => {
    const mainPy = path.join(ROOT_DIR, 'apps', 'hardware-bridge', 'main.py');
    assert.ok(fs.existsSync(mainPy), 'apps/hardware-bridge/main.py must exist');

    let result = spawnSync('python', [mainPy, '--test'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      timeout: 30000
    });
    if (result.error || result.status !== 0) {
      result = spawnSync('py', ['-3.11', mainPy, '--test'], {
        cwd: ROOT_DIR,
        encoding: 'utf8',
        timeout: 30000
      });
    }

    assert.equal(result.status, 0, `Hardware bridge self-test failed:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /ALL HARDWARE BRIDGE SUBSYSTEM CHECKS PASSED SUCCESSFULLY/);
    assert.match(result.stdout, /Universal Camera Adapter: PASS/);
    assert.match(result.stdout, /Live-View MJPEG Streamer: PASS/);
    assert.match(result.stdout, /300 DPI High-Res Compositor: PASS/);
    assert.match(result.stdout, /Silent Thermal Print Spooler: PASS/);
    assert.match(result.stdout, /SQLite Store-and-Forward Outbox: PASS/);
  });

  test('Subsystem 2: Camera Adapter ABC and CameraManager module hierarchy', () => {
    const cameraDir = path.join(ROOT_DIR, 'apps', 'hardware-bridge', 'camera');
    assert.ok(fs.existsSync(path.join(cameraDir, 'base.py')), 'camera/base.py must exist');
    assert.ok(fs.existsSync(path.join(cameraDir, 'gphoto2_adapter.py')), 'camera/gphoto2_adapter.py must exist');
    assert.ok(fs.existsSync(path.join(cameraDir, 'edsdk_adapter.py')), 'camera/edsdk_adapter.py must exist');
    assert.ok(fs.existsSync(path.join(cameraDir, 'opencv_adapter.py')), 'camera/opencv_adapter.py must exist');
    assert.ok(fs.existsSync(path.join(cameraDir, 'manager.py')), 'camera/manager.py must exist');

    const basePy = fs.readFileSync(path.join(cameraDir, 'base.py'), 'utf8');
    assert.match(basePy, /class BaseCameraAdapter\(ABC\):/);
    assert.match(basePy, /async def stream_live_view/);
    assert.match(basePy, /async def capture_high_res/);
    assert.match(basePy, /class CameraStatus\(BaseModel\):/);
    assert.match(basePy, /class CameraCaptureResult\(BaseModel\):/);

    const managerPy = fs.readFileSync(path.join(cameraDir, 'manager.py'), 'utf8');
    assert.match(managerPy, /class CameraManager:/);
    assert.match(managerPy, /async def initialize/);
    assert.match(managerPy, /async def switch_adapter/);
  });

  test('Subsystem 3: 300 DPI High-Resolution Compositor layouts and filter LUTs', () => {
    const compPy = path.join(ROOT_DIR, 'apps', 'hardware-bridge', 'compositor', 'high_res_compositor.py');
    assert.ok(fs.existsSync(compPy), 'compositor/high_res_compositor.py must exist');

    const content = fs.readFileSync(compPy, 'utf8');
    assert.match(content, /strip_2x6_3photo/);
    assert.match(content, /grid_4r_4photo/);
    assert.match(content, /total_width=600,\s*total_height=1800/);
    assert.match(content, /total_width=1200,\s*total_height=1800/);
    assert.match(content, /dpi=300/);
    assert.match(content, /_apply_filter/);
    assert.match(content, /bw|vintage|pastel/);
  });

  test('Subsystem 4: Silent Thermal Printer Spooler without OS dialog popups', () => {
    const printerPy = path.join(ROOT_DIR, 'apps', 'hardware-bridge', 'printer', 'thermal_print.py');
    assert.ok(fs.existsSync(printerPy), 'printer/thermal_print.py must exist');

    const content = fs.readFileSync(printerPy, 'utf8');
    assert.match(content, /class SilentPrinterSpooler:/);
    assert.match(content, /def list_printers/);
    assert.match(content, /def print_silent/);
    assert.match(content, /class PrintJobRequest\(BaseModel\):/);
    assert.match(content, /class PrintJobResult\(BaseModel\):/);
  });

  test('Subsystem 5: Offline Store-and-Forward SQLite Outbox Queue', () => {
    const outboxPy = path.join(ROOT_DIR, 'apps', 'hardware-bridge', 'sync', 'outbox.py');
    assert.ok(fs.existsSync(outboxPy), 'sync/outbox.py must exist');

    const content = fs.readFileSync(outboxPy, 'utf8');
    assert.match(content, /class OutboxQueue:/);
    assert.match(content, /CREATE TABLE IF NOT EXISTS outbox_sessions/);
    assert.match(content, /def enqueue_session/);
    assert.match(content, /def get_pending_sessions/);
    assert.match(content, /def mark_syncing/);
    assert.match(content, /def mark_synced/);
    assert.match(content, /def mark_failed/);
    assert.match(content, /def sync_all/);
  });

  test('Subsystem 6: Electron Kiosk Lockdown wrapper and preload bridge verification', () => {
    const verifyScript = path.join(ROOT_DIR, 'apps', 'kiosk-ui', 'scripts', 'verify-kiosk.cjs');
    assert.ok(fs.existsSync(verifyScript), 'apps/kiosk-ui/scripts/verify-kiosk.cjs must exist');

    const result = spawnSync('node', [verifyScript], {
      cwd: path.join(ROOT_DIR, 'apps', 'kiosk-ui'),
      encoding: 'utf8',
      timeout: 10000
    });

    assert.equal(result.status, 0, `Kiosk verification failed:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /ALL KIOSK UI & LOCKDOWN CHECKS PASSED SUCCESSFULLY/);
    assert.match(result.stdout, /kiosk, frameless, menubar hidden, context isolation active/);
    assert.match(result.stdout, /Right-click disabled, popups denied, reload shortcuts suppressed/);
    assert.match(result.stdout, /Spacebar & F12 mapped to hardware-trigger IPC/);
    assert.match(result.stdout, /Full kioskBridge API and IPC handler contracts verified/);
  });

  test('Subsystem 7: Web Kiosk integration with Hardware Bridge & silent print dispatch', () => {
    const camBoothModalPath = path.join(ROOT_DIR, 'apps', 'web', 'components', 'CamBoothModal.tsx');
    const modalContent = fs.readFileSync(camBoothModalPath, 'utf8');

    // Verifies window.kioskBridge detection
    assert.match(modalContent, /kioskBridge/);
    assert.match(modalContent, /onHardwareTrigger/);
    assert.match(modalContent, /handleSilentPrint/);
    assert.match(modalContent, /printSilent/);
    assert.match(modalContent, /Printer className="w-4 h-4/);
  });
});


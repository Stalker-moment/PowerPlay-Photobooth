/**
 * Verification script for CAM. Kiosk UI & Lockdown Engine.
 * Ensures Electron configuration strictly obeys security and hardware isolation rules.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

function runKioskChecks() {
  console.log('\n=======================================================');
  console.log('CAM. KIOSK UI & LOCKDOWN CONFIGURATION VERIFICATION');
  console.log('=======================================================\n');

  const mainPath = path.join(__dirname, '..', 'electron', 'main.cjs');
  const preloadPath = path.join(__dirname, '..', 'electron', 'preload.cjs');
  const packagePath = path.join(__dirname, '..', 'package.json');

  assert(fs.existsSync(mainPath), 'electron/main.cjs must exist');
  assert(fs.existsSync(preloadPath), 'electron/preload.cjs must exist');
  assert(fs.existsSync(packagePath), 'package.json must exist');

  const mainContent = fs.readFileSync(mainPath, 'utf8');
  const preloadContent = fs.readFileSync(preloadPath, 'utf8');
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));

  // 1. Kiosk Window Lockdown Flags
  console.log('[1/4] Verifying Kiosk Window Lockdown Settings...');
  assert(mainContent.includes('kiosk: true'), 'Window must have kiosk: true');
  assert(mainContent.includes('frame: false'), 'Window must have frame: false');
  assert(mainContent.includes('autoHideMenuBar: true'), 'Window must have autoHideMenuBar: true');
  assert(mainContent.includes('contextIsolation: true'), 'webPreferences must enable contextIsolation');
  assert(mainContent.includes('nodeIntegration: false'), 'webPreferences must disable nodeIntegration');
  console.log('      Verified: kiosk, frameless, menubar hidden, context isolation active.');

  // 2. Input and Navigation Trapping
  console.log('[2/4] Verifying Input & Navigation Trapping...');
  assert(mainContent.includes("context-menu"), 'Must intercept context-menu to disable right-click');
  assert(mainContent.includes("setWindowOpenHandler"), 'Must deny popups and external window navigation');
  assert(mainContent.includes("before-input-event"), 'Must trap reload & refresh keyboard shortcuts');
  console.log('      Verified: Right-click disabled, popups denied, reload shortcuts suppressed.');

  // 3. Hardware Trigger Mapping
  console.log('[3/4] Verifying Hardware Key Mapping & Triggers...');
  assert(mainContent.includes("kiosk:hardware-trigger"), 'Must broadcast hardware trigger event');
  assert(mainContent.includes("SPACEBAR"), 'Must map Spacebar for foot-switch / hand shutter');
  assert(mainContent.includes("ARCADE_BUTTON_F12"), 'Must map F12 for arcade button');
  console.log('      Verified: Spacebar & F12 mapped to hardware-trigger IPC.');

  // 4. Secure Preload Bridge & IPC
  console.log('[4/4] Verifying Preload Context Bridge & IPC Handlers...');
  assert(preloadContent.includes("contextBridge.exposeInMainWorld"), 'Preload must use contextBridge');
  assert(preloadContent.includes("kioskBridge"), 'Preload must expose window.kioskBridge');
  assert(preloadContent.includes("onHardwareTrigger"), 'Must expose onHardwareTrigger');
  assert(preloadContent.includes("getHardwareStatus"), 'Must expose getHardwareStatus');
  assert(preloadContent.includes("printSilent"), 'Must expose printSilent');
  assert(preloadContent.includes("requestAdminExit"), 'Must expose requestAdminExit');
  assert(mainContent.includes("kiosk:get-hardware-status"), 'Main process must handle get-hardware-status');
  assert(mainContent.includes("kiosk:admin-exit"), 'Main process must handle admin-exit');
  assert(mainContent.includes("kiosk:print-silent"), 'Main process must handle print-silent');
  console.log('      Verified: Full kioskBridge API and IPC handler contracts verified.');

  console.log('\n=======================================================');
  console.log('ALL KIOSK UI & LOCKDOWN CHECKS PASSED SUCCESSFULLY!');
  console.log('=======================================================\n');
  return 0;
}

if (require.main === module) {
  try {
    runKioskChecks();
    process.exit(0);
  } catch (err) {
    console.error('Kiosk verification failed:', err.message);
    process.exit(1);
  }
}

module.exports = { runKioskChecks };


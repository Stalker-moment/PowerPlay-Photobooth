/**
 * CAM. Commercial Photobooth Kiosk Engine & Hardware Lockdown Wrapper.
 * Strict kiosk lockdown, hardware key mapping (Arcade button / Footswitch),
 * and silent hardware bridge integration.
 */

const { app, BrowserWindow, globalShortcut, ipcMain, dialog } = require('electron');
const path = require('path');
const http = require('http');

let mainWindow = null;
const { isTerminalUrl, authorizeExit } = require('./terminal-policy.cjs');
let authorizedToQuit = false;
const TARGET_URL = process.env.KIOSK_TARGET_URL || 'http://localhost:3000/photobooth';
const HARDWARE_BRIDGE_URL = process.env.HARDWARE_BRIDGE_URL || 'http://127.0.0.1:8765';

/**
 * Creates the locked-down fullscreen Kiosk window.
 */
function createKioskWindow() {
  mainWindow = new BrowserWindow({
    kiosk: true,
    fullscreen: true,
    alwaysOnTop: process.env.NODE_ENV === 'production',
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: '#F3F7FC', // CAM. Calm Soft Blue
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      zoomFactor: 1.0,
      devTools: process.env.NODE_ENV !== 'production'
    }
  });

  // Lock zoom level
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1);

  // Disable right-click context menu
  mainWindow.webContents.on('context-menu', (e) => {
    e.preventDefault();
  });

  // Prevent navigation to arbitrary URLs
  mainWindow.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTerminalUrl(url, TARGET_URL)) event.preventDefault();
  });
  mainWindow.webContents.on('will-redirect', (event, url) => {
    if (!isTerminalUrl(url, TARGET_URL)) event.preventDefault();
  });
  mainWindow.on('close', event => {
    if (!authorizedToQuit) { event.preventDefault(); mainWindow.webContents.send('kiosk:admin-prompt'); }
  });
  mainWindow.webContents.on('will-prevent-unload', event => {
    if (authorizedToQuit) event.preventDefault();
  });

  // Suppress refresh shortcuts (F5, Ctrl+R, Cmd+R)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (
      (input.control || input.meta) &&
      (input.key.toLowerCase() === 'r' || input.key.toLowerCase() === 'w')
    ) {
      event.preventDefault();
    }
    if (input.key === 'F5' || (input.key === 'F11' && process.env.NODE_ENV === 'production')) {
      event.preventDefault();
    }

    // Hardware Trigger Capture (Spacebar or F12 arcade button or Enter)
    if (input.type === 'keyDown') {
      // SPACEBAR uses the page's native keyboard handler once, including focus semantics.
      if (input.key === 'F12') {
        event.preventDefault();
        mainWindow.webContents.send('kiosk:hardware-trigger', {
          trigger: 'ARCADE_BUTTON_F12',
          timestamp: Date.now()
        });
      }
    }
  });

  // Load Photobooth UI
  mainWindow.loadURL(TARGET_URL).catch((err) => {
    console.warn(`[Kiosk] Could not load ${TARGET_URL}:`, err.message);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Register global shortcuts and admin gestures.
 */
function registerShortcuts() {
  // Admin emergency unlock gesture: Ctrl+Alt+Shift+K
  globalShortcut.register('CommandOrControl+Alt+Shift+K', () => {
    if (mainWindow) {
      mainWindow.webContents.send('kiosk:admin-prompt');
    }
  });
}

// IPC Handlers
ipcMain.handle('kiosk:get-hardware-status', async () => {
  return new Promise((resolve) => {
    const req = http.get(`${HARDWARE_BRIDGE_URL}/health`, { timeout: 1500 }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ online: true, data: JSON.parse(data) });
        } catch {
          resolve({ online: false, error: 'Invalid JSON from bridge' });
        }
      });
    });
    req.on('error', (err) => {
      resolve({ online: false, error: err.message });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ online: false, error: 'Hardware bridge connection timed out' });
    });
  });
});

ipcMain.handle('kiosk:admin-exit', async (event, credentials) => {
  if (event.sender !== mainWindow?.webContents || !isTerminalUrl(event.senderFrame?.url, TARGET_URL)) return { success: false, error: 'Terminal tidak valid.' };
  try {
    if (!await authorizeExit(credentials, TARGET_URL)) return { success: false, error: 'Akun admin atau kata sandi tidak sesuai.' };
    authorizedToQuit = true;
    app.quit(); return { success: true };
  } catch { return { success: false, error: 'Verifikasi tidak tersedia. Tetap di terminal.' }; }
});

ipcMain.handle('kiosk:print-silent', async (_event, options) => {
  return new Promise((resolve) => {
    const postData = JSON.stringify(options || {});
    const req = http.request(
      `${HARDWARE_BRIDGE_URL}/api/print/silent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 5000
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ success: res.statusCode === 200, data: JSON.parse(data) });
          } catch {
            resolve({ success: false, error: data });
          }
        });
      }
    );
    req.on('error', (err) => resolve({ success: false, error: err.message }));
    req.write(postData);
    req.end();
  });
});

// App Lifecycle
app.on('before-quit', event => {
  if (!authorizedToQuit && mainWindow) { event.preventDefault(); mainWindow.webContents.send('kiosk:admin-prompt'); }
});
app.whenReady().then(() => {
  createKioskWindow();
  registerShortcuts();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createKioskWindow();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});


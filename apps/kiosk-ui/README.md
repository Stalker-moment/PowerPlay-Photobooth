# CAM. Kiosk UI & Lockdown Engine

Dedicated Electron.js wrapper that locks down the physical photobooth terminal, captures hardware triggers (Arcade button / footswitch), and communicates securely with the local hardware bridge.

---

## Security & Lockdown Specifications

- **Kiosk Mode**: Launched with `kiosk: true`, `fullscreen: true`, `frame: false`, and `autoHideMenuBar: true`.
- **Input Trapping**:
  - Right-click context menus are completely suppressed (`preventDefault()`).
  - Refresh and navigation shortcuts (`F5`, `Ctrl+R`, `Cmd+R`, `Ctrl+W`) are intercepted and disabled.
  - Pinch-to-zoom and keyboard zoom shortcuts (`Ctrl++`, `Ctrl+-`) are locked to a fixed 1.0 zoom level.
  - External popups and child window creation are strictly denied (`setWindowOpenHandler` denial).
- **Physical Hardware Triggers**:
  - `Space` / `Spacebar`: Mapped to hand shutter / foot-switch trigger.
  - `F12`: Mapped to commercial arcade push-buttons.
  - Broadcasts `kiosk:hardware-trigger` via IPC to the photobooth React app.
- **Admin Emergency Exit**:
  - Secret keyboard shortcut: `Ctrl+Alt+Shift+K` (or 5 consecutive clicks on the top-left quadrant).
  - Opens the admin email/password dialog. Exit is verified by `/api/booth/terminal/authorize-exit` in the main process. There is no default PIN; an existing ADMIN account with a password and an available API is required.

---

## Preload Bridge (`window.kioskBridge`)

Exposes a sandboxed, context-isolated API to the photobooth web application:

```ts
// Detect if running inside the native kiosk wrapper
if (window.kioskBridge?.isKiosk) {
  // Listen for hardware triggers (Arcade button / footswitch)
  const cleanup = window.kioskBridge.onHardwareTrigger((event) => {
    console.log('Triggered by:', event.trigger);
  });

  // Query hardware bridge status
  const status = await window.kioskBridge.getHardwareStatus();

  // Trigger silent thermal printing
  const result = await window.kioskBridge.printSilent({
    image_path: '/path/to/composite.jpg',
    copies: 2,
    layout: 'strip_2x6'
  });
}
```

---

## Verification & Launch

```bash
# Verify kiosk lockdown configuration
node scripts/verify-kiosk.cjs

# Launch Kiosk (target defaults to http://localhost:3000)
npm start
```


Terminal navigation is confined to KIOSK_TARGET_URL. Close/quit remains blocked until server verification succeeds. In a normal browser, application links/back navigation are guarded, but browser chrome and OS controls cannot be password-locked by a webpage. Use this Electron shell for the touchscreen stand.

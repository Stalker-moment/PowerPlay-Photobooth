# CAM. Hardware Bridge Daemon

Python FastAPI daemon running on port 8765. Provides the low-latency hardware interface between the physical photobooth kiosk and physical peripherals (DSLR cameras, thermal printers, and offline SQLite synchronization).

---

## Capabilities

1. **Universal Camera Adapter**:
   - `gPhoto2` (`GPhoto2Adapter`): Direct USB PTP tethering for Canon, Nikon, Sony, and Fujifilm DSLRs.
   - `Canon EDSDK` (`CanonEDSDKAdapter`): High-speed Windows Canon tethering wrapper.
   - `OpenCV` (`OpenCVFallbackAdapter`): USB webcams and HDMI capture cards, with automatic fallback to an animated synthetic simulation pattern during headless test and development.
2. **Ultra-Low Latency Live View**:
   - Binary MJPEG streaming via WebSocket (`ws://127.0.0.1:8765/ws/liveview`) at up to 60fps directly rendered onto HTML5 `<canvas>`.
3. **High-DPI Print Compositor (300 DPI)**:
   - True 300 DPI layout compositing using Pillow and OpenCV for 2x6 strips ($600 \times 1800$ px) and 4R cards ($1200 \times 1800$ px).
   - Built-in filter LUTs: *Original*, *B&W High Contrast*, *Vintage Warm*, and *Soft Pastel*.
4. **Silent Thermal Printing**:
   - Direct spooling to Windows `win32print` / PowerShell and Linux CUPS `lp` without user dialogs or popups.
5. **Offline Store-and-Forward Outbox**:
   - SQLite queue (`kiosk_outbox.db`) ensures zero session loss during venue network outages, auto-syncing to the Express API with exponential backoff when connectivity resumes.

---

## Installation & Setup

```bash
# Install Python dependencies
pip install -r requirements.txt

# Run self-diagnostic suite (Camera, Live View, Compositor, Printer, Outbox)
python main.py --test

# Start daemon
python main.py --port 8765 --host 127.0.0.1
```

---

## API Endpoints

| Method | Route | Description |
|---|---|---|
| `GET` | `/health` | Hardware telemetry, camera status, discovered printers, and outbox count |
| `GET` | `/api/camera/status` | Current camera model, battery, temperature, ISO, shutter, and FPS |
| `POST` | `/api/camera/capture` | Triggers physical shutter, downloads 24MP still, generates thumbnail and 1.5s live boomerang clip |
| `POST` | `/api/camera/switch` | Switch active camera adapter (`gphoto2`, `opencv`, `synthetic`) |
| `POST` | `/api/compose` | Renders 300 DPI composite strip or card |
| `GET` | `/api/compose/layouts` | Returns definitions for all supported print formats |
| `POST` | `/api/print/silent` | Sends 300 DPI composite to OS print spooler silently |
| `GET` | `/api/sync/status` | Query outbox queue statistics (`pending`, `syncing`, `synced`, `failed`) |
| `POST` | `/api/sync/retry` | Trigger immediate synchronization of queued offline sessions |
| `WS` | `/ws/liveview` | Binary WebSocket MJPEG broadcast |


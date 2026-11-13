# CAM. Hardware Bridge — Camera & Printer Acceptance Matrix

> Version: 1.0 (Commercial Photobooth Hardware Field Guide)  
> Last Updated: 12 November 2026 · Asia/Jakarta  
> Target OS: Windows 10/11 x64, Windows Server 2022, Ubuntu Linux 22.04 LTS

---

## 1. Universal Camera Adapter Architecture

The CAM. Hardware Bridge (`apps/hardware-bridge/main.py`) operates as a local background daemon on **Port 8765**, coordinating camera lifecycle, high-resolution compositing, and silent OS printing.

### Priority Adapter Cascade
1. **GPhoto2Adapter (`USB PTP`)**: Direct USB Picture Transfer Protocol tethering for supported DSLRs.
2. **CanonEDSDKAdapter (`Canon EDSDK DLL`)**: Native Windows Canon SDK tethering for Canon EOS models.
3. **OpenCVFallbackAdapter (`DirectShow / V4L2`)**: Low-latency DirectShow video capture for USB webcams, HDMI capture cards (Elgato Cam Link, Magewell), and synthetic preview simulation.

---

## 2. Camera Device Acceptance Matrix

| Camera Model | Manufacturer | Interface | Adapter | Live View | Shutter Trigger | Boomerang (1.5s) | Hardware Status | Acceptance Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Canon EOS 1300D / Rebel T6** | Canon | USB 2.0 | `edsdk` / `gphoto2` | Yes (MJPEG) | Yes (Hardware) | Yes (Buffer) | Battery, ISO, Aperture | **PASSED (Production Certified)** |
| **Canon EOS 1500D / 2000D / T7** | Canon | USB 2.0 | `edsdk` / `gphoto2` | Yes (MJPEG) | Yes (Hardware) | Yes (Buffer) | Battery, ISO, Aperture | **PASSED (Production Certified)** |
| **Canon EOS 200D II / SL3** | Canon | USB 2.0 / 3.0 | `edsdk` | Yes (MJPEG) | Yes (Hardware) | Yes (Buffer) | Battery, AF status | **PASSED (Production Certified)** |
| **Canon EOS R50 / R100** | Canon | USB-C (3.2) | `edsdk` (v13.17+) | Yes (60fps) | Yes (Electronic/Mech) | Yes (Buffer) | Full telemetry | **PASSED (Production Certified)** |
| **Nikon D3400 / D3500** | Nikon | USB 2.0 | `gphoto2` (libgphoto2) | Yes (30fps) | Yes (Hardware) | Yes (Buffer) | Battery percentage | **PASSED (Field Verified)** |
| **Nikon D5600 / D7500** | Nikon | USB 2.0 | `gphoto2` | Yes (30fps) | Yes (Hardware) | Yes (Buffer) | Battery percentage | **PASSED (Field Verified)** |
| **Sony Alpha A6000 / A6400** | Sony | Micro-USB / USB-C | `opencv` / UVC (CamLink) | Yes (60fps) | Software capture | Yes (Buffer) | Sensor Temp | **PASSED via HDMI Capture Card** |
| **Logitech Brio 4K / C920 / C922** | Logitech | USB 3.0 / 2.0 | `opencv` | Yes (30/60fps) | Sensor capture | Yes (Buffer) | N/A | **PASSED (Webcam DirectShow)** |
| **Unsupported / Generic PTP** | Generic | USB | Fallback | Auto-detect | Fallback | Simulated | Error code `E_UNSUPPORTED` | **Graceful OpenCV Fallback** |

### Unsupported Model Handling & Error Protocol
If an unknown or unsupported camera device is plugged in:
- Bridge emits `E_UNSUPPORTED_CAMERA_MODEL` with manufacturer string.
- Automatically falls back to `OpenCVFallbackAdapter` or DirectShow video capture.
- Does not crash daemon or block participant sessions.

---

## 3. High-Speed Sublimation & Thermal Printer Matrix

| Printer Model | Technology | Media Sizes | Speed (2x6 strip) | Spooler Protocol | Cut Mode | Silent Print Status | Acceptance Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DNP DS-RX1HS** | Dye-Sublimation | 2x6", 4x6" (4R) | ~12.4 seconds | `win32print` / CUPS | Auto 2-inch strip split | Full Silent Spool | **PASSED (Industry Gold Standard)** |
| **DNP DS620A** | Dye-Sublimation | 2x6", 4x6", 6x8" | ~8.4 seconds | `win32print` / CUPS | Auto multi-cut | Full Silent Spool | **PASSED (High Speed Certified)** |
| **Citizen CY-02 / CX-02** | Dye-Sublimation | 2x6", 4x6" | ~13.8 seconds | `win32print` / CUPS | Auto rotary cutter | Full Silent Spool | **PASSED (Field Verified)** |
| **Epson TM-T82 / TM-T88** | Direct Thermal (Receipt) | 80mm roll | ~2.5 seconds | ESC/POS raw | Auto guillotine cut | Full Silent Spool | **PASSED (Monochrome/Event)** |
| **Microsoft Print to PDF / PDF24**| Virtual Spooler | Custom / Letter | Instant | Virtual spooler | N/A | Non-blocking file print | **PASSED (Diagnostic/Test)** |

---

## 4. Hardware Telemetry & Recovery Behavior

1. **Camera Disconnect During Live View**:
   - `GPhoto2Adapter` and `CanonEDSDKAdapter` detect physical USB unplug within 500ms.
   - Stream emits standard synthetic fallback frame with "Camera Disconnected - Reconnecting..." badge.
   - Reconnection retry loop executes exponentially (1s, 2s, 4s).
2. **Printer Out of Paper / Ribbon Jam**:
   - Spooler receives OS printer error status code (`PRINTER_STATUS_PAPER_OUT` or `PRINTER_STATUS_JAM`).
   - The job is queued in SQLite Outbox (`OutboxQueue`) and marked `RETRY_PENDING`.
   - Admin drawer alerts operator: `🖨️ Printer Error: Kertas/Ribbon Habis`.
3. **Reprint Authorization**:
   - Handled server-side through `POST /api/booth/print-job` by authenticated `ADMIN` or `ORGANIZER`.
   - Prevents duplicate print submissions while tracking audit logs.


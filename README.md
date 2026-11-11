# CAM. - Capture at Moment

Commercial AI Self-Photobooth & "Selfie-to-Find" Event Gallery Ecosystem inspired by modern photobooth brands (Life4Cuts, Photomatics, Haru Film) and clean SaaS engineering. Built to operate efficiently on strict commodity hardware (Intel i5 Gen 7, 8GB RAM, CPU/iGPU only) with zero-cost client-side video processing and high-performance offline kiosk resilience.

All 22 backlog items across Milestone 0, 1, 2, and 3 are implemented and verified. For detailed progress logs and test records, see [ROADMAP.md](ROADMAP.md), [PROJECT_STATE.json](PROJECT_STATE.json), and [EVENT_PHOTOBOOTH_PLAN.json](EVENT_PHOTOBOOTH_PLAN.json).

---

## Architecture & Monorepo Subsystems

```text
PowerPlay-Photobooth/
├── ecosystem.config.cjs          # PM2 process manager config (strict CPU/memory limits)
├── storage/                      # Local disk media storage
│   ├── originals/                # High-res attendee photos & 3GB videos
│   ├── previews/                 # 1280px WebP photo previews
│   ├── thumbnails/               # 400px WebP thumbnails & posters
│   └── events/[slug]/sessions/   # Isolated photobooth session folders (raw/ & final/)
├── apps/
│   ├── web/                      # Next.js 16 (App Router, Turbopack, Tailwind CSS) (Port 3000)
│   │   ├── app/c/[token]/        # Gated attendee portal (lead capture, raw takes, HD strip, ZIP)
│   │   ├── app/organizer/        # Organizer portal & participant lead telemetry
│   │   └── components/           # CamBoothModal, BoothEntryModal, BoothCancelDialog
│   ├── api/                      # Express.js REST API + Prisma ORM + pgvector (Port 4000)
│   ├── ai-worker/                # Python FastAPI + InsightFace buffalo_s worker (Port 8000)
│   ├── hardware-bridge/          # Python FastAPI Hardware Bridge Daemon (Port 8765)
│   │   ├── camera/               # Universal Camera Adapter (gPhoto2 DSLR, Canon EDSDK, OpenCV)
│   │   ├── compositor/           # 300 DPI High-Res Print Layout Engine (2x6 strip, 4R card)
│   │   ├── printer/              # Silent thermal print spooler (win32print, CUPS lp)
│   │   └── sync/                 # Local SQLite Store-and-Forward Outbox queue
│   └── kiosk-ui/                 # Electron.js Kiosk Lockdown Wrapper
└── tests/                        # Automated node:test integration suites
```

---

## Dual Runtime Modes

### 1. Web Kiosk Mode (Browser Alternative)
- **URL**: `http://localhost:3000/` or `/photobooth`
- **Hardware**: Zero-install browser experience using `navigator.mediaDevices.getUserMedia` for USB webcams, tablets, or laptops.
- **Features**: Pre-session guidance modal, guarded escape trapping, Model 1 (Burst) vs Model 2 (Fixed-Slot Guided Retake), client-side GIF/WebM live frame rendering, and dynamic QR generation.

### 2. Native Kiosk Mode (DSLR & Silent Thermal Printing)
- **Executable**: `npm run kiosk:start` (`apps/kiosk-ui` + `apps/hardware-bridge`)
- **Hardware**: Connects to Canon, Nikon, Sony DSLR/Mirrorless cameras via `gPhoto2` / `EDSDK` with 60fps MJPEG live view (`ws://127.0.0.1:8765/ws/liveview`).
- **Printing**: True **300 DPI** hardware compositing via Pillow/OpenCV sent silently to OS spoolers (DNP, Epson, Citizen) without popup dialogs.
- **Offline Resilience**: Captured sessions persist to local SQLite (`kiosk_outbox.db`) and auto-sync to the Express API with exponential backoff when internet is restored.

---

## Capture Flow & User Journey

1. **Pre-Session Entry**:
   - Participant clicks "Mulai Berfoto" on the event landing page.
   - Camera preview & mode guidance modal appears with "Mulai Sesi Sekarang".
2. **Session Lockdown**:
   - Escape key and backdrop clicks are trapped to prevent accidental exits.
   - Prominent "Batalkan Sesi" button opens a confirmation alert before cleanup.
3. **Capture Models**:
   - **Model 1 (Burst Time-Attack)**: Unlimited shots within a 60-second countdown (manual shutter, spacebar, or 4s auto-interval). Followed by a 120-second Phase 2 timer to curate slots from the photo pool, select layouts, and customize frames.
   - **Model 2 (Fixed-Slot Guided Retake)**: Upfront layout determines required shot count. 3-second countdown per shot with instant review & retake option (`[ Foto Ulang ]` vs `[ Gunakan Foto ]`). Followed by a 90-second final styling phase.
4. **Live Photo & Animated GIF**:
   - 1.5-second live clip captured per shot (`MediaRecorder`).
   - Pure client-side GIF89a encoder and canvas animator creates a synchronized multi-slot live frame animation with zero server transcoding load.
5. **Session QR & Gated Lead Capture**:
   - Unique QR code generated per session linking to `/c/[token]`.
   - Participant scans QR code with smartphone and fills in personal details (Nama Lengkap, Nomor HP/WhatsApp, Email, Jenis Kelamin).
   - Once submitted, assets are unlocked: HD Framed Strip (PNG), Live Animated Strip (GIF/WebM), Individual Raw Takes, Live Video Clips, and streaming direct ZIP download (`GET /api/booth/session/:token/download-all`).
6. **Organizer Dashboard (`/organizer`)**:
   - View captured leads in real-time, inspect attendee gender distribution, quick WhatsApp chat, and export data as CSV (`GET /api/booth/leads/:eventId?format=csv`).

---

## Core Engineering Rules Implemented

1. **Client-Side Video Boundary**: All Live Photo recording (`MediaRecorder`), frame sampling, and animated GIF/WebM composite rendering strictly run client-side in browser memory/canvas. Zero server-side FFmpeg transcoding.
2. **Streaming ZIP Delivery**: Session ZIP exports stream directly from disk to the HTTP response using `archiver` with zero memory buffering.
3. **NO Heavy ML Frameworks**: Face recognition strictly uses `insightface` with `onnxruntime` and the lightweight **`buffalo_s`** model (512-d ArcFace). Zero PyTorch/TensorFlow footprint.
4. **NO Video Transcoding on Server**: Streams original videos via **HTTP 206 Partial Content (Range Requests)** with native browser seeking.
5. **No Face Clustering (DBSCAN)**: Uses **One-Time User Vector Binding** and PostgreSQL `pgvector` Cosine Distance (`<=>`) with an **HNSW index**.

---

## Live Ports & Services

| Service | Port / Protocol | Process Manager Name | Status |
|---|---|---|---|
| Frontend Web (Next.js) | `http://localhost:3000` | `event-web` | Online |
| Backend API (Express + Prisma) | `http://localhost:4000` | `event-api` | Online |
| AI Worker (FastAPI + ArcFace) | `http://localhost:8000` | `event-ai-worker` | Online |
| Hardware Bridge Daemon | `http://127.0.0.1:8765` | `cam-hardware-bridge` | Online |
| Live View Stream | `ws://127.0.0.1:8765/ws/liveview` | Hardware Bridge | Online |
| Database (PostgreSQL + pgvector) | `localhost:5432` | `event_gallery` | Online |

---

## Test Verification Commands

```bash
# Run Hardware Bridge & Native Kiosk Integration Suite (7/7 tests)
npm run test:kiosk-bridge

# Run Session Storage, Cryptographic QR & Gated Lead Suite (6/6 tests)
npm run test:booth-storage

# Run Client-Side Live Photo & Animated GIF Suite (4/4 tests)
npm run test:live-photo

# Run Dual Capture Models Suite (4/4 tests)
npm run test:dual-capture

# Run Booth Pre-Session & Exit Guard Suite (4/4 tests)
npm run test:booth-guard

# Run Photobooth Geometry Suite (3/3 tests)
npm run test:booth

# Run Python Hardware Bridge Diagnostic Runner
python apps/hardware-bridge/main.py --test

# Run Electron Kiosk Lockdown Verification
node apps/kiosk-ui/scripts/verify-kiosk.cjs
```

---

## Process Management

```bash
# Start all microservices via PM2 (Web, API, AI Worker, Hardware Bridge)
pm2 start ecosystem.config.cjs

# View live service logs
pm2 logs

# Restart services with updated environment variables
pm2 restart ecosystem.config.cjs --update-env

# Stop all microservices
pm2 stop ecosystem.config.cjs
```

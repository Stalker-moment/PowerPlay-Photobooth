# CAM. PowerPlay 3.0 — Comprehensive Architecture & Systems Overview

This document provides an exhaustive, authoritative architecture overview of the **CAM. PowerPlay 3.0** ecosystem, covering both the on-premise photobooth kiosk operations and the cloud-hosted participant experience.

---

## 1. System Ecosystem & High-Level Architecture

The CAM. platform is designed as an event-grade, hybrid-distributed architecture consisting of five coordinated services:

```mermaid
flowchart TD
    subgraph StandKiosk["Kiosk / Venue Stand (Local Machine)"]
        WebBooth["apps/web (Port 3000)\nPhotobooth Stand UI"]
        HWBridge["apps/hardware-bridge (Port 8765)\nCamera & Thermal Printer Bridge"]
        KioskQueue[("IndexedDB Outbox\nboothUploadQueue.ts")]
        CameraDev["DSLR / Webcam USB\n(Canon EDSDK / PTP / UVC)"]
        ThermalPrinter["Thermal Dye-Sub Printer\n(DNP DS-RX1 / Citizen)"]
    end

    subgraph CloudVercel["Cloud Participant Portal (Vercel)"]
        ClientWeb["apps/client-web (Port 3001)\nFace Gallery & QR Claim Vault"]
        MobileAttendee["Guest Smartphone\n(/c/[token] & Face Search)"]
    end

    subgraph CoreBackend["Backend Services (VPS / Cloud VM)"]
        API["apps/api (Port 4000)\nExpress.js + TypeScript + Prisma ORM"]
        DB[("PostgreSQL 16+\n+ pgvector Extension")]
        AIWorker["apps/ai-worker (Port 8000)\nArcFace / Buffalo_S Embeddings"]
        LocalStorage[("Storage Volume\nstorage/events/ & storage/booth-sessions/")]
    end

    %% Kiosk flow
    WebBooth <-->|Hardware Telemetry / WebSocket| HWBridge
    HWBridge -->|PTP Control & Shutter| CameraDev
    HWBridge -->|Windows Spooler 300 DPI| ThermalPrinter
    WebBooth -->|1. Fast Reserve Claim &lt;50ms| API
    WebBooth -->|Enqueue Media Payload| KioskQueue
    KioskQueue -->|2. Resilient Background Upload| API

    %% Guest & Vercel flow
    MobileAttendee -->|Scan QR / Upload Selfie| ClientWeb
    ClientWeb -->|REST Queries & Auto-polling| API

    %% Backend internal flow
    API -->|Read / Write Metadata| DB
    API -->|Store & Stream Media Assets| LocalStorage
    API <-->|Face Detection & Vector Search| AIWorker
    AIWorker -->|pgvector Cosine Search <=>| DB
```

---

## 2. Microservices & Directory Structure

| Service | Technology Stack | Port / Target | Purpose & Responsibility |
| :--- | :--- | :--- | :--- |
| **`apps/web`** | Next.js 16 (App Router), React 19, Tailwind CSS | Port `3000` | **Dedicated Photobooth Stand Terminal & Local Admin Portal.** Handles countdown poses, camera video capture, live canvas rendering, filter tone shaders, frame customization, physical thermal printing, and operator drawers. |
| **`apps/client-web`** | Next.js 16 (App Router), React 19, Tailwind CSS | **Vercel / Cloud CDN** | **Pure Cloud Participant Experience.** Lightweight, zero-hardware bundle for attendees scanning QR codes from their phones. Features AI Face Search, Event Galleries, Shared Albums, and the QR Claim Vault (`/c/[token]`). |
| **`apps/api`** | Node.js, Express.js, TypeScript, Prisma ORM | Port `4000` | **Central Core API Server.** Handles authentication, role-based access control (Admin, Organizer, Attendee), session claim token generation (SHA-256 gated), dual-asset file streaming, chunked resumable uploads, and printing job audit trails. |
| **`apps/ai-worker`** | Python 3.12, FastAPI, InsightFace (ArcFace), NumPy | Port `8000` | **Facial Biometrics & Embedding Engine.** Detects human faces in event photos, computes 512-dimensional normalized embeddings, and indexes them in PostgreSQL using `pgvector` for instant $O(1)$ cosine vector matching. |
| **`apps/hardware-bridge`** | Python 3.12, FastAPI, WebSockets, PyWin32 | Port `8765` | **Hardware Bridge & Kiosk Controller.** Interfaces directly with local USB cameras (webcams, DSLRs via UVC/gPhoto2) and thermal dye-sublimation printers (DNP DS-RX1, Citizen CY-02, Mitsubishi CP-D90DW) via Windows Spooler APIs. |

---

## 3. Data & Storage Model

### 3.1 PostgreSQL & Prisma Schemas
- **`User`**: Account identity, hashed passwords, roles (`ATTENDEE`, `ORGANIZER`, `ADMIN`), selfie biometric reference, and consent timestamps.
- **`Event`**: Title, slug, description, cover photo, event date, location, collection grouping, and access modes (`PUBLIC`, `UNLISTED`, `INVITED_ONLY`).
- **`Media`**: Uploaded photos and videos, processing status (`PENDING`, `PROCESSING`, `DONE`, `FAILED`), priority, and thumbnail URLs.
- **`FaceEmbedding`**: 512-dimensional vector (`vector(512)`), bounding box coordinates, detection confidence, linked to media and user.
- **`SessionClaim`**: Ephemeral and permanent photobooth claims. Stores `tokenHash` (SHA-256), `status` (`ISSUED`, `CLAIMED`, `REVOKED`), expiration date, and JSON metadata (layout, tone, lead details, print count, saved file dictionary).
- **`AuditLog` / `PrintJob`**: Detailed event log of all administrative actions, reprint jobs, and security events.

### 3.2 Dual-Asset Storage Hierarchy
Every photobooth session finalized on the stand is stored in an isolated filesystem hierarchy:
```
storage/booth-sessions/
└── camsess_1794535965618_f5d262.../
    ├── meta.json                         # Complete session metadata & audit trail
    ├── final/
    │   ├── strip.png                     # Master 300 DPI composite strip with filter tone
    │   ├── strip_original.png            # Master 300 DPI composite strip with clean camera tone
    │   ├── strip.mp4 / strip.webm        # 30 FPS animated live video strip (filtered)
    │   ├── strip_original.mp4            # 30 FPS animated live video strip (clean original)
    │   ├── strip.gif                     # Animated GIF loop (filtered)
    │   └── strip_original.gif            # Animated GIF loop (clean original)
    └── raw/
        ├── take_01.png                   # Individual still photo (clean)
        ├── take_01_filtered.png          # Individual still photo (filtered)
        ├── take_01.webm                  # Individual 3s video clip (clean)
        ├── take_01_filtered.webm         # Individual 3s video clip (filtered)
        └── ... (takes 02 to 04)
```

---

## 4. End-to-End Lifecycle & Security Flow

```mermaid
sequenceDiagram
    autonumber
    actor Attendee as Event Guest
    participant Stand as Photobooth Stand (apps/web)
    participant HW as Hardware Bridge (Python)
    participant API as Core API (apps/api)
    participant Client as Mobile Vault (apps/client-web)

    Note over Stand: Idle Attract Screen
    Attendee->>Stand: Tap "Mulai Sesi Foto"
    Stand->>API: POST /api/booth/session/start
    API-->>Stand: Return sessionId & ephemeral token
    Stand->>Stand: 4-Take Countdown Capture (Photo + 3s Video per slot)
    Stand->>Stand: User styles layout, theme, and tone filter
    Stand->>Stand: Composite Strip & 30 FPS Video synthesized
    Stand->>API: POST /api/booth/session/finalize (Payload + Assets)
    API-->>Stand: Return QR Code Payload & Claim Token
    Stand->>HW: Trigger Physical Print (DNP DS-RX1)
    Stand->>Stand: Display QR Code on Stand Screen
    Attendee->>Client: Scan QR Code with Smartphone Camera
    Client->>API: GET /api/booth/session/:token
    API-->>Client: Returns session status (Gated: locked)
    Attendee->>Client: Fills Name, WhatsApp & accepts Privacy Consent
    Client->>API: POST /api/booth/session/:token/claim
    API-->>Client: Returns unlocked asset URLs & dual-asset files
    Client->>Attendee: Download High-Res Strips, 30 FPS MP4, or ZIP
```

---

## 5. Security & Privacy Guarantees

1. **SHA-256 Token Vaulting**: Raw QR tokens are never saved plaintext in the database. Tokens are hashed with SHA-256 before insertion. If an unhashed token is compromised in logs, the database hash cannot be reversed.
2. **Lead-Gated Retrieval**: Full-resolution assets and raw camera takes cannot be downloaded anonymously. Participants must unlock the session by providing their contact details and agreeing to the privacy policy.
3. **Role-Based Server Authorization**: Server-side JWT authentication enforces that administrative endpoints (`/api/booth/history`, `/api/booth/print-job`, `/api/events/:slug`) are restricted to `ADMIN` and `ORGANIZER` roles.
4. **Streaming ZIP Archiving**: Downloads of full session ZIP archives are streamed dynamically in real time without buffering large multi-gigabyte ZIP files in server RAM, adhering to strict CPU/memory limits.


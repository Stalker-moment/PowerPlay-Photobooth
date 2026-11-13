# CAM. Photobooth & Event AI Gallery — Production Deployment Runbook

> Version: 1.0 (Commercial Hybrid Deployment Architecture)  
> Last Updated: 12 November 2026 · Asia/Jakarta  
> Architecture: Vercel (Frontend Web) + Windows Server 2022 VPS (Backend & AI) + Local Physical Kiosk Station

---

## 1. High-Level Architecture Topology

```mermaid
flowchart TD
    subgraph Cloud["Vercel Cloud Edge"]
        Web["apps/web (Next.js 16 App Router)"]
    end

    subgraph VPS["Windows Server 2022 VPS (8GB RAM / 4 vCPU)"]
        Nginx["Caddy / Nginx (TLS Termination - HTTPS :443)"]
        API["apps/api (Express.js :4000)"]
        AI["apps/ai-worker (FastAPI InsightFace :8000)"]
        PG[("PostgreSQL 16+ (event_gallery :5432)")]
        Storage[("Local Disk: storage/ (originals, sessions, previews)")]
    end

    subgraph Kiosk["Physical Photobooth Station (On-Venue)"]
        Electron["apps/kiosk-ui (Electron Kiosk Shell)"]
        Bridge["apps/hardware-bridge (Python Daemon :8765)"]
        Camera["DSLR / Webcam (USB PTP / UVC)"]
        Printer["DNP DS-RX1HS / Citizen Thermal Printer"]
    end

    Web -->|HTTPS REST & Assets| Nginx
    Nginx -->|Reverse Proxy| API
    API -->|Worker IPC :8000| AI
    API -->|Prisma Client| PG
    API -->|Disk IO| Storage
    Electron -->|Live View WebSocket ws://127.0.0.1:8765| Bridge
    Electron -->|Loads /photobooth| Web
    Bridge -->|PTP Control| Camera
    Bridge -->|win32print Silent Spool| Printer
    Bridge -->|Outbox Sync HTTP| API
```

---

## 2. Platform 1: Frontend Participant Website (Vercel)

The cloud participant experience (`apps/client-web`) is fully decoupled from local hardware and optimized for global Vercel Edge CDN distribution.

### Project Configuration
- **Root Directory**: `apps/client-web`
- **Framework Preset**: Next.js
- **Build Command**: `next build`
- **Output Directory**: `.next`

### Environment Variables
| Variable Name | Environment | Value Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | Production | `https://api.yourdomain.com` (HTTPS endpoint of your VPS API) |
| `NODE_ENV` | Production | `production` |

---

## 3. Platform 2: Windows Server 2022 VPS Backend

### System Prerequisites
- Windows Server 2022 Standard x64
- Hardware Spec: Min 4 vCPU, 8GB RAM, 100GB SSD
- Node.js v20.x or v22.x LTS x64
- Python 3.11 x64 (with `onnxruntime`, `insightface`, `psycopg[binary]`, `fastapi`, `uvicorn`)
- PostgreSQL 16+ x64 with `event_gallery` database
- Caddy v2 (or Nginx for Windows) for automated Let's Encrypt SSL/TLS certificates

### Environment Variables (`apps/api/.env`)
```ini
NODE_ENV=production
PORT=4000
DATABASE_URL="postgresql://postgres:YOUR_STRONG_PASSWORD@localhost:5432/event_gallery?schema=public"
STORAGE_DIR="C:\\CAM_Production\\storage"
AI_WORKER_URL="http://127.0.0.1:8000"
JWT_SECRET="YOUR_CRYPTOGRAPHICALLY_RANDOM_64_CHAR_SECRET"
GOOGLE_CLIENT_ID="922993970082-r10o6drjjklpv81rmn85nueioaresa0r.apps.googleusercontent.com"
ALLOW_DEMO_AUTH="false"
# Cross-Platform Domains: Support specific origins, wildcards (*.domain.com), and Vercel edge
CORS_ORIGIN="https://moment.yourbrand.com,https://*.yourbrand.com,https://your-booth-app.vercel.app,http://localhost:3000,http://127.0.0.1:3000"
# Mobile Guest Vault Domain (embedded into instant attendee QR codes)
CLIENT_VAULT_URL="https://moment.yourbrand.com"
RESET_TOKEN_EXPIRY_MINUTES=60
```

### Storage Security Policy
> [!IMPORTANT]
> The `storage/` directory must **never** be mounted or served as an unprotected static directory in Caddy/Nginx. All participant photos, raw takes, and high-res strips are served exclusively through Express stream routes (`/api/booth/session/:token/file/...` and `/api/media/...`), which enforce session unlinking, lead unlocking, and event permission checks.

### Caddy Reverse Proxy Configuration (`Caddyfile`)
```caddy
api.yourdomain.com {
    reverse_proxy localhost:4000 {
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }

    # Security headers
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
    }
}
```

### PM2 Process Supervision
Start API and AI Worker via PM2:
```powershell
npx pm2 start ecosystem.config.cjs
npx pm2 save
```

---

## 4. Platform 3: Physical Photobooth Hardware Station

### Local Station Architecture
- Hardware Bridge runs locally on `http://127.0.0.1:8765`.
- Electron Kiosk Shell (`apps/kiosk-ui`) boots full-screen without desktop borders, devtools, or window chrome (`kiosk: true`, `frame: false`).
- Spacebar triggers camera countdown; F12 toggles PIN-protected operator drawer (`1234`).
- DNP DS-RX1HS or Citizen CY-02 thermal printer configured in Windows Devices and Printers as default printer.

### Physical Hardware Verification Rules
1. **Camera Physical Binding**:
   - The camera daemon strictly verifies physical USB PTP, Canon EDSDK, or DirectShow hardware.
   - If no camera is plugged in or if the camera is switched off, test capture fails immediately with `Kamera fisik tidak terhubung. Pasang kabel USB...`.
   - Synthetic simulator is completely isolated and only activates if the operator explicitly selects `Simulator` in the drawer.
2. **Thermal Printer Spooler & Offline Protection**:
   - The spooler queries `win32print` spooler status flags (`0x00000080` Offline, `0x00000010` Paper Out, `0x00000008` Paper Jam, `0x00400000` Cover Open).
   - If the selected printer is offline, disconnected, or uninstalled, test prints fail immediately with the exact OS hardware reason.
   - Test print generates a real 300 DPI high-contrast alignment calibration strip directly to the target printer.

---

## 5. Cross-Platform Domain & Multi-Origin Routing Matrix

| Subsystem | Hosting Platform | Canonical Domain Example | Port | CORS / Remote Access Configuration |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile Guest Vault** (`apps/client-web`) | Vercel Edge | `https://moment.yourbrand.com` | `443` | `NEXT_PUBLIC_API_URL=https://api.yourbrand.com` |
| **Backend API & Vault Storage** (`apps/api`) | Windows Server VPS | `https://api.yourbrand.com` | `4000` | `CORS_ORIGIN="https://moment.yourbrand.com,*.yourbrand.com"`<br>`CLIENT_VAULT_URL="https://moment.yourbrand.com"` |
| **InsightFace AI Worker** (`apps/ai-worker`) | Windows Server VPS | `http://127.0.0.1:8000` | `8000` | Private Loopback Only (Secured behind VPS firewall) |
| **Photobooth Kiosk Stand** (`apps/web`) | On-Venue Stand (Offline/Online) | `http://localhost:3000` | `3000` | `NEXT_PUBLIC_API_URL=https://api.yourbrand.com`<br>`NEXT_PUBLIC_CLIENT_VAULT_URL=https://moment.yourbrand.com` |
| **Hardware Bridge Daemon** (`apps/hardware-bridge`) | On-Venue Stand (Local) | `http://127.0.0.1:8765` | `8765` | Localhost loopback / WebSocket `ws://127.0.0.1:8765/ws/liveview` |

---

## 6. Pre-Rollout Verification Checklist

- [x] Email verification and password recovery race-condition protection (CAM-P0-01).
- [x] Event ownership, private event permission checks, and upload budgets (CAM-P0-02).
- [x] Durable consent purpose separation and 30-day automated retention cleanup (CAM-P0-03).
- [x] Required participant details across all face search entry points (PP-GALLERY).
- [x] Event-scoped leads and CSV export with consent version/timestamp (PP-GALLERY).
- [x] Durable station settings and reprint authorization (PP-ADMIN).
- [x] Camera device enumeration and thermal printer spooler detection (PP-NATIVE).
- [x] Zero horizontal document overflow across mobile (320px/390px) and desktop (PP-DESIGN).


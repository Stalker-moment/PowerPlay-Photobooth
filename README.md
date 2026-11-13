# CAM. — Capture at Moment
### Commercial Event AI Face Gallery & Photobooth Ecosystem (PowerPlay 3.0)

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js 16](https://img.shields.io/badge/Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![pgvector](https://img.shields.io/badge/pgvector-Cosine_Search-blue?style=for-the-badge)](https://github.com/pgvector/pgvector)
[![InsightFace](https://img.shields.io/badge/InsightFace-ArcFace_512--d-brightgreen?style=for-the-badge)](https://github.com/deepinsight/insightface)

**CAM. (Capture at Moment)** adalah ekosistem bilik foto komersial (*commercial photobooth*) dan galeri dokumentasi acara berbasis **AI Facial Recognition ("Selfie-to-Find")** modern dengan estetika *Neobrutalist* dan *Calm Soft-Blue*. Dirancang untuk tahan banting pada kondisi sinyal venue yang buruk, memiliki latensi generasi QR instan (<50ms), pemrosesan video 30 FPS dan filter langsung di sisi klien (*zero-server-cost*), serta terintegrasi dengan kamera DSLR (Canon/Nikon/Sony) dan printer thermal dye-sublimation fisik.

---

## Daftar Isi
1. [Fitur Unggulan Sistem](#fitur-unggulan-sistem)
2. [Diagram & Arsitektur Tiap Sistem](#diagram--arsitektur-tiap-sistem)
   - [Diagram 1: Topologi Seluruh Sistem (Hybrid Architecture)](#diagram-1-topologi-seluruh-sistem-hybrid-architecture)
   - [Diagram 2: Mesin Kiosk Venue & Antrean Latar Belakang (Two-Phase Instant QR)](#diagram-2-mesin-kiosk-venue--antrean-latar-belakang-two-phase-instant-qr)
   - [Diagram 3: Mobile Guest Vault & Alur Klaim QR (/c/[token])](#diagram-3-mobile-guest-vault--alur-klaim-qr-ctoken)
   - [Diagram 4: Pipeline Pencarian Wajah AI ("Selfie-to-Find")](#diagram-4-pipeline-pencarian-wajah-ai-selfie-to-find)
   - [Diagram 5: Matriks Hak Akses & Remote Management](#diagram-5-matriks-hak-akses--remote-management)
3. [Daftar Layanan & Port](#daftar-layanan--port)
4. [Persyaratan Sistem (Prerequisites)](#persyaratan-sistem-prerequisites)
5. [Panduan Instalasi Langkah-demi-Langkah](#panduan-instalasi-langkah-demi-langkah)
6. [Konfigurasi Environment Variables (.env)](#konfigurasi-environment-variables-env)
7. [Menjalankan Aplikasi](#menjalankan-aplikasi)
   - [A. Mode Pengembangan (Development)](#a-mode-pengembangan-development)
   - [B. Mode Produksi (PM2 Ecosystem)](#b-mode-produksi-pm2-ecosystem)
   - [C. Menjalankan Kiosk Stand di Venue](#c-menjalankan-kiosk-stand-di-venue)
8. [Panduan Deployment Produksi](#panduan-deployment-produksi)
9. [Matriks Kompatibilitas Perangkat Keras](#matriks-kompatibilitas-perangkat-keras)
10. [Perintah Pengujian Otomatis (Automated Testing)](#perintah-pengujian-otomatis-automated-testing)
11. [Struktur Direktori Repositori](#struktur-direktori-repositori)

---

## Fitur Unggulan Sistem

- ⚡ **Generasi QR Code Instan (<50ms) & Antrean Latar Belakang (*Background Resilient Queue*)**:
  Sesi foto menghasilkan kode QR dan mencetak fisik secara instan (<50ms) menggunakan mekanisme reservasi cepat (`POST /api/booth/session/reserve-claim`). Media berat (70–90MB dual-asset) diunggah di latar belakang via IndexedDB queue dengan *exponential backoff retry*. Kiosk langsung siap untuk tamu berikutnya tanpa antrean macet di bilik foto.
- 📱 **Mobile Guest Vault (`/c/[token]`) & Auto-Polling**:
  Peserta yang memindai QR langsung melihat status sinkronisasi ramah saat media diunggah, dapat mengisi data *leads* (Nama & WhatsApp) lebih awal, dan halaman otomatis memuat galeri lengkap begitu unggahan latar selesai.
- 🎬 **Dual-Asset Processing (Filtered & Original Master)**:
  Tiap sesi menyimpan versi foto dan video dengan *filter tone* estetik sekaligus versi *clean camera original*. Termasuk rekaman animasi strip berkecepatan 1.0x 30 FPS mulus, GIF bergerak, foto satuan, dan generator poster Instagram Story 9:16 (1080×1920).
- 🔍 **AI Face Recognition ("Selfie-to-Find")**:
  Pencarian foto tamu instan dari ribuan dokumentasi acara tim media. Menggunakan model ArcFace `buffalo_s` (512 dimensi) dan PostgreSQL `pgvector` HNSW cosine indexing ($O(1)$ search, $d < 0.40$).
- 🖨️ **Universal Camera & Thermal Printer Bridge**:
  Mendukung kamera DSLR/Mirrorless Canon (EDSDK), Nikon & Sony (gPhoto2/UVC), dan webcam USB resolusi tinggi. Pencetakan fisik otomatis 300 DPI ke printer thermal dye-sublimation (DNP DS-RX1/DS620, Citizen, Mitsubishi, Epson) tanpa kotak dialog sistem.
- 🌐 **Pemisahan Kiosk Fisik vs Cloud Client Web (Vercel)**:
  Aplikasi tamu dan galeri publik di-bundle terpisah (`apps/client-web`) siap deploy ke Vercel Edge. Kontrol kamera fisik dan pengaturan printer terkunci eksklusif pada mesin kiosk venue (`apps/web`).

---

## Diagram & Arsitektur Tiap Sistem

### Diagram 1: Topologi Seluruh Sistem (Hybrid Architecture)
Diagram ini menggambarkan interaksi antara perangkat keras bilik foto di venue, server backend VPS, portal web tamu di cloud (Vercel), dan ponsel peserta:

```mermaid
flowchart TD
    subgraph KioskVenue["Bilik Foto Stand Venue (Hardware Fisik)"]
        KioskUI["apps/web (Port 3000)\nUI Layar Sentuh Bilik Foto"]
        HWBridge["apps/hardware-bridge (Port 8765)\nDaemon Kamera DSLR & Printer"]
        KioskQueue[("IndexedDB Queue\nOffline Resilient Outbox")]
        CameraDev["Kamera DSLR / Webcam USB\n(Canon EDSDK / PTP / UVC)"]
        ThermalPrint["Printer Thermal 300 DPI\n(DNP DS-RX1 / Citizen / Epson)"]
    end

    subgraph CloudVercel["Cloud Participant Web (Host di Vercel)"]
        ClientWeb["apps/client-web (Port 3001)\nPortal Galeri Tamu & Klaim QR (/c/[token])"]
        SelfieScanner["AI Selfie Modal\n(Webcam HP Peserta)"]
    end

    subgraph VPSBackend["Server VPS Backend (Ubuntu / Windows Server)"]
        CoreAPI["apps/api (Port 4000)\nExpress.js + TypeScript REST API"]
        AIWorker["apps/ai-worker (Port 8000)\nFastAPI + InsightFace ArcFace 512-d"]
        PostgresDB[("PostgreSQL 16+\n+ Ekstensi pgvector")]
        FileStorage[("Penyimpanan Disk / NVMe\nstorage/events/ & storage/booth-sessions/")]
    end

    subgraph GuestDevice["Ponsel Peserta / Tamu Acara"]
        SmartphoneBrowser["Browser Ponsel Tamu\n(Safari / Chrome Android)"]
    end

    %% Hubungan Bilik Foto
    KioskUI <-->|WebSocket & Status| HWBridge
    HWBridge -->|Kontrol PTP / Live View| CameraDev
    HWBridge -->|Windows Spooler 300 DPI| ThermalPrint
    KioskUI -->|Simpan Payload Offline| KioskQueue
    KioskUI -->|1. Fast Reserve &lt;50ms| CoreAPI
    KioskQueue -->|2. Asynchronous Background Upload| CoreAPI

    %% Hubungan Cloud Vercel
    ClientWeb -->|REST API & Asset Stream| CoreAPI
    ClientWeb -->|Selfie Face Vector Match| CoreAPI

    %% Hubungan Backend
    CoreAPI -->|Prisma ORM Queries| PostgresDB
    CoreAPI <-->|Vector Extraction & Indexing| AIWorker
    CoreAPI -->|Simpan & Stream Berkas File| FileStorage
    AIWorker -->|Cosine Distance Vector Query| PostgresDB

    %% Hubungan Tamu
    SmartphoneBrowser -->|Pindai Kode QR Fisik| ClientWeb
    SmartphoneBrowser -->|Ambil Foto Selfie| SelfieScanner
```

---

### Diagram 2: Mesin Kiosk Venue & Antrean Latar Belakang (Two-Phase Instant QR)
Diagram ini menjelaskan bagaimana bilik foto tidak pernah mengalami antrean macet meskipun sinyal internet venue lambat atau terputus:

```mermaid
sequenceDiagram
    autonumber
    actor Tamu as Tamu Bilik Foto
    participant Kiosk as Kiosk Stand (apps/web)
    participant HW as Hardware Bridge (:8765)
    participant Printer as Printer Thermal Fisik
    participant Queue as IndexedDB Outbox
    participant API as VPS Core API (:4000)

    Tamu->>Kiosk: Pilih Mode & Jumlah Cut (4-Cut)
    Kiosk->>HW: Trigger Shutter Kamera DSLR
    HW-->>Kiosk: Kirim Foto Full-HD & Klip Live
    Tamu->>Kiosk: Pilih Filter Tone & Frame Design
    Note over Kiosk: Tahap 4: Finalisasi Selesai

    rect rgb(235, 245, 255)
    Note over Kiosk, API: FASE 1: RESERVASI INSTAN (<50ms)
    Kiosk->>API: POST /api/booth/session/reserve-claim
    API-->>Kiosk: Kembalikan claimToken & QR URL (~20ms)
    Kiosk->>HW: Cetak Strip 300 DPI Instan
    HW->>Printer: Kirim ke Spooler Windows
    Printer-->>Tamu: Kertas Foto Fisik Keluar!
    Kiosk-->>Tamu: Tampilkan QR Code & Animasi Selesai!
    end

    rect rgb(245, 255, 240)
    Note over Kiosk, API: FASE 2: ASYNCHRONOUS BACKGROUND QUEUE
    Kiosk->>Queue: Simpan Payload Lengkap (Strip, Video 30 FPS, GIF, Raw Takes)
    Note over Kiosk: Bilik foto LANGSUNG RESET untuk tamu berikutnya!
    loop Worker Latar Belakang (Sequential Backoff)
        Queue->>API: POST /api/booth/session/finalize (Payload 70-90MB)
        alt Berhasil Upload
            API-->>Queue: Status COMPLETED (200 OK)
            Queue->>Queue: Tandai Berhasil & Hapus Antrean Lama
        else Gagal Koneksi / Sinyal Drop
            Queue->>Queue: Tunda dengan Exponential Backoff (3s..6s..12s..45s)
            Note over Queue: Coba lagi otomatis saat internet pulih!
        end
    end
    end
```

---

### Diagram 3: Mobile Guest Vault & Alur Klaim QR (`/c/[token]`)
Diagram alir pengalaman peserta saat memindai kode QR dari ponsel pribadi:

```mermaid
flowchart TD
    ScanQR["Tamu Memindai QR Code di Kertas Foto / Layar Bilik"] --> OpenURL["Buka URL: /c/[token] di Browser Ponsel"]
    OpenURL --> QueryStatus{"Cek Status Media di Server\n(GET /api/booth/session/:token)"}

    QueryStatus -->|uploadStatus: 'PENDING_MEDIA'| ShowSync["Tampilkan Kartu Status Sinkronisasi:\n'Foto sedang diunggah secara aman dari bilik foto venue...'"]
    ShowSync --> InputLeads["Tamu Mengisi Data Diri:\nNama Lengkap & Nomor WhatsApp"]
    InputLeads --> SaveLead["Kirim Form: POST /api/booth/session/:token/unlock"]
    SaveLead --> PollingLoop["Auto-Polling Tiap 3 Detik:\nGET /api/booth/session/:token"]
    PollingLoop --> IsUploadDone{"Apakah Unggahan\nLatar Selesai?"}
    IsUploadDone -- Belum --> PollingLoop
    IsUploadDone -- Selesai (COMPLETED) --> UnlockScreen

    QueryStatus -->|uploadStatus: 'COMPLETED'| CheckLocked{"Apakah Data Diri\nSudah Terisi?"}
    CheckLocked -- Belum --> FillForm["Form Buka Akses Foto (Nama & WhatsApp)"]
    FillForm --> SaveLeadCompleted["POST /api/booth/session/:token/unlock"]
    SaveLeadCompleted --> UnlockScreen

    CheckLocked -- Sudah --> UnlockScreen["🎉 Layar Unlocked & Efek Konfeti!"]

    UnlockScreen --> ViewOptions["Pilihan Tampilan Tamu:"]
    ViewOptions --> Tab1["1. Video Strip Animasi 30 FPS (Filtered / Clean Original)"]
    ViewOptions --> Tab2["2. Foto Strip Cetak Resolusi Tinggi 300 DPI"]
    ViewOptions --> Tab3["3. Foto & Klip Video Live Satuan Per-Take"]
    ViewOptions --> Tab4["4. Ekspor Otomatis Instagram Story 9:16 (1080×1920)"]
    ViewOptions --> Tab5["5. Unduh Arsip Seluruh Berkas ZIP Streaming"]
```

---

### Diagram 4: Pipeline Pencarian Wajah AI ("Selfie-to-Find")
Diagram alir pemrosesan dokumentasi acara liputan tim media dan pencarian wajah peserta:

```mermaid
flowchart LR
    subgraph Ingestion["Ingestion Foto Dokumentasi Acara"]
        MediaTeam["Tim Dokumentasi / Media Acara"] -->|Upload Ribuan Foto Acara| OrganizerPortal["Portal Panitia (/organizer)"]
        OrganizerPortal --> APIUpload["POST /api/media/upload\n(Chunked Streaming)"]
        APIUpload --> DiskSave["Simpan Master ke storage/originals/"]
        DiskSave --> DBInsert["Catat Database (Status: PENDING)"]
    end

    subgraph AIWorkerPipeline["Pipeline Worker AI (Port 8000)"]
        DBInsert --> QueuePick["Queue Worker Ambil Job"]
        QueuePick --> FaceDetect["InsightFace Buffalo_S:\nDeteksi Wajah Manusia"]
        FaceDetect --> ArcFace["Ekstraksi Embedding 512-Dimensi\n(Normalized L2 Unit Vector)"]
        ArcFace --> VectorDB["Simpan Vektor ke PostgreSQL\n(Tabel: FaceEmbedding via pgvector)"]
        VectorDB --> IndexHNSW["Update Index HNSW Cosine (<=>)"]
    end

    subgraph AttendeeSearch["Pencarian Wajah Tamu (Selfie-to-Find)"]
        GuestUser["Tamu / Peserta Acara"] -->|Ambil Foto Selfie| MobileCam["Selfie Modal (/facesearch)"]
        MobileCam --> PostSelfie["POST /api/media/search-face"]
        PostSelfie --> ExtractQuery["Ekstraksi Vektor Wajah Selfie (512-d)"]
        ExtractQuery --> VectorSearch["SELECT media_id FROM FaceEmbedding\nORDER BY embedding <=> query_vector LIMIT 100\nWHERE distance &lt; 0.40"]
        VectorSearch --> ShowMatch["Tampilkan Galeri Foto Pribadi Tamu!\n(Akurasi Tinggi & Instan)"]
    end
```

---

### Diagram 5: Matriks Hak Akses & Remote Management
Diagram pemisahan wewenang antara Kiosk Stand lokal dan Web Remote Panitia:

```mermaid
flowchart TD
    UserLogin["Pengguna Masuk / Login Sistem"] --> RoleCheck{"Periksa Role Akun"}

    RoleCheck -->|ATTENDEE (Tamu)| GuestArea["Portal Publik Tamu:\n- Akses Galeri Acara Publik (/events)\n- Pencarian Wajah Saya (Selfie Modal)\n- Buka Sesi Foto Pribadi (/c/[token])"]

    RoleCheck -->|ORGANIZER / ADMIN| RemoteStaff["Otomatis Redirect ke /portal & /organizer"]

    RemoteStaff --> StaffFeatures["Fitur Remote Management Panitia:"]
    StaffFeatures --> F1["1. Buat & Kelola Acara Baru (Judul, Lokasi, Akses Publik/Privat)"]
    StaffFeatures --> F2["2. Unggah Foto Dokumentasi Acara Tim Media"]
    StaffFeatures --> F3["3. Pantau Riwayat Sesi Photobooth & Status Unggah Latar"]
    StaffFeatures --> F4["4. Ekspor Data Peserta / Leads ke CSV"]
    StaffFeatures --> F5["5. Pantau Antrean Pemrosesan AI Worker"]

    StaffFeatures -. Terkunci di Mesin Venue .-> KioskHardware["Pengaturan Perangkat Fisik (Hanya di Kiosk Venue):\n- Pemilihan Adapter Kamera DSLR / Shutter Test\n- Kalibrasi Printer Thermal Fisik & Cetak Ulang"]
```

---

## Daftar Layanan & Port

| Subsystem / Layanan | Port Default | Direktori | Perintah Start Mandiri | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| **Kiosk Web Stand** | `:3000` | `apps/web` | `npm --prefix apps/web run dev` | UI Terminal Bilik Foto di Venue |
| **Cloud Web Client** | `:3001` | `apps/client-web` | `npm --prefix apps/client-web run dev` | Web Tamu Siap Deploy ke Vercel |
| **Core API Backend** | `:4000` | `apps/api` | `npm --prefix apps/api run dev` | Express.js REST API + Prisma ORM |
| **AI Biometrics Worker** | `:8000` | `apps/ai-worker` | `python apps/ai-worker/main.py` | FastAPI + ArcFace Face Embedding |
| **Hardware Bridge Daemon** | `:8765` | `apps/hardware-bridge` | `python apps/hardware-bridge/main.py` | Driver DSLR PTP & Printer Thermal Spooler |
| **Database PostgreSQL** | `:5432` | - | `pg_ctl start` / Windows Service | Database dengan ekstensi `pgvector` |

---

## Persyaratan Sistem (Prerequisites)

Sebelum melakukan instalasi, pastikan mesin Anda telah terpasang:
1. **Node.js**: Versi `20.x` atau `22.x` (LTS) & `npm` versi `10.x+`.
2. **Python**: Versi `3.10`, `3.11`, atau `3.12` (direkomendasikan Python 3.11 64-bit).
3. **PostgreSQL**: Versi `15`, `16`, atau `17` dengan ekstensi **`pgvector`**.
4. **Git**: Versi terbaru.
5. **Kompiler C++ (Opsional untuk Windows)**: Visual Studio C++ Build Tools (untuk kompilasi dependensi native Python bila diperlukan).

---

## Panduan Instalasi Langkah-demi-Langkah

### Langkah 1: Clone Repositori
```bash
git clone https://github.com/your-username/PowerPlay-Photobooth.git
cd PowerPlay-Photobooth
```

### Langkah 2: Instalasi & Konfigurasi PostgreSQL + pgvector

#### Pada Windows:
1. Install PostgreSQL dari installer resmi EnterpriseDB.
2. Unduh rilis biner `pgvector` untuk versi PostgreSQL Anda dari [pgvector GitHub releases](https://github.com/pgvector/pgvector/releases).
3. Salin berkas `vector.dll` ke folder `C:\Program Files\PostgreSQL\<version>\lib` dan berkas `vector.control` serta `vector--*.sql` ke `C:\Program Files\PostgreSQL\<version>\share\extension`.
4. Buka terminal `psql` atau pgAdmin, lalu buat database:
```sql
CREATE DATABASE event_gallery;
\c event_gallery;
CREATE EXTENSION IF NOT EXISTS vector;
```

#### Pada Linux (Ubuntu/Debian):
```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib
sudo apt install -y postgresql-16-pgvector  # sesuaikan versi postgres Anda
sudo -u postgres psql -c "CREATE DATABASE event_gallery;"
sudo -u postgres psql -d event_gallery -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

---

### Langkah 3: Konfigurasi Environment Variables (`.env`)

Buat berkas `.env` pada root repositori, serta pada subdirektori masing-masing:

#### 1. Root `.env` & `apps/api/.env`:
```env
PORT=4000
NODE_ENV=production
DATABASE_URL="postgresql://postgres:password_anda@localhost:5432/event_gallery?schema=public"
STORAGE_DIR="storage"
AI_WORKER_URL="http://127.0.0.1:8000"
JWT_SECRET="ganti-dengan-kunci-rahasia-jwt-acak-minimal-32-karakter"
GOOGLE_CLIENT_ID="opsional-google-oauth-client-id"
CORS_ORIGIN="http://localhost:3000,http://localhost:3001,https://your-domain.vercel.app"
```

#### 2. Kiosk Web Stand `.env` (`apps/web/.env`):
```env
PORT=3000
NODE_ENV=production
NEXT_PUBLIC_API_URL="http://localhost:4000"
NEXT_PUBLIC_HARDWARE_BRIDGE_URL="http://127.0.0.1:8765"
```

#### 3. Client Web Vercel `.env` (`apps/client-web/.env`):
```env
PORT=3001
NODE_ENV=production
NEXT_PUBLIC_API_URL="http://localhost:4000" # Ubah ke URL VPS Anda pada production (misal: https://api.domainanda.com)
```

---

### Langkah 4: Install Dependencies Node.js
Jalankan instalasi dependensi pada root dan seluruh workspace:
```bash
# Install root & shared packages
npm install

# Install workspace client-web
cd apps/client-web && npm install && cd ../..
```

---

### Langkah 5: Setup Database dengan Prisma ORM
Jalankan migrasi skema database Prisma untuk membuat seluruh tabel dan index:
```bash
# Generate Prisma Client
npm run prisma:generate --prefix apps/api

# Push / Migrasikan skema ke PostgreSQL
npx prisma db push --schema apps/api/prisma/schema.prisma
```

---

### Langkah 6: Setup Python AI Worker & Hardware Bridge

#### 1. Python Virtual Environment AI Worker:
```bash
cd apps/ai-worker
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/macOS:
# source venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt
deactivate
cd ../..
```

> [!NOTE]
> Pada saat pertama kali dijalankan, `apps/ai-worker` akan mengunduh model ringan InsightFace **`buffalo_s`** (~15MB) secara otomatis ke cache lokal. Tidak membutuhkan framework berat seperti PyTorch atau TensorFlow!

#### 2. Python Virtual Environment Hardware Bridge:
```bash
cd apps/hardware-bridge
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/macOS:
# source venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt
deactivate
cd ../..
```

---

## Menjalankan Aplikasi

### A. Mode Pengembangan (Development)
Untuk menjalankan tiap layanan secara mandiri pada jendela terminal terpisah:

```bash
# Terminal 1: Core API Backend
npm run dev --prefix apps/api

# Terminal 2: AI Face Worker
cd apps/ai-worker && venv\Scripts\activate && python main.py

# Terminal 3: Hardware Bridge Daemon
cd apps/hardware-bridge && venv\Scripts\activate && python main.py

# Terminal 4: Kiosk Stand Frontend
npm run dev --prefix apps/web

# Terminal 5: Client Web Portal (Vercel Simulation)
npm run dev --prefix apps/client-web
```

---

### B. Mode Produksi (PM2 Ecosystem)
Pada lingkungan produksi (baik di VPS maupun mesin kiosk stand), gunakan **PM2 Process Manager** yang sudah dikonfigurasi lengkap pada [`ecosystem.config.cjs`](file:///g:/myProject/PowerPlay-Photobooth/ecosystem.config.cjs):

```bash
# 1. Bangun seluruh aplikasi (Build)
npm run build --prefix apps/api
npm run build --prefix apps/web
npm run build --prefix apps/client-web

# 2. Jalankan seluruh layanan sekaligus via PM2
pm2 start ecosystem.config.cjs

# 3. Pantau status dan resource RAM/CPU
pm2 status
pm2 logs

# 4. Simpan konfigurasi autostart saat PC booting
pm2 save
pm2 startup
```

---

### C. Menjalankan Kiosk Stand di Venue
Untuk staf bilik foto di lokasi acara, telah disediakan skrip batch sekali klik:
- **`scripts\start-kiosk.bat`**: Menjalankan bridge hardware, API, dan membuka layar photobooth full-screen.
- **`scripts\stop-kiosk.bat`**: Menghentikan seluruh proses bilik foto dengan aman.

---

## Panduan Deployment Produksi

### Topologi Produksi Ideal
```text
┌────────────────────────────────────────────────────────┐
│                   VERCEL EDGE CLOUD                    │
│   Host: apps/client-web (Next.js 16)                   │
│   Domain: https://event.domainanda.com                 │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS API Calls
┌───────────────────────────▼────────────────────────────┐
│                  SERVER VPS (UBUNTU / WINDOWS)         │
│   - Nginx / Caddy (SSL Reverse Proxy :443)             │
│   - apps/api (Node.js Express :4000)                   │
│   - apps/ai-worker (Python FastAPI ArcFace :8000)      │
│   - PostgreSQL 16 + pgvector (:5432)                   │
│   - Storage NVMe/SSD (/storage/events/)                │
└───────────────────────────▲────────────────────────────┘
                            │ HTTPS Background Uploads
┌───────────────────────────┴────────────────────────────┐
│              PHYSICAL PHOTOBOOTH KIOSK (VENUE)         │
│   - apps/web (Next.js Stand Terminal :3000)            │
│   - apps/hardware-bridge (Python Daemon :8765)         │
│   - Kamera DSLR (Canon/Nikon/Sony via USB)             │
│   - Thermal Dye-Sublimation Printer (DNP DS-RX1)       │
└────────────────────────────────────────────────────────┘
```

#### 1. Deployment Vercel (`apps/client-web`):
1. Import repositori ke dashboard [Vercel](https://vercel.com).
2. Set **Root Directory** ke: `apps/client-web`.
3. Set **Framework Preset**: `Next.js`.
4. Tambahkan Environment Variable:
   - `NEXT_PUBLIC_API_URL`: `https://api.domainanda.com` (URL publik VPS Anda).
5. Klik **Deploy**.

#### 2. Deployment Server VPS:
1. Pastikan port `443` (HTTPS) dan `80` (HTTP) terbuka pada Firewall / Security Group.
2. Gunakan **Nginx** atau **Caddy** sebagai reverse proxy ke `http://127.0.0.1:4000`.
3. Pasang sertifikat SSL gratis via Let's Encrypt / Certbot.
4. Jalankan `event-api` dan `event-ai-worker` menggunakan PM2.

---

## Matriks Kompatibilitas Perangkat Keras

| Kategori | Model / Merk yang Didukung | Protokol / Driver | Catatan Konfigurasi |
| :--- | :--- | :--- | :--- |
| **Kamera DSLR** | Canon EOS Series (1200D, 1300D, 200D, 3000D, 4000D, 80D, 5D, R-series) | Canon EDSDK / PTP USB | Matikan mode sleep kamera, set dial ke 'M' (Manual). |
| **Kamera Mirrorless** | Nikon Z/D-Series, Sony A6000/A7-series | gPhoto2 / UVC | Pastikan mode USB diatur ke "PC Remote". |
| **Webcam USB** | Logitech Brio, C920, C922, Razer Kiyo | DirectShow / OpenCV UVC | Mendukung resolusi native 1080p 60fps & 4K. |
| **Printer Thermal** | DNP DS-RX1, DS-RX1HS, DS620, Citizen CY-02, CX-02 | Windows Spooler / CUPS | Cetak instan 300 DPI 2x6 inch strip atau 4R card. |
| **Spesifikasi Mini PC**| Intel Core i5 Gen 7+, 8GB RAM, SSD 256GB | Windows 10/11 64-bit | Ringan, tanpa perlu GPU diskrit tambahan! |

---

## Perintah Pengujian Otomatis (Automated Testing)

Repositori dilengkapi dengan rangkaian pengujian integrasi otomatis:

```bash
# 1. Jalankan pengujian siklus hidup photobooth (P0)
node tests/booth-lifecycle-p0.test.mjs

# 2. Jalankan pengujian keamanan autentikasi & token reset (P0)
node tests/auth-p0-verification.test.mjs

# 3. Jalankan pengujian hardware bridge & thermal printer
node tests/hardware-bridge-kiosk.test.mjs

# 4. Jalankan pengujian retensi data & penghapusan otomatis
node tests/retention-lifecycle-p0.test.mjs

# 5. Jalankan seluruh rangkaian tes sekaligus
npm test
```

---

## Struktur Direktori Repositori

```text
PowerPlay-Photobooth/
├── .gitignore                      # Konfigurasi ignore file rapi & terisolasi
├── ecosystem.config.cjs            # Skrip orkestrator PM2 untuk seluruh microservices
├── package.json                    # Workspace root dan perintah pengujian
├── PROJECT_STATE.json              # Status fitur, verifikasi P0/P1/P2, dan backlog
├── ROADMAP.md                      # Peta jalan pengembangan dan riwayat verifikasi
│
├── apps/
│   ├── api/                        # Backend REST API (Express.js, TypeScript, Prisma ORM)
│   │   ├── prisma/schema.prisma    # Skema PostgreSQL & pgvector
│   │   ├── src/routes/booth.ts     # Endpoint sesi, reservasi claim cepat & finalisasi
│   │   ├── src/routes/media.ts     # Upload dokumentasi acara & streaming berkas
│   │   └── src/services/           # Manajemen berkas disk & antrean upload
│   │
│   ├── ai-worker/                  # Layanan AI Facial Recognition (Python FastAPI)
│   │   ├── main.py                 # Endpoint ekstraksi 512-d ArcFace & cosine search
│   │   └── requirements.txt        # Dependensi InsightFace, onnxruntime, psycopg
│   │
│   ├── hardware-bridge/            # Bridge Perangkat Keras Venue (Python FastAPI)
│   │   ├── main.py                 # WebSocket liveview & REST controller
│   │   ├── camera/                 # Universal DSLR/Webcam Adapter
│   │   └── printer/                # Windows Print Spooler untuk thermal dye-sublimation
│   │
│   ├── web/                        # Bilik Foto Kiosk Stand (Next.js 16 App Router)
│   │   ├── app/photobooth/         # Layar interaktif bilik foto (Tahap 1 s.d. Tahap 4)
│   │   ├── components/AdminBoothDrawer.tsx # Drawer pengaturan hardware & monitor antrean
│   │   └── lib/photobooth/
│   │       ├── boothUploadQueue.ts # Antrean latar belakang tangguh (IndexedDB)
│   │       ├── animatedFrameRenderer.ts # Render strip video 30 FPS di browser
│   │       └── designs.ts          # Template layout, frame strip, dan tone filters
│   │
│   └── client-web/                 # Portal Peserta Cloud (Vercel Optimized)
│       ├── app/events/             # Galeri dokumentasi acara publik & koleksi
│       ├── app/c/[token]/          # Mobile vault klaim QR dengan auto-polling
│       ├── app/portal/             # Portal remote panitia untuk pantau sesi & leads
│       └── app/organizer/          # Upload dokumentasi acara dari tim media
│
├── docs/                           # Dokumentasi teknis mendalam & runbook
│   ├── ARCHITECTURE_OVERVIEW.md    # Penjelasan arsitektur mendalam
│   ├── DEPLOYMENT_GUIDE.md         # Panduan deployment VPS & Vercel
│   ├── CAMERA_PRINTER_MATRIX.md    # Panduan pemilihan kamera & printer
│   └── EVENT_DAY_RUNBOOK.md        # Panduan operasional hari-H acara
│
├── scripts/                        # Skrip utilitas Windows & Backup
│   ├── start-kiosk.bat             # Launcher satu klik bilik foto venue
│   ├── stop-kiosk.bat              # Penghenti layanan kiosk
│   └── backup-database.bat         # Backup PostgreSQL otomatis
│
└── tests/                          # Rangkaian pengujian integrasi sistem
    ├── booth-lifecycle-p0.test.mjs # Uji coba reservasi cepat & idempotensi finalisasi
    └── auth-p0-verification.test.mjs # Uji coba keamanan JWT & rate limiting
```

---

## Lisensi & Kontribusi

Dikembangkan oleh **Tim CAM. (Capture at Moment)**. Dilindungi hak cipta untuk kebutuhan komersial bilik foto dan sistem galeri acara mandiri.

Untuk bantuan operasional atau pertanyaan teknis, silakan merujuk pada [docs/EVENT_DAY_RUNBOOK.md](docs/EVENT_DAY_RUNBOOK.md) atau hubungi administrator sistem.

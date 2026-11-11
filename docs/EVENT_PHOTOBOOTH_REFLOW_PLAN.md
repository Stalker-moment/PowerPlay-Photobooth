# CAM. Event Photobooth — System Reflow & Production Architecture Blueprint

> **Dokumen Perencanaan Sistem & Blueprint Arsitektur Photobooth Komersial**  
> **Versi:** 3.1.0  
> **Tanggal:** 11 November 2026 · Asia/Jakarta  
> **Status:** ACTIVE REFLOW ARCHITECTURE  
> **Aesthetic Standards:** CAM. Calm Soft Blue (`#F3F7FC`), Ink Navy (`#223751`), Soft Blue (`#5076AE`). Mobile responsive, touch friendly, keyboard accessible, non-jargon copy.

---

## 1. Ringkasan Eksekutif & Pemisahan Sistem

Sistem photobooth CAM. dialihkan menjadi **Platform Photobooth Berbasis Event Terbuka** (*Event-Centric Photobooth Ecosystem*), melepaskan keterikatan pada vendor terdahulu. Sistem ini dirancang untuk mendukung operasional komersial setara *Life4Cuts*, *Photomatics*, atau *Haru Film*, dengan fleksibilitas deployment ganda (*Web vs Native*) serta pemisahan tegas antara terminal foto dan portal pengguna.

### 1.1. Pemisahan Dua Aplikasi Web (*Separation of Web Concerns*)
Sistem web secara tegas dipisahkan menjadi dua antarmuka independen:
1. **Web / Terminal Khusus Photo (Kiosk Booth Engine)**:
   - Berjalan pada perangkat photobooth (PC Kiosk, Mini PC, Laptop, atau iPad/Tablet).
   - Layar terkunci penuh (*fullscreen kiosk guard*), navigasi minimalis ramah sentuh (*touch-friendly*), interaksi shutter besar / tombol arcade / footswitch.
   - Mengelola pengambilan foto, *dual capture model* (Model 1: Burst Time-Attack vs Model 2: Fixed-Slot Guided Retake), perekaman klip *Live Photo / Boomerang*, penyusunan tata letak frame komposit resolusi tinggi (300/600 DPI), cetak struk/foto instan, dan penayangan QR code dinamis.
2. **Web Khusus Pengguna / Partisipan (Public Web Gallery & Download Portal)**:
   - Diakses oleh pengguna di smartphone masing-masing via pemindaian QR code (`/c/[sessionToken]`).
   - Gerbang data diri (*gated lead capture form*: Nama, No. HP/WA, Email, Gender) sebelum aset terbuka.
   - Mengunduh foto frame jadi resolusi tinggi (PNG), klip live photo frame bergerak (GIF / MP4), foto mentah per satuan (*raw stills*), klip live photo satuan, dan unduh arsip lengkap (*streaming ZIP*).
   - Pencarian foto event berbasis pencocokan wajah AI (*Find My Photo* via swafoto/selfie & Cosine Similarity pgvector).

### 1.2. Dua Versi Runtime Capture: Web vs Native
Untuk menjamin fleksibilitas operasional di berbagai kondisi perangkat keras:
- **Versi 1: Web Kiosk (Browser-Based Alternative)**:
  - Berjalan langsung di peramban modern (Chrome/Edge) tanpa instalasi tambahan.
  - Memanfaatkan HTML5 `navigator.mediaDevices.getUserMedia` untuk webcam bawaan, USB webcam (Logitech/Razer), atau capture card HDMI-to-USB.
  - Sangat cocok untuk *quick setup*, booth portabel, tablet kiosk, atau event tanpa kamera DSLR fisik.
- **Versi 2: Native Kiosk Engine (DSLR / Mirrorless & Thermal Printing)**:
  - Berjalan via **Electron.js** yang terhubung secara lokal ke **Hardware Bridge Daemon (Python FastAPI, Port 8765)**.
  - Mendukung kamera profesional (Canon EOS, Nikon, Sony Alpha) via PTP/MTP USB (`gPhoto2` / Canon EDSDK) dengan *Zero-Lag Live View* 60fps via WebSocket MJPEG.
  - Mendukung pencetakan termal resolusi tinggi (*Silent Thermal Printing* 300/600 DPI via `win32print` / `CUPS` ke printer DNP DS-RX1HS / Epson L565).
  - Dilengkapi antrean luring lokal (*SQLite Store-and-Forward Outbox*) sehingga mesin tetap dapat melayani pengunjung dan mencetak foto meskipun koneksi internet venue putus total.

---

## 2. Diagram Arsitektur Ekosistem Monorepo

```text
+-----------------------------------------------------------------------------------+
|                        1. LOCAL KIOSK ENGINE (PC / Mini PC / Tablet)              |
|                                                                                   |
|  +-----------------------------+         WebSocket (MJPEG Stream 60fps)           |
|  |   Electron.js / Web React   | <============================================+   |
|  |  (Touch UI, Canvas, Audio)  |         REST / IPC (Commands & Events)       |   |
|  +-----------------------------+ <----------------------------------------+   |   |
|                 |                                                         |   |   |
|                 v (Local SQLite Outbox Queue)                             v   |   |
|  +-----------------------------+                               +----------------+ |
|  |  Background Sync Daemon     |                               | Python FastAPI | |
|  |  (Retry with Exp. Backoff)  |                               | Hardware Bridge| |
|  +-----------------------------+                               +----------------+ |
|                 |                                                 ^     ^     ^   |
+-----------------|-------------------------------------------------|-----|-----|---+
                  | HTTPS Multipart / Presigned URL                 |     |     |
                  | (Auto-resume when online)                       |     |     +-- USB/HID (Arcade Button / Footswitch)
                  v                                                 |     +-------- OS Spooler / CUPS (Epson/DNP Printer)
+-------------------------------------------------------------------|---------------+
|                        2. CLOUD BACKEND & AI ENGINE               +-------------- USB PTP/MTP (Canon/Sony/Nikon DSLR)
|                                                                                   |
|  +-----------------------------+    Redis / BullMQ    +-------------------------+ |
|  |     Express.js REST API     | -------------------> | Python AI Worker        | |
|  | (Session, Upload, Webhook)  |                      | (InsightFace buffalo_s) | |
|  +-----------------------------+                      +-------------------------+ |
|                 |                                                  |              |
|                 +------------------------+-------------------------+              |
|                                          v                                        |
|                     +-----------------------------------------+                   |
|                     | PostgreSQL 16 + pgvector + Local Storage|                   |
|                     +-----------------------------------------+                   |
+------------------------------------------|----------------------------------------+
                                           |
                                           v
+-----------------------------------------------------------------------------------+
|                        3. PUBLIC WEB GALLERY (Web Khusus Pengguna)                |
|  - QR Code Instant Session Portal: Gated Lead Capture (Nama, No HP, Email, Gender)|
|  - Download HD Photo Frame (PNG), Live Frame (GIF/MP4), Raw Takes, Streaming ZIP  |
|  - "Find My Photo" Event Gallery via Selfie Face-Matching (pgvector Cosine Sim.)  |
+-----------------------------------------------------------------------------------+
```

---

## 3. Struktur Monorepo yang Diadopsi

```text
PowerPlay-Photobooth/
├── apps/
│   ├── kiosk-ui/                  # Terminal Kiosk (Electron.js + React 19 + Tailwind CSS)
│   │   ├── electron/              # Kiosk Lockdown, Hardware IPC
│   │   └── src/
│   │       ├── components/        # Touch-friendly UI, Shutter, Big Buttons
│   │       ├── canvas/            # Client-side 300 DPI Composite & Live Photo Renderer
│   │       └── services/          # WebSocket LiveView Client & SQLite Sync Outbox
│   ├── hardware-bridge/           # Python 3.11+ FastAPI Local Bridge (Port 8765)
│   │   ├── camera/                # Universal Camera Adapter (gPhoto2, EDSDK, OpenCV)
│   │   ├── printer/               # Win32Print / CUPS Silent Thermal Print Engine
│   │   ├── compositor/            # Pillow / OpenCV 300/600 DPI High-Res Frame Compositor
│   │   └── main.py                # FastAPI WebSocket MJPEG Broadcaster
│   ├── api/                       # Node.js + Express.js + Prisma ORM (Port 4000)
│   │   └── src/
│   │       ├── routes/            # /api/booth/session, /api/booth/claim, /api/events
│   │       └── services/          # Retention, Storage, ZIP Streaming Archiver
│   ├── ai-worker/                 # Python InsightFace Background Worker (Port 8000)
│   │   └── main.py                # Lightweight buffalo_s face extractor (concurrency=1)
│   └── web/                       # Web Gallery & Web Alternative Photobooth (Next.js)
│       ├── app/
│       │   ├── page.tsx           # Event Landing Page
│       │   ├── booth/page.tsx     # Web Alternative Photobooth (Webcam/Mobile Kiosk)
│       │   ├── c/[token]/page.tsx # Portal Unduh Partisipan (Gated Lead Capture)
│       │   └── events/[slug]/     # Event Public Gallery & "Find My Photo" via Selfie
│       └── components/            # Shared UI, LanguageProvider, Modals
```

---

## 4. Alur Interaksi Pengguna (User Journey)

```mermaid
flowchart TD
    A["Landing Page Acara / Kiosk Attract<br/>(Info Acara, Jadwal, Lokasi)"] --> B{"Pilih Mode Terminal"}
    
    B -- "Mode Web (Webcam)" --> C1["Web Kiosk Bilik Foto (/booth)"]
    B -- "Mode Native (DSLR)" --> C2["Native Kiosk Engine (Electron + gPhoto2)"]

    C1 --> ENTRY["Modal Konfirmasi Masuk Sesi<br/>(Cek Kamera & Ringkasan Mode)"]
    C2 --> ENTRY

    ENTRY -- "Batal" --> A
    ENTRY -- "Mulai Sesi Sekarang" --> GUARD["Sesi Foto Terkunci Penuh (Kiosk Guard)"]

    subgraph SESSION_GUARD ["Proteksi Sesi"]
        GUARD --> CANCEL_BTN{"Tombol 'Batalkan Sesi'"}
        CANCEL_BTN -- "Konfirmasi Batal" --> RESET["Bersihkan Buffer & Reset Kamera"] --> A
        CANCEL_BTN -- "Lanjutkan Foto" --> GUARD
    end

    GUARD --> MODE_CHECK{"Model Sesi"}

    %% MODEL 1
    subgraph MODEL_1 ["Model 1: Burst Time-Attack"]
        M1_S1["Sesi 1: Foto Sebanyak-banyaknya<br/>(Timer Capture berjalan, misal 60s)"]
        M1_S1 --> M1_REC["Ambil Foto + Tangkap Live Clip 1.5s"]
        M1_REC --> M1_S2["Sesi 2: Pilih & Atur Frame<br/>(Timer Edit berjalan, misal 120s)"]
        M1_S2 --> M1_SELECT["Pilih Layout, Pasang Foto Favorit,<br/>Pilih Desain Frame, Filter & Stiker di Akhir"]
    end

    %% MODEL 2
    subgraph MODEL_2 ["Model 2: Fixed-Slot Guided + Retake"]
        M2_INIT["Pilih Layout di Awal<br/>(Duo [2], Trio [3], 4-Cut [4], Grid [4])<br/>Target foto diinfokan di awal"]
        M2_INIT --> M2_S1["Sesi 1: Ambil Foto Sesuai Slot Terarah<br/>(Timer Sesi 1 berjalan)"]
        M2_S1 --> M2_RETAKE{"Review Shot:<br/>Bagus atau Retake?"}
        M2_RETAKE -- "Foto Ulang (Retake)" --> M2_S1
        M2_RETAKE -- "Gunakan Foto Ini" --> M2_NEXT{"Slot Lengkap?"}
        M2_NEXT -- "Belum" --> M2_S1
        M2_NEXT -- "Lengkap" --> M2_S2["Sesi 2: Pilih Desain Frame di Akhir<br/>(Tema visual, warna, stiker & caption)"]
    end

    MODE_CHECK -- "Model 1" --> M1_S1
    MODE_CHECK -- "Model 2" --> M2_INIT

    M1_SELECT --> RENDER["Render Komposit Frame 300 DPI (PNG)<br/>& Live Frame Animasi (GIF/WebM)"]
    M2_S2 --> RENDER

    RENDER --> PRINT_OPT{"Cetak Fisik Aktif? (Native Kiosk)"}
    PRINT_OPT -- "Ya" --> SILENT_PRINT["Silent Thermal Print via win32print/CUPS"]
    PRINT_OPT -- "Tidak / Selesai" --> QR_DISPLAY["Tampilkan QR Code Dinamis & Folder Sesi Dibuat"]

    QR_DISPLAY --> SCAN["Partisipan Memindai QR Code di Smartphone"]

    subgraph USER_WEB ["Web Khusus Pengguna (/c/[token])"]
        SCAN --> LEAD_GATE["Formulir Data Diri (Terkunci):<br/>- Nama Lengkap<br/>- No. WhatsApp / HP<br/>- Alamat Email<br/>- Jenis Kelamin"]
        LEAD_GATE --> SUBMIT{"Kirim Data Diri"}
        SUBMIT --> UNLOCKED["Buka Akses Folder Media Sesi:"]
        UNLOCKED --> D1["1. Unduh Foto Frame Cetak (High-Res PNG)"]
        UNLOCKED --> D2["2. Unduh Live Photo Frame Animasi (GIF/MP4)"]
        UNLOCKED --> D3["3. Unduh Seluruh Foto Mentah Satuan (Raw Stills)"]
        UNLOCKED --> D4["4. Unduh Seluruh Live Clip Satuan (WebM)"]
        UNLOCKED --> D_ALL["Tombol 'Unduh Semua (Streaming ZIP)'"]
    end
```

---

## 5. Spesifikasi Teknis Dual Runtime: Web vs Native

### 5.1. Versi Web Kiosk (`web/app/booth`)
- **Tujuan**: Bilik foto fleksibel tanpa instalasi driver, berjalan di browser Chrome/Edge pada tablet, laptop, atau mini PC.
- **Teknologi**:
  - `navigator.mediaDevices.getUserMedia`: Mengambil input kamera video 1280x960 atau 1920x1080 pada 30 fps.
  - Client-Side Live Clip: `MediaRecorder` API merekam klip 1.5 detik (`video/webm`) berputar di memori browser.
  - Client-Side Compositor: HTML5 Canvas merender komposit cetak dan klip animasi tanpa menyentuh CPU server.
  - Streaming Upload: Mengirim hasil foto langsung ke REST API `/api/booth/session/finalize`.

### 5.2. Versi Native Kiosk Engine (`hardware-bridge` + `kiosk-ui`)
- **Tujuan**: Bilik foto komersial profesional dengan kamera DSLR/Mirrorless, printer foto termal (DNP/Citizen/Epson), dan tombol fisik arcade/footswitch.
- **Arsitektur Universal Camera Adapter (`BaseCameraAdapter`)**:
  - `GPhoto2Adapter`: Mengendalikan kamera Canon, Nikon, Sony via USB PTP/MTP.
  - `DigicamControlOrEDSDKAdapter`: Kontrol native Windows untuk kamera Canon EOS tingkat lanjut.
  - `OpenCVFallbackAdapter`: Mengakses HDMI Capture Card (CamLink/Elgato) atau webcam saat mode pengujian.
- **Zero-Lag Live View Pipeline**:
  - Aliran Live View dari sensor kamera di-encode menjadi JPEG ringan dan disiarkan melalui WebSocket lokal (`ws://127.0.0.1:8765/ws/liveview`) pada 60 fps ke antarmuka Electron.
  - Saat hitungan `0`: Antarmuka Electron membekukan frame terakhir (*freeze frame*) dan memicu kilatan putih (*flash*).
  - Python memicu *shutter* DSLR resolusi penuh (24MP RAW/Large JPG), mengunduh file asli langsung ke disk lokal, membuat thumbnail cepat, lalu mengaktifkan kembali aliran Live View.
- **Pencetakan Termal Senyap (Silent Thermal Printing 300/600 DPI)**:
  - Menggunakan **Pillow (PIL) / OpenCV** untuk menyusun foto asli resolusi penuh ke koordinat slot frame 300 DPI (misal $1200 \times 1800$ piksel untuk 4R, atau $600 \times 1800$ piksel untuk strip 2x6).
  - Mengirim berkas cetak langsung ke spooler OS (`win32print` di Windows atau `lp / CUPS` di Linux) tanpa dialog konfirmasi OS.
- **Ketahanan Jaringan (Store-and-Forward Offline Sync)**:
  - Token sesi (`sessionToken`) dibuat secara lokal di Kiosk (`NanoID` / `UUIDv4`).
  - QR Code dibuat seketika di layar kiosk sebelum proses upload ke cloud selesai.
  - Jika internet terputus, sesi disimpan ke antrean lokal SQLite (`sync_outbox`) dan diunggah otomatis dengan *Exponential Backoff* saat internet kembali online.

---

## 6. Spesifikasi Dual Capture Model (Model 1 & Model 2)

| Parameter | Model 1: Burst Time-Attack | Model 2: Fixed-Slot Guided + Retake |
| :--- | :--- | :--- |
| **Konsep Utama** | Foto bebas tanpa batas dalam batas waktu | Terpandu slot frame dengan hak foto ulang |
| **Pemilihan Layout** | Dipilih pada Sesi 2 (setelah foto diambil) | Dipilih di Langkah Awal (menentukan jumlah foto) |
| **Jumlah Foto** | Sebanyak-banyaknya (unlimited take) | Sesuai jumlah slot frame (misal 2, 3, atau 4 foto) |
| **Fasilitas Retake** | Alami (memilih dari banyak foto yang terambil) | Tombol "Foto Ulang" setelah setiap jepretan |
| **Sesi Waktu 1 (Foto)** | Timer hitung mundur (misal 60 detik) | Timer hitung mundur sesi capture (misal 180 detik) |
| **Sesi Waktu 2 (Edit)** | Timer seleksi foto & kustomisasi frame (misal 120s) | Timer kustomisasi tema visual frame (misal 90s) |
| **Pemilihan Desain Frame** | Di akhir (Sesi 2) | Di akhir (Sesi 2) |

---

## 7. Spesifikasi Web Khusus Pengguna & Gated Lead Portal

Ketika partisipan memindai QR code dari smartphone mereka:
1. **Akses URL**: `https://[domain-event]/c/[sessionToken]`.
2. **Halaman Formulir Data Diri (Lead Gate Form)**:
   - Partisipan disambut dengan identitas event.
   - Field Wajib Diisi:
     1. **Nama Lengkap**
     2. **Nomor Handphone / WhatsApp** (Validasi format Indonesia `08xx` atau `+628xx`)
     3. **Alamat Email** (Validasi RFC 5322)
     4. **Jenis Kelamin** (`Laki-laki` | `Perempuan`)
   - Checkbox Persetujuan Privasi CAM.
3. **Pemberian Akses Seketika (Unlocked Asset Portal)**:
   - Setelah formulir dikirim, halaman seketika membuka galeri lengkap:
     - Foto Frame Cetak High-Res (PNG) + Tombol `[ Unduh Foto Frame ]`.
     - Live Photo Frame Bergerak (GIF/MP4) + Tombol `[ Unduh Live Animasi ]`.
     - Galeri seluruh foto mentah satuan (*raw stills*) dengan tombol unduh satuan.
     - Galeri klip live photo satuan dengan tombol putar dan unduh.
     - Tombol mengambang `[ Unduh Semua (Streaming ZIP) ]`.
4. **Fitur "Find My Photo" (AI Face Search)**:
   - Pengunjung dapat mengambil swafoto (selfie) sekali.
   - Sistem mengekstrak vektor wajah 512-dimensi dan mencari seluruh foto event yang memuat wajah pengunjung melalui kueri Cosine Distance pgvector:
     ```sql
     SELECT ps.session_token, ps.composite_url, sp.image_url, 1 - (fe.embedding <=> $1::vector) AS similarity_score
     FROM face_embeddings fe
     JOIN session_photos sp ON fe.photo_id = sp.id
     JOIN photo_sessions ps ON fe.session_id = ps.id
     WHERE fe.event_id = $2 AND 1 - (fe.embedding <=> $1::vector) >= 0.45
     ORDER BY fe.embedding <=> $1::vector ASC LIMIT 50;
     ```

---

## 8. Skema Basis Data PostgreSQL & REST API

### 8.1. Skema Prisma (`apps/api/prisma/schema.prisma`)
```prisma
// Sesi Photobooth Mandiri per Pengambilan Foto
model BoothSession {
  id              String        @id @default(uuid())
  eventId         String        @map("event_id")
  event           Event         @relation(fields: [eventId], references: [id], onDelete: Cascade)
  boothMode       String        @default("MODEL_1") @map("booth_mode") // 'MODEL_1' | 'MODEL_2'
  runtimeType     String        @default("WEB") @map("runtime_type")   // 'WEB' | 'NATIVE_DSLR'
  layout          String        @default("4-cut")
  style           String        @default("signature")
  sessionFolder   String        @map("session_folder")
  compositeUrl    String?       @map("composite_url")
  animationUrl    String?       @map("animation_url")
  photosCount     Int           @default(0) @map("photos_count")
  rawMediaJson    Json?         @map("raw_media_json")
  tokenHash       String        @unique @map("token_hash")
  isUnlocked      Boolean       @default(false) @map("is_unlocked")
  leadId          String?       @unique @map("lead_id")
  lead            BoothLead?    @relation(fields: [leadId], references: [id], onDelete: SetNull)
  expiresAt       DateTime      @map("expires_at")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @default(now()) @updatedAt @map("updated_at")

  @@index([eventId, createdAt], map: "idx_booth_session_event")
  @@index([tokenHash], map: "idx_booth_session_token")
  @@map("booth_sessions")
}

// Data Diri Pengunjung Hasil Scan QR (Lead Capture)
model BoothLead {
  id            String        @id @default(uuid())
  eventId       String        @map("event_id")
  event         Event         @relation(fields: [eventId], references: [id], onDelete: Cascade)
  fullName      String        @map("full_name")
  phoneNumber   String        @map("phone_number")
  email         String        @map("email")
  gender        String        @map("gender") // 'MALE' | 'FEMALE'
  ipAddress     String?       @map("ip_address")
  userAgent     String?       @map("user_agent")
  session       BoothSession?
  createdAt     DateTime      @default(now()) @map("created_at")

  @@index([eventId, createdAt], map: "idx_booth_lead_event")
  @@index([email], map: "idx_booth_lead_email")
  @@index([phoneNumber], map: "idx_booth_lead_phone")
  @@map("booth_leads")
}
```

---

## 9. Rencana Kerja Bertahap (Phased Implementation Backlog)

```text
CAM-E-01: Event Landing Page & Session Entry/Exit Guard Engine [VERIFIED]
CAM-E-02: Dual Capture Engines (Model 1: Burst & Model 2: Guided Retake) [IN_PROGRESS]
CAM-E-03: Client-Side Live Photo & Animated Frame Composite Generator [PLANNED]
CAM-E-04: Session Storage Architecture & Cryptographic QR Generator [PLANNED]
CAM-E-05: Mobile Gated Lead Capture Portal & Unlocked Asset Showcase [PLANNED]
CAM-E-06: Organizer Lead Management, Telemetry & Integration Testing [PLANNED]
CAM-E-07: Native Kiosk & Universal Camera Bridge Engine (Electron + gPhoto2/DSLR + Silent Print) [PLANNED]
```

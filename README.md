# CAM. — Capture at Moment · PowerPlay 3.0 Photobooth & AI Gallery Ecosystem

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js 16](https://img.shields.io/badge/Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![pgvector](https://img.shields.io/badge/pgvector-Cosine_Search-blue?style=for-the-badge)](https://github.com/pgvector/pgvector)
[![InsightFace](https://img.shields.io/badge/InsightFace-ArcFace_512--d-brightgreen?style=for-the-badge)](https://github.com/deepinsight/insightface)

**CAM. (Capture at Moment)** adalah platform **Event AI Face Gallery, Google Drive Auto-Sync, Bilik Photobooth Komersial, Portal Klaim QR, dan Backend Terpadu** untuk ekosistem acara **PowerPlay 3.0 ("Satu Irama. Satu Suara. Satu Warna.")**.

> **Kredit Pembuat:** Dibuat untuk **Teknik Elektro UNS Angkatan 2026** oleh **Tier Sinyo** (*Muhammad Tier Sinyo Cahyo Utomo Suharjo*).

---

## Keterhubungan 2 Repositori (Ekosistem Terintegrasi)

Repositori **PowerPlay-Photobooth** dan repositori **[Powerplay-web](https://github.com/Stalker-moment/Powerplay-web)** adalah **dua repositori terpisah yang saling terhubung secara langsung satu sama lain** untuk melayani tiga domain produksi:

| Repositori | Domain Produksi | Peran Utama | Integrasi Lintas-Repo |
| :--- | :--- | :--- | :--- |
| **[PowerPlay-Photobooth](https://github.com/Stalker-moment/PowerPlay-Photobooth)** *(Repo ini)* | [`https://cam.powerplay.my.id`](https://cam.powerplay.my.id) & [`https://api.powerplay.my.id`](https://api.powerplay.my.id) | Backend API utama (`apps/api`), AI Face Recognition Worker (`apps/ai-worker`), Google Drive indexer & auto-offload, Galeri Acara publik (`apps/web` / `apps/client-web`), Bilik Photobooth DSLR/Thermal, Klaim QR `/c/[token]`, serta Analitik Pengunjung & Portal Admin (`/portal/*`). | Menyediakan API terpadu (`/api/powerplay/*`, `/api/music/*`), SSO ticket broker (`/api/auth/sso/ticket` & `/api/auth/sso/exchange`), pencocokan wajah peserta ke profil lanyard, serta CORS untuk domain `POWERPLAY_WEB_ORIGIN`. |
| **[Powerplay-web](https://github.com/Stalker-moment/Powerplay-web)** *(Repo pasangan)* | [`https://powerplay.my.id`](https://powerplay.my.id) | Website utama acara, showcase 9 divisi interaktif, sinopsis drama *Uripe Si Pitung*, kartu profil QR (`/p/[slug]`), lagu tema & lirik, pendaftaran & QRIS lanyard (`/lanyard`), self-service (`/atur/[token]`), portal akun (`/akun`), dan admin peserta (`/admin`). | Membaca & menyimpan data lewat `POWERPLAY_API_URL` (`api.powerplay.my.id`), menampilkan hasil AI Face Match peserta di halaman `/p/[slug]`, serta terhubung 1-klik ke `NEXT_PUBLIC_PHOTOBOOTH_URL` (`cam.powerplay.my.id`) via SSO. |

```mermaid
flowchart LR
    subgraph RepoCam["Repo 1: PowerPlay-Photobooth (cam.powerplay.my.id + api.powerplay.my.id)"]
        CamWeb["Galeri Drive, Tab Photobooth, Klaim QR & Portal Admin"]
        Kiosk["Kiosk Photobooth (DSLR Canon EDSDK + Thermal/A4 Printer)"]
        CoreAPI["apps/api (:4000)\nExpress + Prisma + /api/powerplay/* + SSO"]
        AIWorker["apps/ai-worker (:8000)\nInsightFace buffalo_s + pgvector"]
        PG[("PostgreSQL 16 + pgvector")]
        Drive["Google Drive API\n(Auto-Import & Offload Storage)"]
    end

    subgraph RepoWeb["Repo 2: Powerplay-web (powerplay.my.id)"]
        PublicSite["Beranda, 9 Divisi, Sinopsis Drama & Cari Profil"]
        ProfileQR["Kartu Profil QR (/p/[slug]) + Lagu & Momen AI"]
        LanyardPortal["Pendaftaran QRIS Lanyard (/lanyard), /akun & /admin"]
    end

    Kiosk <-->|"WebSocket :8765 & Async Upload"| CoreAPI
    CamWeb --> CoreAPI
    CoreAPI --- PG
    CoreAPI <--> AIWorker
    CoreAPI <--> Drive
    PublicSite --> CoreAPI
    ProfileQR <-->|"AI Face Match & Streaming Musik"| CoreAPI
    LanyardPortal <-->|"Data Lanyard, Cetak Kartu & SSO 1-Klik"| CoreAPI
```

---

## Pratinjau Antarmuka Sistem & Domain

### 1. Portal Galeri Acara & Drive Dokumentasi (`cam.powerplay.my.id`)
| Portal Galeri Resmi (`/events`) | Drive Acara bergaya Google Drive (`/events/powerplay-3`) |
| :---: | :---: |
| ![Portal Galeri CAM. PowerPlay 3.0](docs/screenshots/events-portal.png) | ![Drive Acara bergaya Google Drive](docs/screenshots/event-drive-gallery.png) |

### 2. Galeri Photobooth Publik, Studio 4R & Mode Gelap (`cam.powerplay.my.id/events/...?tab=photobooth`)
Pengunjung acara dapat menjelajahi seluruh sesi Photobooth yang dipublikasikan admin (*Publish All / Publish Selected*), mengganti Light Mode & Dark Mode, memutar Video/Boomerang, menambah Live Overlay satuan, serta membuat **Photocard Art 4R** dan **Instagram Story 9:16**.

| Tab Photobooth Publik (Light Mode) | Tab Photobooth Publik (Dark Mode) |
| :---: | :---: |
| ![Tab Photobooth Light Mode](docs/screenshots/photobooth-public-tab.png) | ![Tab Photobooth Dark Mode](docs/screenshots/photobooth-dark-mode.png) |

| Studio Desain Photocard 4R (Kolase Bento / Headline / Holo) | Portal Klaim QR Struk Photobooth (`/c/[token]`) |
| :---: | :---: |
| ![Studio Photocard Art 4R](docs/screenshots/studio-photocard-4r.png) | ![Portal Klaim QR Struk](docs/screenshots/qr-claim-vault.png) |

### 3. Mesin Bilik Foto Kiosk Stand & Gerbang SSO Venue (`/photobooth`)
| Terminal Layar Sentuh Bilik Foto | Studio Pemilihan Layout & Frame Strip | Gerbang SSO Google & Akun Terpadu |
| :---: | :---: | :---: |
| ![Welcome Terminal Bilik Foto](docs/ui-evidence/terminal-welcome-touch.jpg) | ![Editor Frame Bilik Foto](docs/ui-evidence/terminal-editor-previews.jpg) | ![Login & SSO Google Photobooth](docs/screenshots/kiosk-sso-login.png) |

---

## Peta Domain & Fitur Lengkap

| Domain | Layanan / Path | Cakupan Fitur |
| :--- | :--- | :--- |
| **`cam.powerplay.my.id`** | `apps/web` (`Port 3000`) & `apps/client-web` (`Vercel Ready`) | Galeri dokumentasi Google Drive UI, *Selfie-to-Find* AI, Tab Photobooth publik, Klaim QR `/c/[token]`, Studio Photocard 4R & Story 9:16, Kiosk Photobooth (`/photobooth`), Organizer Studio (`/organizer`), dan Staff Portal (`/portal`, `/portal/faces`, `/portal/analytics`, `/portal/sessions`, `/portal/transactions`, `/portal/users`, `/portal/settings`). |
| **`api.powerplay.my.id`** | `apps/api` (`Port 4000`) & `apps/ai-worker` (`Port 8000`) | REST API Express + Prisma PostgreSQL (`pgvector`), pengindeksan wajah `buffalo_s`, generator PDF/gambar cetak lanyard depan-belakang, proxy Google Drive & video stream, payment webhook (`Midtrans` / `DOKU`), SSO ticket exchange, dan pelacakan analitik galeri & photobooth. |
| **`powerplay.my.id`** | Repo pasangan **[Powerplay-web](https://github.com/Stalker-moment/Powerplay-web)** | Portal acara utama Teknik Elektro UNS Angkatan 2026 yang mengonsumsi data peserta, lagu tema, profil QR (`/p/[slug]`), dan daftar foto *AI Face Match* langsung dari backend `api.powerplay.my.id`. |

### Fitur Utama Ekosistem

1. **Google Drive Recursive Scanner & Zero-Disk Video AI Guard:**
   - Memindai folder Google Drive bersarang (*multi-depth* per kamera: `Canon 90D`, `Canon 700D`, `Lumix Sani`, subfolder Foto/Video) secara idempoten (anti-duplikasi berdasarkan `driveFileId`), menyajikan UI bergaya Google Drive (*progressive infinite scroll*, *multi-select*, *hold/context menu*, `Ctrl+A`, pemutar video responsif, Dark/Light mode).
   - Worker AI memprioritaskan **Foto terlebih dahulu**, dan saat memindai **Video** melalui FFmpeg zero-disk pipe, sistem menerapkan **Resource Guard** aktif (batas minimal sisa storage, CPU%, dan RAM% yang bisa diatur dari UI admin) serta auto-recovery jika koneksi DB terputus.
   - Mendukung **Google Drive Auto-Offload** untuk mengunggah file asli lokal ke Drive setelah indexing selesai demi menghemat disk VPS.

2. **AI Facial Recognition ("Selfie-to-Find") & Admin Manual Face Tagging (`/portal/faces`):**
   - Ekstraksi embedding **ArcFace `buffalo_s` 512-dimensi** tersimpan di PostgreSQL **`pgvector`**.
   - Auto-crop thumbnail wajah terdeteksi (`face_crops`), klasterisasi indeks wajah, penandaan manual oleh admin ke data peserta/lanyard bagi wajah yang belum teridentifikasi (atau kondisi *low-light*), verifikasi mandiri pengguna (*"Ada Anda di foto ini? Ya/Tidak"*), serta integrasi langsung ke kartu profil `powerplay.my.id/p/[slug]`.

3. **Bilik Photobooth Venue (`apps/web` + `apps/hardware-bridge` + `apps/kiosk-ui`):**
   - **Hardware Bridge (:8765):** Kontrol DSLR Canon (**Native EDSDK Daemon**), Nikon/Sony (`gPhoto2`), dan webcam UVC lengkap dengan **Live Preview kamera di layar stand** untuk menarik pengunjung.
   - **Pencetakan Otomatis:** Cetak thermal dye-sublimation 300 DPI maupun **cetak A4 isi 2 strip kanan-kiri siap potong** langsung via Windows Print Spooler (`printer/thermal_print.py`).
   - **Antrean Latar Belakang Tahan Sinyal (`boothUploadQueue.ts`):** Generasi token klaim & QR instan (<50ms) lewat `/api/booth/session/reserve-claim`, sedangkan pengunggahan media 70–90MB berjalan asinkron dengan indikator tahap & progress bar pada `/c/[token]` selama file masih diproses.

4. **Galeri Photobooth Publik, Studio Edit & Klaim QR (`/events/[slug]?tab=photobooth` & `/c/[token]`):**
   - Publikasi fleksibel dari admin (pilih satu per satu atau **Publikasikan Semua Aset Sesi**) tanpa membocorkan data *lead* peserta.
   - Tab lengkap untuk tiap sesi: **Video / Boomerang MP4 / GIF**, **Photostrip HD**, **Satuan + Live Overlay** (`Camcorder REC`, `Pink Hearts`, `Yellow Sticker`, `Torn Cheese`, dll.), **Studio Photocard Art 4R** (*Vintage Newspaper*, *Bento 5-Foto*, *Headline*, *Playlist*, *Holo*), **Instagram Story 9:16**, kode print ulang, kirim email, dan unduh **Semua Berkas (ZIP)**.

5. **Analitik Galeri Foto & Photobooth Detail (`/portal/analytics`):**
   - Mencatat setiap *view* dan interaksi detail (`GALLERY_VIEW`, `MEDIA_VIEW`, `MEDIA_DOWNLOAD`, `MEDIA_ZIP_DOWNLOAD`, `MEDIA_ZOOM`, `MEDIA_VIDEO_PLAY`, `MEDIA_FAVORITE`, `MEDIA_COPY_LINK`, `MEDIA_SHARE`, `MEDIA_INFO_OPEN`, `FOLDER_OPEN`, `SEARCH_QUERY`, `FACE_SEARCH`, `BOOTH_CLAIM_UNLOCK`, `BOOTH_STUDIO_EDIT`, `MEDIA_EMAIL_SEND`).
   - Melacak berdasarkan **IP Address**, perangkat/browser/OS, serta **Akun Login** (termasuk antrean tamu di `localStorage` sebelum login yang otomatis di-flush lewat `POST /api/gallery-analytics/flush` begitu user login).
   - Dilengkapi filter sumber (**Semua Sumber / Galeri Foto / Photobooth**), tab khusus **Sesi Photobooth**, drawer rincian viewer per sesi, dan ekspor CSV.

6. **Pembayaran Gateway (`Midtrans` & `DOKU` + QRIS):**
   - Mendukung mode berbayar maupun gratis dengan logo & antarmuka **QRIS**, integrasi webhook aman + verifikasi signature, serta audit transaksi resmi pada `/portal/transactions`.

---

## Arsitektur Layanan & Port

| Layanan / Aplikasi | Port Default | Direktori | Fungsi |
| :--- | :--- | :--- | :--- |
| **Kiosk & Portal Web** | `:3000` | `apps/web` | UI Terminal Booth, Galeri Drive Publik, Tab Photobooth, Klaim QR `/c/[token]`, & Portal Admin |
| **Cloud Client Web (Opsional Vercel)** | `:3001` | `apps/client-web` | Bundle cloud ringan khusus peserta tanpa modul hardware lokal |
| **Core API Server** | `:4000` | `apps/api` | Express.js REST API, Prisma PostgreSQL, SSO, Payment, Google Drive & PowerPlay API |
| **AI Biometrics Worker** | `:8000` | `apps/ai-worker` | FastAPI + InsightFace `buffalo_s` (512-d embedding, crop wajah, Video Resource Guard) |
| **Hardware Bridge Daemon** | `:8765` | `apps/hardware-bridge` | FastAPI + Native Canon EDSDK / OpenCV Live View + Windows Print Spooler |
| **Electron Kiosk Wrapper** | - | `apps/kiosk-ui` | Pembungkus terminal layar penuh & shortcut trigger tombol fisik |
| **PostgreSQL + pgvector** | `:5432` | - | Penyimpanan relasional + vektor cosine similarity wajah HNSW |

---

## Instalasi & Menjalankan Secara Lokal

### Prasyarat
- **Node.js `>= 20.x` / `24.x`** & npm
- **Python `3.10–3.14`** (untuk `apps/ai-worker` dan `apps/hardware-bridge`)
- **PostgreSQL `15+`** dengan ekstensi **`pgvector`** aktif (`CREATE EXTENSION IF NOT EXISTS vector;`)
- **FFmpeg** di `PATH` sistem (untuk ekstraksi frame video & konversi media booth)

### 1. Konfigurasi Environment
Salin `.env.example` dan lengkapi variabel di masing-masing aplikasi (lihat rincian lengkap di [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)):
- Root `.env` & `apps/api/.env` (lihat `.env.example`): `DATABASE_URL`, `JWT_SECRET`, `POWERPLAY_ADMIN_PASSWORD`, `POWERPLAY_WEB_ORIGIN=https://powerplay.my.id`, `CLIENT_VAULT_URL=https://cam.powerplay.my.id`, `GOOGLE_CLIENT_ID`, dll.
- `apps/web/.env` (lihat [apps/web/.env.example](apps/web/.env.example)): `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_HARDWARE_BRIDGE_URL`.
- `apps/client-web/.env` (lihat [apps/client-web/.env.example](apps/client-web/.env.example)): `NEXT_PUBLIC_API_URL`.

### 2. Setup Database & Dependensi

```bash
# Install dependensi Node.js workspace
npm install

# Sinkronkan skema PostgreSQL + Prisma Client
npm run prisma:generate --prefix apps/api
npx prisma db push --schema apps/api/prisma/schema.prisma

# Setup Python AI Worker
cd apps/ai-worker
python -m venv venv
venv\Scripts\activate      # Windows (atau: source venv/bin/activate di Linux)
pip install -r requirements.txt
deactivate
cd ../..
```

### 3. Menjalankan Layanan

```bash
# Development (jalankan pada terminal terpisah)
npm run dev --prefix apps/api
npm run dev --prefix apps/web
cd apps/ai-worker && venv\Scripts\activate && python main.py
cd apps/hardware-bridge && venv\Scripts\activate && python main.py

# Produksi VPS via PM2
npm run build --prefix apps/api
npm run build --prefix apps/web
pm2 start ecosystem.config.cjs

# Kiosk Venue (Windows)
START_PHOTOBOOTH_BOOTH.bat
```

### 4. Pengujian Otomatis

```bash
node --test tests/pp-gallery.test.mjs
node --test tests/powerplay-unified-backend.test.mjs
node --test tests/booth-lifecycle-p0.test.mjs
node --test tests/payment-midtrans-doku.test.mjs
```

---

## Dokumentasi Lanjutan

Lihat daftar panduan operasional & teknis di [docs/INDEX.md](docs/INDEX.md):
- [docs/ARCHITECTURE_OVERVIEW.md](docs/ARCHITECTURE_OVERVIEW.md) — Arsitektur microservice & alur data
- [docs/PHOTOBOOTH_DUAL_ASSET_GUIDE.md](docs/PHOTOBOOTH_DUAL_ASSET_GUIDE.md) — Engine dual-asset, 30 FPS strip, & Story 9:16
- [docs/ADMIN_ORGANIZER_GUIDE.md](docs/ADMIN_ORGANIZER_GUIDE.md) — Panduan panel panitia & admin
- [docs/CAMERA_PRINTER_MATRIX.md](docs/CAMERA_PRINTER_MATRIX.md) — Matriks kamera DSLR & thermal printer
- [docs/BOOTH_LAPTOP_AND_VPS_SETUP.md](docs/BOOTH_LAPTOP_AND_VPS_SETUP.md) — Setup laptop kiosk & server VPS Azure
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) & [docs/VERCEL_DEPLOYMENT_GUIDE.md](docs/VERCEL_DEPLOYMENT_GUIDE.md) — Panduan deployment produksi

---

## Kredit

- **Dibuat untuk:** **Teknik Elektro Universitas Sebelas Maret (UNS) Angkatan 2026**
- **Dikembangkan oleh:** **Tier Sinyo** (*Muhammad Tier Sinyo Cahyo Utomo Suharjo*)
- **Ekosistem Terkait:** Terhubung langsung dengan repositori **[Powerplay-web](https://github.com/Stalker-moment/Powerplay-web)** (`https://powerplay.my.id`) sebagai antarmuka acara & profil lanyard terpadu.

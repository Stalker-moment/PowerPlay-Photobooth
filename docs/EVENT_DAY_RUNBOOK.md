# CAM. POWERPLAY 3.0 — PANDUAN OPERASIONAL & RUNBOOK HARI-H (EVENT DAY)

Dokumen ini adalah panduan praktis untuk kru dan operator photobooth saat bertugas di lokasi acara (*on-venue*).

---

## 1. Topologi Sistem & Port

Layanan berjalan secara lokal di komputer bilik (Mini PC / Laptop Kiosk):

| Layanan | Port | Deskripsi |
|---|---|---|
| **event-web** | `3000` | Antarmuka Bilik Foto Layar Sentuh (`/photobooth`), Portal Klaim (`/c/[token]`), dan Galeri Acara |
| **event-api** | `4000` | Backend Express.js, Prisma ORM, sesi foto, QR generator, dan otentikasi operator |
| **event-ai-worker** | `8000` | Python InsightFace ArcFace Worker untuk pencocokan wajah galeri |
| **cam-hardware-bridge** | `8765` | Daemon hardware pengontrol kamera DSLR/Mirrorless & silent printer spooler |
| **PostgreSQL** | `5432` | Database lokal `event_gallery` dengan ekstensi pgvector |

---

## 2. Cara Menyalakan Bilik Foto (One-Click Launch)

Untuk menyalakan seluruh bilik foto sebelum acara dimulai:

1. Pastikan kamera DSLR/Mirrorless dan printer thermal/sublimasi telah terhubung via kabel USB dan dinyalakan.
2. Buka folder proyek, lalu **klik dua kali berkas:**
   ```
   scripts\start-kiosk.bat
   ```
3. Skrip otomatis akan:
   - Memeriksa dan menyalakan semua microservices PM2 di latar belakang.
   - Menunggu server bilik foto siap di port 3000.
   - Membuka peramban (Chrome atau Edge) dalam **Mode Layar Penuh Terkunci (Kiosk Lockdown)** tanpa bar alamat, tanpa tab, dan tanpa tombol tutup Windows.
   - Mengunci gestur cubit zoom (*pinch-to-zoom*) agar pengunjung tidak merusak tampilan.

---

## 3. Akses Panel Operator & Pengaturan di Lokasi

Ketika kru bilik foto perlu mengubah mode, menguji kamera, atau mencetak ulang:

1. Di layar bilik foto, sentuh tombol **ikon Gerigi (Settings)** di pojok kanan atas, atau gunakan keyboard:
   - **Shortcut:** `Ctrl + Shift + A`
2. Masukkan **4 digit PIN Operator** pada numpad layar sentuh:
   - **PIN Default:** `1234` (dapat diubah di tab Pengaturan Bilik).
3. Di dalam drawer operator, Anda dapat:
   - **Ganti Mode:** Model 1 (Burst) atau Model 2 (Guided Retake).
   - **Pindai & Pilih Kamera:** Pilih adaptor Canon EDSDK, Nikon PTP, Sony Alpha, CamLink 4K, atau Webcam.
   - **Uji Jepret Kamera:** Tekan *Uji Jepret Kamera* untuk melihat sampel thumbnail foto langsung.
   - **Uji Cetak Spooler:** Mengirimkan *test print strip* ke printer tanpa membuka dialog Windows.
   - **Riwayat & Cetak Ulang:** Melihat semua sesi foto yang telah selesai dan menekan *Cetak Ulang*.

---

## 4. Pencadangan Data Pasca-Acara (One-Click Backup)

Setelah acara selesai atau di sela-sela pergantian shift:

1. Jalankan berkas:
   ```
   scripts\backup-database.bat
   ```
2. Skrip akan mengekspor seluruh tabel database (`users`, `events`, `media`, `session_claims`, `consent_records`, `leads`, `notifications`, `shared_albums`) ke format JSON terstruktur dengan *checksum* SHA-256 di:
   ```
   storage\backups\cam-backup-[timestamp]-[checksum].json
   ```

---

## 5. Matikan Bilik Foto (Clean Shutdown)

Untuk mematikan bilik foto di akhir acara:
1. Tekan `Alt + F4` pada keyboard untuk menutup jendela bilik, atau jalankan:
   ```
   scripts\stop-kiosk.bat
   ```
2. Pilih `Y` jika ingin menghentikan seluruh proses PM2.

---

## 6. Matriks Penanganan Masalah Lapangan (Troubleshooting)

| Gejala Lapangan | Penyebab | Solusi Cepat |
|---|---|---|
| **Kamera DSLR mati / kabel USB tersenggol** | Kamera mati otomatis (*sleep*) atau kabel longgar | Nyalakan kembali kamera dan pastikan kabel kencang. Hardware Bridge memiliki *auto-reconnect background loop* yang akan otomatis menyambungkan kembali dalam 15 detik tanpa perlu me-restart bilik. |
| **Kertas atau ribbon printer habis** | Habis media cetak | Ganti kertas/ribbon printer. Setelah printer siap, buka panel operator (`Ctrl+Shift+A`), buka tab *Riwayat Sesi*, dan tekan *Cetak Ulang* pada sesi yang tertunda. |
| **Pengunjung meninggalkan bilik saat review foto** | Pengunjung terburu-buru | Bilik memiliki *timer auto-accept* 30 detik. Sistem akan otomatis menerima foto dan melanjutkan ke pemilihan frame agar bilik tidak macet untuk antrean berikutnya. |
| **Internet venue terputus total** | Jaringan publik down | Bilik foto tetap beroperasi 100% secara offline. Foto strip langsung dicetak fisik, dan berkas foto tersimpan aman di disk lokal bilik (`storage/events/`). QR Code tetap valid untuk diakses pengunjung begitu internet/jaringan terhubung kembali. |
| **Suara hitungan mundur atau shutter tidak terdengar** | Bilik dalam mode senyap (*muted*) | Sentuh tombol ikon *Speaker / Volume* di bar atas bilik foto untuk mengaktifkan kembali suara Web Audio. |


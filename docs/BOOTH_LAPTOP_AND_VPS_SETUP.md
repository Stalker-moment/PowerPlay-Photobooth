# PowerPlay 3.0 — Panduan Setup Booth Laptop (SuperDisplay USB) & Deploy VPS Azure

Dokumen ini menjadi checklist resmi setup lapangan untuk hari-H event **PowerPlay 3.0** agar sistem berjalan stabil, zero-lag, dan anti-panik.

---

## 1. Arsitektur Hybrid (VPS Azure + Laptop Booth + Tablet SuperDisplay)

```
┌─────────────────────────────────────────────────────────────────────────┐
│ VPS AZURE (Ubuntu 24.04 · Indonesia Central · B2als_v2 / B2as_v2)       │
│  ├── PostgreSQL Database                                                │
│  ├── Unified Backend API (:4000) + Google Drive Auto-Sync               │
│  ├── AI Face Detection Worker (:8000)                                   │
│  ├── Client Gallery Vault (:3001)  -> https://gallery.domainkamu.com    │
│  ├── PowerPlay 3.0 Main Web (:3002)-> https://domainkamu.com            │
│  └── Reverse Proxy + SSL Otomatis (Caddy / Nginx)                       │
└───────────────────────────────▲─────────────────────────────────────────┘
                                │ HTTPS (API + Upload + QRIS)
┌───────────────────────────────┴─────────────────────────────────────────┐
│ LAPTOP BOOTH (Windows)                                                  │
│  ├── Kamera: Canon EOS 700D (Mini-USB + Canon EOS Webcam Utility)       │
│  ├── Hardware Bridge Daemon (127.0.0.1:8765) -> Printer Silent Spooler  │
│  ├── Layar 1 (Laptop Operator): Chrome -> /portal (QRIS, Reprint, Paper)│
│  └── Layar 2 (Tablet via SuperDisplay USB):                             │
│        Chrome Kiosk (F11) -> /photobooth (Touchscreen Penuh!)           │
└─────────────────────────────────────────────────────────────────────────┘
```

> **Kenapa pakai SuperDisplay (USB) dan BUKAN buka Chrome di Tablet via IP `192.168.x.x`?**
> - Chrome berjalan native di Laptop (`localhost` / HTTPS), jadi `127.0.0.1:8765` (Kamera DSLR + Silent Printer), `getUserMedia` (Live Photo), dan Screen Wake Lock jalan 100% tanpa blokir *Secure Context* / CORS / WiFi venue.
> - Koneksi via kabel USB = **60 fps zero-lag** + tablet ikut ter-charge sepanjang acara + layar laptop tetap bebas untuk operator memantau `/portal`.

---

## 2. Setup Tablet Android dengan SuperDisplay (3 Menit)

### Persiapan di Laptop Windows
1. Download & install **SuperDisplay Windows Driver** dari [superdisplay.app](https://superdisplay.app/).
2. Restart laptop sekali setelah driver terpasang.
3. Atur Windows Power Plan:
   - *Settings → System → Power & battery → Screen and sleep*: set **When plugged in, turn off my screen = Never**, **Put my device to sleep = Never**.
   - *(Tambahan: halaman `/photobooth` juga sudah otomatis mengaktifkan **Screen Wake Lock API**).*

### Persiapan di Tablet Android
1. Install aplikasi **SuperDisplay** dari Google Play Store.
2. Aktifkan **Developer Options** → nyalakan **USB Debugging** (untuk mode kabel USB paling stabil).
3. Hubungkan Tablet ke Laptop memakai **kabel USB data yang bagus** (usahakan USB 3.0 / kabel asli).
4. Buka aplikasi SuperDisplay di Tablet → izinkan *USB Debugging* saat muncul popup.
5. Di Windows tekan **`Win + P`** → pilih **`Extend`** (*Perluas*).
   - Atur posisi & orientasi Tablet (Landscape / Portrait) di *Windows Display Settings*.
   - Pastikan **Touch Input** pada setting SuperDisplay aktif (bukan mode stylus-only).

### Menjalankan Booth di Hari-H (1 Klik!)
Jalankan script launcher:
```bat
scripts\start-booth-kiosk.bat
```
Atau arahkan ke URL VPS produksi:
```bat
scripts\start-booth-kiosk.bat https://booth.domainkamu.com/photobooth
```
Lalu geser jendela Chrome Photobooth ke **Layar 2 (Tablet SuperDisplay)** dan tekan **`F11`** (atau klik ikon Fullscreen di header booth). Buka `/portal` di **Layar 1 (Laptop)** untuk operator.

---

## 3. Setup Kamera Canon EOS 700D (Mini-USB + EOS Webcam Utility)

Sistem (`cameraSelector.ts` & `windows_devices.py`) sudah otomatis mengenali dan memprioritaskan **`EOS Webcam Utility`** di atas webcam bawaan laptop, termasuk mendukung **Live Photo 5 detik**.

### Barang Wajib Bawa
- [ ] **Kamera Canon EOS 700D** + Lensa + Tripod kokoh
- [ ] **Kabel Mini-USB to USB-A** *(700D menggunakan port **Mini-USB**, BUKAN Micro-USB / USB-C!)*
- [ ] **Dummy Battery `ACK-E8`** (sangat disarankan untuk acara seharian) **ATAU** minimal **3 baterai `LP-E8` penuh + charger standby** *(1 baterai biasa hanya bertahan ~1–1,5 jam Live View nonstop)*

### Langkah Setup di Laptop & Bodi Kamera
1. Install **Canon EOS Webcam Utility** (versi standar/gratis resmi dari Canon) di Laptop Booth, lalu restart Windows jika diminta.
2. **Tutup total `Canon EOS Utility`** (cek juga ikon di *system tray* pojok kanan bawah Windows → Quit). Jika `EOS Utility` berjalan bersamaan, port USB terkunci dan tampilan booth hanya muncul logo hitam `"EOS Webcam Utility"`.
3. Di bodi **Canon EOS 700D**:
   - Geser switch daya ke posisi **`Movie` (ikon kamera video)** agar Live View & Continuous AF berjalan mulus tanpa cermin shutter naik-turun.
   - Matikan *Auto Power Off*: **`Menu → Setup (ikon Kunci Pas) → Auto power off → Disable`** (supaya kamera tidak mati otomatis setelah 30 menit standby).
   - Atur pencahayaan/exposure manual atau `Auto` sesuai lampu ring-light / studio booth.
4. Hubungkan kabel **Mini-USB** dari Canon 700D ke Laptop → buka `/photobooth` → pastikan perangkat kamera terpilih adalah **`EOS Webcam Utility`** (cek di langkah *Persiapan Kamera* atau `/portal/settings`).
5. **Catatan HDMI**: Jangan pakai kabel HDMI Capture Card untuk Canon 700D tanpa *Magic Lantern* karena output HDMI bawaan 700D tidak Clean HDMI (kotak AF & info exposure ikut terekam). **EOS Webcam Utility via Mini-USB** paling bersih dan aman.

---

## 4. Fitur Pengaman Lapangan yang Sudah Aktif

1. **Chrome Private Network Access (PNA)**: `apps/hardware-bridge/main.py` otomatis mengirim header `Access-Control-Allow-Private-Network: true`, sehingga halaman Photobooth di HTTPS VPS tetap bisa menghubungi `127.0.0.1:8765` di laptop booth tanpa diblokir Chrome.
2. **Screen Wake Lock API**: Layar booth mencegah sleep otomatis selama halaman `/photobooth` aktif.
3. **Inactivity Auto-Reset (Semua Step)**:
   - Di layar *Persiapan Kamera* (`guidance`) dan *Konfirmasi Pembayaran* (`payment`): jika tidak ada sentuhan selama **90 detik** (dengan peringatan visual 15 detik terakhir), booth otomatis kembali ke layar awal agar tidak nyangkut untuk tamu berikutnya.
4. **Konfirmasi Tunai / Voucher Panitia (PIN Operator)**:
   - Di layar pembayaran (baik rincian awal maupun layar QRIS), ada tombol halus **`Panitia: Bayar Tunai / Voucher (PIN)`**.
   - Jika QRIS/internet sedang bermasalah atau ada tamu VIP/tunai, operator tinggal masukkan **PIN Operator** (atur di `/portal/settings`), pilih **Tunai** atau **Voucher**, dan sesi langsung berlanjut sambil tetap tercatat resmi di laporan transaksi `/portal/transactions`!
5. **Live Printer Paper Counter (Sinkron Antar Tab)**:
   - Setiap cetak di layar Tablet (`/photobooth`) maupun cetak ulang dari `/portal/sessions` otomatis mengurangi counter kertas.
   - Operator dapat klik `Reset 100` / `+50` / `Pack 50` di kartu Printer `/portal`. Peringatan muncul otomatis saat sisa `≤ 15` (kuning) dan `≤ 5` (merah) di Portal & header booth.
6. **Pre-Flight Alert Pill**:
   - Header `/photobooth` tetap bersih saat semua perangkat normal, dan langsung memunculkan indikator kecil jika **Internet Putus**, **Bridge `:8765` Offline**, **Sony Standby Splash**, atau **Kertas ≤ 10 lembar**.

---

## 5. Checklist Sebelum Go-Live di VPS Azure (`Indonesia Central`)

- [ ] **Spek VM Azure**: `Standard_B2als_v2` (2 vCPU, 4 GiB RAM + 4 GiB swap) atau `Standard_B2as_v2` (2 vCPU, 8 GiB RAM untuk AI Face Detection nonstop), OS `Ubuntu 24.04 LTS`, OS Disk `64 GiB Standard SSD (LRS)`, inbound ports `22, 80, 443`.
- [ ] **Env Produksi (`apps/api/.env`)**:
  - `STORAGE_DIR="/var/lib/powerplay/storage"` *(ganti dari path Windows!)*
  - `CLIENT_VAULT_URL="https://gallery.domainkamu.com"` *(WAJIB agar QR di cetakan foto bisa di-scan HP tamu!)*
  - `WEB_ORIGIN="https://booth.domainkamu.com"`
  - `POWERPLAY_WEB_ORIGIN="https://domainkamu.com"`
  - `CORS_ORIGIN="https://domainkamu.com,https://booth.domainkamu.com,https://gallery.domainkamu.com,http://localhost:3000"`
  - `JWT_SECRET="<random-64-char-hex>"`
  - `POWERPLAY_ADMIN_PASSWORD="<password-kuat>"`
  - `MIDTRANS_IS_PRODUCTION="true"` + ganti `MIDTRANS_SERVER_KEY` & `MIDTRANS_CLIENT_KEY` ke key Production.
- [ ] **Midtrans Dashboard (Production)**:
  - Set *Payment Notification URL* ke `https://api.domainkamu.com/api/payment/midtrans/notify`.
- [ ] **Google Cloud Console (OAuth2)**:
  - Tambahkan *Authorized JavaScript origins* & *Authorized Redirect URI* domain HTTPS produksi (`https://api.domainkamu.com/api/auth/gdrive/callback` dll.) untuk Google Login & Google Drive Auto-Sync.
- [ ] **Google Drive Auto-Sync + Pruning**:
  - Aktifkan di `/portal/settings` → pastikan status `Connected` & test upload 1 foto agar disk VPS 64 GiB tidak penuh di hari H.
- [ ] **Backup Database Harian**:
  - Jadwalkan `pg_dump` via cron (`0 2 * * * pg_dump event_gallery > /var/backups/powerplay_$(date +\%F).sql`).
- [ ] **Ingat Stop (Deallocate) VM Azure** setelah event selesai total agar saldo kredit student \$100 tetap awet!

# CAM. — Client & Attendee Web (Vercel Ready)

Aplikasi web khusus tamu/peserta acara (**Attendee & Client-facing**) untuk platform **PowerPlay 3.0 / CAM.** yang siap dideploy langsung ke **Vercel**.

Berbeda dengan aplikasi photobooth stand (`apps/web`) yang berjalan di booth fisik untuk menjepret foto dan mengontrol printer/kamera lokal, `apps/client-web` dirancang **khusus untuk ponsel & browser peserta**:
- 📱 **Klaim Hasil Sesi Photobooth (`/c/[token]`)**: Buka hasil jepretan dari QR code struk photobooth. Menampilkan video strip 30 FPS gerak mulus, foto strip cetak HD, animasi GIF loop, foto & klip video satuan, serta format vertikal siap Instagram Story (9:16).
- 🔍 **Cari Foto Saya (AI Face Search)**: Tamu cukup mengambil 1 swafoto kilat untuk menemukan seluruh foto dan video mereka di acara tanpa harus mencari manual.
- 🖼️ **Galeri Dokumentasi Acara (`/events` & `/events/[slug]`)**: Menampilkan seluruh foto dokumentasi tim media acara dengan filter, album, dan lightbox resolusi tinggi.
- ⚡ **Tanpa Komponen Stand Booth Fisik**: Ringan, cepat diakses dari jaringan seluler, dan 100% kompatibel dengan serverless edge Vercel.

---

## 🚀 Cara Deploy ke Vercel

### Metode 1: Hubungkan Git Repository (Direkomendasikan)

1. Pastikan project Anda sudah di-push ke GitHub / GitLab / Bitbucket.
2. Buka dashboard [Vercel](https://vercel.com/) dan klik **Add New...** ➔ **Project**.
3. Pilih repository project ini.
4. Pada bagian **Root Directory**, klik **Edit** dan pilih folder:
   ```text
   apps/client-web
   ```
5. Pada bagian **Environment Variables**, tambahkan:
   - **Key**: `NEXT_PUBLIC_API_URL`
   - **Value**: URL backend API publik Anda (contoh: `https://api.domainanda.com` atau URL Cloudflare Tunnel / Ngrok server booth Anda).
6. Klik **Deploy**. Vercel akan otomatis mengompilasi dan memberikan URL publik (contoh: `https://cam-client.vercel.app`).

---

### Metode 2: Deploy Cepat via Vercel CLI

Buka terminal di komputer Anda, lalu jalankan:

```bash
# Masuk ke direktori client-web
cd apps/client-web

# Jalankan CLI deploy Vercel
npx vercel
```

Ikuti panduan di layar:
- Setujui setup project Vercel.
- Ketika ditanya environment variable, masukkan `NEXT_PUBLIC_API_URL`.
- Untuk deploy production langsung:
  ```bash
  npx vercel --prod
  ```

---

## ⚙️ Variabel Lingkungan (.env)

| Variabel | Deskripsi | Contoh Nilai |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | URL publik backend API CAM. (Express) | `https://api.yourdomain.com` |

---

## 📁 Struktur Rute Utama

- `/` — Halaman Beranda Peserta (Pencarian token QR, fitur face search, dan daftar event populer).
- `/c` — Halaman Masukkan Kode QR / Token secara manual.
- `/c/[token]` — Galeri Hasil Photobooth (Video Strip 30 FPS, Foto Cetak, Klip Satuan, Story 9:16, Unduh ZIP).
- `/events` — Daftar galeri acara publik dan kurasi.
- `/events/[slug]` — Galeri dokumentasi acara spesifik + tombol AI Face Search.
- `/gallery` — Galeri foto personal peserta.
- `/portal` — Halaman profil peserta & riwayat sesi.


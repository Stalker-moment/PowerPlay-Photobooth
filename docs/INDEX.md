# CAM. PowerPlay 3.0 — Indeks Dokumentasi

Dokumentasi teknis, arsitektur, perangkat keras, dan operasional **CAM. PowerPlay 3.0** (terhubung dengan repositori pasangan [Powerplay-web](https://github.com/Stalker-moment/Powerplay-web)).

> **Kredit:** Dibuat untuk **Teknik Elektro UNS Angkatan 2026** oleh **Tier Sinyo**.

---

## Dokumentasi Arsitektur & Sistem

1. [ARCHITECTURE_OVERVIEW.md](ARCHITECTURE_OVERVIEW.md) — Ikhtisar layanan (`apps/web`, `apps/client-web`, `apps/api`, `apps/ai-worker`, `apps/hardware-bridge`), skema database PostgreSQL + pgvector, dan pipeline media.
2. [PHOTOBOOTH_DUAL_ASSET_GUIDE.md](PHOTOBOOTH_DUAL_ASSET_GUIDE.md) — Engine dual-asset (*filtered vs original*), render video strip 30 FPS, boomerang, dan template Story 9:16.
3. [ADMIN_ORGANIZER_GUIDE.md](ADMIN_ORGANIZER_GUIDE.md) — Panduan Organizer Studio (`/organizer`) & Portal Staff (`/portal`).
4. [PERMISSIONS.md](PERMISSIONS.md) — Matriks kontrol akses & peran pengguna.

## Operasional, Perangkat Keras & Deployment

5. [EVENT_DAY_RUNBOOK.md](EVENT_DAY_RUNBOOK.md) — Prosedur operasional hari-H acara & checklist kiosk.
6. [CAMERA_PRINTER_MATRIX.md](CAMERA_PRINTER_MATRIX.md) — Daftar kamera DSLR/Webcam & printer thermal/A4 yang didukung.
7. [BOOTH_LAPTOP_AND_VPS_SETUP.md](BOOTH_LAPTOP_AND_VPS_SETUP.md) — Panduan setup laptop booth & server VPS.
8. [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) — Panduan deployment PM2 & layanan backend.
9. [VERCEL_DEPLOYMENT_GUIDE.md](VERCEL_DEPLOYMENT_GUIDE.md) — Panduan deployment `apps/client-web` ke Vercel.
10. [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) — Prosedur backup & pemulihan database/media.

# CAM. PowerPlay 3.0 — Documentation Index

Welcome to the **CAM. PowerPlay 3.0** documentation library. This index references all operational, architectural, and deployment documentation for developers, system administrators, and event organizers.

---

## 📚 Core System Documentation

1. [ARCHITECTURE_OVERVIEW.md](file:///g:/myProject/PowerPlay-Photobooth/docs/ARCHITECTURE_OVERVIEW.md)
   - Comprehensive overview of the 5 coordinated services (`apps/web`, `apps/client-web`, `apps/api`, `apps/ai-worker`, `apps/hardware-bridge`).
   - Database schema, token hashing security model, and media streaming pipeline.

2. [PHOTOBOOTH_DUAL_ASSET_GUIDE.md](file:///g:/myProject/PowerPlay-Photobooth/docs/PHOTOBOOTH_DUAL_ASSET_GUIDE.md)
   - Detailed specifications of the Dual-Asset Engine (Filtered vs Clean Original for every file).
   - 30 FPS animated live video strip renderer and natural 1.0x playback speed calibration.
   - Fail-safe countdown timeout auto-capture engine and camera recovery.
   - Boomerang mode and Instagram Story (9:16) export generator.

3. [VERCEL_DEPLOYMENT_GUIDE.md](file:///g:/myProject/PowerPlay-Photobooth/docs/VERCEL_DEPLOYMENT_GUIDE.md)
   - Step-by-step walkthrough for deploying `apps/client-web` to Vercel.
   - Root directory configuration, environment variables, CORS configuration, and QR domain setup.

4. [ADMIN_ORGANIZER_GUIDE.md](file:///g:/myProject/PowerPlay-Photobooth/docs/ADMIN_ORGANIZER_GUIDE.md)
   - Complete guide to the Organizer Studio (`/organizer`) and Staff Portal (`/portal`).
   - Riwayat Photobooth monitoring, HD strip previews, video strip player, and physical reprint controls.
   - Event photo management, setting event covers, deleting media, and leads CSV export.

---

## 🛠️ Operations & Hardware Runbooks

5. [EVENT_DAY_RUNBOOK.md](file:///g:/myProject/PowerPlay-Photobooth/docs/EVENT_DAY_RUNBOOK.md)
   - Pre-event checklist, kiosk startup procedure, paper roll replacement, and queue monitoring.

6. [CAMERA_PRINTER_MATRIX.md](file:///g:/myProject/PowerPlay-Photobooth/docs/CAMERA_PRINTER_MATRIX.md)
   - Supported hardware matrix for USB webcams, DSLRs, and dye-sublimation thermal printers (DNP DS-RX1, Citizen CY-02, Mitsubishi CP-D90DW).

7. [BACKUP_AND_RESTORE.md](file:///g:/myProject/PowerPlay-Photobooth/docs/BACKUP_AND_RESTORE.md)
   - Database backup commands, media archive snapshots, and disaster recovery procedures.

8. [DEPLOYMENT_GUIDE.md](file:///g:/myProject/PowerPlay-Photobooth/docs/DEPLOYMENT_GUIDE.md)
   - On-premise PM2 deployment and ecosystem configuration for local kiosks and on-venue servers.


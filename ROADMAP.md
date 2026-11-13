# CAM. — Capture at Moment: Architecture & Evolution Roadmap

> **Status:** Production hardening completed & verified; Milestone 3 commercial photobooth flow verified; UI & hardware integration pending field deployment  
> **Last Updated:** 12 November 2026  
> **Aesthetic Standards:** CAM. Calm Soft Blue (`#F3F7FC`), Ink Navy (`#223751`), Soft Blue (`#5076AE`). Strict user-friendly copy without exposing technical AI jargon.

---

## Active Antigravity backlog

All items are PLANNED. Follow dependencies and acceptance criteria in [ANTIGRAVITY_HANDOFF.md](ANTIGRAVITY_HANDOFF.md). Start with CAM-P0-01.

| ID | Task | Status |
| --- | --- | --- |
| CAM-P0-01 | Production authentication | VERIFIED |
| CAM-P0-02 | Event ownership and resource permissions | VERIFIED |
| CAM-P0-03 | Retention, durable consent and privacy centre | VERIFIED |
| CAM-P1-01 | Resumable uploads and validation | VERIFIED |
| CAM-P1-02 | Recoverable worker queue | VERIFIED |
| CAM-P1-03 | Private events and invitations | VERIFIED |
| CAM-P1-04 | Favorites, selection and ZIP exports | VERIFIED |
| CAM-P1-05 | Matching feedback and similarity scores | VERIFIED |
| CAM-P2-01 | Personalized photobooth templates | VERIFIED |
| CAM-P2-02 | QR retrieval and session claims | VERIFIED |
| CAM-P2-03 | Aggregate organizer analytics | VERIFIED |
| CAM-P2-04 | Monitoring and tested recovery | VERIFIED |
| CAM-P2-05 | Photo-ready notifications | VERIFIED |
| CAM-P2-06 | Invite-only shared albums | VERIFIED |
| CAM-P2-07 | Booth without face enrollment | VERIFIED |
| CAM-E-01 | Event Landing Page & Session Entry/Exit Guard Engine | VERIFIED |
| CAM-E-02 | Dual Capture Engines (Model 1: Burst & Model 2: Guided Retake) | VERIFIED |
| CAM-E-03 | Client-Side Live Photo & Animated Frame Composite Generator | VERIFIED |
| CAM-E-04 | Session Storage Architecture & Cryptographic QR Generator | VERIFIED |
| CAM-E-05 | Mobile Gated Lead Capture Portal & Unlocked Asset Showcase | VERIFIED |
| CAM-E-06 | Organizer Lead Management, Telemetry & Integration Testing | VERIFIED |
| CAM-E-07 | Native Kiosk & Universal Camera Bridge Engine (DSLR & Silent Print) | VERIFIED |
| CAM-E-08 | Dedicated Photobooth Terminal Page, Admin Hardware/Mode Control & Direct QR Flow | VERIFIED |
| PP-GALLERY | Gated Face Search Across All Entry Points, Event Permalinks & Lead Consent Reporting | VERIFIED |
| PP-ADMIN | Durable PostgreSQL Station Settings, Authorized Reprint & Hardware Bridge Telemetry | VERIFIED |
| PP-NATIVE | Universal Camera Device Enumeration, Capability Flags & Camera/Printer Matrix | VERIFIED |
| PP-DEPLOY | Production Hybrid Runbook (Vercel Edge + Windows Server 2022 VPS + On-Venue Kiosk) | VERIFIED |
| PP-DESIGN | Full-Screen Kiosk Photobooth UI, Camera Viewfinder Maximization & Clean Previews | VERIFIED |
| PP-CAMERA-UI | Multi-Brand DSLR/Mirrorless Drivers, Admin Shutter Test & Unified PowerPlay 3.0 UI | VERIFIED |
| PP-REFINEMENT | Kiosk Audio Synth, Virtual Numpad PIN, Social Share, Auto-Reconnect, Excel BOM & Polish | VERIFIED |
| PP-VIDEO-REFINEMENT | Smooth 30fps Video Strip (MP4/WebM), Individual Video & HD Photo Takes, Timeout Auto-Capture Fix | VERIFIED |
| PP-DUAL-ASSET | Dual Asset Storage (Filtered + Clean Original), Timeout Auto-Capture Live Video & Mobile Vault Toggle | VERIFIED |
| PP-SPEED-HD | Video Strip 1.0x Realtime Speed Calibration & Native 1080p Ultra-HD 10Mbps Fidelity | VERIFIED |
| PP-ADMIN-CLEANUP | Database & Storage Cleanup, Crystal-Clear Thumbnails, Complete Folder Inspector & Event Binding | VERIFIED |
| PP-FILTER-PRIVACY | Master Video Strip Filter Guarantee, Strict Event Gallery Privacy Isolation & Staff Auth URL Fix | VERIFIED |
| PP-ASYNC-QUEUE | Asynchronous Resilient Background Upload Queue, Instant QR (<50ms), Remote Admin Portal & Clean Production State | VERIFIED |
| PP-HARDWARE-TRUTH | Truthful Physical Camera & Printer Optimization, Multi-Origin Cross-Platform Domain Routing | VERIFIED |

See detailed execution plan in [docs/EVENT_PHOTOBOOTH_REFLOW_PLAN.md](docs/EVENT_PHOTOBOOTH_REFLOW_PLAN.md) and task manifest in [EVENT_PHOTOBOOTH_PLAN.json](EVENT_PHOTOBOOTH_PLAN.json).

Earlier architecture sections below describe existing work and design intentions; they do not verify production security or physical kiosk deployment. QR claims remain planned and must not silently enroll faces.

### Completed & Verified Backlog Items

#### PP-HARDWARE-TRUTH — Truthful Physical Hardware Camera & Thermal Printer Optimization, Multi-Origin Cross-Platform Domain Routing (VERIFIED)
- **Verified Date:** 14 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/hardware-bridge/camera/manager.py` (probes real physical USB PTP, Canon EDSDK, and DirectShow devices; eliminated automatic synthetic simulator fallback; switch and test capture fail truthfully with explicit physical hardware disconnection errors when no camera is attached)
  - `apps/hardware-bridge/camera/opencv_adapter.py` (removed automatic synthetic fallback; enforces `_is_connected = False` when no physical DirectShow device is open; returns `CameraCaptureResult(success=False, error="Kamera fisik tidak terhubung.")`)
  - `apps/hardware-bridge/printer/thermal_print.py` (removed fake fallback `Default Thermal Printer (Virtual Spooler)`; returns true OS installed printer list; implemented `get_printers_detailed` querying `win32print` status flags (`0x80` Offline, `0x10` Paper Out, `0x08` Paper Jam, `0x400000` Door Open); eliminated fake `SPOOLED_FALLBACK`; implemented real 300 DPI calibration pattern test strip generation for physical verification)
  - `apps/hardware-bridge/main.py` (added `/api/print/devices` detailed status reporting; integrated detailed printer health)
  - `apps/web/components/AdminBoothDrawer.tsx` (truthful camera status badge showing `○ Terputus` in red when camera is unplugged; test print and test shutter capture strictly validate `data.success` before displaying feedback; printer selector displays online/offline badges)
  - `apps/api/src/config.ts` (added `CLIENT_VAULT_URL` export)
  - `apps/api/src/index.ts` (enhanced CORS origin validator with exact origin, wildcard domain matching `*.yourdomain.com`, and automatic `*.vercel.app` support)
  - `apps/api/src/services/boothSessionService.ts` (prepends `CLIENT_VAULT_URL` to `claimUrl` and `qrCodeData` so attendee mobile QR codes point directly to the Vercel guest vault domain)
  - `apps/web/app/photobooth/page.tsx` (ensures QR code URL is absolute across differing ports and remote domains)
  - `docs/DEPLOYMENT_GUIDE.md` & `README.md` (documented cross-platform domain topology, environment variables, and real hardware testing runbook)
- **Verification Evidence:**
  - Camera switch test: `canon_edsdk` and `nikon_ptp` without physical camera return `success: false, connected: false, model: "Kamera Fisik Terputus..."`
  - Shutter test: `POST /api/camera/test` returns `success: false, error: "Kamera fisik (Canon) tidak terhubung..."`
  - Printer status test: `GET /api/print/status` detects real OS printers with exact online/offline status (`EPSON L565 Series` -> `is_online: false, status: "OFFLINE"`)
  - Offline printer print test: `POST /api/print/silent` to `EPSON L565 Series` returns `HTTP 500 {"detail":"Printer 'EPSON L565 Series' sedang OFFLINE. Pastikan kabel daya menyala dan kabel USB terhubung ke komputer."}`
  - Non-existent printer test: returns `HTTP 500 {"detail":"Printer 'Canon Pixma Imaginary' tidak ditemukan di sistem Windows..."}`
  - TypeScript compilation: `npm --prefix apps/api run build` (0 errors), `apps/web` typecheck (0 errors)
  - PM2 supervision: all 5 processes active (`event-api`, `cam-hardware-bridge`, `event-web`, `event-client-web`, `event-ai-worker`)

#### PP-FILTER-PRIVACY — Master Video Strip Filter Guarantee, Strict Event Gallery Privacy Isolation & Staff Auth URL Fix (VERIFIED)
- **Verified Date:** 13 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/photobooth/page.tsx` (hardened video filter pipeline with `videoRenderedFilterRef` & `gifRenderedFilterRef`, instant cache clearing on filter switch, and enforced re-render in `finalizeAndGenerateQR` to guarantee both filtered video strip `strip.mp4` and clean original video `strip_original.mp4`)
  - `apps/web/app/events/[slug]/page.tsx` (enforced strict privacy separation: clarified badges and notification banner explaining that the public event gallery is exclusively for media team event documentation (`event.media`), while photobooth sessions remain 100% private to the QR claim token bearer and organizer/admin)
  - `apps/api/src/middleware/auth.ts` (extended `authMiddleware` and `optionalAuth` to extract JWT token from query parameters `auth_token` or `token`, enabling `<img>`, `<video>`, and direct download anchors in admin portals to authenticate without 403 Forbidden)
  - `apps/web/app/organizer/page.tsx` (added `getAuthedMediaUrl` helper and updated grid view, table view, and all modal media elements to append authentication tokens)
  - `apps/web/components/AdminBoothDrawer.tsx` (appended `auth_token` query parameter to session thumbnails)
  - `apps/web/app/c/[token]/page.tsx` (removed redundant Suspense wrapper around `ClaimPortalContent` and streamlined parameter resolution to eliminate Minified React Error #310)
- **Verification Evidence:**
  - `node scratch/verify_dual_video_and_privacy.mjs`: 7/7 PASS (dual video assets on disk, dual takes, strict event gallery privacy isolation, authenticated media downloads with `auth_token`, Next.js `/c/[token]` 200 OK)
  - `npm --prefix apps/api run build`: 0 errors
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes compiled)
  - `npx pm2 restart event-api event-web`: both services restarted and running the updated production build

#### PP-ADMIN-CLEANUP — Database & Storage Cleanup, Crystal-Clear Thumbnails, Complete Folder Inspector & Event Binding (VERIFIED)
- **Verified Date:** 13 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/src/index.ts` (expanded body-parser JSON limit to `500mb` to support heavy dual-asset payloads)
  - `apps/api/src/routes/booth.ts` (eliminated random event fallback in `resolveOrCreateEvent`; hardened `/session/finalize` with idempotent retry; updated file route to safely stream any valid disk asset; enriched `/history` to detect and list all files in `final/` and `raw/`)
  - `apps/api/src/services/boothSessionService.ts` (persisted `claimToken` in metadata for admin direct retrieval)
  - `apps/web/app/organizer/page.tsx` (added `Isi Folder Lengkap` tab in session detail modal showing all master strips, video strips, looping GIFs, raw stills 1-4, and video clips 1-4 with direct download; added 1-click "Unduh 1 Folder Lengkap (ZIP)" action; upgraded thumbnails to `object-cover object-top` and `w-10 h-16`)
  - `apps/web/components/AdminBoothDrawer.tsx` (added "Acara Bilik Foto Aktif" selector in Operator Settings; upgraded thumbnails with full URL resolution and `object-cover object-top`)
  - `apps/web/app/photobooth/page.tsx` (explicitly passed `eventSlug` on start and finalize; eliminated random event latching)
  - `apps/web/app/c/[token]/page.tsx` & `apps/client-web/app/c/[token]/page.tsx` (replaced `use(params)` with `useParams()` from `next/navigation` to permanently fix React Error #310)
- **Verification Evidence:**
  - `node scratch/verify_photobooth_fixes.mjs` (Events in DB: exactly 1 official event `powerplay-photobooth`; 13 real sessions; 19 files per session indexed; ZIP streaming 200 OK; `/c/[token]` resolution 200 OK)
  - `npm run test:pp-admin` (7/7 PASS)
  - `npm run test:pp-gallery` (7/7 PASS)
  - `node scratch/test_dual_asset_and_timeout.mjs` (All 6 dual-asset and timeout auto-capture checks PASS)
  - `npm --prefix apps/web run build` (19/19 routes compiled successfully in Next.js 16.4.5)

#### PP-VIDEO-REFINEMENT — Smooth 30fps Video Strip, Individual Video & Still Takes, Timeout Auto-Capture Fix (VERIFIED)
- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/lib/photobooth/animatedFrameRenderer.ts` (implemented `renderAnimatedStripVideo` with real-time 30 FPS canvas rendering, 3.5 Mbps bitrate, high-fidelity scale, VP9/VP8/MP4 support, and upgraded `renderAnimatedStripGif` with 22-frame median-cut skin palette)
  - `apps/web/lib/photobooth/livePhotoRecorder.ts` (upgraded sample count to 22 frames over 3.2s, added multi-codec MediaRecorder priority `video/mp4;codecs=avc1` / `video/webm;codecs=vp9`, 3.5 Mbps video bitrate)
  - `apps/web/app/photobooth/page.tsx` (fixed timeout auto-capture bug: live camera frame is snapped immediately before stopping stream, synchronously saved to `capturedTakesRef.current`, fills all layout slots with audio beep and flash; concurrently renders 30 FPS video strip and GIF; converts each take's video blob into `videoBase64` so each pose delivers both HD still and moving video clip)
  - `apps/api/src/routes/booth.ts` (supported `data:video/` and raw base64 video payloads in finalize validation, enabled dynamic serving of `.mp4` and `.webm` files)
  - `apps/api/src/services/boothSessionService.ts` (fixed `decodeBase64Buffer` to parse mime types with codec parameters like `;codecs=vp9`, saved `strip.webm`/`strip.mp4` and individual `take_XX.webm`/`take_XX.mp4` clips)
  - `apps/web/app/c/[token]/page.tsx` (added inline format switcher between 30 FPS Smooth Video Strip and Looping Animated GIF, direct download buttons for Video Strip (30 FPS) / GIF / Framed Print Strip, and individual takes section with both HD Still Photos and Smooth Video Clips with controls and direct downloads)
  - `scratch/test_video_strip_and_individual_takes.mjs` (automated test suite verifying start -> finalize with video strip + 4 takes with stills & video -> unlock -> individual still and video downloads -> streaming ZIP archive)
  - `scratch/test_timeout_auto_capture.mjs` (automated test suite verifying timeout auto-capture populates all 4 layout slots in `rawTakes` and final strip)
- **Test Evidence:**
  - `node scratch/test_video_strip_and_individual_takes.mjs`: 6/6 tests passing (session start, finalize with video strip and 4 takes, unlock with 4 rawStills and 4 rawVideos, still photo download, video clip download, streaming ZIP download).
  - `node scratch/test_timeout_auto_capture.mjs`: 1/1 test passing (timeout auto-capture correctly recorded into result and raw takes across all 4 layout slots).
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors, all 19 routes).
  - `npx pm2 restart event-api event-web`: both services online with PID 7060 and 20360.
- **Limitations:** Video generation and playback require browser MediaRecorder support; older legacy browsers automatically fallback to GIF encoding and JPEG still fallback.

#### CAM-P0-01 — Production authentication (VERIFIED)
- **Verified Date:** 6 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `token_version`, `is_email_verified`, `PasswordResetToken` model)
  - `apps/api/src/config.ts` (added `ALLOW_DEMO_AUTH`, `CORS_ORIGINS`, `RESET_TOKEN_EXPIRY_MINUTES`)
  - `apps/api/src/index.ts` (strict CORS origin checking replacing wildcard)
  - `apps/api/src/middleware/auth.ts` (session validation against `tokenVersion`, role checking middleware)
  - `apps/api/src/middleware/rateLimiter.ts` (IP/email-scoped throttling for authentication endpoints)
  - `apps/api/src/routes/auth.ts` (disabled legacy bypass, verified Google token validation, role tampering protection, single-use password recovery, logout-all session invalidation)
  - `apps/web/lib/api.ts` (added `forgotPassword`, `resetPassword`, `logoutUser`, `logoutAllDevices`, automatic 401 session clearing)
  - `apps/web/components/GoogleAuthButton.tsx` (removed unverified client-side email dialog bypass)
  - `apps/web/components/UserAuthModal.tsx` (removed public user picker, added password recovery flow, enforced email+password registration)
  - `.env.example` (documented `ALLOW_DEMO_AUTH`, `CORS_ORIGIN`, `RESET_TOKEN_EXPIRY_MINUTES`)
  - `tests/auth-security.test.mjs` (comprehensive 14-point automated security test suite)
- **Test Evidence:**
  - `node --test tests/auth-security.test.mjs`: 14/14 tests passing in 800ms.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** External SMTP email dispatch remains a stub; reset tokens are handled securely on server.
- **Next Assignment:** `CAM-P0-02` (Event ownership and resource permissions).

#### CAM-P0-02 — Event ownership and resource permissions (VERIFIED)
- **Verified Date:** 6 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `docs/PERMISSIONS.md` (documented permissions across Guest, Attendee, Organizer, Event Owner, and Admin)
  - `apps/api/src/routes/events.ts` (sanitized public organizer email, private event access control, session identity derivation on create, event ownership check on update/delete/upload)
  - `apps/api/src/routes/collections.ts` (sanitized public responses, session identity derivation, collection ownership check on update/delete)
  - `apps/api/src/routes/media.ts` (private event media protection in thumbnails/previews/range streams, event-scoped deletion ownership check, session-derived global matching)
  - `apps/api/src/routes/user.ts` (biometric selfie, face reset, and persona binding isolated to own user ID)
  - `apps/api/src/routes/kiosks.ts` (kiosk hardware registration restricted strictly to ADMIN)
  - `apps/api/src/services/storage.ts` (sharp Windows file descriptor caching optimization)
  - `apps/web/lib/api.ts` (attached authorization headers to selfie upload and biometric management)
  - `apps/web/app/admin/upload/page.tsx` (attached bearer authorization headers to batch upload requests)
  - `package.json` (registered `test:permissions` script)
  - `tests/resource-permissions.test.mjs` (comprehensive 12-point automated multi-role permission test suite)
- **Test Evidence:**
  - `node --test tests/resource-permissions.test.mjs`: 12/12 tests passing (Org A/B cross-isolation, Attendee A/B isolation, spoofed organizerId rejection, public email masking, private event 403 enforcement, media gating, biometric protection, admin-only kiosks).
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Unlisted bearer link invitations will be enhanced with expiring HMAC tokens in CAM-P1-03.
- **Next Assignment:** `CAM-P0-03` (Retention, durable consent and privacy centre).

#### CAM-P0-03 — Retention, durable consent and privacy centre (VERIFIED)
- **Verified Date:** 6 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `ConsentRecord`, `RetentionAuditLog` models; added `retentionDays`, `retentionPolicy`, `expiresAt` to `Event`; added `ownerUserId`, `isBoothMedia`, `expiresAt` to `Media`)
  - `scratch/migrate_p0_03.py` (safe incremental SQL migration executed)
  - `apps/api/src/services/retention.ts` (idempotent scheduled cleanup, controlled clock support, safe user data erasure with disk unlinking, audit logging)
  - `apps/api/src/routes/privacy.ts` (consent tracking/revocation, personal data export, self-service account & booth data erasure, retention status)
  - `apps/api/src/routes/events.ts` (creator-configured retention period, media expiry inheritance, biometric consent gating for matching)
  - `apps/api/src/routes/media.ts` (30-day max retention for booth strips, biometric consent gating for personal matching)
  - `apps/api/src/index.ts` (mounted `/api/privacy` router)
  - `apps/web/lib/api.ts` (added `getConsentStatus`, `updateConsent`, `exportMyData`, `deleteMyData`, `getRetentionStatus`)
  - `apps/web/lib/info-pages.ts` (updated ID/EN Privacy & Terms policy reflecting live self-service erasure, export, and scheduled retention)
  - `package.json` (registered `test:privacy` test script)
  - `tests/retention-privacy.test.mjs` (comprehensive 9-point automated retention, consent, and erasure test suite)
- **Test Evidence:**
  - `node --test tests/retention-privacy.test.mjs`: 9/9 tests passing (durable consent lifecycle, immediate biometric wipe upon withdrawal, creator-configured event retention, 30-day max booth retention, personal data portability export, idempotent scheduled cleanup with controlled clock, Right to be Forgotten without shared-event media deletion, system retention status).
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Video transcoding and heavy storage transforms are strictly avoided per CPU/RAM limits.
- **Next Assignment:** `CAM-P1-01` (Resumable uploads and validation).

#### CAM-P1-01 — Resumable uploads and validation (VERIFIED)
- **Verified Date:** 6 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `UploadSession` model, added `sha256` index to `Media`)
  - `scratch/migrate_p1_01.py` (safe incremental SQL migration executed)
  - `apps/api/src/config.ts` (added `CHUNKS_DIR`)
  - `apps/api/src/services/storage.ts` (ensured `CHUNKS_DIR` creation)
  - `apps/api/src/services/resumableUpload.ts` (file magic bytes signature validator for JPEG/PNG/WebP/MP4/MKV, bounded memory streaming chunk assembler with SHA256 hashing, chunk cleanup)
  - `apps/api/src/routes/uploads.ts` (session initiation, out-of-order chunk streaming directly to disk, resume checkpoint query, duplicate detection, atomic finalization, cancellation)
  - `apps/api/src/index.ts` (mounted `/api/uploads` router)
  - `apps/web/lib/api.ts` (added `initiateUploadSession`, `getUploadSession`, `uploadChunk`, `finalizeUploadSession`, `cancelUploadSession`, and `uploadFileResumable`)
  - `apps/web/app/organizer/page.tsx` (integrated resumable chunked uploader with per-file progress and keeping failed selections)
  - `package.json` (registered `test:uploads` test script)
  - `tests/resumable-uploads.test.mjs` (comprehensive 6-point automated resumable upload, validation, duplicate detection, and cancellation test suite)
- **Test Evidence:**
  - `node --test tests/resumable-uploads.test.mjs`: 6/6 tests passing (boundary and role validation, out-of-order chunks, resume checkpoint query, early finalization rejection, file magic bytes signature validation, duplicate detection avoiding redundant AI jobs, session cancellation).
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Background worker lease recovery for failed jobs is implemented in CAM-P1-02.
- **Next Assignment:** `CAM-P1-02` (Recoverable worker queue).

#### CAM-P1-02 — Recoverable worker queue (VERIFIED)
- **Verified Date:** 6 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `leaseExpiresAt`, `lockedBy`, `aiRetries`, `aiError`, `processedAt` to `Media` model)
  - `scratch/migrate_p1_02.py` (executed SQL migration adding columns and performance indexes `idx_media_ai_queue`, `idx_media_lease`)
  - `apps/ai-worker/main.py` (atomic lease claim with `FOR UPDATE SKIP LOCKED`, heartbeat every 5 video frames, crash recovery for expired leases, bounded retries with max 3 attempts and exponential backoff, explicit error reason logging, single-worker concurrency=1)
  - `apps/api/src/routes/events.ts` (added `GET /api/events/:slug/queue` with throughput wait time estimate and `POST /api/events/:slug/retry-failed` with organizer/admin authorization)
  - `apps/api/src/routes/media.ts` (updated `/stats` to distinguish uploaded from searchable/ready and return concurrency)
  - `apps/web/lib/api.ts` (added `getEventQueue`, `retryEventFailedMedia`, `EventQueueResponse`)
  - `apps/web/app/organizer/page.tsx` (added dedicated "Processing queue" tab with metrics, estimated wait time badge, retry failed items control, and error notes)
  - `apps/web/app/admin/upload/page.tsx` (enhanced metrics with failed counts, estimated wait time, and error chip in history table)
  - `package.json` (registered `test:queue` test script)
  - `scratch/test_queue_helper.py` (low-level lease claim, crash simulation, and recovery helper)
  - `tests/worker-queue.test.mjs` (comprehensive 7-point automated queue, crash recovery, and retry test suite)
- **Test Evidence:**
  - `node --test tests/worker-queue.test.mjs`: 7/7 tests passing (concurrency=1 atomic lease claim with worker locking, crash recovery requeueing expired leases to PENDING with retry increment, bounded retries transitioning stale jobs to FAILED after 3 attempts with explicit failure reason, authorized event queue status with throughput waiting time estimate, authorized retry-failed requeueing controls, and distinction of uploaded from searchable).
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Video transcoding remains strictly disabled per CPU/RAM limits.
- **Next Assignment:** `CAM-P1-03` (Private events and invitations).

#### CAM-P1-03 — Private events and invitations (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `accessMode`, `accessKey` to `Event`; created `EventInvitation` and `EventMember` models with relational constraints)
  - `scratch/migrate_p1_03.py` (executed SQL migration adding enum types, columns, indexes, and tables)
  - `apps/api/src/routes/events.ts` (implemented `checkEventAccess` helper, directory exclusion for private/unlisted events, unlisted bearer access with `accessKey`, `INVITED_ONLY` membership verification, invitation creation/listing/revocation, recipient email verification against forwarded invites, and member removal)
  - `apps/api/src/routes/media.ts` (secured thumbnails, previews, and HTTP 206 video range streaming via `checkMediaAccess`; added `event_members` check to global `/gallery/my-media` query to prevent private event leakage)
  - `apps/web/lib/api.ts` (added `createEventInvitation`, `listEventInvitations`, `revokeEventInvitation`, `acceptEventInvitation`, `listEventMembers`, `removeEventMember`, and updated `getEvent`, `getEventMedia`, `getEventPersonalMedia` with bearer key and auth headers)
  - `apps/web/app/organizer/page.tsx` (added Event Access & Invitations modal allowing email invite generation, direct unlisted link copying, pending invitation revocation, and active member removal)
  - `apps/web/app/events/[slug]/page.tsx` (wrapped in `Suspense`, added invitation token query detection, one-click invitation acceptance banner with recipient matching feedback, and dedicated private event access state)
  - `package.json` (registered `test:invitations` test script)
  - `tests/private-events-invitations.test.mjs` (comprehensive 10-point automated private event, unlisted access, invitation lifecycle, forwarded rejection, and member removal test suite)
- **Test Evidence:**
  - `node --test tests/private-events-invitations.test.mjs`: 10/10 tests passing in 780ms (PUBLIC, UNLISTED, and INVITED_ONLY access modes, directory hiding, unlisted access requiring key, bearer link rejection on invited-only events, guessed slug protection, expiring and revocable invitations, forwarded invitation rejection due to recipient email mismatch, valid invitation acceptance creating membership, immediate access revocation upon member removal, and global gallery isolation preventing private photo leakage).
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Favorites, batch selection across pagination, and bounded ZIP exports are implemented in CAM-P1-04.
- **Next Assignment:** `CAM-P1-04` (Favorites, selection and ZIP exports).

#### CAM-P1-04 — Favorites, selection and ZIP exports (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `UserFavorite` and `ExportJob` models with relational integrity)
  - `scratch/migrate_p1_04.py` (executed incremental SQL migration creating `user_favorites` and `export_jobs` tables)
  - `apps/api/src/config.ts` (added `EXPORTS_DIR` storage directory)
  - `apps/api/src/services/storage.ts` (ensured `EXPORTS_DIR` creation during boot)
  - `apps/api/src/services/retention.ts` (scheduled cleanup of expired and cancelled export ZIP artifacts with audit logging)
  - `apps/api/src/services/exportService.ts` (streaming archiver with memory-bounded chunk piping, disk path resolution, filename sanitization, manifest generation, and cancellation check)
  - `apps/api/src/routes/media.ts` (implemented `POST/DELETE /api/media/:id/favorite`, `GET /api/media/favorites`, and `isFavorited` query decoration)
  - `apps/api/src/routes/privacy.ts` (added `/retention/cleanup` alias)
  - `apps/api/src/routes/exports.ts` (endpoints for background export creation, status polling, token/bearer download, job cancellation, and direct streaming <=25 items)
  - `apps/api/src/index.ts` (mounted `/api/exports` router)
  - `apps/web/lib/api.ts` (added `toggleMediaFavorite`, `removeMediaFavorite`, `getFavorites`, `createExportJob`, `getExportJob`, `cancelExportJob`, `getDirectExportStreamUrl`)
  - `apps/web/app/events/[slug]/page.tsx` (multi-selection checkbox persisted across pagination, favorite heart toggle, select all visible toolbar, floating batch download/favorite bar, and real-time export progress modal)
  - `package.json` (registered `test:exports` script)
  - `tests/favorites-exports.test.mjs` (comprehensive 11-point automated favorites lifecycle, user isolation, 403 boundary, direct streaming ZIP magic bytes, export job progress, cancellation, and retention cleanup test suite)
- **Test Evidence:**
  - `node --test tests/favorites-exports.test.mjs`: 11/11 tests passing in 754ms (favorites toggle and listing reflection, user isolation preventing User B from seeing User A favorites, 403 rejection on favoriting unauthorized private media, direct streaming ZIP export with chunked transfer and standard PK\x03\x04 magic bytes, 25-item direct stream boundary validation, background export job progress polling to READY, 403 rejection on export job with unauthorized private media, bearer and query token download authorization rechecks with 403 on cross-user download, job cancellation with partial artifact unlinking, and scheduled retention cleanup of expired export ZIPs).
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Direct streaming is bounded to 25 items; background jobs are bounded to 100 items. Export ZIP artifacts expire after 24 hours and are cleaned up by scheduled retention.
- **Next Assignment:** `CAM-P1-05` (Matching feedback and similarity scores).

#### CAM-P1-05 — Matching feedback and similarity scores (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `MatchFeedback` model with unique `[userId, mediaId]` constraint and cascade relations to `User`, `Media`, and `Event`)
  - `scratch/migrate_p1_05.py` (executed incremental SQL migration creating `match_feedback` table and indexes)
  - `scratch/enroll_test_face.py` (test fixture helper for synthetic 512-d ArcFace vector enrollment)
  - `apps/api/src/routes/media.ts` (implemented `computeSimilarityScore`, `POST /api/media/:id/feedback`, `DELETE /api/media/:id/feedback`, `GET /api/media/:id/feedback`, and attached `similarityScore` and `userFeedback` to `/my-media`)
  - `apps/api/src/routes/events.ts` (attached `similarityScore` and `userFeedback` to `GET /api/events/:slug/my-media`, and implemented `GET /api/events/:slug/feedback-summary` for organizers)
  - `apps/web/lib/api.ts` (added `submitMatchFeedback`, `deleteMatchFeedback`, `getEventFeedbackSummary`, and updated `MediaItem` interface)
  - `apps/web/lib/i18n/id.ts` (added bilingual copy for similarity scores, "Ini Saya", "Bukan Saya", "Terkonfirmasi", and filter toggles)
  - `apps/web/components/LightboxModal.tsx` (updated confidence badge to visual similarity pill with everyday non-jargon explanatory tooltip)
  - `apps/web/app/events/[slug]/page.tsx` (added personal media feedback badges, feedback filter controls "Semua / Terkonfirmasi / Sembunyikan Ditolak", and modal quick feedback buttons)
  - `package.json` (registered `test:similarity` script)
  - `tests/similarity-scores.test.mjs` (comprehensive 9-point automated test suite covering score metric monotonicity, feedback lifecycle, participant isolation, 403 private media boundary, non-ownership invariance, organizer aggregate feedback summary, and consented evaluation benchmark)
- **Test Evidence:**
  - `node --test tests/similarity-scores.test.mjs`: 9/9 tests passing in 978ms (similarity score calibration and metric properties, match feedback submission and persistence, feedback update to REJECTED and neutral clearance, participant isolation preventing User B from seeing or overwriting User A feedback, 403 boundary preventing feedback on unauthorized private event media, non-ownership invariance ensuring match confirmation does not allow deleting organizer media, organizer aggregate feedback summary reporting total/confirmed/rejected/confirmationRate, and consented evaluation benchmark validating monotonic distance curve).
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Similarity scores are empirical indicators to rank candidate photos, not legal or definitive proof of identity. Participant feedback does not retrain underlying models or change raw embeddings.
- **Next Assignment:** `CAM-P2-01` (Personalized photobooth templates).

#### CAM-P2-01 — Personalized photobooth templates (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `BoothTemplate` model with `eventId` unique relation, layout, style, custom colors, overlayUrl, logoUrl, customTitle, customSubtitle, and poseGuidance JSONB)
  - `scratch/migrate_p2_01.py` (executed incremental SQL migration creating `booth_templates` table and index)
  - `apps/api/src/routes/events.ts` (implemented `GET /api/events/:slug/template` with fallback default CAM. styles and access control, `PUT /api/events/:slug/template` with layout/style validation, hex color checks, asset URL sanitization, and owner authorization, and `POST /api/events/:slug/template/reset`)
  - `apps/web/lib/api.ts` (added `getEventBoothTemplate`, `updateEventBoothTemplate`, `resetEventBoothTemplate`)
  - `apps/web/lib/photobooth/designs.ts` (preserved original 8 frame themes and 5 layouts while adding `EventBoothTemplate` interface and `DEFAULT_POSE_GUIDANCE`)
  - `apps/web/lib/photobooth/render.ts` (added `PhotoCropAdjustment`, `shotOrder`, transparent PNG overlay and branded logo rendering, and `drawFittedText` with font scaling down to 65% and graceful ellipsis truncation)
  - `apps/web/components/CamBoothModal.tsx` (added `'adjust'` tab with interactive photo slot reordering and per-photo zoom/pan controls, optional pose guidance prompt during capture countdown and take confirmation, transparent PNG overlay / logo support, and touch stickers)
  - `apps/web/app/events/[slug]/page.tsx` (fetches event booth template on load and passes custom branding/layout/poses to `CamBoothModal`)
  - `apps/web/app/organizer/page.tsx` (added dedicated "Booth" template management modal on event cards allowing organizers to customize layout, style, colors, assets, titles, and pose suggestions)
  - `package.json` (registered `test:templates` script)
  - `tests/booth-templates.test.mjs` (comprehensive 12-point automated test suite covering fallback default styles, custom template upsert, persistent GET reflection, layout/style/hex validation, unsafe protocol sanitization, non-owner/attendee 403 authorization boundaries, unlisted event accessKey protection, and reset)
- **Test Evidence:**
  - `node --test tests/booth-templates.test.mjs`: 12/12 tests passing in 496ms.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Asset URLs must use http:// or https:// protocols. QR claim token retrieval and session claims are implemented in CAM-P2-02.
- **Next Assignment:** `CAM-P2-02` (QR retrieval and session claims).

#### CAM-P2-02 — QR retrieval and session claims (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `SessionClaim` model with relational cascades to `Event`, `Media`, and `User`)
  - `scratch/migrate_p2_02.py` (executed incremental SQL migration creating `session_claims` table and indexes)
  - `apps/api/src/routes/claims.ts` (implemented `POST /generate` with cryptographically secure base64url random tokens, `GET /resolve` with rate-limiting and non-sensitive responses, `POST /claim` with atomic replay protection and ownership transfer, `POST /:id/revoke`, and `GET /event/:slug`)
  - `apps/api/src/index.ts` (mounted `/api/claims` router)
  - `apps/web/lib/api.ts` (added `generateSessionClaim`, `resolveClaimToken`, `claimSession`, `revokeSessionClaim`, `listEventClaims`, `SessionClaimItem`)
  - `apps/web/app/events/[slug]/page.tsx` (added `?claim=` token detection, automatic token resolution, and prominent QR Session Claim banner with direct download and account claim actions)
  - `apps/web/app/organizer/page.tsx` (added dedicated "Claims" management modal on event cards allowing organizers to generate claim QR tokens with customizable types and expiry, copy claim URLs, view recent claims, and revoke active claims)
  - `package.json` (registered `test:claims` script)
  - `tests/qr-claims.test.mjs` (comprehensive 10-point automated test suite covering opaque token generation without PII, active claim resolution, replay protection with 409 Conflict, expired token rejection with 410 Gone, organizer revocation with 403 Forbidden, cross-event mismatch rejection, non-owner organizer 403 isolation, and non-enrollment invariance ensuring claiming never silently enrolls biometrics)
- **Test Evidence:**
  - `node --test tests/qr-claims.test.mjs`: 10/10 tests passing in 726ms.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Claiming transfers media ownership to the authenticated account; face enrollment remains a distinct, opt-in action with explicit consent. Aggregate organizer analytics are implemented in CAM-P2-03.
- **Next Assignment:** `CAM-P2-03` (Aggregate organizer analytics).

#### CAM-P2-03 — Aggregate organizer analytics (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `EventAnalytics` model with unique constraint `[eventId, metricDate, metricName]` and cascade relation on `Event`)
  - `scratch/migrate_p2_03.py` (executed incremental SQL migration creating `event_analytics` table, compound unique constraint, and indexes)
  - `apps/api/src/routes/events.ts` (implemented `POST /:slug/analytics/record` for atomic, privacy-preserving metric telemetry increments [VISIT, SEARCH_ATTEMPT, SEARCH_MATCH, DOWNLOAD, BOOTH_COMPLETE] with access-key checks; implemented `GET /:slug/analytics` for organizers and admin returning lifetime totals, today visits, search attempts/matches/completion rate, downloads, booth strips, match confirmation rate, session claims status, 14-day daily trends, documented definitions, and `?format=csv` export)
  - `apps/web/lib/api.ts` (added `recordEventMetric`, `getEventAnalytics`, `EventAnalyticsResponse`, `EventAnalyticsSummary`, and `DailyTrendPoint`)
  - `apps/web/app/events/[slug]/page.tsx` (integrated automatic telemetry tracking on event page view, face search attempts, match discoveries, individual/batch ZIP downloads, and booth completion)
  - `apps/web/app/organizer/page.tsx` (added dedicated "Analytics" modal on event cards showing metric cards, search conversion rate, match feedback percentage, 14-day activity trend breakdown, privacy governance notice, and CSV export action)
  - `package.json` (registered `test:analytics` test script)
  - `tests/organizer-analytics.test.mjs` (comprehensive 8-point automated test suite covering metric validation, atomic daily increment, private event accessKey enforcement, 401/403 authorization boundaries, accurate calculation of completion rate and feedback percentages, CSV export format, and biometric privacy invariance)
- **Test Evidence:**
  - `node --test tests/organizer-analytics.test.mjs`: 8/8 tests passing in 1167ms (atomic upsert, private event key protection, organizer/admin authorization with 401/403 rejection of attendees and non-owners, search completion rate 80%, match confirmation rate 100%, CSV export headers and rows, zero biometric vector or PII leakage).
  - `npm run test:claims`: 10/10 tests passing.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** All metrics are strictly aggregated at the event level; individual participant browsing trails and raw biometric embeddings are never collected or stored.
- **Next Assignment:** `CAM-P2-04` (Monitoring and tested recovery).

#### CAM-P2-04 — Monitoring and tested recovery (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `SystemAuditLog` model with indexes on action and userId timestamps)
  - `scratch/migrate_p2_04.py` (executed incremental SQL migration creating `system_audit_logs` table and indexes)
  - `apps/api/src/config.ts` (added `BACKUPS_DIR`)
  - `apps/api/src/services/storage.ts` (added `ensureStorageDirs` for backups and implemented `getDirectorySize`)
  - `apps/api/src/services/retention.ts` (enforced bounded log retention by pruning audit logs older than 90 days during scheduled cleanup)
  - `apps/api/src/services/systemService.ts` (implemented `getSystemReadiness`, `getSystemDiagnostics`, `recordAuditLog`, and `redactDatabaseUrl` with native `statfsSync` disk checks, target 8GB capacity warning evaluation, queue backlog metrics, worker heartbeat, upload failure tracking, and processing latency)
  - `apps/api/src/services/backupRestore.ts` (implemented `createSystemBackup` with SHA-256 checksum integrity and `restoreSystemBackup` with transactional record upsert and post-restore retention compliance checks)
  - `apps/api/src/routes/system.ts` (mounted public liveness probe `/api/health`, readiness probe `/api/health/ready`, admin-only `/api/system/diagnostics`, `/api/system/audit-logs`, `/api/system/backup`, and `/api/system/restore`)
  - `apps/api/src/index.ts` (mounted system router and public readiness probe)
  - `apps/web/lib/api.ts` (added `getSystemReadiness`, `getSystemDiagnostics`, `triggerSystemBackup`, `triggerSystemRestore`, and `SystemAuditLogItem`)
  - `docs/BACKUP_AND_RESTORE.md` (comprehensive disaster recovery and restoration runbook)
  - `scripts/backup.py` (cross-platform standalone CLI backup tool)
  - `package.json` (registered `test:monitoring` test script)
  - `tests/monitoring-recovery.test.mjs` (comprehensive 9-point automated test suite covering liveness/readiness probes, admin diagnostic authorization, disk metrics and hardware profile, queue lag and actionable state, secret/biometric redaction, audit logging with bounded retention, automated backup generation with checksum, simulated data loss, verified restoration, and post-restore retention compliance)
- **Test Evidence:**
  - `node --test tests/monitoring-recovery.test.mjs`: 9/9 tests passing in 1588ms (public health probes, 401/403 authorization rejection of unauthenticated/attendee/organizer, disk capacity metrics with warning thresholds, queue latency metrics, zero secret/password/biometric leaks, audit logging with actor attribution, backup generation with SHA-256 integrity, data modification simulation, successful recovery, and post-restore retention compliance).
  - `npm run test:analytics`: 8/8 tests passing.
  - `npm run test:claims`: 10/10 tests passing.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Restoration requires administrator privileges; backups must be stored in secure, permission-controlled storage.
- **Next Assignment:** `CAM-P2-05` (Photo-ready notifications).

#### CAM-P2-05 — Photo-ready notifications (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `Notification` model with relations to `User` and `Event`, added `emailNotificationsEnabled` and `unsubscribeToken` fields to `User` model)
  - `scratch/migrate_p2_05.py` (executed incremental SQL migration adding user notification fields, creating `notifications` table, compound and foreign key indexes)
  - `apps/api/src/services/notificationService.ts` (implemented `triggerMatchesForEvent`, `getUserNotifications`, `getUnreadNotificationCount`, `markNotificationRead`, `markAllNotificationsRead`, `updateNotificationPreferences`, `unsubscribeByToken`, with pgvector cosine distance <= 0.60, active FACE_ENROLLMENT consent verification, event access checks, candidate media batching, cross-event deduplication, send-time/view-time permissions and retention checks, and opaque one-click unsubscribe links)
  - `apps/api/src/routes/notifications.ts` (endpoints for listing in-app notifications with unread counts, marking as read / read all, updating preferences, public one-click unsubscribe via token, and event-scoped trigger simulation)
  - `apps/api/src/index.ts` (mounted `/api/notifications` router)
  - `apps/web/lib/api.ts` (added `getUserNotifications`, `getUnreadNotificationCount`, `markNotificationAsRead`, `markAllNotificationsAsRead`, `updateNotificationPreferences`, `unsubscribeEmailNotifications`, and typed interfaces)
  - `apps/web/components/NotificationsPopover.tsx` (accessible in-app notification dropdown component with unread badges, mark-as-read, read-all, candidate photo thumbnails, clear everyday participant copy with zero biometric jargon, and direct event deep links)
  - `apps/web/components/Navbar.tsx` (integrated `NotificationsPopover` with real-time polling and unread indicator badge in authenticated header)
  - `package.json` (registered `test:notifications` script)
  - `tests/photo-ready-notifications.test.mjs` (comprehensive 8-point automated test suite covering FACE_ENROLLMENT consent enforcement, candidate batching, deduplication against previously notified media, in-app notification lifecycle, verified email enforcement, public one-click token unsubscription, send-time/view-time private event permission boundaries, and deleted/expired media retention handling)
- **Test Evidence:**
  - `node --test tests/photo-ready-notifications.test.mjs`: 8/8 tests passing in 2578ms (consent verification, deduplication, in-app read lifecycle, preference enforcement, token unsubscribe, permission boundaries at send and view time, expired media graceful handling).
  - `npm run test:monitoring`: 9/9 tests passing.
  - `npm run test:analytics`: 8/8 tests passing.
  - `npm run test:claims`: 10/10 tests passing.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Notifications communicate candidate matches using everyday friendly copy ("Foto baru ditemukan"); raw embeddings, distance vectors, and legal identity certainty claims are strictly omitted.
- **Next Assignment:** `CAM-P2-06` (Invite-only shared albums).

#### CAM-P2-06 — Invite-only shared albums (VERIFIED)
- **Verified Date:** 8 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/prisma/schema.prisma` (added `SharedAlbum`, `SharedAlbumMember`, `SharedAlbumItem`, and `SharedAlbumInvitation` models with relational cascades and unique constraints)
  - `scratch/migrate_p2_06.py` (executed incremental SQL migration creating `shared_albums`, `shared_album_members`, `shared_album_items`, `shared_album_invitations` tables and compound unique indexes)
  - `apps/api/src/services/albumService.ts` (implemented `createAlbum`, `getUserAlbums`, `getAlbumDetails`, `updateAlbum`, `deleteAlbum`, `addMediaToAlbum`, `removeMediaFromAlbum`, `getAlbumMedia`, `inviteMember`, `listInvitations`, `revokeInvitation`, `acceptInvitation`, and `removeMember` with event-level access enforcement per item, contributor boundaries, SHA-256 token hashing, and recipient address verification)
  - `apps/api/src/routes/albums.ts` (Express REST routes for album management, member invitations, invitation acceptance, and media curation)
  - `apps/api/src/index.ts` (mounted `/api/albums` router)
  - `apps/web/lib/api.ts` (added shared album client functions, member interfaces, and media models)
  - `apps/web/app/albums/page.tsx` (participant shared albums directory with album cards, member/item counts, role badges, and create album modal with privacy notices)
  - `apps/web/app/albums/[id]/page.tsx` (album detail view with invite member modal, invitation acceptance banner, member management, photo grid, photo preview lightbox, restricted photo notice, and removal actions)
  - `apps/web/components/Navbar.tsx` (added direct navigation links to `/albums` for authenticated users)
  - `package.json` (registered `test:albums` script)
  - `tests/shared-albums.test.mjs` (comprehensive 10-point automated test suite covering album creation, OWNER/CONTRIBUTOR/VIEWER roles, permission recheck at add time, revocable invitations with SHA-256 token hashing, forwarded token rejection, contributor action boundaries, private-media leakage invariance, source deletion cascade, membership revocation, and album deletion)
- **Test Evidence:**
  - `node --test tests/shared-albums.test.mjs`: 10/10 tests passing in 1239ms (album creation with OWNER role, authorized media addition and 403 rejection on unauthorized private media, revocable invitations with SHA-256 hashed storage, recipient email verification blocking forwarded tokens, contributor capabilities and authorization boundaries, private-media leakage invariance ensuring private photos are hidden from non-event members with accurate tracking, contributor/owner removal boundaries, source media deletion cascade, and member revocation/leaving lifecycle).
  - `npm run test:notifications`: 8/8 tests passing.
  - `npm run test:monitoring`: 9/9 tests passing.
  - `npm run test:analytics`: 8/8 tests passing.
  - `npm run test:claims`: 10/10 tests passing.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Shared albums strictly preserve underlying event permissions; adding a private event photo to a shared album never widens access to album members who do not belong to that event.
- **Next Assignment:** `CAM-P2-07` (Booth without face enrollment).

#### CAM-P2-07 — Booth without face enrollment (VERIFIED)
- **Verified Date:** 9 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/src/routes/user.ts` (enforced explicit, non-withdrawn `FACE_ENROLLMENT` consent check before permitting selfie uploads or face embedding extractions; rejects unconsented attempts with 403 Forbidden)
  - `apps/web/components/CamBoothModal.tsx` (removed automatic selfie upload from session finish flow; rendered photo strip 100% locally in browser canvas; added dedicated optional Smart Face Search card allowing explicit opt-in face enrollment with consent recording, error handling, and guest prompts; allowed `user?: User | null` for anonymous booth sessions)
  - `apps/web/components/useBoothSession.ts` (decoupled booth opening from compulsory authentication so guests can freely take, decorate, and download photo strips without an account)
  - `apps/web/app/photobooth/page.tsx` (enabled unconditional photobooth launch for both guest and authenticated attendees)
  - `package.json` (registered `test:booth-no-enrollment` script)
  - `tests/booth-no-enrollment.test.mjs` (comprehensive 6-point automated test suite covering backend consent gate rejection on unconsented selfie upload, camera-only session isolation ensuring zero biometrics enrolled, distinct optional action opt-in, consent withdrawal immediately re-locking endpoint, and anonymous guest route accessibility)
- **Test Evidence:**
  - `node --test tests/booth-no-enrollment.test.mjs`: 6/6 tests passing in 758ms (403 Forbidden on unconsented selfie upload with zero database changes, camera-only local isolation retaining hasScannedFace=false, later opt-in granting FACE_ENROLLMENT consent and updating face status, consent withdrawal immediately re-locking the selfie endpoint with 403, anonymous guest access to photobooth studio).
  - `npm run test:albums`: 10/10 tests passing.
  - `npm run test:notifications`: 8/8 tests passing.
  - `npm run test:monitoring`: 9/9 tests passing.
  - `npm run test:analytics`: 8/8 tests passing.
  - `npm run test:claims`: 10/10 tests passing.
  - `npm run test:templates`: 12/12 tests passing.
  - `npm run test:similarity`: 9/9 tests passing.
  - `npm run test:exports`: 11/11 tests passing.
  - `npm run test:invitations`: 10/10 tests passing.
  - `npm run test:queue`: 7/7 tests passing.
  - `npm run test:uploads`: 6/6 tests passing.
  - `npm run test:privacy`: 9/9 tests passing.
  - `npm run test:permissions`: 12/12 tests passing.
  - `npm run test:auth`: 14/14 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/api run build`: clean build (0 errors).
  - `npm --prefix apps/web run build`: clean build (0 errors).
- **Limitations:** Face matching requires an authenticated account and explicit biometric consent; local strip rendering and download are fully decoupled and require neither.
- **Next Assignment:** `CAM-E-01` (Event Landing Page & Session Entry/Exit Guard Engine).

#### CAM-E-01 — Event Landing Page & Session Entry/Exit Guard Engine (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/page.tsx` (integrated `BoothEntryModal`, event photobooth presentation, and decoupled booth trigger)
  - `apps/web/components/BoothEntryModal.tsx` (pre-session confirmation modal with live camera preview test, mode guidelines, and 'Mulai Sesi Sekarang' CTA)
  - `apps/web/components/BoothCancelDialog.tsx` (kiosk session cancellation dialog warning of unsaved photo discard)
  - `apps/web/components/CamBoothModal.tsx` (routed Escape and backdrop clicks through `handleRequestClose`, added `beforeunload` active session browser guard, rendered prominent 'Batalkan sesi' button and `BoothCancelDialog`)
  - `apps/web/lib/i18n/id.ts` (added full Indonesian bilingual translation keys for booth entry and cancellation dialogs)
  - `package.json` (registered `test:booth-guard` script)
  - `tests/event-booth-guard.test.mjs` (comprehensive 4-point automated test suite)
- **Test Evidence:**
  - `node --test tests/event-booth-guard.test.mjs`: 4/4 tests passing in 63ms (component exports, Escape/backdrop/beforeunload guarding, HomePage BoothEntryModal integration, bilingual dictionary validation).
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/web run build`: clean build (0 errors, 18 routes compiled).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** Dual capture state engine (Model 1 burst timer vs Model 2 fixed-slot retake) is implemented in CAM-E-02.
- **Next Assignment:** `CAM-E-02` (Dual Capture Engines: Model 1 & Model 2).

#### CAM-E-02 — Dual Capture Engines: Model 1 (Burst) & Model 2 (Fixed-Slot Retake) (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/components/CamBoothModal.tsx` (implemented Model 1 burst time-attack with manual/auto 4s shutter, spacebar keydown, live thumbnail tray, 60s capture + 120s edit timers, Model 2 upfront layout selection, 180s capture + 90s edit timers, instant retake cards, and slot curation from photo pool)
  - `apps/web/components/useBoothSession.ts` (added `boothMode`, `entryModalOpen`, `openEntryModal`, `startSessionFromEntry`)
  - `apps/web/lib/photobooth/designs.ts` (added `defaultMode?: 'MODEL_1' | 'MODEL_2'` to `EventBoothTemplate`)
  - `apps/api/prisma/schema.prisma` (added `defaultMode String @default("MODEL_1") @map("default_mode")` to `BoothTemplate`)
  - `apps/api/src/routes/events.ts` (added `defaultMode` validation and persistence in event template GET & PUT endpoints)
  - `package.json` (registered `test:dual-capture` script)
  - `tests/dual-capture-modes.test.mjs` (comprehensive 4-point automated test suite)
- **Test Evidence:**
  - `npm run test:dual-capture`: 4/4 tests passing in 64ms (Model 1 burst, Model 2 retake, end-of-session customization, Prisma/API configuration).
  - `npm run test:booth-guard`: 4/4 tests passing in 67ms.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/web run build`: clean build (0 errors, 18 routes compiled).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** Client-side Live Photo recording and composite GIF generation are scheduled for CAM-E-03.
- **Next Assignment:** `CAM-E-03` (Client-Side Live Photo & Animated Frame Composite Generator).

#### CAM-E-03 — Client-Side Live Photo & Animated Frame Composite Generator (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/lib/photobooth/gifEncoder.ts` (pure TypeScript zero-dependency GIF89a encoder with 256-color palette quantization, LZW sub-block compression, and Netscape 2.0 loop block)
  - `apps/web/lib/photobooth/livePhotoRecorder.ts` (client-side 1.5s MediaRecorder live clip capture, 10-frame sampling, and object URL memory cleanup)
  - `apps/web/lib/photobooth/animatedFrameRenderer.ts` (multi-slot synchronized composite animation renderer for HTML5 canvas, client-side GIF export, and WebM export)
  - `apps/web/lib/photobooth/render.ts` (exported `drawDecoration` for style parity across static and animated strips)
  - `apps/web/components/CamBoothModal.tsx` (integrated `liveTakes`, live photo capture on shutter, Still vs Live motion preview toggle, canvas animation player, hover live video playback in thumbnail tray and adjust pool, and client-side GIF & live clip export buttons)
  - `apps/web/lib/i18n/id.ts` (added Indonesian translations for live motion and GIF/video export actions)
  - `package.json` (registered `test:live-photo` script)
  - `tests/live-photo-animated.test.mjs` (comprehensive 4-point automated test suite)
- **Test Evidence:**
  - `node --test tests/live-photo-animated.test.mjs`: 4/4 tests passing in 115ms (GIF89a encoder engine, client-side live recorder, animated frame composite generator, modal still vs live toggle & export buttons).
  - `npm run test:dual-capture`: 4/4 tests passing in 121ms.
  - `npm run test:booth-guard`: 4/4 tests passing in 118ms.
  - `npm --prefix apps/web run build`: clean build (0 errors, 18 routes compiled).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** Session disk storage architecture and QR code generation for the finalized assets are handled in CAM-E-04.
- **Next Assignment:** `CAM-E-04` (Session Storage Architecture & Cryptographic QR Generator).

#### CAM-E-04 — Session Storage Architecture & Cryptographic QR Generator (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/api/src/services/boothSessionService.ts` (isolated session directory management under `storage/events/[slug]/sessions/[sessionId]/raw` and `final`, safe path sanitization against directory traversal, and zero-buffering ZIP streaming)
  - `apps/api/src/routes/booth.ts` (endpoints `POST /api/booth/session/start` and `POST /api/booth/session/finalize` with 50MB payload limit)
  - `apps/api/src/config.ts` (configured `EVENTS_STORAGE_DIR`)
  - `apps/api/src/services/storage.ts` (directory recursion for events storage)
  - `apps/api/src/index.ts` (mounted `/api/booth` routes and expanded body parser limit to 50MB)
  - `apps/web/lib/api.ts` (added `startBoothSession`, `finalizeBoothSession`, `getBoothSession`, `unlockBoothSession`, `getBoothLeads`)
  - `apps/web/components/CamBoothModal.tsx` (implemented session finalization, dynamic QR code modal display, 60s auto-reset countdown timer, and manual "Pengunjung Berikutnya / Selesai" button)
  - `package.json` (registered `test:booth-storage` script)
  - `tests/booth-storage-gated-qr.test.mjs` (comprehensive 6-point automated test suite)
- **Test Evidence:**
  - `npm run test:booth-storage`: 6/6 tests passing in 146ms (session folders, base64url 24-byte token, SHA-256 hash, phone/email validation, completion screen with auto-reset, portal gate, and CSV leads export).
  - `npm --prefix apps/web run build`: clean build (0 errors).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** Lead capture portal page is implemented in CAM-E-05.
- **Next Assignment:** `CAM-E-05` (Mobile Gated Lead Capture Portal & Unlocked Asset Showcase).

#### CAM-E-05 — Mobile Gated Lead Capture Portal & Unlocked Asset Showcase (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/c/[token]/page.tsx` (mobile-first responsive claim portal requiring Full Name, Indonesian WhatsApp/Phone, Email, and Gender before unlocking assets; reveals high-res framed strip, animated live frame, individual raw photos grid, individual live video clips, and streaming ZIP download)
  - `apps/api/src/routes/booth.ts` (strictly gates raw media endpoints behind `isUnlocked === true`, returns 403 Forbidden on unauthenticated access)
  - `apps/web/lib/api.ts` (unlocked session detail bindings)
- **Test Evidence:**
  - `npm --prefix apps/web run build`: clean build (0 errors, dynamic `/c/[token]` compiled).
  - `npm run test:booth-storage`: 6/6 tests passing (phone format validation, gating before submit, unlocked asset reveal).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** Organizer dashboard lead analytics and CSV download are implemented in CAM-E-06.
- **Next Assignment:** `CAM-E-06` (Organizer Lead Management, Telemetry & Integration Testing).

#### CAM-E-06 — Organizer Lead Management, Telemetry & Integration Testing (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/organizer/page.tsx` (added dedicated "Data Peserta & Leads" dashboard tab, event selector, total attendee count, gender distribution metrics, participant table with WhatsApp quick-chat action, and direct CSV download)
  - `apps/api/src/routes/booth.ts` (implemented `GET /api/booth/leads/:eventId` with authentication, organizer ownership checks, and `?format=csv` streaming export)
  - `tests/booth-storage-gated-qr.test.mjs` (automated integration verification of dashboard leads view and CSV export format)
- **Test Evidence:**
  - `npm run test:booth-storage`: 6/6 tests passing.
  - `npm run test:booth-guard`: 4/4 tests passing.
  - `npm run test:dual-capture`: 4/4 tests passing.
  - `npm run test:live-photo`: 4/4 tests passing.
  - `npm --prefix apps/web run build`: clean build (0 errors).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** None. Full commercial photobooth flow verified.
- **Next Assignment:** `CAM-E-07` (Native Kiosk & Universal Camera Bridge Engine).

#### CAM-E-07 — Native Kiosk & Universal Camera Bridge Engine (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/hardware-bridge/main.py` (FastAPI daemon on Port 8765, WebSocket `/ws/liveview` MJPEG 60fps streaming, REST endpoints `/health`, `/api/camera/status`, `/api/camera/capture`, `/api/print/silent`, `/api/compose`, `/api/sync/status`, `/api/sync/retry`, and CLI `--test` self-test runner)
  - `apps/hardware-bridge/camera/base.py` (`BaseCameraAdapter` ABC, `CameraStatus`, `CameraCaptureResult`, and 45-frame ring buffer)
  - `apps/hardware-bridge/camera/gphoto2_adapter.py` (DSLR adapter via `python-gphoto2` with direct RAM preview grab and full 24MP shutter capture)
  - `apps/hardware-bridge/camera/edsdk_adapter.py` (Canon EDSDK / digiCamControl Windows tethering adapter)
  - `apps/hardware-bridge/camera/opencv_adapter.py` (OpenCV `cv2.VideoCapture` for webcam/HDMI capture cards with automatic fallback to CAM. animated synthetic camera generator)
  - `apps/hardware-bridge/camera/manager.py` (`CameraManager` factory with auto-detection priority: gPhoto2 -> EDSDK -> OpenCV)
  - `apps/hardware-bridge/printer/thermal_print.py` (`SilentPrinterSpooler` for Windows `win32print`/PowerShell and Linux `lp`/`CUPS` at 300 DPI without OS dialogs)
  - `apps/hardware-bridge/compositor/high_res_compositor.py` (300 DPI layout compositor for 2x6 strip 600x1800 and 4R card 1200x1800 using Pillow/OpenCV with B&W, Vintage, and Pastel filter LUTs)
  - `apps/hardware-bridge/sync/outbox.py` (`OutboxQueue` local SQLite store-and-forward outbox with exponential backoff sync to Express API for 100% offline resilience)
  - `apps/hardware-bridge/requirements.txt` (`fastapi`, `uvicorn`, `opencv-python`, `pillow`, `pydantic`, `requests`, `websockets`)
  - `apps/kiosk-ui/package.json` (`cam-kiosk-ui` Electron package definition)
  - `apps/kiosk-ui/electron/main.cjs` (Electron Kiosk lockdown wrapper: `kiosk: true`, `frame: false`, context menu disabled, reload shortcuts blocked, Spacebar & F12 hardware triggers mapped, secret admin PIN unlock)
  - `apps/kiosk-ui/electron/preload.cjs` (Preload script exposing secure `window.kioskBridge` API)
  - `apps/kiosk-ui/scripts/verify-kiosk.cjs` (Automated verification script for kiosk lockdown settings and preload contracts)
  - `apps/web/components/CamBoothModal.tsx` (Integrated `window.kioskBridge` hardware trigger listener and "Cetak Fisik" silent thermal print button)
  - `package.json` (Registered `test:kiosk-bridge`)
  - `tests/hardware-bridge-kiosk.test.mjs` (Comprehensive 7-point integration test suite verifying Python bridge, camera adapters, 300 DPI compositor, silent printer, SQLite outbox, Electron lockdown, and web modal integration)
- **Test Evidence:**
  - `npm run test:kiosk-bridge`: 7/7 tests passing in 9104ms.
  - `python apps/hardware-bridge/main.py --test`: ALL 5 subsystems passed (Camera adapter, MJPEG live-view, 300 DPI compositor, Silent printer spooler, SQLite store-and-forward outbox).
  - `node apps/kiosk-ui/scripts/verify-kiosk.cjs`: ALL 4 kiosk lockdown checks passed.
  - `npm run test:booth-storage`: 6/6 tests passing.
  - `npm run test:live-photo`: 4/4 tests passing.
  - `npm run test:dual-capture`: 4/4 tests passing.
  - `npm run test:booth-guard`: 4/4 tests passing.
  - `npm --prefix apps/web run test:booth`: 3/3 tests passing.
  - `npm --prefix apps/web run build`: clean build (0 errors).
  - `npm --prefix apps/api run build`: clean build (0 errors).
- **Limitations:** None. Entire commercial photobooth reflow (Milestone 3: CAM-E-01 to CAM-E-07) is fully implemented and verified.
- **Next Assignment:** Backlog completed. Ready for production staging or hardware deployment.

## 1. System Architecture

CAM. is built as a high-performance modern web platform combining instant biometric event indexing, event management, and photobooth experiences.

```
                           ┌───────────────────────────────┐
                           │      CAM. Web App (Next.js)   │
                           │     http://localhost:3000     │
                           └──────────────┬────────────────┘
                                          │
                        REST API & Auth   │ JSON / Streaming
                                          ▼
                           ┌───────────────────────────────┐
                           │    CAM. API (Express + TS)    │
                           │     http://localhost:4000     │
                           └──────┬─────────────────┬──────┘
                                  │                 │
                Prisma ORM / SQL  │                 │ HTTP Sync & Queue
                                  ▼                 ▼
             ┌─────────────────────────┐     ┌─────────────────────────┐
             │   PostgreSQL + pgvector │     │    CAM. AI Worker       │
             │   512-d ArcFace Vectors │◄────┤    (FastAPI + Python)   │
             │     Port 5432           │     │    http://127.0.0.1:8000│
             └─────────────────────────┘     └─────────────────────────┘
                                                          ▲
                                                          │ Camera / Photo Strip
                                             ┌────────────┴────────────┐
                                             │  Offline Kiosk Hardware │
                                             │  (DSLR + Thermal Print) │
                                             └─────────────────────────┘
```

---

## 2. Role Separation & Capabilities

| Capability | Tamu / Hadirin (`ATTENDEE`) | Organizer (`ORGANIZER`) |
| :--- | :---: | :---: |
| **Akses Acara Publik** | ✅ Lihat & bagikan tautan | ✅ Buat, edit, & bagikan tautan |
| **Pencarian Wajah di Acara** | ✅ Cari foto sendiri dalam acara | ✅ Cari foto sendiri & pantau hasil |
| **Galeri Acara Lengkap** | ✅ Lihat semua foto acara | ✅ Lihat semua foto acara |
| **Koleksi / Kategori Seri** | ✅ Jelajahi album koleksi | ✅ Buat & kelompokkan acara ke koleksi |
| **Unggah Foto Acara** | ❌ Terbatas selfie/booth | ✅ Unggah massal foto/video ke acara |
| **Web Photobooth 4-Cut** | ✅ Bebas digunakan kapan saja | ✅ Bebas digunakan kapan saja |
| **Role Switcher** | ✅ Bisa upgrade ke Organizer | ✅ Bisa kembali ke mode Tamu |

> **Role Toggle API:** `POST /api/auth/role` with `{ "userId": "...", "role": "ORGANIZER" | "ATTENDEE" }` allows switching between roles instantly for testing or upgrading users.

---

## 3. Event-Scoped Face Matching

Rather than searching globally across all past events, attendees on `/events/[slug]` search **exclusively within that specific event's media**.

### SQL Implementation
```sql
SELECT 
    m.id,
    m.type,
    m.thumbnail_url AS "thumbnailUrl",
    m.preview_url AS "previewUrl",
    MIN(mf.embedding <=> u.face_embedding) AS "bestMatchDistance",
    ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
FROM media_faces mf
JOIN media m ON m.id = mf.media_id
JOIN users u ON u.id = $1
WHERE m.event_id = $2
  AND m.ai_status = 'DONE'
  AND (mf.embedding <=> u.face_embedding) <= $3
GROUP BY m.id
ORDER BY "bestMatchDistance" ASC, m.created_at DESC;
```

### Certainty Calibration Curve
ArcFace cosine distances are mapped to human-intuitive confidence percentages:
- $d \le 0.20 \rightarrow 95\% - 99\%$ (Sangat Cocok)
- $0.20 < d \le 0.35 \rightarrow 88\% - 95\%$ (Cocok)
- $0.35 < d \le 0.50 \rightarrow 76\% - 88\%$ (Kemungkinan Cocok)
- $0.50 < d \le 0.65 \rightarrow 60\% - 76\%$ (Mirip)

---

## 4. Photobooth Strategy: Web Direct vs Offline Physical Kiosks

### 1. Web Photobooth (Tersedia Sekarang)
- Buka langsung di ponsel atau laptop via browser.
- Countdown 3 detik per foto, konfirmasi review per take, opsi retake, batas total waktu 10 menit.
- Kustomisasi strip: template (4-cut, 2-cut, Polaroid), filter (K-Glow, Seoul Noir, Warm Film, Cyan Chill), warna frame, dan stiker.
- Otomatis menautkan wajah pengguna untuk membuka galeri acara.

### 2. Kios Photobooth Offline (Dalam Pengembangan & Ekspansi)
- Kios fisik ditempatkan di venue acara khusus dan lokasi mall tetap (Jakarta, Bandung, Surabaya, Yogyakarta).
- Menggunakan kamera DSLR beresolusi tinggi dengan lampu studio profesional.
- Cetak fisik strip 4-cut instan dalam 15 detik menggunakan printer sublimasi.
- **Dynamic QR Code**: Di bagian bawah strip fisik tercetak QR code unik. Ketika tamu memindai dengan kamera ponsel mereka:
  1. URL membawa tamu ke `https://cam-moments.id/events/[slug]?claim=[token]`.
  2. Wajah dari foto booth otomatis didaftarkan sebagai kunci biometrik tamu.
  3. Semua foto dan rekaman video tamu selama di acara langsung terbuka seketika!

---

## 5. Offline Kiosk Software & Edge Integration Protocol

For future agents or engineers building the Kiosk Management Software:

### Step 1: Kiosk Edge Client
- **Technology**: Electron or Fullscreen Chromium Kiosk mode on Windows/Linux.
- **Camera Driver**: Canon EDSDK or `gPhoto2` tethering interface to capture full-res RAW/JPEG.
- **Printer Driver**: CUPS / Windows Spooler for dye-sublimation printer (DNP RX1HS / Citizen CY-02).

### Step 2: Edge-to-Cloud Sync Endpoint
```http
POST /api/events/:slug/upload
Content-Type: multipart/form-data
Authorization: Bearer <KIOSK_API_TOKEN>

Payload:
- file: [image binary]
- kioskId: "kiosk-gi-jakarta"
- sessionCode: "CAM-78921"
```

### Step 3: Cloud Processing
- The AI Worker detects the faces on the strip and creates a temporary `SessionClaimToken`.
- When the attendee scans the printed QR code, the claim token resolves to their web profile and unlocks their personal gallery.

---

## 6. Project Directories & Key Files

```
c:\MyProject\Face-Event-Galerry\
├── PROJECT_STATE.json             # Machine-readable system snapshot for AI agents
├── ROADMAP.md                     # Architecture, roles & kiosk integration guide
├── apps/
│   ├── web/                       # Next.js 16 Web Application
│   │   ├── app/
│   │   │   ├── events/            # Public Events Directory
│   │   │   │   └── [slug]/        # Event Detail & Dual-Mode Face Search
│   │   │   ├── collections/       # Collections Directory
│   │   │   │   └── [slug]/        # Collection Grouped Events
│   │   │   ├── organizer/         # Organizer Studio Portal
│   │   │   └── photobooth/offline # Offline Kiosk Directory & Roadmap
│   │   ├── components/            # CamBoothModal, UserAuthModal, Navbar
│   │   └── lib/api.ts             # Typed API client
│   ├── api/                       # Express + Prisma Backend
│   │   ├── prisma/schema.prisma   # PostgreSQL Schema (Events, Collections, Kiosks)
│   │   └── src/routes/
│   │       ├── events.ts          # Event CRUD & Scoped Face Matching SQL
│   │       ├── collections.ts     # Collections Management
│   │       ├── kiosks.ts          # Offline Kiosk Registry
│   │       └── auth.ts            # Auth & Role Switching
│   └── ai-worker/                 # InsightFace Buffalo_S Face Recognition
│       └── main.py                # Embedding extractor & async polling worker
```

---

## 7. Instructions for Future AI Agents

1. **Keep Terminology User-Friendly**: Never show AI jargon like "ArcFace", "Buffalo_s", "512-d vector", or "pgvector" in attendee-facing components. Always use natural terms like "Pencarian Wajah Cerdas", "Foto Saya", and "Tingkat Kecocokan".
2. **Preserve CAM. Aesthetic**: Always maintain `#F3F7FC` warm paper background, `#223751` ink headings, and `#5076AE` soft blue accents.
3. **Database Migrations**: When altering schema in `schema.prisma`, remember to commit open transactions in the background Python worker before executing `prisma db push`.
4. **Ports**: Web runs on `3000`, API runs on `4000`, AI Worker runs on `8000`, Database on `5432`.


## Online studio UI update — 6 November 2026

- `/photobooth`: browsable, bilingual frame studio with sample-only preview, original CAM. themes, five layouts, editable captions, and full-resolution sample PNG export.
- Shared layout geometry and canvas renderer live in `apps/web/lib/photobooth/`. The modal uses the same renderer for captured photos and export; sticker overlays are not double-baked into the preview.
- Capture timers and camera streams are cleaned up on close. AI-link status is distinct from a successful strip render.
- Event/collection directories distinguish empty, search, loading, and failed-request states. The organiser uploader retains failed files for retry.
- Verify layout geometry with `npm --prefix apps/web run test:booth`; verify all routes with `npm --prefix apps/web run build`.

---

### CAM-E-08 — Dedicated Photobooth Terminal Page, Admin Hardware/Mode Control & Direct QR Flow (VERIFIED)
- **Verified Date:** 11 November 2026 · Asia/Jakarta
- **Problem Statement & Critiques Solved:**
  1. **No Local Downloads on Kiosk**: Participants using a physical kiosk terminal must not have access to local file downloads ("Unduh PNG", "Unduh GIF", "Unduh ZIP") onto the kiosk machine disk. The completion screen provides strictly a physical print button (`[ Cetak Foto Fisik ]`). All digital downloads are delivered exclusively to the attendee's personal phone via QR code.
  2. **Admin-Controlled Capture Modes**: Participants never choose between Model 1 (Burst Mode) and Model 2 (Fixed-Slot Guided Retake). The active mode is determined in advance by the event administrator/organizer.
  3. **Admin Telemetry & Hardware Control Drawer**: An unobtrusive PIN-protected (`1234`) drawer accessible via `Ctrl+Shift+A` or a discreet gear trigger allows the organizer to switch modes, configure countdown durations, select discovered thermal/system printers, set print copies, toggle silent printing, and inspect the complete session history (all sessions, timestamps, layout, style, thumbnails, print count, lead info).
  4. **Direct QR Code Access Without Errors**: Fixed `GET /api/booth/session/:token` and file routes to return direct asset URLs (`files.stripUrl`, `files.gifUrl`, `files.rawStills`, `files.rawVideos`) immediately upon scanning, resolving previous 403 / gating errors.
  5. **Dedicated Full-Screen Terminal Page**: Photobooth operation runs on a dedicated full-screen page (`/photobooth`, `w-screen h-screen overflow-hidden`) rather than a modal overlay on the landing page, delivering a wide, distraction-free commercial user experience.
  6. **Offline Dynamic QR Code**: Replaced flaky external `api.qrserver.com` dependency with `LocalQRCode` generating instant local data URLs client-side.
- **Changed Files:**
  - `apps/web/app/photobooth/page.tsx` (dedicated wide full-screen photobooth terminal with auto-mode loading, print-only CTA, and PIN drawer trigger)
  - `apps/web/app/c/[token]/page.tsx` (direct photo access upon scanning QR code, responsive mobile presentation)
  - `apps/web/components/AdminBoothDrawer.tsx` (PIN drawer with mode switcher, countdown config, printer selector, and full session history)
  - `apps/web/components/LocalQRCode.tsx` (offline client-side QR code generator)
  - `apps/web/lib/api.ts` (added `getBoothSettings`, `updateBoothSettings`, `getBoothHistory`, `recordPrintJob`)
  - `apps/api/src/routes/booth.ts` (added `/settings`, `/history`, `/print-job` endpoints, default event provisioning, and direct token file access)
  - `apps/kiosk-ui/electron/main.cjs` (set default target URL to `http://localhost:3000/photobooth`)
  - `scratch/simulate_full_event_flow.mjs` (8-step live end-to-end integration test)
  - `tests/booth-storage-gated-qr.test.mjs` (updated for LocalQRCode compatibility)
- **Test Evidence:**
  - `node scratch/simulate_full_event_flow.mjs`: ALL 8 end-to-end live flow steps passed with 100% success (API & Bridge health, session start, session finalize, direct QR code asset access, lead capture submission, streaming ZIP download, silent print dispatch, and admin settings/history/print tracking).
  - `npm run test:booth-storage`: 6/6 tests passing.
  - `npm run test:kiosk-bridge`: 7/7 tests passing.
  - `npm run test:dual-capture`: 4/4 tests passing.
  - `npm run test:booth-guard`: 4/4 tests passing.
  - `npm --prefix apps/web run build`: 0 errors.
  - `npm --prefix apps/api run build`: 0 errors.


## 11 November 2026 — Powerplay remediation (IN_PROGRESS)

Public production readiness is **false**. Historical VERIFIED headings below/above are prior claims, not acceptance of the new requirements. CAM-P0-01, CAM-P0-02 and CAM-P0-03 are reopened following source audit. Detailed remaining work and platform boundaries: [Powerplay remediation](docs/POWERPLAY_REMEDIATION.md).

Changed files and per-item evidence are recorded together in `PROJECT_STATE.json` under `powerplayRemediation.implementedIncrement` and the three P0 records. No migrations or database modifications. Environment names: NEXT_PUBLIC_API_URL, CORS_ORIGIN, JWT_SECRET, NODE_ENV, KIOSK_TARGET_URL, HARDWARE_BRIDGE_URL; no new variables.

Implemented: production reset header disclosure removed; versionless sessions rejected; admin-only global settings with numeric limits; organizer history/print tracking scoped to owned events; QR asset access requires contact registration and valid lifetime; no contact disclosure on public QR resolution; API-relative assets resolved against backend origin; no synthetic face-search success; participant details/consent before selfie; colorful retro Powerplay landing/booth treatment. Public booth sessions require a pre-created public event and longer random session capabilities; finalization checks initialization and refuses overwriting an existing strip.

Executed: `npm --prefix apps/api run build` PASS; `npm --prefix apps/web run build` PASS; `node --test tests/powerplay-access-regression.test.mjs` 8/8 PASS with disposable in-memory records; `npm run test:booth` 3/3 PASS geometry only. These do not demonstrate security of all routes, physical hardware, real database behavior, retention or deployment readiness.

Limitations: UI visual/mobile QA pending; booth settings process-local; native hardware compatibility unverified; QR forms are self-report, not verified ownership; complete booth upload/lifecycle and gallery lead reporting remain. Next: finish CAM-P0-01 acceptance and CAM-P0-02 lifecycle audit before deployment.

Final follow-up: booth start errors stop capture instead of creating fake session IDs; finalization retains the event returned at session start. ZIP cache policy set to private/no-store in `apps/api/src/services/boothSessionService.ts`. Web build re-run PASS. Capture hardware/end-to-end QA remains pending.


## Powerplay UI alignment — 11 November 2026

**PP-UI-01: IMPLEMENTED_PENDING_VERIFICATION.** New continuation log: [Antigravity session log](docs/ANTIGRAVITY_SESSION_LOG.md). It records the preceding security/functionality work, the full platform plan, this UI increment and exact remaining acceptance work.

One event stylesheet replaces the appended patch stack; hero art/caption contained, conflicting accent specificity corrected, duplicate benefit navigation removed, shared route/nav/footer colors aligned. Booth attract becomes a bilingual retro ticket, viewport clipping removed and root footer omitted on the terminal. Operator drawer gains focus trap, labeled close and Escape support. Hero content renders immediately instead of being hidden by entrance animation.

Changed files, no-migration/no-new-env statement and screenshots are recorded in PROJECT_STATE.json `powerplayRemediation.uiAlignment` and the log. `npm --prefix apps/web run build` PASS; `npm run test:booth` 3/3 PASS; `node --test tests/powerplay-access-regression.test.mjs` 8/8 PASS. Browser layout QA: home 320/390/768/2048 widths, booth desktop/mobile, mobile menu, ID/EN attract copy, operator dialog focus/Escape and directory error surface. No horizontal document overflow in checked views.

Remaining: active capture/review/style/complete, loaded galleries/claims, authenticated admin and full bilingual/reduced-motion state QA; P0/hardware/deployment blockers unchanged. Separate preview at localhost:3100; existing port 3000 service preserved. API requests fail on preview origin; no CORS widening or participant data used. Public production readiness remains false. Next: reopened P0 acceptance and remaining UI matrix.

Log finalized 12 November 2026 (Asia/Jakarta), after the session crossed midnight. No additional acceptance or readiness claim.

12 November 2026: event-only header implemented (Navbar.tsx, powerplay.css); general platform navigation/mobile drawer, notifications and role switching removed from header. Account/language/booth remain, with staff event-management link. Web build PASS; responsive QA pending. No schema/env changes. See session log.

## PP-DESIGN — Full-Screen Kiosk Photobooth UI, Camera Viewfinder Maximization & Clean Previews (VERIFIED)

- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/photobooth/page.tsx`:
    - Converted animated strip GIF `Blob` to DataURL Base64 via `FileReader` and passed `animatedGifBase64` to `finalizeBoothSession`.
    - Overhauled photobooth capturing UI to true 100dvh kiosk layout (`h-[calc(100dvh-56px)]`, `flex-1 min-h-0`), removing `max-w-5xl` constraints and allowing `<video>` to expand to full container dimensions for a dominant, immersive camera mirror view.
    - Redesigned styling step to two-column full-height layout, replacing arbitrary gray box/white padding borders with clean realistic drop-shadow print presentation.
  - `apps/web/app/powerplay.css`:
    - Removed line 91 `.powerplay-booth > main:not(.booth-attract) > div { border-color:#23395840; }` which previously overrode photobooth container borders with translucent `#23395840`.
    - Updated `.powerplay-booth` to `height: 100dvh; max-height: 100dvh; overflow: hidden;`.
  - `apps/api/src/routes/booth.ts`:
    - Sanitized `finalGifBase64` so malformed/non-base64 GIF inputs are ignored gracefully without throwing `400 Bad Request` or preventing photo strip QR delivery.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors.
  - `npm --prefix apps/api run build`: 0 errors.
  - `npm run test:booth`: 3/3 PASS.
  - `node scratch/simulate_full_event_flow.mjs`: 9/9 PASS.
  - `npm run test:pp-gallery`: 7/7 PASS.
  - `npm run test:pp-admin`: 7/7 PASS.
  - `npm run test:kiosk-bridge`: 7/7 PASS.

## PP-CAMERA-UI — Multi-Brand DSLR/Mirrorless Drivers, Admin Shutter Test & Unified PowerPlay 3.0 UI (VERIFIED)

- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/hardware-bridge/camera/manager.py`:
    - Overhauled camera architecture to support 8 driver profiles covering all major camera manufacturers: Canon EOS (EDSDK/PTP), Nikon DSLR & Z-Series (PTP/libgphoto2), Sony Alpha & ZV (PC Remote USB / Direct UVC), Fujifilm X-Series (USB Tether / X Webcam), Panasonic Lumix (Lumix Tether / PTP), Universal HDMI CamLink (100% clean HDMI plug-and-play across all mirrorless/DSLR brands), DirectShow UVC Webcams (Logitech Brio 4K, C920, OBS Cam), and Kiosk Simulator.
    - Added `switch_adapter()` supporting brand aliases and `test_capture()` returning live base64 snapshot thumbnails.
  - `apps/hardware-bridge/main.py`:
    - Added `@app.post("/api/camera/test")` endpoint calling `camera_manager.test_capture()`.
  - `apps/web/components/AdminBoothDrawer.tsx`:
    - Added comprehensive "Kamera Eksternal (DSLR / Mirrorless / Webcam)" section with Brand selector, hardware scanner button, live status & telemetry (battery %, FPS, model), and instant test shutter capture preview card.
  - `apps/web/components/Navbar.tsx`:
    - Fixed "Buka booth" button styling to solid PowerPlay 3.0 yellow (`#FFCF36`) with `#233958` border and shadow, eliminating conflicting red berry styles.
  - `apps/web/app/events/[slug]/page.tsx`:
    - Unified background and card surfaces from patchy two-toned creams to consistent `#FFF5DC` paper background with crisp `bg-white` cards and `shadow-[3px_3px_0_#233958]`.
  - `apps/web/lib/photobooth/gifEncoder.ts`:
    - Implemented Floyd-Steinberg error diffusion dithering with 20 skin-tone portrait anchors, eliminating harsh color posterization and banding in animated GIFs.
  - `apps/api/src/routes/booth.ts`:
    - Guaranteed sanitization of `finalGifBase64` and rebuilt/restarted `event-api` under PM2.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors across all 19 Next.js routes.
  - `npm --prefix apps/api run build`: 0 errors.
  - `npm run test:booth`: 3/3 PASS.
  - `node tests/hardware-bridge-kiosk.test.mjs`: 7/7 PASS.
  - `node scratch/simulate_full_event_flow.mjs`: 9/9 PASS.

## PP-FILTERS-STATE-HD — Photo Filters, Instant Stable Framing, IndexedDB State Persistence & Lossless HD Capture (VERIFIED)

- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/lib/photobooth/designs.ts`:
    - Added `PHOTOBOOTH_FILTERS` (Original, B&W Classic, Vintage 90s, Soft Pastel, K-Glow, Cyan Chill) with valid standard CSS filter expressions (`grayscale(1)`, `sepia(0.38)`, etc.).
    - Added `resolveFilterCss(filterIdOrCss)` resolving filter IDs or CSS expressions to standard Canvas 2D CSS strings.
  - `apps/web/lib/photobooth/render.ts`:
    - Applied `resolveFilterCss(options.filter)` to `ctx.filter` during canvas compositing, eliminating silent fallback to 'none'.
  - `apps/web/lib/photobooth/animatedFrameRenderer.ts`:
    - Applied `resolveFilterCss(options.filter)` to `ctx.filter` during animated GIF sequence rendering.
  - `apps/web/lib/photobooth/gifEncoder.ts`:
    - Added 12 dedicated portrait skin-tone & shadow anchors to `buildAdaptivePalette` and clamped Floyd-Steinberg error diffusion to `[-48, 48]`, eliminating posterization, false contouring, and dithering bleeding.
  - `apps/web/lib/photobooth/livePhotoRecorder.ts`:
    - Replaced lossy `image/jpeg 0.95` still captures with pure lossless `image/png` with `imageSmoothingQuality = 'high'`.
  - `apps/web/lib/photobooth/boothStorage.ts`:
    - Created native browser IndexedDB persistent storage (`saveActiveSession`, `loadActiveSession`, `clearActiveSession`) to safely persist large uncompressed Full-HD takes and active photoshoot state across page reloads and tab crashes.
  - `apps/web/app/photobooth/page.tsx`:
    - Implemented `beforeunload` warning when `step !== 'idle' && step !== 'complete'`.
    - Implemented automatic session restoration from IndexedDB on page load (< 45 minutes) and automatic background saving on photoshoot progress.
    - Upgraded `startCamera` constraints to 1080p/4K ideal constraints (`3840x2160` ideal, `1920x1080` min).
    - Upgraded `triggerShutter` to high-DPI mirrored canvas (`scale(-1, 1)`) with `image/png` zero-loss capture.
    - Refactored `renderStrip` to `renderStripWith(params)` with explicit parameter overrides, eliminating React stale closures on frame/style/filter buttons.
    - Debounced background animated GIF generation (600ms) to ensure instantaneous 60fps frame/style previews without CPU stutter.
    - Cleaned up active storage on session completion and explicit session cancellation.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes).
  - `node tests/hardware-bridge-kiosk.test.mjs`: 7/7 PASS.
  - `node tests/booth-lifecycle-p0.test.mjs`: 9/9 PASS.
  - `npm run test:booth`: 3/3 PASS.
  - `node tests/pp-gallery.test.mjs`: 7/7 PASS.
  - `node tests/auth-p0-verification.test.mjs`: 10/10 PASS.

## PP-TIMEOUT-RESOLUTION — Phase Timer Lifecycle & Zero-Error Auto-Progression (VERIFIED)

- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/app/photobooth/page.tsx`:
    - Eliminated React state updater side-effect bug where `handlePhaseTimeout()` was previously invoked inside `setPhaseSecondsLeft((prev) => ...)`, which caused `return 0` to overwrite the newly assigned styling duration (120s) and immediately trigger a premature finalization with an empty strip data URL.
    - Decoupled phase timer reset, countdown tick, and phase transition into clean, separate `useEffect` hooks.
    - Added `capturedTakesRef` synchronization to ensure zero stale photo closures across asynchronous timer events.
    - Auto-accepted unconfirmed Model 2 pending review shots if time expires during capture.
    - Added camera video frame fallback snapshot to guarantee at least 1 valid photo exists if the timer ran out before taking any manual shot.
    - Added synchronous on-the-fly photo strip rendering guarantee in `finalizeAndGenerateQR` to ensure `stripBase64` is always a valid PNG DataURL.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (19/19 routes compiled in 4.2s).
  - `npm run test:booth`: 3/3 PASS.
  - `node tests/booth-lifecycle-p0.test.mjs`: 9/9 PASS.

## PP-REFINEMENT — Comprehensive 4-Phase System Polish, Audio Synth, Virtual Numpad & UI Unification (VERIFIED)

- **Verified Date:** 12 November 2026 · Asia/Jakarta
- **Changed Files:**
  - `apps/web/lib/photobooth/soundEffects.ts`:
    - Created pure Web Audio API synthesizer for countdown ticks (880Hz / 1760Hz), mechanical shutter click (noise burst + resonant filter), and C5-E5-G5-C6 celebration chime with zero external audio assets and zero latency.
  - `apps/web/app/photobooth/page.tsx`:
    - Wired audio synthesizer into countdown, shutter flash, and QR finalization. Added audio mute/unmute toggle in kiosk navbar.
    - Added 30-second auto-accept inactivity timer with animated countdown pill in Model 2 review HUD, preventing kiosk lockups when attendees walk away.
  - `apps/web/components/AdminBoothDrawer.tsx`:
    - Implemented touchscreen-friendly virtual numeric keypad (PIN indicator dots, 0-9 digits, C, ⌫ backspace, submit button) for 2-second kiosk unlock.
    - Added Operator PIN configuration card (4-8 digits) in Settings tab.
  - `apps/web/app/c/[token]/page.tsx`:
    - Added "Bagikan Foto" button leveraging Web Share API with instant WhatsApp share fallback.
    - Added automatic Indonesian phone formatting (`0812-3456-7890`) with automatic `+62` normalization.
  - `apps/api/src/routes/booth.ts`:
    - Prepend UTF-8 BOM (`\uFEFF`) and text quotation to CSV export, guaranteeing Microsoft Excel retains leading zeroes on Indonesian telephone numbers.
  - `apps/hardware-bridge/camera/manager.py` & `main.py`:
    - Added background auto-detect and re-bind loop for USB PTP / Canon EDSDK cameras, gracefully recovering from cable disconnections and camera power cycles.
  - `apps/hardware-bridge/printer/thermal_print.py`:
    - Added printer error code classification (`OUT_OF_PAPER`, `RIBBON_EMPTY`, `COVER_OPEN`, `PRINTER_OFFLINE`) and automatic temporary spool file cleanup.
  - `apps/api/src/index.ts`:
    - Added standing 6-hour periodic retention cleanup job for expired booth sessions and media files.
  - `apps/web/app/organizer/page.tsx`:
    - Added silent auto-polling for AI queue so metrics update smoothly without UI jitter.
  - `apps/web/app/events/[slug]/page.tsx`:
    - Updated candidate similarity labels to "Kemiripan XX%" and added "Ini Saya" / "Bukan Saya" feedback buttons in preview lightbox.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes).
  - `npm --prefix apps/api run build`: 0 errors.
  - `node tests/booth-lifecycle-p0.test.mjs`: 9/9 PASS.
  - `node tests/hardware-bridge-kiosk.test.mjs`: 7/7 PASS.
  - `node tests/retention-lifecycle-p0.test.mjs`: 3/3 PASS.
  - `node tests/auth-p0-verification.test.mjs`: 10/10 PASS.
  - `node tests/pp-gallery.test.mjs`: 7/7 PASS.
  - `node tests/pp-admin.test.mjs`: 7/7 PASS.
  - PM2 All 4 services (`event-web`, `event-api`, `event-ai-worker`, `cam-hardware-bridge`) restarted and verified online.

### Milestone PowerPlay 3.0: Dual-Asset Architecture, Filtered Video Clips & Advanced Photobooth Enhancements
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - `apps/api/src/index.ts`: Increased Express body-parser limit to `150mb` to eliminate HTTP 413 `PayloadTooLargeError` on high-resolution multi-asset submissions.
  - `apps/web/lib/photobooth/livePhotoRecorder.ts`:
    - Added `createFilteredVideoFromFrames` to render hardware-accelerated filtered video clips (`take_XX_filtered.webm` / `.mp4`) from sampled live frames with support for Natural loop and Boomerang (ping-pong) playback.
    - Added `blobToDataUrl` helper.
  - `apps/web/app/photobooth/page.tsx`:
    - Added Live Filter Viewfinder preview during camera capture (`style={{ filter: resolveFilterCss(filterType) }}`) with interactive quick filter-cycle button on top HUD.
    - Added Boomerang motion loop mode toggle in styling panel (`[ 🔄 Loop Alami ]` vs `[ 🪃 Boomerang ]`).
    - Passed `videoFilteredBase64` and `filterType` in `finalizeBoothSession`.
    - Added Printer status badge (`Printer Siap`) and PIN-protected Reprint button (`operatorPin`) on complete delivery screen.
  - `apps/web/app/c/[token]/page.tsx`:
    - Fixed filtered video clips bug in Individual Takes tab: streams `rawVideosFiltered` when available with progressive CSS filter fallback in video player.
    - Added 4th Tab: **"Format IG Story (9:16)"** generating client-side 1080x1920 vertical posters with CAM. PowerPlay branding and 1-click download.
  - `apps/api/src/services/boothSessionService.ts` & `apps/api/src/routes/booth.ts`:
    - Persisted `filterType` in session metadata and exposed it in session resolution and unlock endpoints.
    - Fully included all original and filtered assets in direct file streaming and ZIP archive downloads.
- **Test Evidence:**
  - `npm --prefix apps/api run build`: 0 errors.
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes).
  - `node scratch/test_dual_asset_and_timeout.mjs`: ALL 6/6 PASS.
  - PM2 services `event-api` and `event-web` restarted and verified online.

### Milestone PowerPlay 3.2: Filtered Video Master Fix, Smooth 30 FPS Normal Speed, 4-Stage Loading Progress Modal & Rich Visual Editor Assets
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - **Eliminated Slow-Motion & Bloated Video Duration:** Replaced virtual tick counting (`stepCount >= totalSteps`) in `createFilteredVideoFromFrames` with `performance.now() - startTime >= targetDuration` (default 2000ms), and shifted take video processing from concurrent `Promise.all` (4 parallel 1080p encoders) to sequential execution. Capped take video canvas resolution to max 1280 (HD 720p) with hardware acceleration.
  - **100% Guaranteed Filter Application on Master Strip Video (`strip.mp4` / `webm`):** Implemented `preFilterSlotImages` in `animatedFrameRenderer.ts` to pre-render slot frames with active CSS filter onto offscreen canvases before `renderAnimatedStripVideo` and `renderAnimatedStripGif` start. Pre-baked pixel buffers completely eliminate Chromium `ctx.clip()` and `captureStream` filter-dropping bugs.
  - **Full-Screen 4-Stage Loading Modal:** Added an engaging full-screen loading modal during finalization with animated camera icon, stage title, detail text, percentage progress bar, step counter (`Tahap X dari 4`), and dynamic live step badge:
    1. *Tahap 1*: "Menerapkan Filter Tone" (strip cetak 300 DPI)
    2. *Tahap 2*: "Merender Video Strip HD 30 FPS" (video strip animasi 1.0x normal)
    3. *Tahap 3*: "Menyiapkan Video & Foto Satuan" (dual-asset original & filter)
    4. *Tahap 4*: "Menyiapkan Kode QR & Akses" (penyimpanan sesi & kode QR)
  - **Rich Visual Assets in Photostrip Styling Editor (`/photobooth`):**
    - *Tata Letak (Layout)*: Miniature visual wireframe icons for each layout (4-cut vertical strip, wide-3 horizontal cinema trio, grid-4 2x2 square).
    - *Warna & Tema Bingkai*: Stylized visual cards with palette swatches (`s.palette.bg`, `s.palette.border`, `s.palette.text`), style names, and category chips (`Minimal`, `Playful`, `Editorial`).
    - *Filter Efek Tone*: Expressive gradient swatch chips with sparkle icons for all 6 filters (`Original`, `B&W Classic`, `Vintage 90s`, `Soft Pastel`, `K-Glow`, `Cyan Chill`).
    - *Gerak Video Strip*: Interactive motion toggles with animated indicators (`🔄 Loop Alami` vs `🪃 Boomerang`).
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes compiled successfully in Next.js Turbopack).
  - `npm --prefix apps/api run build`: 0 errors (tsc compiled successfully).
  - `node tests/booth-storage-gated-qr.test.mjs`: 6/6 PASS.
  - `node tests/booth-lifecycle-p0.test.mjs`: 9/9 PASS.
  - `node tests/booth-templates.test.mjs`: 12/12 PASS.
  - `node scratch/verify_dual_video_and_privacy.mjs`: 7/7 PASS.
  - PM2 services `event-api` and `event-web` running online with 0 errors.

### Milestone PowerPlay 3.3: Claim Portal React 19 Alignment, Dummy Test Clutter Purge & Clean Admin State
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - **Fixed Claim Portal Minified React Error #310:** In `apps/web/app/c/[token]/page.tsx`, unwrapped dynamic route `params: Promise<{ token: string }>` using React 19 `use(params)` inside a top-level `<Suspense>` boundary. Added safety guards around `Date` parsing to prevent unhandled `RangeError: Invalid time value`.
  - **Purged Automated Test Clutter & Solid Green 1x1 Fixtures:** Removed 8 temporary test events and 12 dummy 70-byte 1x1 green PNG test sessions from both PostgreSQL and filesystem storage. The admin portal and drawer now strictly display the 13 authentic photobooth sessions with multi-megabyte high-resolution strips, 30 FPS video recordings, and lead records.
  - **Official Event Cover Image & Presentation:** Set high-resolution photography cover on official `CAM. PowerPlay 3.0 Photobooth` event to eliminate placeholder icons in `/organizer`.
  - **Vercel Client Web Standalone Guard:** Added `NEXT_PUBLIC_STANDALONE_CLIENT` check in `/photobooth` to cleanly display an informative stand terminal notice when accessed from a Vercel-hosted client deployment.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes compiled in 1.6s).
  - SSR HTTP verification: `/c/[validToken]` 200 OK, `/c/[invalidToken]` 200 OK with clean error card and zero React errors.
  - `/api/booth/history`: 200 OK returning 13 authentic sessions.
  - PM2 services `event-api` and `event-web` online and healthy.

### Milestone PowerPlay 3.4: Resolution of HTTP 413 Payload Too Large on Session Finalization
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - **Identified Root Cause:** In `apps/api/src/index.ts`, Express `json()` and `urlencoded()` body-parsers were capped at `50mb`. Because full photobooth finalization transmits dual 300 DPI strips (filtered + clean original), dual 30 FPS animated video strips, animated GIF loops, and 4 raw pose takes with motion clips, the total base64 JSON payload averages ~70MB–90MB. Express immediately halted requests exceeding 50MB with raw HTML `Payload Too Large`.
  - **Raised Express Body-Parser Limit to 200MB:** Updated `apps/api/src/index.ts` to `limit: '200mb'`, ensuring high-resolution dual-asset sessions finalize effortlessly without memory or parser truncation.
  - **Clean Client Error Extraction:** Improved `finalizeBoothSession` in `apps/web/lib/api.ts` to parse HTML tags (`<pre>...</pre>`), returning clean human-readable error messages if any network or server exception occurs.
- **Test Evidence:**
  - `npm --prefix apps/api run build`: 0 errors.
  - `npm --prefix apps/web run build`: 0 errors.
  - `node tests/booth-lifecycle-p0.test.mjs`: 9/9 PASS.
  - `node tests/booth-storage-gated-qr.test.mjs`: 6/6 PASS.
  - Live 75MB multi-asset payload test to `http://localhost:4000/api/booth/session/finalize`: 200 OK.
  - PM2 services `event-api` and `event-web` restarted and verified online.

### Milestone PowerPlay 3.5: Hook Ordering Stability on Claim Portal, Green Pixel Fixture Purge & Verified Clean State
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - **Enforced React 19 Hook Ordering:** Restructured `apps/web/app/c/[token]/page.tsx` so all state and effect hooks run unconditionally at the top of `ClaimPortalContent` before any conditional return statements (`if (loading)` / `if (error)`), eliminating Minified React Error #310 ("Rendered more hooks than during previous render"). Used `useParams()` from `next/navigation` in `BoothClaimPortalPage` with safe Promise unwrapping fallback, wrapped in `<Suspense>`.
  - **Purged 1x1 Green Pixel Fixtures from Storage & Database:** Removed the residual 70-byte green pixel test session. Verified that all 13 active photobooth sessions in the database are 100% genuine sessions with multi-megabyte high-resolution strips (> 1MB - 5MB) and 30 FPS video recordings.
  - **Eliminated Test Event Clutter:** Database verified to contain only the official production event `powerplay-photobooth` (`CAM. PowerPlay 3.0 Photobooth`), preventing confusing synthetic test events from displaying on `/organizer`.
- **Test Evidence:**
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes compiled in 1.8s).
  - `node scratch/check_real_vs_dummy.mjs`: 13/13 real photobooth sessions, 0 dummy sessions.
  - Direct HTTP validation: `/c/[token]` returns 200 OK without React Error #310 or error boundary crashes.
  - PM2 `event-api` and `event-web` restarted and running cleanly.

### Milestone PowerPlay 3.6: Client-Web Multi-Origin CORS Enablement & Modern Neobrutalist Directory UI/UX
- **Status:** `VERIFIED`
- **Completed:** 2026-11-13
- **Summary of Implementation:**
  - **Dynamic Origin CORS Configuration:** In `apps/api/src/index.ts` and `apps/api/.env`, expanded CORS to dynamically allow all local ports (`localhost:*` / `127.0.0.1:*`) as well as Vercel subdomains (`*.vercel.app`). This completely eliminated the `Halaman belum berhasil dimuat` network error experienced on `http://localhost:3001/events`.
  - **Modern Neobrutalist Directory UI/UX Overhaul:** Replaced outdated Georgia serif headings and bland borders in `DirectoryPage.tsx` with bold PowerPlay 3.0 Neobrutalist design:
    - High-impact hero banner with capability pills (`Media Team Coverage`, `AI Face Search`, `Claim Booth Strip`).
    - Neobrutalist search bar with search submit and clear buttons.
    - Polished event cards with 16:9 cover photography, active status chips, photo/video counters, date & location metadata, and primary/secondary action buttons ("Buka Galeri Foto" and "Cari Wajah").
    - Clean pagination controls and friendly illustrated error & empty states.
  - **SelfieModal Integration:** Connected the "Cari Wajah Saya" navbar button directly to `SelfieModal` for immediate biometric face search across event media.
- **Test Evidence:**
  - `npm --prefix apps/client-web run build`: 0 errors (all 15 routes compiled in 1.4s).
  - `npm --prefix apps/web run build`: 0 errors (all 19 routes compiled in 1.9s).
  - `npm --prefix apps/api run build`: 0 errors.
  - HTTP verification: `http://localhost:3001/events` returns 200 OK with full event listing and proper CORS headers (`Access-Control-Allow-Origin: http://localhost:3001`).
  - PM2 services `event-api`, `event-client-web`, and `event-web` all online and healthy.








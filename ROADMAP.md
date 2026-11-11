# CAM. — Capture at Moment: Architecture & Evolution Roadmap

> **Status:** Local UI baseline available; production hardening pending; physical kiosk integration unverified  
> **Last Updated:** 6 November 2026  
> **Aesthetic Standards:** CAM. Calm Soft Blue (`#F3F7FC`), Ink Navy (`#223751`), Soft Blue (`#5076AE`). Strict user-friendly copy without exposing technical AI jargon.

---

## Active Antigravity backlog

All items are PLANNED. Follow dependencies and acceptance criteria in [ANTIGRAVITY_HANDOFF.md](ANTIGRAVITY_HANDOFF.md). Start with CAM-P0-01.

| ID | Task | Status |
| --- | --- | --- |
| CAM-P0-01 | Production authentication | IN_PROGRESS |
| CAM-P0-02 | Event ownership and resource permissions | IN_PROGRESS |
| CAM-P0-03 | Retention, durable consent and privacy centre | IN_PROGRESS |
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

See detailed execution plan in [docs/EVENT_PHOTOBOOTH_REFLOW_PLAN.md](docs/EVENT_PHOTOBOOTH_REFLOW_PLAN.md) and task manifest in [EVENT_PHOTOBOOTH_PLAN.json](EVENT_PHOTOBOOTH_PLAN.json).

Earlier architecture sections below describe existing work and design intentions; they do not verify production security or physical kiosk deployment. QR claims remain planned and must not silently enroll faces.

### Completed & Verified Backlog Items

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

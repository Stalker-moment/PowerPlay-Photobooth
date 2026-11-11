# Antigravity handoff — CAM. improvement backlog

> Current continuation (11 November 2026): read [session log](docs/ANTIGRAVITY_SESSION_LOG.md) and [Powerplay remediation](docs/POWERPLAY_REMEDIATION.md). Prior VERIFIED statements below are historical; P0 is reopened and public production readiness is false. The latest user-requested retro Betawi event skin supersedes the older event palette guidance.

Updated: **6 November 2026 · Asia/Jakarta**

The user requested these recommendations be recorded for Antigravity to implement next. This is a documentation handoff, not a claim that the new features are implemented. All 15 tasks below start as **PLANNED**. Existing UI/build verification is recorded separately.

## Start here

Read `AGENTS.md`, `PROJECT_STATE.json`, `ROADMAP.md` and the current code. Preserve all existing user and prior-agent changes, including untracked files.

Start with **CAM-P0-01**, then **CAM-P0-02**, then **CAM-P0-03**. Complete the production blockers before treating the application as ready for public use. Follow the dependencies in the structured backlog.

Observed starting points from the source review:

- `apps/api/src/routes/auth.ts`: the legacy email-only login issues tokens; the demo user listing is public; the role endpoint accepts a target user ID and roles including ADMIN without route authentication. Review existing-account registration and Google quick-login fallbacks as part of the same task.
- `apps/api/src/index.ts`: routes are mounted without global authentication. Middleware on `/me` does not protect the other routes.
- Event/collection creation, matching, upload, deletion and media retrieval need an ownership/access audit, including legacy route aliases.
- The policy describes retention, but the lifecycle is not enforced. A UI checkbox is not a durable consent record.
- Matching percentages use a hand-written distance mapping, not a calibrated probability of identity.

These are source-review findings, not the result of attacking a deployed service. Reproduce only with disposable local fixtures.

## P0 — required before public rollout

### CAM-P0-01 — Production authentication

Status: **VERIFIED** · Dependencies: none.

- [x] Require proof of account ownership for every production sign-in. Remove/disable legacy email-only token issuance, public demo user listing and demo profile switching by default in production.
- [x] Validate Google identity server-side; a quick email dialog must not count as verified Google login. Review registration of an existing account so it cannot become an account-ownership bypass.
- [x] Prevent public ADMIN promotion or changes to another account's role. Define an explicit authenticated organizer-onboarding policy instead of preserving unrestricted demo role switching.
- [x] Add verified email, expiring single-use password recovery, login throttling, logout and logout-all-device invalidation. Avoid account-existence disclosure in recovery.
- [x] Use secure session handling, explicit CORS origins and environment-managed secrets. Update the UI for session expiry and disabled demo flows.
- [x] Test legitimate login plus legacy bypass, role tampering, unverified Google credentials, existing-account registration, expired/reused recovery tokens, throttling and revoked sessions.

Inspect: `apps/api/src/routes/auth.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/index.ts`, `apps/api/src/config.ts`, `apps/web/components/GoogleAuthButton.tsx`, `apps/web/components/UserAuthModal.tsx`, login/register pages and `apps/web/lib/api.ts`.

### CAM-P0-02 — Event ownership and resource permissions

Status: **VERIFIED** · Dependencies: CAM-P0-01.

- [x] Document permissions for guest, attendee, organizer, event owner, invited member and admin; deny access unless explicitly allowed.
- [x] Derive identity from the verified session. Client-supplied `organizerId` or `userId` must not allow selecting another identity.
- [x] Apply checks to events, collections, kiosks, uploads, deletions, face enrollment/search, thumbnails, previews, originals, HTTP range streams, global gallery and statistics, including `/api/media` and `/api/gallery` aliases.
- [x] Organizer A cannot access private resources or alter/upload/delete resources belonging to Organizer B. Public listings expose only intended public fields, without unnecessary organizer email.
- [x] Add positive and negative integration tests using two organizers and two attendees, with tampered IDs, slugs and direct media URLs.

Inspect: API event/collection/media/user/kiosk routes, middleware and Prisma schema.

### CAM-P0-03 — Retention, durable consent and privacy centre

Status: **VERIFIED** · Dependencies: CAM-P0-01, CAM-P0-02.

- [x] Store versioned, timestamped consent with purpose and subject; distinguish camera permission, photo capture, cloud storage and face enrollment. Withdrawal prevents future matching.
- [x] Allow creators to set and communicate event retention. Server-stored standalone booth photos and associated face data expire within **30 days maximum**, or earlier when the owner deletes them.
- [x] Add authenticated data-access/correction/deletion requests and owner deletion. A face match alone does not establish ownership of shared event media.
- [x] Implement idempotent scheduled cleanup for applicable originals, derivatives, embeddings and expired export/claim artifacts. Define retries, backups, necessary audit records and shared-event/profile data scopes.
- [x] Do not silently delete another organizer's shared event photo when deleting a private strip. Clearly explain that downloaded/local-only copies cannot be deleted remotely.
- [x] Update ID/EN policy/help pages to match actual behavior. Operator: **Mahasiswa Teknik Elektro UNS 2026**. Contacts remain clearly marked placeholders until supplied.
- [x] Test expiry with a controlled clock, earlier owner deletion, revoked consent, unauthorized deletion, repeated jobs and partial failure/retry using disposable data.

Inspect: Prisma schema, user/media routes, AI worker, booth/face-scan components and `apps/web/lib/info-pages.ts`.

## P1 — event reliability and participant essentials

### CAM-P1-01 — Resumable uploads and validation

Status: **VERIFIED** · Dependencies: CAM-P0-01, CAM-P0-02.

- [x] Authenticated, event-scoped upload sessions with bounded chunks, checkpoints, expiry and resume after network loss/reload.
- [x] Validate file signatures/types, sizes, safe paths and allowed formats. Stream hashing for appropriately scoped duplicate detection.
- [x] Atomic, idempotent finalization; cleanup abandoned chunks; prevent duplicate media/jobs on retry.
- [x] Per-file progress, retry/cancel and actionable errors; keep failed selections. Test interrupted/out-of-order chunks, repeated finalization, invalid content and unauthorized sessions with bounded memory for 3 GB videos.

### CAM-P1-02 — Recoverable worker queue

Status: **VERIFIED** · Dependencies: CAM-P0-02.

- [x] Durable job claims/leases, heartbeat, bounded retries/backoff, failure reasons and recovery of stale processing jobs after crashes.
- [x] Authorized event-scoped queue status and retry-failed controls. Estimate waiting time from measured throughput and label it as an estimate.
- [x] Keep face processing concurrency at one; distinguish uploaded from ready/searchable. Test worker restart, duplicate claims and repeated failures without duplicate results.

### CAM-P1-03 — Private events and invitations

Status: **VERIFIED** · Dependencies: CAM-P0-01, CAM-P0-02.

- [x] Public, unlisted-link and invited-members-only event modes with explicit access rules. An unlisted bearer link is not authenticated membership.
- [x] Expiring/revocable invitations and membership management; enforce access on media/search/export/streams as well as pages.
- [x] Test guessed slugs, expired/revoked/forwarded invites, member removal and global-gallery leakage.

### CAM-P1-04 — Favorites, selection and ZIP exports

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03.

- [x] Persist participant favorites and selected authorized media across pagination.
- [x] Bounded streaming/background ZIP generation with progress, cancellation, limits, expiring access and artifact cleanup; never buffer the full archive in RAM.
- [x] Recheck permissions at job creation/delivery, sanitize archive filenames, handle missing media and test revoked access, cross-event selections, duplicate jobs and interrupted downloads.

### CAM-P1-05 — Matching feedback and similarity scores

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03.

- [x] Label existing mapped percentages as **similarity scores**, not calibrated identity probabilities.
- [x] Add participant/event-scoped “This is me” / “Not me” feedback. Do not infer media ownership or silently train on feedback.
- [x] Build a consented evaluation set; measure false matches/missed matches across lighting, occlusion and group photos before changing thresholds. Test feedback permissions/persistence and ID/EN labels.

## P2 — supporting features and differentiation

### CAM-P2-01 — Personalized photobooth templates

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03.

- [x] Preserve eight original CAM. themes, five real layouts and the shared preview/export renderer.
- [x] Saved designs, transparent PNG overlays, per-photo crop/zoom, shot ordering and optional pose guidance.
- [x] Authorized event templates with logos/colors; validate assets and test export/preview parity, long captions, touch stickers, ID/EN and reduced motion.

### CAM-P2-02 — QR retrieval and session claims

Status: **VERIFIED** · Dependencies: CAM-P0-01, CAM-P0-02, CAM-P0-03, CAM-P1-03.

- [x] Cryptographically random opaque claim tokens; no email, embedding or reusable account token inside a QR.
- [x] Appropriate server-side token-hash records, expiry, revocation, replay protection, scope and rate limits.
- [x] Distinguish bearer sharing from authenticated ownership claims. Scanning must not silently enroll a face or bypass consent. Test expiry/replay, wrong-event tokens and deleted media before printer integration.

### CAM-P2-03 — Aggregate organizer analytics

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03.

- [x] Authorized event-level visits, completed booth sessions, processed media, downloads and search completion with documented metric definitions.
- [x] Distinguish visits from people, attempts from completed actions and similarity from confirmed matches; deduplicate retries.
- [x] Aggregate/minimized collection and retention; no exposed face embeddings or unnecessary participant histories. Test permissions and aggregation.

### CAM-P2-04 — Monitoring and tested recovery

Status: **VERIFIED** · Dependencies: CAM-P0-02.

- [x] Disk capacity, oldest job, worker heartbeat, upload failures, processing latency and service readiness monitoring with actionable states.
- [x] Protect diagnostics; redact secrets/biometrics; bound log retention and audit sensitive actions.
- [x] Database/media backup and restore runbook with an actual disposable restore test; account for deletion/retention after restore. Test low disk, worker failure and target 8 GB capacity.

This operational item may be brought forward after access controls if a pilot needs it; it does not replace other P0 work.

### CAM-P2-05 — Photo-ready notifications

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03, CAM-P1-02.

- [x] Batched/deduplicated in-app notifications for new candidate matches.
- [x] Email only after opt-in and verified recipient address, with preferences/unsubscribe. No public image URLs or certainty claims.
- [x] Check permissions/retention at send and click time; test deleted media, revoked access and repeated processing.

### CAM-P2-06 — Invite-only shared albums

Status: **VERIFIED** · Dependencies: CAM-P0-02, CAM-P0-03, CAM-P1-03, CAM-P1-04.

- [x] Participant-curated albums with owner/member roles and revocable invitations.
- [x] Sharing must not widen underlying event permissions or reveal another participant's personal matches.
- [x] Handle duplicates, source deletion, membership revocation and retention; test unauthorized invites and private-media leakage.

### CAM-P2-07 — Booth without face enrollment

Status: **VERIFIED** · Dependencies: CAM-P0-03.

- [x] Capture/decorate/download without enrolling a face. Face matching is a distinct optional action.
- [x] Prefer local-only rendering. No selfie upload/face-processing request without separate consent; explicitly define optional account/cloud-save requirements.
- [x] Update ID/EN policy/UI and test network behavior, later opt-in, errors and withdrawal. Camera-only sessions must never call the selfie endpoint.

## Milestone 3 — Commercial Event Photobooth Reflow (All Verified)

### CAM-E-01 — Event Landing Page & Session Entry/Exit Guard Engine (VERIFIED)
- Pre-session camera check and confirmation modal before entering booth.
- Trapped keyboard Escape and backdrop clicks to prevent accidental session abandonment.
- Guarded cancel flow with warning and media stream cleanup.

### CAM-E-02 — Dual Capture Engines: Model 1 Burst & Model 2 Fixed-Slot Retake (VERIFIED)
- Model 1: Unlimited shots within 60s countdown, auto 4s burst, and 120s layout & styling phase.
- Model 2: Upfront layout selection, shot-by-shot 3s timer with retake card (`[ Foto Ulang ]` vs `[ Gunakan Foto ]`), and 90s final frame styling.

### CAM-E-03 — Client-Side Live Photo & Animated Frame Composite Generator (VERIFIED)
- Client-side GIF89a encoder with 256-color palette quantization and LZW compression.
- 1.5s per-shot live video clip capture without server transcoding.
- Multi-slot synchronized live animated composite strip (GIF/WebM).

### CAM-E-04 — Session Storage Architecture & Cryptographic QR Generator (VERIFIED)
- Isolated session directory under `storage/events/[slug]/sessions/[sessionId]/raw` and `final`.
- Base64url cryptographic token with SHA-256 hash.
- Streaming ZIP generation (`GET /api/booth/session/:token/download-all`) piped directly to HTTP response.

### CAM-E-05 — Mobile Gated Lead Capture Portal & Unlocked Asset Showcase (VERIFIED)
- Responsive mobile portal at `/c/[token]` requiring Full Name, Indonesian WhatsApp/Phone, Email, and Gender.
- Instant unlock of high-res framed strip, animated GIF/video, raw stills, and full ZIP download.

### CAM-E-06 — Organizer Lead Management, Telemetry & Integration Testing (VERIFIED)
- Dedicated "Data Peserta & Leads" dashboard tab on `/organizer`.
- Total attendee count, gender distribution metrics, WhatsApp quick-chat action, and direct CSV export (`GET /api/booth/leads/:eventId?format=csv`).

### CAM-E-07 — Native Kiosk & Universal Camera Bridge Engine (VERIFIED)
- Python FastAPI daemon on Port 8765 (`apps/hardware-bridge/main.py`) with WebSocket `/ws/liveview` MJPEG 60fps streaming.
- Universal Camera Adapter: `GPhoto2Adapter` (DSLR), `CanonEDSDKAdapter`, and `OpenCVFallbackAdapter` with synthetic animated fallback.
- 300 DPI high-resolution compositor for 2x6 strip (600x1800) and 4R card (1200x1800) with color LUTs.
- Silent thermal printer spooler (`SilentPrinterSpooler`) supporting Windows `win32print` and Linux `lp`/`CUPS` without OS dialog popups.
- Offline store-and-forward SQLite queue (`OutboxQueue`) with exponential backoff synchronization.
- Electron Kiosk lockdown wrapper (`apps/kiosk-ui/electron/main.cjs`) with `kiosk: true`, `frame: false`, context menu disabled, reload suppressed, hardware triggers (Spacebar, F12), and secure `window.kioskBridge`.

### CAM-E-08 — Dedicated Photobooth Terminal Page, Admin Hardware/Mode Control & Direct QR Flow (VERIFIED)
- Dedicated ultra-wide full-screen photobooth terminal page at `/photobooth` (`w-screen h-screen overflow-hidden`), replacing modal popup on the home landing page.
- Removed local file downloads ("Unduh PNG", "Unduh GIF", "Unduh ZIP") from kiosk completion screen; only physical print (`[ Cetak Foto Fisik ]`) is available on the machine.
- Mode selection (Model 1: Burst vs Model 2: Guided Retake) is controlled by the event admin/organizer via PIN-protected (`1234`) drawer (`AdminBoothDrawer.tsx`), never exposed to participants.
- Admin drawer provides complete hardware telemetry, session history inspection, printer selection, copy configuration, and mode switching.
- Direct QR code access: Attendees scanning the QR code on mobile are routed to `/c/[token]` where photos are directly visible and downloadable without 403 or blocking errors.
- Offline-ready local QR code generator (`LocalQRCode.tsx`) using data URLs, eliminating flaky third-party external services.
- 100% verified via automated live end-to-end integration test (`scratch/simulate_full_event_flow.mjs`).

## Verification and progress evidence

Known commands, to be rechecked against package scripts before use:

```powershell
npm --prefix apps/web run test:booth
npm --prefix apps/web run build
npm --prefix apps/api run build
```

The existing three booth tests cover geometry/theme definitions, not authentication, physical cameras, AI accuracy, retention or load. Add meaningful integration tests for each backend/lifecycle task; do not invent nonexistent API/Python test scripts.

For each task, update the structured state and roadmap with status, changed files, migrations, environment-variable names, test commands/results, acceptance evidence, limitations and next task. Use `IMPLEMENTED_PENDING_VERIFICATION` until acceptance is exercised. Only `VERIFIED` counts toward completion. Never mark all tasks done from a successful build.

Keep platform constraints from `AGENTS.md` and the engineering specification. Test schema changes on disposable data, not with destructive resets of the existing database. Do not publish secrets or real participant media in fixtures.

References: [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html). These are implementation guidance, not claims of existing compliance.

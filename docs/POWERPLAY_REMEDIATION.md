# Powerplay 3.0 remediation

Updated 11 November 2026, Asia/Jakarta. Status: IN_PROGRESS. This is an implementation plan, not a production-readiness claim.

## Platform boundaries

| Platform | Responsibility | Current limit |
| --- | --- | --- |
| Browser booth | Webcam capture, strips, QR handoff | Existing capture flow; session storage still uses base64 payloads and needs bounded streaming redesign |
| Native booth | Electron shell, local camera bridge and Windows printer spooler | Existing adapters are not verified across brands/models; no claim of universal compatibility |
| Participant website | Vercel-hosted pages, QR contact form, event permalink and face search | Asset URLs now resolve to configured backend; hosting not performed |
| Backend | API, authorization, database, media and single face worker on Windows Server 2022 VPS | Local implementation only; full lifecycle/security review and capacity verification remain |
| Admin/operator | Event media uploads, templates, hardware configuration and logs | Server-enforced admin settings and event-scoped history now present; persistence and full management UX remain |

## Current increment

The landing page preserves existing CAM. content with a scoped Powerplay event skin: cream, yellow, teal, pink, blue checks and triangular gigi balang inspired trim. The requested event name appears on landing, page metadata, booth title and default exported caption. This implements a first event treatment; it is not a completed visual redesign of all screens.

QR: metadata contains no participant contacts or asset links before unlock. Individual assets and ZIP delivery require registration, reject revoked/expired claims and use private no-store file responses. Contact submissions are self-reported retrieval records for panitia; they do not verify identity or exclusive ownership. Event owners/admin retain access to lead reports through the authenticated existing endpoint.

Face search: participant name, contact and account email are required server-side for enrollment/event search. The selfie modal asks for these details and explicit consent before opening the camera. It records consent through the existing privacy endpoint. An unavailable face worker returns an error rather than creating random face data. Other enrollment entry points still require UX unification and end-to-end verification.

Administration: global settings require ADMIN; organizer history and print metadata are filtered to owned events. The public default PIN no longer authorizes the web drawer. A hash cannot reconstruct a QR token, so fabricated history QR/thumbnail links were removed. Secure staff media preview remains to implement. Native shell PIN and bridge security need separate review.

## Remaining acceptance work

1. **CAM-P0-01 IN_PROGRESS:** verify email delivery and ownership, configure production secrets, bind Google credentials strictly to the configured client, make password recovery single-use under concurrent requests, validate logout/session expiry and organizer onboarding policy. Header-based recovery token disclosure is fixed and regression-tested.
2. **CAM-P0-02 IN_PROGRESS:** complete authenticated booth operator/session capabilities, finalize idempotency, streaming uploads with quotas and signature checks, direct-media authorization, local bridge pairing/origin checks and event ownership checks across aliases. Current session IDs are longer random capabilities; this alone does not verify lifecycle safety.
3. **CAM-P0-03 IN_PROGRESS:** separate booth contact collection from biometric consent, enforce actual booth retention/deletion and audit revocation, include backup lifecycle, and verify with disposable records and a controlled clock.
4. **PP-GALLERY PLANNED:** private event permalink, required participant details before search across all entry points, event-scoped lead/retrieval report with consent version/time, search states and clear no-match retry. Reuse the existing face worker; retain one processing worker.
5. **PP-NATIVE PLANNED:** enumerate actual detected devices, adapter capability flags for live view/capture, explicit unsupported-model errors, reconnect and disconnect handling, webcam fallback, per-model acceptance matrix. Manufacturer SDK/driver support must be established for each requested camera. Do not list every DSLR/mirrorless as supported.
6. **PP-ADMIN PLANNED:** durable event/station settings, printer selection/test print and status, print retries without duplicate jobs, station pairing, template upload/validation and preview/export parity, event media upload/queue management, scoped audit filters and lead export. Useful additions: disk-space alerts, station health, queue retry, session recovery, retention controls and reprint authorization.
7. **PP-DEPLOY PLANNED:** Vercel web uses NEXT_PUBLIC_API_URL set at build time to the HTTPS VPS API; CORS_ORIGIN must name exact web origins. Windows VPS runs API/DB/media and one face worker behind TLS; never serve storage as an unprotected static directory. Native bridge stays local to booth hardware. Verify restore, network interruptions, uploads, camera/printer and 8 GB resource limits before rollout. No deployment or migration was run in this increment.
8. **PP-DESIGN IMPLEMENTED_PENDING_VERIFICATION:** extend event skin consistently to participant claim/gallery and operator states; original Betawi artwork, mobile/keyboard/reduced-motion browser QA and print previews remain. Preserve CAM. branding and bilingual participant copy.

## Verification

`npm --prefix apps/api run build`; `npm --prefix apps/web run build`; `node --test tests/powerplay-access-regression.test.mjs` (8 tests, isolated HTTP routes with mocked disposable records, no database); `npm run test:booth` (3 geometry checks). Build success is not hardware/security/load/retention acceptance. Existing integration suites target a live database and were not run against participant data.

No migration, new dependency, external publication or real participant fixture was introduced.

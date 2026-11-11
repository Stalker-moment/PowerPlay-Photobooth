# CAM. - engineering specification and agent instructions

Updated: 6 November 2026. The next implementation agent is Antigravity.

## Assignment and source of truth

Read AGENTS.md first, then PROJECT_STATE.json, ANTIGRAVITY_HANDOFF.md and ROADMAP.md. The handoff contains 15 planned tasks with dependencies and acceptance criteria. Start CAM-P0-01, then CAM-P0-02 and CAM-P0-03. No new backlog feature is complete merely because it appears in these documents.

Inspect current source before editing. Preserve existing tracked and untracked changes. The Prisma schema and reviewed migrations are authoritative; documentation snapshots do not define the database. Inspect actual package scripts before running commands. Do not reset the database or use production data for tests.

## Product and design

The platform name is CAM., with the tagline Capture at moment. Preserve the approved calm soft blue palette: background #F3F7FC, primary #223751, accent #5076AE, with current Inter typography. Improve within the current design rather than introducing generic glassmorphism, glowing gradients or a replacement palette.

Support Indonesian and English consistently, including errors, empty states, policies and accessibility labels. Keep controls keyboard accessible, touch friendly and responsive. Respect reduced-motion preferences and avoid animation that blocks capture or navigation. Explain matching in everyday language; never imply a similarity score is a verified probability of identity.

The online photobooth baseline includes eight frame themes, five layouts and a shared preview/export renderer. Extend that renderer rather than creating divergent canvas implementations. Verify preview/export parity, crop geometry, captions and mobile interaction after changes. A sample export does not verify physical camera, printer, AI matching or server capacity.

## Runtime architecture

- apps/web: Next.js App Router and TypeScript, port 3000.
- apps/api: Express and TypeScript with Prisma, port 4000.
- apps/ai-worker: Python FastAPI, InsightFace and ONNX Runtime, port 8000.
- PostgreSQL with pgvector, port 5432; local media storage.
- Physical kiosk integration and secure QR claims remain planned; directory entries are not verified physical deployments.

## 2. Strict Hardware & Resource Constraints (Server: i5 Gen 7, 8GB RAM, CPU/iGPU Only)
**MANDATORY ENGINEERING RULES:**
1. **NO Heavy ML Frameworks:** Never install PyTorch or TensorFlow. Strictly use `insightface` with `onnxruntime` / `onnxruntime-openvino` and the lightweight **`buffalo_s`** model (512-d ArcFace embedding).
2. **NO Synchronous AI Processing on Upload:** Upload endpoints must stream files to disk, generate lightweight WebP thumbnails via `sharp`, and insert a `PENDING` database record. AI face extraction runs asynchronously in a single-threaded Python background worker (`concurrency = 1`).
3. **NO Full-File Memory Buffering:** Videos up to 3GB must be uploaded using chunked streaming or direct file streams (`busboy` / `fs.createWriteStream`).
4. **NO Video Transcoding:** Stream original videos via **HTTP 206 Partial Content (Range Requests)**.
5. **Zero-Disk Video Face Extraction:** Use an **FFmpeg subprocess pipe** (`fps=0.5, scale=640:360`, raw BGR24 stream to `stdout`) limited to `-threads 2`.
6. **No Face Clustering (DBSCAN):** We use **One-Time User Vector Binding**. Store every detected face embedding in `media_faces`, store the user's selfie embedding in `users.face_embedding`, and match them via PostgreSQL `pgvector` Cosine Distance (`<=>`).


## Security, privacy and ownership

P0 is a public-rollout blocker. Review legacy email-only login, public demo listings, role changes, Google fallbacks and account ownership before feature expansion. Enforce resource authorization on the server, including direct media and range requests, using verified identity. Client role toggles and supplied user IDs are not permission boundaries.

Use disposable local fixtures for negative tests. Keep credentials, tokens, face vectors and participant exports out of logs, documentation and committed fixtures. Document environment variable names without secret values. Use reviewed incremental migrations and explain rollback and data impact.

The named operator is Mahasiswa Teknik Elektro UNS 2026. Contact details remain explicit placeholders until supplied. Event retention follows the event creator's policy; standalone photobooth storage is at most 30 days and can end sooner when the photo owner deletes it. Record consent, enforce deletion and describe the actual backup scope before claiming policy enforcement. Local downloaded copies are outside server deletion control.

## Implementation and progress protocol

Follow task dependencies in PROJECT_STATE.json and the detailed acceptance criteria in ANTIGRAVITY_HANDOFF.md. P1 covers uploads, queue recovery, private events, ZIP and matching feedback. P2 covers templates, QR, analytics, operations, notifications, shared albums and booth use without face enrollment.

Use PLANNED, IN_PROGRESS, BLOCKED, IMPLEMENTED_PENDING_VERIFICATION and VERIFIED consistently. After each increment update both state and roadmap with changed files, migrations, environment variable names, test commands and results, remaining limitations and the next task. Never mark a feature verified without evidence or mark production ready while P0 blockers remain.

Known checks include npm run test:booth and npm run build in apps/web, and npm run build in apps/api. These do not replace backend authorization, retention, recovery or hardware tests. Inspect existing scripts and add meaningful integration tests for the task. The current prisma:migrate script uses prisma db push; do not treat it as a safe production migration workflow.

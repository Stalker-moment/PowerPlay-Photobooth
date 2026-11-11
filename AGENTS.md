# CAM. — agent entry point

Read these files before implementation, in this order:

1. `PROJECT_STATE.json` — observed state and the prioritized feature backlog.
2. `ANTIGRAVITY_HANDOFF.md` — next implementation assignment and acceptance criteria.
3. `ROADMAP.md` — milestone order and progress.
4. `AI Agent Specification & Instructions.md` — engineering constraints.

The user requested this handoff for Antigravity. The documentation update itself does not implement the backlog. Start with `CAM-P0-01`; do not mark planned features complete because a screen or policy already exists.

## Working rules

- Preserve the dirty worktree, including untracked user features. Inspect changes before editing; do not reset, clean or restore old files over current work.
- Preserve CAM. branding, the approved soft-blue palette, ID/EN, mobile layouts, keyboard access and reduced motion.
- Keep participant copy understandable; do not expose raw embedding/model/database terminology.
- Source code, package files and `apps/api/prisma/schema.prisma` are authoritative for actual implementation. Historical diagrams and state snapshots are not migration specifications.
- Authentication and event ownership must be enforced on the server for every sensitive operation and media retrieval path. Client role toggles or hidden controls are not access control.
- Test security and lifecycle changes with disposable local fixtures, never with real participants or an external deployment.
- Never copy actual secrets, tokens, biometrics or participant exports into documentation, logs or tests.
- Follow the CPU/RAM limits in the engineering specification. Do not introduce full-video/full-ZIP buffering, heavy ML frameworks, video transcoding or additional face-worker concurrency.
- Use incremental, reviewed schema changes. Do not run destructive database resets or assume a schema push against populated data is safe.

## Progress protocol

For each backlog item, update `PROJECT_STATE.json` and `ROADMAP.md` together:

- `PLANNED`: no implementation claimed.
- `IN_PROGRESS`: actively being implemented.
- `BLOCKED`: record the exact dependency/input needed.
- `IMPLEMENTED_PENDING_VERIFICATION`: code exists, but acceptance is not yet demonstrated.
- `VERIFIED`: all applicable acceptance criteria pass, with recorded evidence.

Record changed files, migrations, environment-variable names, executed test commands/results, limitations and next item. Keep public-production readiness false while P0 blockers remain. Do not treat a local build or the existing photobooth geometry tests as a full security, camera, load or retention test.

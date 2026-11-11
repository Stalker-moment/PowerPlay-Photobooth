# CAM. — Database & Media Backup & Recovery Runbook

Updated: **8 November 2026 · Asia/Jakarta**  
System Operator: **Mahasiswa Teknik Elektro UNS 2026**

---

## 1. Scope & Recovery Objectives

- **Target Hardware Envelope**: Intel Core i5 7th Gen, 8 GB RAM, CPU/iGPU only.
- **RPO (Recovery Point Objective)**: Maximum 24 hours (daily scheduled automated backups).
- **RTO (Recovery Time Objective)**: Under 5 minutes for full database + media index restoration.
- **Data Scope**:
  - PostgreSQL database tables (users, events, media, collections, kiosks, booth_templates, session_claims, event_analytics, match_feedback, consent_records).
  - Storage media directories: `storage/originals/`, `storage/previews/`, `storage/thumbnails/`.
- **Retention & Privacy Invariance**:
  - Restoring an older backup bundle MUST NEVER revive expired items (photos past 30-day booth retention, withdrawn consent records, or expired download tokens).
  - Post-restore retention pruning executes automatically upon completion to ensure compliance.

---

## 2. Backup Execution

### Automated Administrative API
```bash
POST /api/system/backup
Authorization: Bearer <ADMIN_JWT_TOKEN>
```

**Response (201 Created):**
```json
{
  "success": true,
  "message": "System backup created successfully.",
  "backup": {
    "filename": "cam-backup-1762612345000-a1b2c3d4.json",
    "filePath": "c:/MyProject/Face-Event-Galerry/storage/backups/cam-backup-1762612345000-a1b2c3d4.json",
    "fileSize": 45120,
    "checksum": "a1b2c3d4e5f6... (SHA-256)",
    "recordCounts": {
      "users": 15,
      "events": 8,
      "media": 142,
      "boothTemplates": 8,
      "sessionClaims": 25,
      "eventAnalytics": 40
    },
    "createdAt": "2026-11-08T14:35:00.000Z"
  }
}
```

### CLI Backup Command
```powershell
python scripts/backup.py
```

---

## 3. Recovery / Restoration Procedure

### 1. Pre-Restoration Verification
1. Ensure the PostgreSQL service is active:
   ```powershell
   Get-Service -Name postgresql*
   ```
2. Verify the SHA-256 integrity checksum of the backup bundle against corruption:
   ```powershell
   Get-FileHash -Algorithm SHA256 storage/backups/cam-backup-<timestamp>.json
   ```

### 2. Execute Restoration
```bash
POST /api/system/restore
Authorization: Bearer <ADMIN_JWT_TOKEN>
Content-Type: application/json

{
  "backupFilename": "cam-backup-1762612345000-a1b2c3d4.json"
}
```

### 3. Post-Restore Verification Checklist
- [ ] Database connectivity verified via `GET /api/health/ready`.
- [ ] Record count matches backup manifest.
- [ ] Automatic post-restore retention compliance check confirmed (`postRestoreRetentionCleanup`).
- [ ] AI Worker queue state re-synced (`concurrency = 1`).
- [ ] `system_audit_logs` records the `RESTORE_BACKUP` event with actor and timestamp.

---

## 4. Emergency Failover & Recovery Scenarios

### Scenario A: Low Disk Capacity (< 1 GB Free)
1. Query system diagnostics: `GET /api/system/diagnostics`.
2. Inspect directory breakdown:
   - `storage/chunks/`: Delete abandoned chunk files older than 24 hours.
   - `storage/exports/`: Delete expired ZIP download archives.
3. Trigger immediate retention purge:
   ```bash
   POST /api/privacy/cleanup
   Authorization: Bearer <ADMIN_JWT_TOKEN>
   ```

### Scenario B: AI Worker Crash / Deadlock
1. Diagnostics report `aiWorker: "DOWN"` and status `DEGRADED`.
2. Core gallery and photobooth continue operating (graceful degradation).
3. Restart worker daemon:
   ```powershell
   python apps/ai-worker/main.py
   ```
4. Expired job leases automatically return to `PENDING` without duplicate results.

---

## 5. Security & Redaction Standards

All system diagnostics, runbooks, and logs MUST comply with the following zero-leakage invariants:
- **Zero Secrets**: Passwords, `DATABASE_URL` credentials, and `JWT_SECRET` are strictly masked (`[REDACTED]`).
- **Zero Raw Biometrics**: No 512-d ArcFace floating-point embeddings or vector math in diagnostic outputs.
- **Bounded Retention**: Audit logs older than 90 days are automatically purged.


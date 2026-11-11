import sys
import json
import psycopg
import os
from pathlib import Path
from dotenv import load_dotenv

project_root = Path(__file__).resolve().parent.parent
env_file = project_root / ".env"
if env_file.exists():
    load_dotenv(env_file)
else:
    load_dotenv()

raw_url = os.getenv("DATABASE_URL", "postgresql://postgres:TierKun123@localhost:5432/event_gallery?schema=public")
db_url = raw_url.split("?")[0]

action = sys.argv[1]

with psycopg.connect(db_url) as conn:
    with conn.cursor() as cur:
        if action == "claim":
            worker_id = sys.argv[2] if len(sys.argv) > 2 else "test-worker"
            media_id = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] != "None" else None
            if media_id:
                cur.execute("""
                    UPDATE media m
                    SET ai_status = 'PROCESSING',
                        lease_expires_at = NOW() + INTERVAL '2 minutes',
                        locked_by = %s,
                        ai_retries = m.ai_retries + 1,
                        ai_error = NULL
                    WHERE m.id = %s
                    RETURNING m.id, m.type, m.ai_status, m.ai_retries, m.locked_by,
                              m.lease_expires_at > NOW() AS has_valid_lease;
                """, (worker_id, media_id))
            else:
                cur.execute("""
                    WITH claimable AS (
                        SELECT id
                        FROM media
                        WHERE ai_status = 'PENDING'
                        ORDER BY priority ASC, created_at ASC
                        LIMIT 1
                        FOR UPDATE SKIP LOCKED
                    )
                    UPDATE media m
                    SET ai_status = 'PROCESSING',
                        lease_expires_at = NOW() + INTERVAL '2 minutes',
                        locked_by = %s,
                        ai_retries = m.ai_retries + 1,
                        ai_error = NULL
                    FROM claimable
                    WHERE m.id = claimable.id
                    RETURNING m.id, m.type, m.ai_status, m.ai_retries, m.locked_by,
                              m.lease_expires_at > NOW() AS has_valid_lease;
                """, (worker_id,))
            row = cur.fetchone()
            conn.commit()
            if row:
                print(json.dumps({
                    "id": row[0],
                    "type": row[1],
                    "aiStatus": row[2],
                    "aiRetries": row[3],
                    "lockedBy": row[4],
                    "hasValidLease": row[5]
                }))
            else:
                print(json.dumps(None))

        elif action == "simulate_crash":
            media_id = int(sys.argv[2])
            retries = int(sys.argv[3]) if len(sys.argv) > 3 else 1
            cur.execute("""
                UPDATE media
                SET ai_status = 'PROCESSING',
                    lease_expires_at = NOW() - INTERVAL '5 minutes',
                    locked_by = 'crashed-worker-999',
                    ai_retries = %s
                WHERE id = %s
            """, (retries, media_id))
            conn.commit()
            print(json.dumps({"success": True, "mediaId": media_id, "retries": retries}))

        elif action == "recover":
            max_retries = int(sys.argv[2]) if len(sys.argv) > 2 else 3
            # 1. Permanently failed
            cur.execute("""
                UPDATE media
                SET ai_status = 'FAILED',
                    lease_expires_at = NULL,
                    ai_error = 'Worker lease timed out; failed after ' || ai_retries || ' attempt(s)',
                    processed_at = NOW()
                WHERE ai_status = 'PROCESSING'
                  AND lease_expires_at IS NOT NULL
                  AND lease_expires_at < NOW()
                  AND ai_retries >= %s
            """, (max_retries,))
            failed_count = cur.rowcount

            # 2. Re-queued
            cur.execute("""
                UPDATE media
                SET ai_status = 'PENDING',
                    lease_expires_at = NULL,
                    ai_error = 'Recovered stale processing lease; requeued for retry'
                WHERE ai_status = 'PROCESSING'
                  AND lease_expires_at IS NOT NULL
                  AND lease_expires_at < NOW()
                  AND ai_retries < %s
            """, (max_retries,))
            recovered_count = cur.rowcount
            conn.commit()
            print(json.dumps({"failedCount": failed_count, "recoveredCount": recovered_count}))

        elif action == "set_failed":
            media_id = int(sys.argv[2])
            err_msg = sys.argv[3] if len(sys.argv) > 3 else "Simulated error"
            cur.execute("""
                UPDATE media
                SET ai_status = 'FAILED',
                    ai_error = %s,
                    lease_expires_at = NULL,
                    processed_at = NOW()
                WHERE id = %s
            """, (err_msg, media_id))
            conn.commit()
            print(json.dumps({"success": True}))

        elif action == "check_media":
            media_id = int(sys.argv[2])
            cur.execute("""
                SELECT id, ai_status, ai_retries, ai_error,
                       lease_expires_at IS NOT NULL as has_lease,
                       lease_expires_at < NOW() as lease_expired
                FROM media
                WHERE id = %s
            """, (media_id,))
            row = cur.fetchone()
            if row:
                print(json.dumps({
                    "id": row[0],
                    "aiStatus": row[1],
                    "aiRetries": row[2],
                    "aiError": row[3],
                    "hasLease": row[4],
                    "leaseExpired": row[5]
                }))
            else:
                print(json.dumps(None))

        elif action == "check_faces":
            media_id = int(sys.argv[2])
            cur.execute("SELECT COUNT(*) FROM media_faces WHERE media_id = %s", (media_id,))
            count = cur.fetchone()[0]
            print(json.dumps({"mediaId": media_id, "facesCount": count}))

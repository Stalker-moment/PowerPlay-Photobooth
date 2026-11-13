"""
CAM. System Backup CLI Script
Generates a structured, checksummed snapshot of PostgreSQL database tables.
"""
import os
import json
import hashlib
from datetime import datetime, timezone
import psycopg

import os
import json
import hashlib
from datetime import datetime, timezone
import psycopg

# Load DATABASE_URL from .env if available
env_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
default_db_url = "postgresql://postgres:TierKun123@localhost:5432/event_gallery?schema=public"
if os.path.exists(env_path):
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line.startswith("DATABASE_URL="):
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if val:
                        default_db_url = val
                    break
    except Exception:
        pass

DATABASE_URL = os.environ.get("DATABASE_URL", default_db_url)
STORAGE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "storage"))
BACKUPS_DIR = os.path.join(STORAGE_DIR, "backups")

TABLES = [
    "users",
    "events",
    "media",
    "collections",
    "offline_kiosks",
    "booth_templates",
    "session_claims",
    "event_analytics",
    "match_feedback",
    "consent_records",
    "system_audit_logs",
    "notifications",
    "shared_albums",
    "shared_album_members",
    "shared_album_items",
    "shared_album_invitations",
]

def create_backup():
    os.makedirs(BACKUPS_DIR, exist_ok=True)
    print(f"Connecting to database: {DATABASE_URL}")

    data = {}
    record_counts = {}

    clean_url = DATABASE_URL.split("?")[0]
    with psycopg.connect(clean_url) as conn:
        with conn.cursor() as cur:
            for table in TABLES:
                try:
                    cur.execute(f"SELECT * FROM {table}")
                    columns = [desc[0] for desc in cur.description]
                    rows = cur.fetchall()
                    table_rows = []
                    for row in rows:
                        row_dict = {}
                        for col, val in zip(columns, row):
                            if isinstance(val, (datetime,)):
                                row_dict[col] = val.isoformat()
                            elif hasattr(val, '__str__') and not isinstance(val, (int, float, bool, list, dict, type(None))):
                                row_dict[col] = str(val)
                            else:
                                row_dict[col] = val
                        table_rows.append(row_dict)
                    data[table] = table_rows
                    record_counts[table] = len(table_rows)
                    print(f"  [OK] {table}: {len(table_rows)} records")
                except Exception as e:
                    print(f"  [WARN] Failed to query {table}: {e}")
                    data[table] = []
                    record_counts[table] = 0

    serialized = json.dumps(data, sort_keys=True)
    checksum = hashlib.sha256(serialized.encode("utf-8")).hexdigest()

    now_utc = datetime.now(timezone.utc)
    timestamp = int(now_utc.timestamp() * 1000)
    filename = f"cam-backup-{timestamp}-{checksum[:8]}.json"
    filepath = os.path.join(BACKUPS_DIR, filename)

    bundle = {
        "metadata": {
            "version": "1.0",
            "createdAt": now_utc.isoformat(),
            "checksum": checksum,
            "recordCounts": record_counts,
            "sourceEnvironment": os.environ.get("NODE_ENV", "production"),
        },
        "data": data,
    }

    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(bundle, f, indent=2)

    filesize = os.path.getsize(filepath)
    print(f"\nBackup created successfully!")
    print(f"  File: {filepath} ({filesize} bytes)")
    print(f"  SHA-256 Checksum: {checksum}")
    return filepath

if __name__ == "__main__":
    create_backup()

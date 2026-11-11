import psycopg

DATABASE_URL = "postgresql://postgres:TierKun123@localhost:5432/event_gallery"

def migrate():
    conn = psycopg.connect(DATABASE_URL)
    conn.autocommit = True
    with conn.cursor() as cur:
        print("Starting CAM-P0-03 database migration...")

        # 1. Update events table
        cur.execute("ALTER TABLE events ADD COLUMN IF NOT EXISTS retention_days INT DEFAULT 30;")
        cur.execute("ALTER TABLE events ADD COLUMN IF NOT EXISTS retention_policy VARCHAR(50) DEFAULT 'STANDARD_30_DAYS';")
        cur.execute("ALTER TABLE events ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP(3) WITHOUT TIME ZONE;")
        print("events table updated.")

        # 2. Update media table
        cur.execute("ALTER TABLE media ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;")
        cur.execute("ALTER TABLE media ADD COLUMN IF NOT EXISTS is_booth_media BOOLEAN DEFAULT false;")
        cur.execute("ALTER TABLE media ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP(3) WITHOUT TIME ZONE;")
        cur.execute("UPDATE media SET expires_at = created_at + INTERVAL '30 days' WHERE expires_at IS NULL;")
        print("media table updated.")

        # 3. Create consent_records table
        cur.execute("""
        CREATE TABLE IF NOT EXISTS consent_records (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            purpose TEXT NOT NULL,
            version TEXT NOT NULL DEFAULT '2026.1',
            granted BOOLEAN NOT NULL DEFAULT true,
            ip_address TEXT,
            user_agent TEXT,
            granted_at TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            revoked_at TIMESTAMP(3) WITHOUT TIME ZONE
        );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS consent_records_user_id_purpose_idx ON consent_records(user_id, purpose);")
        print("consent_records table ready.")

        # 4. Create retention_audit_logs table
        cur.execute("""
        CREATE TABLE IF NOT EXISTS retention_audit_logs (
            id TEXT PRIMARY KEY,
            action TEXT NOT NULL,
            deleted_count INT NOT NULL DEFAULT 0,
            details TEXT,
            executed_by TEXT,
            created_at TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """)
        print("retention_audit_logs table ready.")

        print("CAM-P0-03 migration completed successfully!")

if __name__ == '__main__':
    migrate()

import psycopg

DATABASE_URL = "postgresql://postgres:TierKun123@localhost:5432/event_gallery"

def migrate():
    conn = psycopg.connect(DATABASE_URL)
    conn.autocommit = True
    with conn.cursor() as cur:
        print("Starting CAM-P1-01 database migration...")

        # 1. Add sha256 to media table
        cur.execute("ALTER TABLE media ADD COLUMN IF NOT EXISTS sha256 VARCHAR(64);")
        cur.execute("CREATE INDEX IF NOT EXISTS media_sha256_idx ON media(sha256);")
        print("media table updated with sha256 column.")

        # 2. Create upload_sessions table
        cur.execute("""
        CREATE TABLE IF NOT EXISTS upload_sessions (
            id TEXT PRIMARY KEY,
            event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            filename TEXT NOT NULL,
            file_size BIGINT NOT NULL,
            mime_type TEXT NOT NULL,
            chunk_size INT NOT NULL DEFAULT 5242880,
            total_chunks INT NOT NULL,
            uploaded_chunks INT[] NOT NULL DEFAULT '{}',
            sha256 VARCHAR(64),
            status TEXT NOT NULL DEFAULT 'INITIATED',
            expires_at TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
            created_at TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS upload_sessions_user_id_idx ON upload_sessions(user_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS upload_sessions_event_id_idx ON upload_sessions(event_id);")
        print("upload_sessions table ready.")

        print("CAM-P1-01 migration completed successfully!")

if __name__ == '__main__':
    migrate()


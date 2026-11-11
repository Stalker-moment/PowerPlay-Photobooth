import psycopg
import os
from pathlib import Path
from dotenv import load_dotenv

env_file = Path(".env")
if env_file.exists():
    load_dotenv(env_file)
else:
    load_dotenv()

raw_url = os.getenv("DATABASE_URL", "postgresql://postgres:TierKun123@localhost:5432/event_gallery?schema=public")
db_url = raw_url.split("?")[0]

print(f"Connecting to database: {db_url}")

with psycopg.connect(db_url) as conn:
    with conn.cursor() as cur:
        print("Creating user_favorites table...")
        cur.execute("""
            CREATE TABLE IF NOT EXISTS user_favorites (
                id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                media_id INT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                CONSTRAINT uniq_user_favorite UNIQUE (user_id, media_id)
            );
            CREATE INDEX IF NOT EXISTS idx_user_favorites ON user_favorites(user_id, created_at);
        """)

        print("Creating export_jobs table...")
        cur.execute("""
            CREATE TABLE IF NOT EXISTS export_jobs (
                id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
                total_items INT NOT NULL DEFAULT 0,
                processed_items INT NOT NULL DEFAULT 0,
                progress INT NOT NULL DEFAULT 0,
                file_path TEXT,
                file_size BIGINT,
                error TEXT,
                expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_export_jobs_user ON export_jobs(user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_export_jobs_status_expires ON export_jobs(status, expires_at);
        """)
        conn.commit()

print("Migration for CAM-P1-04 completed successfully!")


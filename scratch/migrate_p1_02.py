import psycopg
import os
from dotenv import load_dotenv
from pathlib import Path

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
        print("Adding worker queue columns to media table...")
        cur.execute("""
            ALTER TABLE media ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMP WITH TIME ZONE;
            ALTER TABLE media ADD COLUMN IF NOT EXISTS locked_by VARCHAR(100);
            ALTER TABLE media ADD COLUMN IF NOT EXISTS ai_retries INT NOT NULL DEFAULT 0;
            ALTER TABLE media ADD COLUMN IF NOT EXISTS ai_error TEXT;
            ALTER TABLE media ADD COLUMN IF NOT EXISTS processed_at TIMESTAMP WITH TIME ZONE;
        """)

        print("Adding queue performance indices...")
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_media_ai_queue ON media (ai_status, priority, created_at);
            CREATE INDEX IF NOT EXISTS idx_media_lease ON media (ai_status, lease_expires_at);
        """)
        conn.commit()

print("Migration for CAM-P1-02 completed successfully!")


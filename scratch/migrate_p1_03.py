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
        print("Adding access_mode and access_key columns to events...")
        cur.execute("""
            ALTER TABLE events ADD COLUMN IF NOT EXISTS access_mode VARCHAR(30) NOT NULL DEFAULT 'PUBLIC';
            ALTER TABLE events ADD COLUMN IF NOT EXISTS access_key VARCHAR(64);
            UPDATE events SET access_mode = 'INVITED_ONLY' WHERE is_public = false AND access_mode = 'PUBLIC';
        """)

        print("Creating event_invitations table...")
        cur.execute("""
            CREATE TABLE IF NOT EXISTS event_invitations (
                id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
                event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                email VARCHAR(255) NOT NULL,
                role VARCHAR(50) NOT NULL DEFAULT 'MEMBER',
                token_hash VARCHAR(128) NOT NULL UNIQUE,
                status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
                invited_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_invitation_event_email ON event_invitations(event_id, email);
        """)

        print("Creating event_members table...")
        cur.execute("""
            CREATE TABLE IF NOT EXISTS event_members (
                id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
                event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                role VARCHAR(50) NOT NULL DEFAULT 'MEMBER',
                invitation_id TEXT REFERENCES event_invitations(id) ON DELETE SET NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                CONSTRAINT uniq_event_member UNIQUE (event_id, user_id)
            );
        """)
        conn.commit()

print("Migration for CAM-P1-03 completed successfully!")


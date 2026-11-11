import psycopg
import os
import sys

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/event_gallery")

print(f"Connecting to {DATABASE_URL}...")
conn = psycopg.connect(DATABASE_URL, autocommit=True)
cur = conn.cursor()

print("Creating match_feedback table and indexes...")
cur.execute("""
CREATE TABLE IF NOT EXISTS match_feedback (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    event_id VARCHAR(64) REFERENCES events(id) ON DELETE CASCADE,
    feedback VARCHAR(20) NOT NULL CHECK (feedback IN ('CONFIRMED', 'REJECTED')),
    similarity_score INTEGER,
    distance DOUBLE PRECISION,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT uq_match_feedback_user_media UNIQUE (user_id, media_id)
);

CREATE INDEX IF NOT EXISTS idx_match_feedback_user ON match_feedback(user_id);
CREATE INDEX IF NOT EXISTS idx_match_feedback_media ON match_feedback(media_id);
CREATE INDEX IF NOT EXISTS idx_match_feedback_event ON match_feedback(event_id);
""")

print("Verifying schema...")
cur.execute("""
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'match_feedback'
ORDER BY ordinal_position;
""")
cols = cur.fetchall()
for col in cols:
    print(f" - {col[0]}: {col[1]}")

conn.close()
print("Migration completed successfully!")


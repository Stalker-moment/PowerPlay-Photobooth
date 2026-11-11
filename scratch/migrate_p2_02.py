import psycopg
import os

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/event_gallery")

print(f"Connecting to {DATABASE_URL}...")
conn = psycopg.connect(DATABASE_URL, autocommit=True)
cur = conn.cursor()

print("Creating session_claims table and indexes...")
cur.execute("""
CREATE TABLE IF NOT EXISTS session_claims (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    media_id INTEGER REFERENCES media(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    claim_type VARCHAR(30) NOT NULL DEFAULT 'OWNERSHIP_CLAIM',
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    claimed_by_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
    claimed_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_claim_event ON session_claims(event_id);
CREATE INDEX IF NOT EXISTS idx_session_claim_token ON session_claims(token_hash);
CREATE INDEX IF NOT EXISTS idx_session_claim_status_expires ON session_claims(status, expires_at);
""")

print("Verifying session_claims columns...")
cur.execute("""
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'session_claims'
ORDER BY ordinal_position;
""")
cols = cur.fetchall()
for col in cols:
    print(f" - {col[0]}: {col[1]}")

conn.close()
print("CAM-P2-02 migration completed successfully!")


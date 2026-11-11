import psycopg
import os

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/event_gallery")

print(f"Connecting to {DATABASE_URL}...")
conn = psycopg.connect(DATABASE_URL, autocommit=True)
cur = conn.cursor()

print("Creating booth_templates table and indexes...")
cur.execute("""
CREATE TABLE IF NOT EXISTS booth_templates (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    layout VARCHAR(30) NOT NULL DEFAULT '4-cut',
    style VARCHAR(30) NOT NULL DEFAULT 'signature',
    primary_color VARCHAR(20),
    background_color VARCHAR(20),
    text_color VARCHAR(20),
    border_color VARCHAR(20),
    overlay_url TEXT,
    logo_url TEXT,
    custom_title VARCHAR(120),
    custom_subtitle VARCHAR(120),
    pose_guidance JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT uq_booth_template_event UNIQUE (event_id)
);

CREATE INDEX IF NOT EXISTS idx_booth_template_event ON booth_templates(event_id);
""")

print("Verifying booth_templates columns...")
cur.execute("""
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'booth_templates'
ORDER BY ordinal_position;
""")
cols = cur.fetchall()
for col in cols:
    print(f" - {col[0]}: {col[1]}")

conn.close()
print("CAM-P2-01 migration completed successfully!")


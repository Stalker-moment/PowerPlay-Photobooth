import psycopg
import os

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/event_gallery")

print(f"Connecting to {DATABASE_URL}...")
conn = psycopg.connect(DATABASE_URL, autocommit=True)
cur = conn.cursor()

print("Creating event_analytics table and indexes...")
cur.execute("""
CREATE TABLE IF NOT EXISTS event_analytics (
    id VARCHAR(64) PRIMARY KEY,
    event_id VARCHAR(64) NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    metric_date DATE NOT NULL DEFAULT CURRENT_DATE,
    metric_name VARCHAR(50) NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT uq_event_metric_date UNIQUE (event_id, metric_date, metric_name)
);

CREATE INDEX IF NOT EXISTS idx_event_analytics_event ON event_analytics(event_id, metric_date);
""")

print("Verifying event_analytics columns...")
cur.execute("""
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'event_analytics'
ORDER BY ordinal_position;
""")
cols = cur.fetchall()
for col in cols:
    print(f" - {col[0]}: {col[1]}")

conn.close()
print("CAM-P2-03 migration completed successfully!")


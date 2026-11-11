import psycopg

DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/event_gallery"

def migrate():
    print("Connecting to PostgreSQL...")
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            print("Adding notification columns to users table...")
            cur.execute("""
                ALTER TABLE users 
                ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN DEFAULT FALSE NOT NULL,
                ADD COLUMN IF NOT EXISTS unsubscribe_token VARCHAR(64) UNIQUE;
            """)

            print("Creating notifications table...")
            cur.execute("""
                CREATE TABLE IF NOT EXISTS notifications (
                    id VARCHAR(36) PRIMARY KEY,
                    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    event_id VARCHAR(36) REFERENCES events(id) ON DELETE CASCADE,
                    type VARCHAR(50) DEFAULT 'PHOTO_MATCH_BATCH' NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    message TEXT NOT NULL,
                    media_ids INTEGER[] DEFAULT '{}'::INTEGER[] NOT NULL,
                    metadata JSONB,
                    is_read BOOLEAN DEFAULT FALSE NOT NULL,
                    read_at TIMESTAMP WITH TIME ZONE,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
                );
            """)

            print("Creating indexes on notifications...")
            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_notification_user_read 
                ON notifications(user_id, is_read);
            """)
            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_notification_user_event 
                ON notifications(user_id, event_id);
            """)

            conn.commit()
            print("Migration completed successfully.")

if __name__ == '__main__':
    migrate()


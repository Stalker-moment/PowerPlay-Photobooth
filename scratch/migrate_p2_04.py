import psycopg

DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/event_gallery"

def migrate():
    print("Connecting to PostgreSQL...")
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            print("Creating system_audit_logs table...")
            cur.execute("""
                CREATE TABLE IF NOT EXISTS system_audit_logs (
                    id VARCHAR(36) PRIMARY KEY,
                    action VARCHAR(100) NOT NULL,
                    user_id VARCHAR(36),
                    user_email VARCHAR(255),
                    ip_address VARCHAR(100),
                    details JSONB,
                    status VARCHAR(50) DEFAULT 'SUCCESS' NOT NULL,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
                );
            """)

            print("Creating indexes on system_audit_logs...")
            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_audit_log_action_created 
                ON system_audit_logs(action, created_at);
            """)
            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_audit_log_user_created 
                ON system_audit_logs(user_id, created_at);
            """)
            
            conn.commit()
            print("Migration completed successfully.")

if __name__ == '__main__':
    migrate()

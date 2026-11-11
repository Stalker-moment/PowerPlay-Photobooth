import psycopg

conn = psycopg.connect('postgresql://postgres:TierKun123@localhost:5432/event_gallery')
cur = conn.cursor()

print("Applying rich user profile columns to users table...")
cur.execute("""
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS phone_number VARCHAR(32),
    ADD COLUMN IF NOT EXISTS gender VARCHAR(20),
    ADD COLUMN IF NOT EXISTS date_of_birth TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS bio TEXT;
""")

conn.commit()
print("Migration applied successfully!")
cur.execute("""
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'users' AND column_name IN ('phone_number', 'gender', 'date_of_birth', 'bio');
""")
for row in cur.fetchall():
    print(f"  Column: {row[0]} ({row[1]})")

conn.close()


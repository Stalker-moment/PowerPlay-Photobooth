import psycopg
import bcrypt
import os
import shutil

print("1. Connecting to PostgreSQL event_gallery...")
conn = psycopg.connect('postgresql://postgres:TierKun123@localhost:5432/event_gallery')
cur = conn.cursor()

tables_to_truncate = [
    "notifications",
    "shared_album_invitations",
    "shared_album_items",
    "shared_album_members",
    "shared_albums",
    "session_claims",
    "match_feedback",
    "export_jobs",
    "user_favorites",
    "event_invitations",
    "event_members",
    "event_analytics",
    "booth_templates",
    "media_faces",
    "media",
    "upload_sessions",
    "events",
    "collections",
    "consent_records",
    "password_reset_tokens",
    "retention_audit_logs",
    "system_audit_logs",
    "users"
]

print("2. Truncating test dynamic data tables with CASCADE...")
for table in tables_to_truncate:
    try:
        cur.execute(f'TRUNCATE TABLE "{table}" CASCADE;')
    except Exception as e:
        print(f"  Note on {table}: {e}")
conn.commit()

print("3. Ensuring offline kiosks remain active...")
cur.execute("SELECT count(*) FROM offline_kiosks;")
kiosk_count = cur.fetchone()[0]
if kiosk_count == 0:
    cur.execute("""
        INSERT INTO offline_kiosks (id, name, city, address, status, description, latitude, longitude)
        VALUES 
        ('kiosk-gi-jakarta', 'Grand Indonesia West Mall Lt. 3', 'Jakarta', 'Jl. M.H. Thamrin No.1, Jakarta Pusat', 'ACTIVE', 'CAM. Pro Kiosk with DSLR & High-Speed Printer', -6.1950, 106.8209),
        ('kiosk-pvj-bandung', 'Paris Van Java Glamour Level', 'Bandung', 'Jl. Sukajadi No.131-139, Bandung', 'ACTIVE', 'CAM. Pro Kiosk with Studio Lighting & Instant Print', -6.8894, 107.5960),
        ('kiosk-tp-surabaya', 'Tunjungan Plaza 6', 'Surabaya', 'Jl. Embong Malang No.7-21, Surabaya', 'COMING_SOON', 'Opening soon in Surabaya', -7.2621, 112.7397),
        ('kiosk-pakuwon-jogja', 'Pakuwon Mall Jogja', 'Yogyakarta', 'Jl. Ring Road Utara, Sleman, Yogyakarta', 'COMING_SOON', 'Opening soon in Yogyakarta', -7.7588, 110.3986);
    """)
    conn.commit()

print("4. Seeding clean baseline accounts...")
pw_hash = bcrypt.hashpw(b"password123", bcrypt.gensalt()).decode('utf-8')

cur.execute("""
    INSERT INTO users (id, name, email, password_hash, role, has_scanned_face, is_email_verified, token_version, phone_number, gender, bio)
    VALUES 
    (gen_random_uuid()::text, 'Citra Lestari', 'citra.google@gmail.com', %s, 'ORGANIZER', false, true, 1, '+6281234567890', 'FEMALE', 'Event Photographer & Organizer'),
    (gen_random_uuid()::text, 'Budi Santoso', 'budi.santoso@gmail.com', %s, 'ATTENDEE', false, true, 1, '+6289876543210', 'MALE', 'CAM. Photo Enthusiast');
""", (pw_hash, pw_hash))
conn.commit()

print("5. Cleaning up leftover storage artifacts (chunks, exports)...")
for dir_path in ["storage/chunks", "storage/exports"]:
    if os.path.exists(dir_path):
        for item in os.listdir(dir_path):
            item_path = os.path.join(dir_path, item)
            try:
                if os.path.isfile(item_path):
                    os.unlink(item_path)
                elif os.path.isdir(item_path):
                    shutil.rmtree(item_path)
            except Exception as e:
                print(f"  Note cleaning {item_path}: {e}")

print("6. Verifying clean database state:")
for table in ["users", "events", "collections", "media", "session_claims", "shared_albums", "notifications", "offline_kiosks"]:
    cur.execute(f'SELECT count(*) FROM "{table}";')
    cnt = cur.fetchone()[0]
    print(f"  {table}: {cnt}")

conn.close()
print("Database cleanup completed successfully!")


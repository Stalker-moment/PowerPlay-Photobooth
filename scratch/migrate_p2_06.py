import psycopg

def migrate():
    conn = psycopg.connect("postgresql://postgres:postgres@localhost:5432/event_gallery", autocommit=True)
    cur = conn.cursor()
    print("Beginning migration for CAM-P2-06 (Invite-only shared albums)...")

    # 1. shared_albums table
    cur.execute("""
    CREATE TABLE IF NOT EXISTS shared_albums (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        cover_url TEXT,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """)
    print("[OK] Table shared_albums created or exists.")

    cur.execute("CREATE INDEX IF NOT EXISTS idx_shared_albums_owner ON shared_albums(owner_id);")

    # 2. shared_album_members table
    cur.execute("""
    CREATE TABLE IF NOT EXISTS shared_album_members (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        album_id TEXT NOT NULL REFERENCES shared_albums(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(32) NOT NULL DEFAULT 'VIEWER',
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_album_member UNIQUE (album_id, user_id)
    );
    """)
    print("[OK] Table shared_album_members created or exists.")

    cur.execute("CREATE INDEX IF NOT EXISTS idx_album_members_user ON shared_album_members(user_id);")

    # 3. shared_album_items table
    cur.execute("""
    CREATE TABLE IF NOT EXISTS shared_album_items (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        album_id TEXT NOT NULL REFERENCES shared_albums(id) ON DELETE CASCADE,
        media_id INT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
        added_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_album_media UNIQUE (album_id, media_id)
    );
    """)
    print("[OK] Table shared_album_items created or exists.")

    cur.execute("CREATE INDEX IF NOT EXISTS idx_album_items_album ON shared_album_items(album_id);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_album_items_media ON shared_album_items(media_id);")

    # 4. shared_album_invitations table
    cur.execute("""
    CREATE TABLE IF NOT EXISTS shared_album_invitations (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        album_id TEXT NOT NULL REFERENCES shared_albums(id) ON DELETE CASCADE,
        email VARCHAR(255) NOT NULL,
        role VARCHAR(32) NOT NULL DEFAULT 'VIEWER',
        token_hash VARCHAR(64) NOT NULL UNIQUE,
        status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
        invited_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """)
    print("[OK] Table shared_album_invitations created or exists.")

    cur.execute("CREATE INDEX IF NOT EXISTS idx_album_invites_album_status ON shared_album_invitations(album_id, status);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_album_invites_email ON shared_album_invitations(email);")

    conn.close()
    print("[OK] Migration for CAM-P2-06 completed successfully.")

if __name__ == '__main__':
    migrate()

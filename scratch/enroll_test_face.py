import sys
import psycopg

if len(sys.argv) < 3:
    print("Usage: python scratch/enroll_test_face.py <userId> <mediaId>")
    sys.exit(1)

user_id = sys.argv[1]
media_id = int(sys.argv[2])

vec = "[" + ",".join(["0.04419"] * 512) + "]"

conn = psycopg.connect("postgresql://postgres:postgres@localhost:5432/event_gallery", autocommit=True)
cur = conn.cursor()

# Set face on user
cur.execute(
    "UPDATE users SET has_scanned_face = true, face_embedding = %s::vector WHERE id = %s",
    (vec, user_id)
)

# Insert face on media
cur.execute(
    "INSERT INTO media_faces (media_id, embedding) VALUES (%s, %s::vector)",
    (media_id, vec)
)

# Update media to DONE
cur.execute(
    "UPDATE media SET ai_status = 'DONE' WHERE id = %s",
    (media_id,)
)

conn.close()
print(f"Successfully enrolled face for user {user_id} and indexed media {media_id}")


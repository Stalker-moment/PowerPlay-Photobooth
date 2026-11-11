import psycopg

conn = psycopg.connect('postgresql://postgres:TierKun123@localhost:5432/event_gallery')
cur = conn.cursor()
cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
tables = [r[0] for r in cur.fetchall()]
print("Tables in public schema:")
for t in sorted(tables):
    count = cur.execute(f"SELECT count(*) FROM \"{t}\"").fetchone()[0]
    print(f"  {t}: {count}")
conn.close()


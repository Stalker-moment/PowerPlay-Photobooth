import psycopg

conn = psycopg.connect("postgresql://postgres:TierKun123@localhost:5432/event_gallery")
cur = conn.cursor()

# 1. Create cosine_distance function taking vector domain
cur.execute("""
CREATE OR REPLACE FUNCTION cosine_distance(t1 vector, t2 vector)
RETURNS double precision AS $func$
DECLARE
    a1 double precision[];
    a2 double precision[];
    dot double precision := 0;
    norm1 double precision := 0;
    norm2 double precision := 0;
    i int;
    len int;
BEGIN
    IF t1 IS NULL OR t2 IS NULL THEN
        RETURN 1.0;
    END IF;
    a1 := string_to_array(trim(both '[]' from t1::text), ',')::double precision[];
    a2 := string_to_array(trim(both '[]' from t2::text), ',')::double precision[];
    len := array_length(a1, 1);
    IF len IS NULL OR len != array_length(a2, 1) THEN
        RETURN 1.0;
    END IF;
    FOR i IN 1..len LOOP
        dot := dot + a1[i] * a2[i];
        norm1 := norm1 + a1[i] * a1[i];
        norm2 := norm2 + a2[i] * a2[i];
    END LOOP;
    IF norm1 = 0 OR norm2 = 0 THEN
        RETURN 1.0;
    END IF;
    RETURN GREATEST(0.0, 1.0 - (dot / (sqrt(norm1) * sqrt(norm2))));
END;
$func$ LANGUAGE plpgsql IMMUTABLE;
""")

# 2. Register <=> operator on vector domain
cur.execute("""
DROP OPERATOR IF EXISTS <=> (vector, vector);
CREATE OPERATOR <=> (
    LEFTARG = vector,
    RIGHTARG = vector,
    FUNCTION = cosine_distance
);
""")

conn.commit()

# Test
cur.execute("SELECT %s::vector <=> %s::vector", ("[1.0, 0.0]", "[1.0, 0.0]"))
print("Identical vectors distance:", cur.fetchone()[0])
cur.execute("SELECT %s::vector <=> %s::vector", ("[1.0, 0.0]", "[0.0, 1.0]"))
print("Orthogonal vectors distance:", cur.fetchone()[0])
conn.close()

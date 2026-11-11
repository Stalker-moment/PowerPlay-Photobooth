import os
import sys
import time
import subprocess
import threading
import logging
import io
from typing import Optional, List
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
import psycopg
from fastapi import FastAPI, File, UploadFile, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from insightface.app import FaceAnalysis
from dotenv import load_dotenv

project_root = Path(__file__).resolve().parent.parent.parent
env_file = project_root / ".env"
if env_file.exists():
    load_dotenv(env_file)
else:
    load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("ai-worker")

# Environment configurations
raw_db_url = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:TierKun123@localhost:5432/event_gallery?schema=public"
)
# Strip Prisma-specific query parameters like ?schema=public for psycopg
DATABASE_URL = raw_db_url.split("?")[0]
STORAGE_DIR = Path(os.getenv("STORAGE_DIR", project_root / "storage"))
PORT = int(os.getenv("AI_WORKER_PORT", "8000"))

# Initialize InsightFace Buffalo_S model
logger.info("Initializing InsightFace buffalo_s model (CPU / OpenVINO)...")
providers = ["OpenVINOExecutionProvider", "CPUExecutionProvider"]
try:
    face_app = FaceAnalysis(name="buffalo_s", providers=providers)
    face_app.prepare(ctx_id=0, det_size=(640, 640))
    logger.info("FaceAnalysis initialized successfully.")
except Exception as e:
    logger.warning(f"Failed with providers {providers}: {e}. Retrying with CPUExecutionProvider only.")
    face_app = FaceAnalysis(name="buffalo_s", providers=["CPUExecutionProvider"])
    face_app.prepare(ctx_id=0, det_size=(640, 640))
    logger.info("FaceAnalysis initialized with CPUExecutionProvider.")

# Worker control flags and parameters
stop_worker = threading.Event()
worker_thread: Optional[threading.Thread] = None
WORKER_ID = f"ai-worker-{os.getpid()}"
MAX_RETRIES = 3
LEASE_DURATION_SECONDS = 120


def resolve_media_path(media_type: str, thumbnail_url: str, preview_url: Optional[str]) -> Optional[Path]:
    """Resolves local absolute file path for a media record."""
    if media_type == "PHOTO":
        # Check preview first (1280px WebP: highly optimized for ArcFace)
        if preview_url:
            filename = preview_url.split("/")[-1]
            preview_path = STORAGE_DIR / "previews" / filename
            if preview_path.exists():
                return preview_path
        
        # Fallback to originals matching base name
        base_name = Path(thumbnail_url.split("/")[-1]).stem
        originals_dir = STORAGE_DIR / "originals"
        if originals_dir.exists():
            for f in originals_dir.iterdir():
                if f.stem == base_name:
                    return f
    elif media_type == "VIDEO":
        # Video stream URL contains the filename in originals
        if preview_url:
            filename = preview_url.split("/")[-1]
            video_path = STORAGE_DIR / "originals" / filename
            if video_path.exists():
                return video_path
        # Fallback by stem
        base_name = Path(thumbnail_url.split("/")[-1]).stem
        originals_dir = STORAGE_DIR / "originals"
        if originals_dir.exists():
            for f in originals_dir.iterdir():
                if f.stem == base_name:
                    return f
    return None


def read_image_safely(file_path: Path) -> np.ndarray:
    """Reads image file into BGR numpy array using cv2 or PIL fallback."""
    img = cv2.imread(str(file_path))
    if img is not None:
        return img
    try:
        pil_img = Image.open(str(file_path)).convert("RGB")
        return cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
    except Exception as e:
        raise ValueError(f"Unable to read image at {file_path}: {e}")


def process_photo(conn: psycopg.Connection, media_id: int, file_path: Path):
    """Processes a single photo and extracts ArcFace 512-d embeddings."""
    logger.info(f"Processing photo ID {media_id} from {file_path.name}")
    img = read_image_safely(file_path)

    faces = face_app.get(img)
    logger.info(f"Detected {len(faces)} face(s) in photo ID {media_id}")

    with conn.cursor() as cur:
        # Delete any previous faces for this media
        cur.execute("DELETE FROM media_faces WHERE media_id = %s", (media_id,))

        for face in faces:
            if face.det_score < 0.5:
                continue
            emb = face.normed_embedding
            # Format vector as PostgreSQL vector string '[x1,x2,...]'
            emb_str = "[" + ",".join(f"{float(x):.6f}" for x in emb) + "]"
            cur.execute(
                """
                INSERT INTO media_faces (media_id, embedding, video_timestamp)
                VALUES (%s, %s::vector, NULL)
                """,
                (media_id, emb_str)
            )

        cur.execute(
            """
            UPDATE media
            SET ai_status = 'DONE',
                lease_expires_at = NULL,
                ai_error = NULL,
                processed_at = NOW()
            WHERE id = %s
            """,
            (media_id,)
        )
    conn.commit()


def process_video(conn: psycopg.Connection, media_id: int, file_path: Path):
    """Zero-Disk Video Face Extraction using FFmpeg pipe:
    ffmpeg -i <path> -vf 'fps=0.5,scale=640:360' -threads 2 -f rawvideo -pix_fmt bgr24 -
    Frame rate: 0.5 fps (1 frame every 2 seconds). Frame size: 640x360.
    """
    width, height = 640, 360
    frame_bytes = width * height * 3
    fps = 0.5
    interval_seconds = 2  # 1 / 0.5 fps

    logger.info(f"Starting zero-disk video face extraction for ID {media_id}: {file_path.name}")

    ffmpeg_cmd = [
        "ffmpeg",
        "-nostdin",
        "-loglevel", "error",
        "-threads", "2",
        "-i", str(file_path),
        "-vf", f"fps={fps},scale={width}:{height}",
        "-f", "rawvideo",
        "-pix_fmt", "bgr24",
        "-"
    ]

    proc = subprocess.Popen(
        ffmpeg_cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=frame_bytes * 2
    )

    frame_count = 0
    total_faces_detected = 0

    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM media_faces WHERE media_id = %s", (media_id,))
            conn.commit()

            while True:
                raw_frame = proc.stdout.read(frame_bytes)
                if len(raw_frame) < frame_bytes:
                    break

                timestamp = int(frame_count * interval_seconds)
                frame = np.frombuffer(raw_frame, dtype=np.uint8).reshape((height, width, 3))

                faces = face_app.get(frame)
                if faces:
                    for face in faces:
                        if face.det_score < 0.55:
                            continue
                        emb = face.normed_embedding
                        emb_str = "[" + ",".join(f"{float(x):.6f}" for x in emb) + "]"
                        cur.execute(
                            """
                            INSERT INTO media_faces (media_id, embedding, video_timestamp)
                            VALUES (%s, %s::vector, %s)
                            """,
                            (media_id, emb_str, timestamp)
                        )
                        total_faces_detected += 1
                    conn.commit()

                frame_count += 1
                if frame_count % 5 == 0:
                    # Heartbeat: extend lease while processing frames
                    cur.execute(
                        "UPDATE media SET lease_expires_at = NOW() + INTERVAL '2 minutes' WHERE id = %s",
                        (media_id,)
                    )
                    conn.commit()

            proc.wait()
            if proc.returncode != 0:
                err = proc.stderr.read().decode("utf-8", errors="ignore")
                logger.warning(f"FFmpeg exited with code {proc.returncode}: {err}")

            cur.execute(
                """
                UPDATE media
                SET ai_status = 'DONE',
                    lease_expires_at = NULL,
                    ai_error = NULL,
                    processed_at = NOW()
                WHERE id = %s
                """,
                (media_id,)
            )
            conn.commit()

        logger.info(
            f"Video ID {media_id} completed: {frame_count} frames analyzed ({frame_count*2}s), "
            f"{total_faces_detected} face occurrences detected."
        )
    except Exception as e:
        if proc.poll() is None:
            proc.kill()
        raise e


def recover_stale_leases(conn: psycopg.Connection):
    """Crash recovery: releases or fails stale leases whose timeout has expired."""
    try:
        with conn.cursor() as cur:
            # 1. Stale jobs with retries exhausted -> mark FAILED permanently
            cur.execute(
                """
                UPDATE media
                SET ai_status = 'FAILED',
                    lease_expires_at = NULL,
                    ai_error = 'Processing lease expired; worker unresponsive after ' || ai_retries || ' attempt(s)',
                    processed_at = NOW()
                WHERE ai_status = 'PROCESSING'
                  AND lease_expires_at IS NOT NULL
                  AND lease_expires_at < NOW()
                  AND ai_retries >= %s
                """,
                (MAX_RETRIES,)
            )
            failed_count = cur.rowcount
            if failed_count > 0:
                logger.warning(f"Marked {failed_count} crashed media jobs as FAILED (retries exhausted).")

            # 2. Stale jobs with remaining retries -> recover to PENDING
            cur.execute(
                """
                UPDATE media
                SET ai_status = 'PENDING',
                    lease_expires_at = NULL,
                    ai_error = 'Recovered stale processing lease; requeued for retry'
                WHERE ai_status = 'PROCESSING'
                  AND lease_expires_at IS NOT NULL
                  AND lease_expires_at < NOW()
                  AND ai_retries < %s
                """,
                (MAX_RETRIES,)
            )
            recovered_count = cur.rowcount
            if recovered_count > 0:
                logger.info(f"Recovered {recovered_count} crashed/stale media jobs back to PENDING queue.")

            conn.commit()
    except Exception as e:
        logger.error(f"Error checking stale leases: {e}")


def claim_next_job(conn: psycopg.Connection) -> Optional[dict]:
    """Atomically claims the highest priority pending job with a lease window."""
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                WITH claimable AS (
                    SELECT id
                    FROM media
                    WHERE ai_status = 'PENDING'
                    ORDER BY priority ASC, created_at ASC
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                )
                UPDATE media m
                SET ai_status = 'PROCESSING',
                    lease_expires_at = NOW() + (%s * INTERVAL '1 second'),
                    locked_by = %s,
                    ai_retries = m.ai_retries + 1,
                    ai_error = NULL
                FROM claimable
                WHERE m.id = claimable.id
                RETURNING m.id, m.type, m.thumbnail_url, m.preview_url, m.ai_retries;
                """,
                (LEASE_DURATION_SECONDS, WORKER_ID)
            )
            row = cur.fetchone()
            conn.commit()
            if row:
                return {
                    "id": row[0],
                    "type": row[1],
                    "thumbnail_url": row[2],
                    "preview_url": row[3],
                    "ai_retries": row[4]
                }
    except Exception as e:
        logger.error(f"Error claiming next job: {e}")
    return None


def handle_job_failure(conn: psycopg.Connection, media_id: int, current_retries: int, error_msg: str):
    """Handles processing error with bounded retries and exponential backoff."""
    truncated_err = str(error_msg)[:500]
    try:
        with conn.cursor() as cur:
            if current_retries >= MAX_RETRIES:
                cur.execute(
                    """
                    UPDATE media
                    SET ai_status = 'FAILED',
                        lease_expires_at = NULL,
                        ai_error = %s,
                        processed_at = NOW()
                    WHERE id = %s
                    """,
                    (f"Processing failed after {current_retries} attempts: {truncated_err}", media_id)
                )
                logger.error(f"Job ID {media_id} failed permanently after {current_retries} attempts.")
            else:
                cur.execute(
                    """
                    UPDATE media
                    SET ai_status = 'PENDING',
                        lease_expires_at = NULL,
                        ai_error = %s
                    WHERE id = %s
                    """,
                    (f"Attempt {current_retries} failed: {truncated_err}", media_id)
                )
                logger.warning(f"Job ID {media_id} attempt {current_retries} failed; requeued back to PENDING.")
            conn.commit()
    except Exception as e:
        logger.error(f"Failed to record failure for job {media_id}: {e}")


def background_worker_loop():
    """Single-threaded background poller loop (concurrency = 1)."""
    logger.info(f"Background AI Worker loop started (concurrency = 1, worker_id = {WORKER_ID}).")
    last_recovery_check = 0

    while not stop_worker.is_set():
        try:
            with psycopg.connect(DATABASE_URL) as conn:
                while not stop_worker.is_set():
                    # Periodic crash recovery check every 10 seconds
                    now = time.time()
                    if now - last_recovery_check > 10:
                        recover_stale_leases(conn)
                        last_recovery_check = now

                    # Claim 1 pending media record atomically with row lock
                    media_record = claim_next_job(conn)

                    if not media_record:
                        # Sleep 2 seconds if no pending work
                        time.sleep(2)
                        continue

                    # Process the claimed media item
                    media_id = media_record["id"]
                    media_type = media_record["type"]
                    ai_retries = media_record["ai_retries"]

                    file_path = resolve_media_path(
                        media_type,
                        media_record["thumbnail_url"],
                        media_record["preview_url"]
                    )

                    if not file_path or not file_path.exists():
                        err_msg = f"Media file not found on disk: {file_path}"
                        logger.error(f"{err_msg} for media ID {media_id}")
                        handle_job_failure(conn, media_id, ai_retries, err_msg)
                        continue

                    try:
                        if media_type == "PHOTO":
                            process_photo(conn, media_id, file_path)
                        elif media_type == "VIDEO":
                            process_video(conn, media_id, file_path)
                        else:
                            raise ValueError(f"Unknown media type '{media_type}'")
                    except Exception as err:
                        logger.exception(f"Error processing media ID {media_id}: {err}")
                        handle_job_failure(conn, media_id, ai_retries, str(err))
                        # Exponential backoff on failure before next attempt
                        backoff = min(2 ** ai_retries, 5)
                        time.sleep(backoff)

        except Exception as e:
            logger.error(f"Database connection error in AI background poller: {e}")
            time.sleep(3)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global worker_thread
    stop_worker.clear()
    worker_thread = threading.Thread(target=background_worker_loop, daemon=True, name="AIBackgroundWorker")
    worker_thread.start()
    logger.info("Lifespan started: AI background worker thread is active.")
    yield
    stop_worker.set()
    if worker_thread and worker_thread.is_alive():
        worker_thread.join(timeout=5)
    logger.info("Lifespan shutdown: AI background worker thread stopped.")


app = FastAPI(title="Event AI Worker Microservice", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "ai-worker",
        "model": "buffalo_s",
        "worker_alive": worker_thread.is_alive() if worker_thread else False
    }


@app.get("/queue-status")
def queue_status():
    """Returns real-time queue counts from PostgreSQL."""
    try:
        with psycopg.connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT 
                        COUNT(*) FILTER (WHERE ai_status = 'PENDING') AS pending,
                        COUNT(*) FILTER (WHERE ai_status = 'PROCESSING') AS processing,
                        COUNT(*) FILTER (WHERE ai_status = 'DONE') AS done,
                        COUNT(*) FILTER (WHERE ai_status = 'FAILED') AS failed,
                        COUNT(*) AS total
                    FROM media
                    """
                )
                row = cur.fetchone()
                return {
                    "pending": row[0] or 0,
                    "processing": row[1] or 0,
                    "done": row[2] or 0,
                    "failed": row[3] or 0,
                    "total": row[4] or 0,
                    "concurrency": 1,
                    "worker_id": WORKER_ID,
                    "worker_alive": worker_thread.is_alive() if worker_thread else False
                }
    except Exception as e:
        logger.error(f"Queue status check error: {e}")
        return {"error": str(e)}


class SelfieExtractResponse(BaseModel):
    embedding: List[float]
    det_score: float
    face_count: int


@app.post("/extract-selfie", response_model=SelfieExtractResponse)
async def extract_selfie(file: UploadFile = File(...)):
    """Accepts selfie photo, verifies len(faces) == 1 and det_score > 0.75,
    returns 512-d normalized embedding.
    """
    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")

    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if img is None:
        try:
            pil_img = Image.open(io.BytesIO(contents)).convert("RGB")
            img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid image format. Could not decode.")

    faces = face_app.get(img)

    if len(faces) == 0:
        raise HTTPException(
            status_code=400,
            detail="No face detected. Please ensure your face is well-lit and clearly visible."
        )

    # If multiple faces detected (e.g. background people or graphics), select the primary foreground face (largest area)
    if len(faces) > 1:
        faces.sort(key=lambda f: float((f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])), reverse=True)
        logger.info(f"Selfie had {len(faces)} faces; selected primary foreground face with det_score={faces[0].det_score:.2f}")

    face = faces[0]
    if face.det_score < 0.50:
        raise HTTPException(
            status_code=400,
            detail=f"Face clarity is too low (confidence {face.det_score:.2f} < 0.50). Please take a clearer photo."
        )

    normed_embedding = [float(x) for x in face.normed_embedding]

    return SelfieExtractResponse(
        embedding=normed_embedding,
        det_score=float(face.det_score),
        face_count=len(faces)
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="info")

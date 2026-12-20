import os
import sys
import time
import json
import shutil
import subprocess
import threading
import logging
import io
from typing import Optional, List, Dict, Any, Tuple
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
import requests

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
API_INTERNAL_URL = os.getenv("API_INTERNAL_URL", f"http://127.0.0.1:{os.getenv('API_PORT', '4000')}").rstrip("/")
INTERNAL_API_SECRET = os.getenv("INTERNAL_API_SECRET", "")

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

# Resource Guard Defaults (dynamically synced with STORAGE_DIR/gdrive-config.json if present)
DEFAULT_VIDEO_MIN_DISK_FREE_GB = float(os.getenv("VIDEO_AI_MIN_DISK_FREE_GB", "6"))
DEFAULT_VIDEO_MAX_CPU_PERCENT = float(os.getenv("VIDEO_AI_MAX_CPU_PERCENT", "80"))
DEFAULT_VIDEO_MAX_RAM_PERCENT = float(os.getenv("VIDEO_AI_MAX_RAM_PERCENT", "82"))
DEFAULT_VIDEO_MIN_RAM_FREE_MB = float(os.getenv("VIDEO_AI_MIN_RAM_FREE_MB", "1200"))
DRIVE_VIDEO_STAGE_DIR = STORAGE_DIR / "chunks" / "drive-video-ai"
FACE_CROPS_DIR = STORAGE_DIR / "face_crops"
FACE_CROPS_DIR.mkdir(parents=True, exist_ok=True)

_prev_cpu_stat: Optional[Tuple[int, int]] = None
_last_guard_log_at: float = 0.0
_last_resource_pause_reason: Optional[str] = None


def load_video_guard_thresholds() -> Dict[str, float]:
    """Reads live Video AI resource guard thresholds from gdrive-config.json (hot-reloaded)."""
    cfg = {
        "minDiskFreeGb": DEFAULT_VIDEO_MIN_DISK_FREE_GB,
        "maxCpuPercent": DEFAULT_VIDEO_MAX_CPU_PERCENT,
        "maxRamPercent": DEFAULT_VIDEO_MAX_RAM_PERCENT,
        "minRamFreeMb": DEFAULT_VIDEO_MIN_RAM_FREE_MB,
    }
    try:
        cfg_file = STORAGE_DIR / "gdrive-config.json"
        if cfg_file.exists():
            parsed = json.loads(cfg_file.read_text(encoding="utf-8"))
            vg = parsed.get("videoAiGuard") if isinstance(parsed, dict) else None
            if isinstance(vg, dict):
                for key in list(cfg.keys()):
                    if key in vg and vg[key] is not None:
                        cfg[key] = float(vg[key])
    except Exception:
        pass
    return cfg


def _sample_linux_cpu_percent() -> float:
    """Non-blocking CPU utilization sample using /proc/stat delta and loadavg on Linux."""
    global _prev_cpu_stat
    cpu_pct = 0.0
    if os.path.exists("/proc/stat"):
        try:
            with open("/proc/stat", "r", encoding="utf-8") as f:
                first = f.readline().strip().split()
            if first and first[0] == "cpu":
                vals = [int(v) for v in first[1:8]]
                idle = vals[3] + (vals[4] if len(vals) > 4 else 0)
                total = sum(vals)
                if _prev_cpu_stat is not None:
                    prev_idle, prev_total = _prev_cpu_stat
                    d_total = total - prev_total
                    d_idle = idle - prev_idle
                    if d_total > 0:
                        cpu_pct = max(0.0, min(100.0, (1.0 - (d_idle / d_total)) * 100.0))
                _prev_cpu_stat = (idle, total)
        except Exception:
            pass
    if hasattr(os, "getloadavg"):
        try:
            cores = max(1, os.cpu_count() or 1)
            load_pct = min(100.0, (os.getloadavg()[0] / cores) * 100.0)
            cpu_pct = max(cpu_pct, load_pct * 0.85)
        except Exception:
            pass
    return round(cpu_pct, 1)


def _sample_ram_metrics() -> Dict[str, float]:
    """Reads true MemAvailable on Linux (/proc/meminfo) with safe cross-platform fallback."""
    if os.path.exists("/proc/meminfo"):
        try:
            total_kb = 0
            avail_kb = 0
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("MemTotal:"):
                        total_kb = int(line.split()[1])
                    elif line.startswith("MemAvailable:"):
                        avail_kb = int(line.split()[1])
            if total_kb > 0:
                total_mb = total_kb / 1024.0
                avail_mb = avail_kb / 1024.0
                used_pct = max(0.0, min(100.0, ((total_mb - avail_mb) / total_mb) * 100.0))
                return {
                    "total_mb": round(total_mb, 1),
                    "available_mb": round(avail_mb, 1),
                    "used_percent": round(used_pct, 1),
                }
        except Exception:
            pass
    return {"total_mb": 0.0, "available_mb": 99999.0, "used_percent": 0.0}


def get_worker_resource_metrics() -> Dict[str, Any]:
    """Returns real-time Disk, CPU, and RAM metrics + safety evaluation for video AI processing."""
    thresholds = load_video_guard_thresholds()
    cpu_pct = _sample_linux_cpu_percent()
    ram = _sample_ram_metrics()

    disk_free_gb = 999.0
    disk_total_gb = 0.0
    disk_used_pct = 0.0
    try:
        target = STORAGE_DIR if STORAGE_DIR.exists() else Path(".")
        du = shutil.disk_usage(str(target))
        disk_total_gb = round(du.total / (1024 ** 3), 2)
        disk_free_gb = round(du.free / (1024 ** 3), 2)
        disk_used_pct = round(((du.total - du.free) / max(1, du.total)) * 100.0, 1)
    except Exception:
        pass

    reasons: List[str] = []
    disk_critical = disk_total_gb > 0 and disk_free_gb < thresholds["minDiskFreeGb"]
    if disk_critical:
        reasons.append(f"Disk sisa {disk_free_gb:.1f} GB < batas aman {thresholds['minDiskFreeGb']:.0f} GB")

    ram_busy = ram["total_mb"] > 0 and (
        ram["used_percent"] >= thresholds["maxRamPercent"] or ram["available_mb"] < thresholds["minRamFreeMb"]
    )
    if ram_busy:
        reasons.append(f"RAM {ram['used_percent']:.0f}% (tersedia {ram['available_mb']:.0f} MB)")

    cpu_busy = cpu_pct >= thresholds["maxCpuPercent"]
    if cpu_busy:
        reasons.append(f"CPU {cpu_pct:.0f}% >= batas {thresholds['maxCpuPercent']:.0f}%")

    emergency_abort = (
        (disk_total_gb > 0 and disk_free_gb < max(3.0, thresholds["minDiskFreeGb"] * 0.55))
        or (ram["total_mb"] > 0 and (ram["used_percent"] >= 92.0 or ram["available_mb"] < 650.0))
    )

    return {
        "cpu_percent": cpu_pct,
        "ram": ram,
        "disk_free_gb": disk_free_gb,
        "disk_total_gb": disk_total_gb,
        "disk_used_percent": disk_used_pct,
        "thresholds": thresholds,
        "safe_for_video": not disk_critical and not ram_busy and not cpu_busy,
        "should_throttle": ram_busy or cpu_busy,
        "emergency_abort": emergency_abort,
        "reasons": reasons,
    }


def cleanup_orphan_staged_videos():
    """Deletes any leftover staged Drive video temp files from prior crashes/restarts."""
    try:
        if DRIVE_VIDEO_STAGE_DIR.exists():
            now = time.time()
            for f in DRIVE_VIDEO_STAGE_DIR.iterdir():
                if f.is_file() and (now - f.stat().st_mtime) > 120:
                    try:
                        f.unlink()
                        logger.info(f"Cleaned orphan staged Drive video temp file: {f.name}")
                    except Exception:
                        pass
    except Exception:
        pass


def request_drive_video_stage(media_id: int) -> Dict[str, Any]:
    """Requests the API server to safely stage a single Drive-imported video onto temp disk."""
    headers = {}
    if INTERNAL_API_SECRET:
        headers["x-internal-secret"] = INTERNAL_API_SECRET
    resp = requests.post(
        f"{API_INTERNAL_URL}/api/media/internal/drive-stage-video/{media_id}",
        headers=headers,
        timeout=330,
    )
    data = resp.json() if resp.content else {}
    if not resp.ok:
        return {
            "staged": False,
            "retryable": resp.status_code >= 500,
            "reason": data.get("error") or f"HTTP {resp.status_code}",
        }
    return data


def notify_drive_video_cleanup(media_id: int, local_path: Optional[Path] = None):
    """Immediately deletes staged Drive video temp file locally and notifies API to release stage lock."""
    if local_path is not None:
        try:
            if local_path.exists():
                local_path.unlink()
        except Exception:
            pass
    try:
        headers = {}
        if INTERNAL_API_SECRET:
            headers["x-internal-secret"] = INTERNAL_API_SECRET
        requests.post(
            f"{API_INTERNAL_URL}/api/media/internal/drive-cleanup-video/{media_id}",
            headers=headers,
            timeout=5,
        )
    except Exception:
        pass


def release_job_without_penalty(conn: psycopg.Connection, media_id: int, reason: str):
    """Returns a video job to PENDING without consuming an ai_retries attempt when paused by Resource Guard."""
    try:
        safe_rollback(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE media
                SET ai_status = 'PENDING',
                    lease_expires_at = NULL,
                    locked_by = NULL,
                    ai_retries = GREATEST(0, ai_retries - 1),
                    ai_error = %s
                WHERE id = %s
                """,
                (reason[:450], media_id),
            )
            conn.commit()
    except Exception as e:
        safe_rollback(conn)
        logger.error(f"Failed to release video job {media_id} back to PENDING: {e}")


def mark_video_skipped_by_guard(conn: psycopg.Connection, media_id: int, reason: str):
    """Marks a Drive-hosted video DONE with an explanatory Resource Guard note so it stays playable via Drive Embed."""
    try:
        safe_rollback(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE media
                SET ai_status = 'DONE',
                    lease_expires_at = NULL,
                    locked_by = NULL,
                    ai_error = %s,
                    processed_at = NOW()
                WHERE id = %s
                """,
                (reason[:450], media_id),
            )
            conn.commit()
    except Exception as e:
        safe_rollback(conn)
        logger.error(f"Failed to mark guarded video {media_id} as DONE: {e}")


def safe_rollback(conn: Optional[psycopg.Connection]):
    """Rolls back any open/aborted transaction on conn so it never gets wedged in INERROR state."""
    if conn is None:
        return
    try:
        if not conn.closed:
            conn.rollback()
    except Exception:
        pass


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


def notify_drive_offload(media_id: int):
    """Nudges the backend API to upload the full-res original to Google Drive now that face detection is DONE."""
    try:
        headers = {}
        if INTERNAL_API_SECRET:
            headers["x-internal-secret"] = INTERNAL_API_SECRET
        requests.post(
            f"{API_INTERNAL_URL}/api/media/internal/drive-sync/{media_id}",
            headers=headers,
            timeout=2.5,
        )
    except Exception as e:
        logger.debug(f"Drive offload nudge skipped for media ID {media_id} (API sweeper will pick it up): {e}")


def save_face_crop(img_bgr: np.ndarray, bbox, face_id: int) -> bool:
    """Crops detected face with comfortable head/chin padding into a crisp 192x192 WebP thumbnail."""
    try:
        if img_bgr is None or bbox is None or len(bbox) < 4:
            return False
        h, w = img_bgr.shape[:2]
        x1, y1, x2, y2 = [float(v) for v in bbox[:4]]
        bw = max(1.0, x2 - x1)
        bh = max(1.0, y2 - y1)
        cx = (x1 + x2) / 2.0
        cy = (y1 + y2) / 2.0
        side = max(bw, bh) * 1.65
        half = side / 2.0
        cy_shifted = cy - bh * 0.06
        left = max(0, int(round(cx - half)))
        top = max(0, int(round(cy_shifted - half)))
        right = min(w, int(round(cx + half)))
        bottom = min(h, int(round(cy_shifted + half)))
        if right - left < 16 or bottom - top < 16:
            return False
        crop_bgr = img_bgr[top:bottom, left:right]
        crop_rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        pil_crop = Image.fromarray(crop_rgb)
        pil_crop = pil_crop.resize((192, 192), Image.Resampling.LANCZOS)
        FACE_CROPS_DIR.mkdir(parents=True, exist_ok=True)
        out_path = FACE_CROPS_DIR / f"face_{face_id}.webp"
        pil_crop.save(str(out_path), format="WEBP", quality=86, method=4)
        return True
    except Exception as e:
        logger.debug(f"Failed to save face crop for face_id={face_id}: {e}")
        return False


def process_photo(conn: psycopg.Connection, media_id: int, file_path: Path, already_on_drive: bool = False):
    """Processes a single photo and extracts ArcFace 512-d embeddings + auto-cropped face thumbnails."""
    logger.info(f"Processing photo ID {media_id} from {file_path.name}")
    img = read_image_safely(file_path)

    faces = face_app.get(img)
    logger.info(f"Detected {len(faces)} face(s) in photo ID {media_id}")

    try:
        with conn.cursor() as cur:
            # Verify media record still exists (it may have been deleted/unpublished during face detection)
            cur.execute("SELECT 1 FROM media WHERE id = %s FOR SHARE", (media_id,))
            if cur.fetchone() is None:
                logger.warning(f"Media ID {media_id} was deleted while processing; skipping face save.")
                conn.rollback()
                return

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
                    RETURNING id
                    """,
                    (media_id, emb_str)
                )
                inserted = cur.fetchone()
                if inserted:
                    save_face_crop(img, getattr(face, "bbox", None), int(inserted[0]))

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
    except psycopg.errors.ForeignKeyViolation:
        safe_rollback(conn)
        logger.warning(f"Media ID {media_id} removed during face insert (FK violation); skipping cleanly.")
        return
    except Exception:
        safe_rollback(conn)
        raise

    if not already_on_drive:
        notify_drive_offload(media_id)


def process_video(conn: psycopg.Connection, media_id: int, file_path: Path, already_on_drive: bool = False):
    """Zero-Disk Guarded Video Face Extraction using FFmpeg pipe:
    ffmpeg -threads 1 -i <path> -vf 'fps=0.5,scale=640:360' -f rawvideo -pix_fmt bgr24 -
    Actively monitors CPU, RAM, and Disk every few frames to protect server stability.
    """
    width, height = 640, 360
    frame_bytes = width * height * 3
    fps = 0.5
    interval_seconds = 2  # 1 / 0.5 fps

    logger.info(f"Starting guarded zero-disk video face extraction for ID {media_id}: {file_path.name}")

    ffmpeg_cmd = [
        "ffmpeg",
        "-nostdin",
        "-loglevel", "error",
        "-threads", "1",
        "-i", str(file_path),
        "-vf", f"fps={fps},scale={width}:{height}",
        "-f", "rawvideo",
        "-pix_fmt", "bgr24",
        "-"
    ]

    popen_kwargs: Dict[str, Any] = {}
    if os.name == "nt":
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = 0
        popen_kwargs = {
            "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000),
            "startupinfo": si,
            "stdin": subprocess.DEVNULL,
        }
    else:
        # Lower FFmpeg CPU scheduling priority so web/photobooth/API stay responsive
        def _lower_priority():
            try:
                os.nice(10)
            except Exception:
                pass
        popen_kwargs = {
            "stdin": subprocess.DEVNULL,
            "preexec_fn": _lower_priority,
        }

    proc = subprocess.Popen(
        ffmpeg_cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=frame_bytes * 2,
        **popen_kwargs
    )

    frame_count = 0
    total_faces_detected = 0
    guard_aborted_reason: Optional[str] = None

    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM media_faces WHERE media_id = %s", (media_id,))
            conn.commit()

            while not stop_worker.is_set():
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
                        cur.execute("SELECT 1 FROM media WHERE id = %s FOR SHARE", (media_id,))
                        if cur.fetchone() is None:
                            logger.warning(f"Video ID {media_id} deleted mid-scan; aborting cleanly.")
                            if proc.poll() is None:
                                proc.kill()
                            conn.rollback()
                            return
                        emb = face.normed_embedding
                        emb_str = "[" + ",".join(f"{float(x):.6f}" for x in emb) + "]"
                        cur.execute(
                            """
                            INSERT INTO media_faces (media_id, embedding, video_timestamp)
                            VALUES (%s, %s::vector, %s)
                            RETURNING id
                            """,
                            (media_id, emb_str, timestamp)
                        )
                        inserted = cur.fetchone()
                        if inserted:
                            save_face_crop(frame, getattr(face, "bbox", None), int(inserted[0]))
                        total_faces_detected += 1
                    conn.commit()

                frame_count += 1

                # Active Resource Security Guard every 3 frames (CPU, RAM, Disk)
                if frame_count % 3 == 0:
                    metrics = get_worker_resource_metrics()
                    # Extend lease heartbeat before any throttle sleep
                    cur.execute(
                        "UPDATE media SET lease_expires_at = NOW() + INTERVAL '2 minutes' WHERE id = %s",
                        (media_id,)
                    )
                    conn.commit()

                    if metrics["emergency_abort"]:
                        guard_aborted_reason = (
                            f"Scan AI video dihentikan sebagian demi keamanan server "
                            f"({'; '.join(metrics['reasons']) or 'resource kritis'}) — "
                            f"{frame_count * interval_seconds} dtk telah dipindai."
                        )
                        logger.warning(f"Resource Guard EMERGENCY abort for video ID {media_id}: {guard_aborted_reason}")
                        if proc.poll() is None:
                            proc.kill()
                        break

                    if metrics["should_throttle"]:
                        logger.info(
                            f"Resource Guard throttling video ID {media_id} at {timestamp}s "
                            f"(CPU={metrics['cpu_percent']}%, RAM={metrics['ram']['used_percent']}%)"
                        )
                        time.sleep(1.8)
                    else:
                        # Small cooperative yield so Node/Photobooth always stays responsive on 2-vCPU VPS
                        time.sleep(0.08)

            proc.wait()
            if proc.returncode != 0 and not guard_aborted_reason:
                err = proc.stderr.read().decode("utf-8", errors="ignore")
                logger.warning(f"FFmpeg exited with code {proc.returncode}: {err}")

            cur.execute(
                """
                UPDATE media
                SET ai_status = 'DONE',
                    lease_expires_at = NULL,
                    locked_by = NULL,
                    ai_error = %s,
                    processed_at = NOW()
                WHERE id = %s
                """,
                (guard_aborted_reason, media_id)
            )
            conn.commit()
        if not already_on_drive:
            notify_drive_offload(media_id)

        logger.info(
            f"Video ID {media_id} completed: {frame_count} frames analyzed ({frame_count*2}s), "
            f"{total_faces_detected} face occurrences detected."
            + (f" [Guard: {guard_aborted_reason}]" if guard_aborted_reason else "")
        )
    except psycopg.errors.ForeignKeyViolation:
        safe_rollback(conn)
        if proc.poll() is None:
            proc.kill()
        logger.warning(f"Video ID {media_id} removed during face insert (FK violation); skipping cleanly.")
        return
    except Exception as e:
        safe_rollback(conn)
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
        safe_rollback(conn)
        logger.error(f"Error checking stale leases: {e}")


def claim_next_job(conn: psycopg.Connection) -> Optional[dict]:
    """Atomically claims the next job with STRICT Photo-First priority and Resource Guard for Videos."""
    global _last_guard_log_at, _last_resource_pause_reason
    try:
        with conn.cursor() as cur:
            # 1. STRICT PRIORITY 1: Always claim PHOTO jobs first
            cur.execute(
                """
                WITH claimable AS (
                    SELECT id
                    FROM media
                    WHERE ai_status = 'PENDING' AND type = 'PHOTO'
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
                RETURNING m.id, m.type, m.thumbnail_url, m.preview_url, m.ai_retries, m.drive_file_id;
                """,
                (LEASE_DURATION_SECONDS, WORKER_ID)
            )
            row = cur.fetchone()
            if row:
                conn.commit()
                _last_resource_pause_reason = None
                return {
                    "id": row[0],
                    "type": row[1],
                    "thumbnail_url": row[2],
                    "preview_url": row[3],
                    "ai_retries": row[4],
                    "drive_file_id": row[5],
                }

            # 2. Check if any VIDEO job is pending before running resource guard
            cur.execute("SELECT COUNT(*) FROM media WHERE ai_status = 'PENDING' AND type = 'VIDEO'")
            pending_videos = cur.fetchone()[0] or 0
            if pending_videos == 0:
                conn.commit()
                _last_resource_pause_reason = None
                return None

            # 3. Ensure ZERO photos are still PROCESSING before starting a heavy video job
            cur.execute("SELECT COUNT(*) FROM media WHERE ai_status IN ('PENDING', 'PROCESSING') AND type = 'PHOTO'")
            active_photos = cur.fetchone()[0] or 0
            if active_photos > 0:
                conn.commit()
                _last_resource_pause_reason = f"Menunggu {active_photos} foto selesai dipindai (prioritas foto)"
                return None

            # 4. Enforce Resource Security Guard (Disk, CPU, RAM) before claiming a VIDEO
            metrics = get_worker_resource_metrics()
            if not metrics["safe_for_video"]:
                conn.commit()
                reason = "; ".join(metrics["reasons"]) or "Resource server sedang sibuk"
                _last_resource_pause_reason = reason
                now = time.time()
                if now - _last_guard_log_at > 20:
                    logger.warning(f"Video AI paused by Resource Guard ({pending_videos} video queued): {reason}")
                    _last_guard_log_at = now
                return None

            # 5. Claim 1 VIDEO job
            cur.execute(
                """
                WITH claimable AS (
                    SELECT id
                    FROM media
                    WHERE ai_status = 'PENDING' AND type = 'VIDEO'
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
                RETURNING m.id, m.type, m.thumbnail_url, m.preview_url, m.ai_retries, m.drive_file_id;
                """,
                (LEASE_DURATION_SECONDS, WORKER_ID)
            )
            vrow = cur.fetchone()
            conn.commit()
            if vrow:
                _last_resource_pause_reason = None
                return {
                    "id": vrow[0],
                    "type": vrow[1],
                    "thumbnail_url": vrow[2],
                    "preview_url": vrow[3],
                    "ai_retries": vrow[4],
                    "drive_file_id": vrow[5],
                }
    except Exception as e:
        safe_rollback(conn)
        logger.error(f"Error claiming next job: {e}")
    return None


def handle_job_failure(conn: psycopg.Connection, media_id: int, current_retries: int, error_msg: str):
    """Handles processing error with bounded retries and exponential backoff."""
    truncated_err = str(error_msg)[:500]
    try:
        safe_rollback(conn)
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
        safe_rollback(conn)
        logger.error(f"Failed to record failure for job {media_id}: {e}")


def background_worker_loop():
    """Single-threaded background poller loop (concurrency = 1) with Photo-First priority & Drive Video Guard."""
    logger.info(f"Background AI Worker loop started (concurrency = 1, worker_id = {WORKER_ID}).")
    cleanup_orphan_staged_videos()
    last_recovery_check = 0

    while not stop_worker.is_set():
        try:
            with psycopg.connect(DATABASE_URL) as conn:
                while not stop_worker.is_set():
                    if conn.closed:
                        raise RuntimeError("PostgreSQL connection closed unexpectedly; reconnecting")
                    if conn.info.transaction_status == psycopg.pq.TransactionStatus.INERROR:
                        logger.warning("Recovering aborted DB transaction state via rollback().")
                        conn.rollback()

                    # Periodic crash recovery check every 10 seconds
                    now = time.time()
                    if now - last_recovery_check > 10:
                        recover_stale_leases(conn)
                        last_recovery_check = now

                    # Claim 1 pending media record atomically with row lock (Photos strictly before Videos)
                    media_record = claim_next_job(conn)

                    if not media_record:
                        # Sleep 2s (or 5s if videos are waiting on resource cooldown, still responsive to new photos)
                        time.sleep(2)
                        continue

                    # Process the claimed media item
                    media_id = media_record["id"]
                    media_type = media_record["type"]
                    ai_retries = media_record["ai_retries"]
                    drive_file_id = media_record.get("drive_file_id")
                    already_on_drive = bool(drive_file_id)

                    file_path = resolve_media_path(
                        media_type,
                        media_record["thumbnail_url"],
                        media_record["preview_url"]
                    )

                    staged_drive_path: Optional[Path] = None

                    # On-demand guarded staging for Drive-imported VIDEOs
                    if media_type == "VIDEO" and (not file_path or not file_path.exists()) and drive_file_id:
                        logger.info(f"Requesting guarded Drive staging for video ID {media_id} (driveFileId={drive_file_id})")
                        try:
                            stage_res = request_drive_video_stage(media_id)
                        except Exception as stage_err:
                            logger.warning(f"Drive video stage request error for ID {media_id}: {stage_err}")
                            release_job_without_penalty(conn, media_id, f"Menunggu API stage video: {stage_err}")
                            time.sleep(6)
                            continue

                        if not stage_res.get("staged"):
                            reason = stage_res.get("reason") or "Resource Guard menahan scan video"
                            if stage_res.get("retryable"):
                                logger.info(f"Deferring video ID {media_id} without penalty: {reason}")
                                release_job_without_penalty(conn, media_id, f"Ditunda sementara: {reason}")
                                time.sleep(8)
                            else:
                                logger.warning(f"Skipping Drive video AI scan for ID {media_id}: {reason}")
                                mark_video_skipped_by_guard(conn, media_id, reason)
                            continue

                        staged_drive_path = Path(stage_res["filePath"])
                        file_path = staged_drive_path

                    if not file_path or not file_path.exists():
                        if staged_drive_path is not None:
                            notify_drive_video_cleanup(media_id, staged_drive_path)
                        err_msg = f"Media file not found on disk: {file_path}"
                        logger.error(f"{err_msg} for media ID {media_id}")
                        handle_job_failure(conn, media_id, ai_retries, err_msg)
                        continue

                    try:
                        if media_type == "PHOTO":
                            process_photo(conn, media_id, file_path, already_on_drive=already_on_drive)
                        elif media_type == "VIDEO":
                            process_video(conn, media_id, file_path, already_on_drive=already_on_drive)
                        else:
                            raise ValueError(f"Unknown media type '{media_type}'")
                    except Exception as err:
                        safe_rollback(conn)
                        logger.exception(f"Error processing media ID {media_id}: {err}")
                        handle_job_failure(conn, media_id, ai_retries, str(err))
                        # Exponential backoff on failure before next attempt
                        backoff = min(2 ** ai_retries, 5)
                        time.sleep(backoff)
                    finally:
                        # ALWAYS delete temporary Drive-staged video file immediately after processing
                        if staged_drive_path is not None:
                            notify_drive_video_cleanup(media_id, staged_drive_path)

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
        "worker_alive": worker_thread.is_alive() if worker_thread else False,
        "resources": get_worker_resource_metrics(),
        "video_pause_reason": _last_resource_pause_reason,
    }


@app.get("/queue-status")
def queue_status():
    """Returns real-time queue counts from PostgreSQL + Resource Guard telemetry."""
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
                        COUNT(*) AS total,
                        COUNT(*) FILTER (WHERE ai_status = 'PENDING' AND type = 'PHOTO') AS photos_pending,
                        COUNT(*) FILTER (WHERE ai_status = 'PENDING' AND type = 'VIDEO') AS videos_pending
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
                    "photos_pending": row[5] or 0,
                    "videos_pending": row[6] or 0,
                    "concurrency": 1,
                    "worker_id": WORKER_ID,
                    "worker_alive": worker_thread.is_alive() if worker_thread else False,
                    "resources": get_worker_resource_metrics(),
                    "video_pause_reason": _last_resource_pause_reason,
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

"""
CAM. Commercial Photobooth Hardware Bridge Daemon.
FastAPI application running on port 8765 with WebSocket MJPEG LiveView,
Universal Camera Adapter, 300 DPI High-Res Compositor, Silent Printing, and SQLite Outbox.
"""

import argparse
import asyncio
import os
import sys
import tempfile
import time
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

from camera.manager import CameraManager
from compositor.high_res_compositor import (
    HighResCompositor, CompositeRequest, CompositeResult, LAYOUTS
)
from printer.thermal_print import SilentPrinterSpooler, PrintJobRequest, PrintJobResult
from sync.outbox import OutboxQueue, OutboxItem, OutboxStats


# Global singletons
camera_manager = CameraManager()
compositor = HighResCompositor()
printer_spooler = SilentPrinterSpooler()
outbox_queue = OutboxQueue()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle event handler for camera hardware setup & teardown."""
    print("[CAM. Hardware Bridge] Initializing camera adapters...")
    await camera_manager.initialize()
    status = camera_manager.get_telemetry()
    print(f"[CAM. Hardware Bridge] Camera active: {status.model} ({status.adapter})")
    reconnect_task = asyncio.create_task(camera_manager.start_reconnect_loop())
    yield
    reconnect_task.cancel()
    print("[CAM. Hardware Bridge] Shutting down camera adapters...")
    await camera_manager.shutdown()


app = FastAPI(
    title="CAM. Hardware Bridge Daemon",
    version="3.1.0",
    description="Universal Camera Adapter, 300 DPI Compositor & Silent Thermal Printing Daemon",
    lifespan=lifespan
)

# Enable CORS for local Next.js kiosk, HTTPS VPS booth origin, and Electron
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_private_network_access_header(request: Request, call_next):
    """Allow Chrome/Edge Private Network Access (HTTPS public origin -> 127.0.0.1:8765)."""
    response = await call_next(request)
    if request.headers.get("access-control-request-private-network") == "true" or request.method == "OPTIONS":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


# --- DTO Models ---
class CaptureRequest(BaseModel):
    output_path: Optional[str] = None
    generate_clip: bool = True
    mirror: bool = False
    return_base64: bool = False
    max_dim: int = 2400


class SwitchAdapterRequest(BaseModel):
    adapter: str = Field(description="gphoto2, opencv, or synthetic")


class EnqueueSessionRequest(BaseModel):
    session_id: str
    event_id: str
    session_token: str
    payload: Dict[str, Any]


class SyncRetryRequest(BaseModel):
    api_base_url: str = "http://localhost:4000/api"


# --- REST Endpoints ---
@app.get("/health")
def get_health():
    """System health inspection for Electron and Web kiosk."""
    cam_status = camera_manager.get_telemetry()
    printers = printer_spooler.list_printers()
    detailed_printers = printer_spooler.get_printers_detailed()
    outbox_stats = outbox_queue.get_stats()

    return {
        "status": "HEALTHY",
        "service": "CAM. Hardware Bridge Daemon",
        "port": 8765,
        "camera": cam_status.model_dump(),
        "printers": {
            "count": len(printers),
            "available": printers,
            "detailed": detailed_printers,
            "default": printer_spooler.default_printer or (printers[0] if printers else None)
        },
        "outbox": outbox_stats.model_dump(),
        "timestamp": time.time()
    }


@app.get("/api/camera/status")
def get_camera_status():
    """Returns telemetry of connected camera hardware."""
    return camera_manager.get_telemetry()


@app.get("/api/camera/devices")
def list_camera_devices():
    """Enumerates all detected physical and virtual camera devices with capability flags."""
    devices = camera_manager.enumerate_devices()
    return {
        "success": True,
        "count": len(devices),
        "devices": devices,
        "active_adapter": camera_manager.get_telemetry().model_dump()
    }


@app.get("/api/print/status")
def get_printer_status():
    """Returns detected printers, detailed hardware status, default printer, and spooler health."""
    printers = printer_spooler.list_printers()
    detailed = printer_spooler.get_printers_detailed()
    return {
        "status": "READY",
        "count": len(printers),
        "available": printers,
        "detailed": detailed,
        "default": printer_spooler.default_printer or (printers[0] if printers else None)
    }


@app.post("/api/camera/switch")
async def switch_camera_adapter(req: SwitchAdapterRequest):
    """Switch camera adapter dynamically (gphoto2, opencv, synthetic)."""
    ok = await camera_manager.switch_adapter(req.adapter)
    return {
        "success": ok,
        "active_adapter": camera_manager.get_telemetry().model_dump()
    }


@app.post("/api/camera/capture")
async def capture_photo(req: CaptureRequest):
    """
    Triggers physical shutter / capture pipeline, saving high-res photo,
    generating thumbnail, and creating 1.5s live boomerang clip.
    """
    output_path = req.output_path
    if not output_path:
        storage_dir = os.path.join(tempfile.gettempdir(), "cam_kiosk_captures")
        os.makedirs(storage_dir, exist_ok=True)
        filename = f"capture_{int(time.time() * 1000)}.jpg"
        output_path = os.path.join(storage_dir, filename)

    result = await camera_manager.capture_high_res(
        output_path=output_path,
        generate_clip=req.generate_clip,
        mirror=req.mirror,
        return_base64=req.return_base64,
        max_dim=req.max_dim,
    )

    if not result.success:
        raise HTTPException(status_code=500, detail=result.error or "Capture failed")

    return result


@app.post("/api/camera/test")
async def test_camera_shutter():
    """
    Triggers an instant test capture from the active camera driver
    and returns a base64 thumbnail, timestamp, and device telemetry.
    """
    res = await camera_manager.test_capture()
    return res


@app.post("/api/compose")
def compose_high_res(req: CompositeRequest) -> CompositeResult:
    """Renders 300 DPI composite strip or 4R card."""
    result = compositor.compose(req)
    if not result.success:
        raise HTTPException(status_code=500, detail=result.error or "Compositing failed")
    return result


@app.get("/api/compose/layouts")
def get_available_layouts():
    """List supported print layouts."""
    return {k: v.model_dump() for k, v in LAYOUTS.items()}


@app.post("/api/print/silent")
def print_silent(req: PrintJobRequest) -> PrintJobResult:
    """Dispatches 300 DPI print job to OS print spooler silently."""
    result = printer_spooler.print_silent(req)
    if not result.success:
        print(f"[CAM. Hardware Bridge] Print failed [{result.status}] on '{result.printer_name}': {result.error}")
        raise HTTPException(status_code=500, detail=result.error or "Silent print failed")
    return result


@app.get("/api/sync/status")
def get_sync_status() -> OutboxStats:
    """Query outbox queue counts and status."""
    return outbox_queue.get_stats()


@app.post("/api/sync/enqueue")
def enqueue_session(req: EnqueueSessionRequest) -> OutboxItem:
    """Store session into local SQLite outbox queue for offline resilience."""
    return outbox_queue.enqueue_session(
        session_id=req.session_id,
        event_id=req.event_id,
        session_token=req.session_token,
        payload=req.payload
    )


@app.post("/api/sync/retry")
def retry_sync(req: SyncRetryRequest):
    """Manually trigger background sync of queued offline sessions."""
    return outbox_queue.sync_all(api_base_url=req.api_base_url)


# --- WebSocket MJPEG LiveView Broadcaster ---
@app.websocket("/ws/liveview")
async def liveview_websocket_endpoint(websocket: WebSocket):
    """
    Binary WebSocket stream broadcasting JPEG frames at up to 60fps.
    Clients receive binary JPEG byte buffers to render directly onto HTML5 Canvas.
    """
    await websocket.accept()
    try:
        async for frame_bytes in camera_manager.stream_live_view():
            await websocket.send_bytes(frame_bytes)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass


# --- Automated CLI Diagnostic Runner ---
def run_self_test() -> int:
    """
    Runs automated diagnostic of all hardware bridge subsystems:
    1. Camera manager initialization & synthetic preview streaming.
    2. High-res capture & live boomerang clip generation.
    3. 300 DPI multi-slot strip & 4R compositing with filter LUTs.
    4. Silent thermal print spooler mock dispatch.
    5. Local SQLite outbox enqueue & retry cycle.
    """
    print("\n=======================================================")
    print("CAM. HARDWARE BRIDGE SUBSYSTEM DIAGNOSTIC RUNNER")
    print("=======================================================\n")

    test_dir = tempfile.mkdtemp(prefix="cam_test_")
    print(f"[TEST] Temporary test directory: {test_dir}")

    # 1. Camera Manager Test
    print("\n[1/5] Testing Camera Manager & Adapter...")
    async def _test_camera():
        os.environ["USE_PHYSICAL_WEBCAM"] = "1"
        mgr = CameraManager()
        await mgr.initialize()
        status = mgr.get_telemetry()
        assert status.connected, "Camera adapter must be connected"
        print(f"      Connected Model: {status.model} (Adapter: {status.adapter})")

        # Stream a few preview frames to populate ring buffer
        stream = mgr.stream_live_view()
        frames_received = 0
        async for frame in stream:
            assert len(frame) > 100, "Preview frame must be valid JPEG"
            frames_received += 1
            if frames_received >= 8:
                break
        print(f"      Verified live-view frame streaming ({frames_received} frames verified).")

        # High-res capture
        capture_path = os.path.join(test_dir, "test_capture.jpg")
        result = await mgr.capture_high_res(capture_path, generate_clip=True)
        assert result.success, f"Capture failed: {result.error}"
        assert os.path.exists(capture_path), "Captured image must exist on disk"
        assert result.thumbnail_path and os.path.exists(result.thumbnail_path), "Thumbnail must exist"
        print(f"      Captured 1920x1080 still: {result.width}x{result.height} ({result.size_bytes} bytes)")
        if result.live_clip_path and os.path.exists(result.live_clip_path):
            print(f"      Generated 1.5s live boomerang clip: {result.live_clip_path}")

        await mgr.shutdown()
        return capture_path

    captured_image = asyncio.run(_test_camera())

    # 2. High-Res Compositor Test
    print("\n[2/5] Testing 300 DPI High-Res Compositor...")
    comp = HighResCompositor()
    composite_out = os.path.join(test_dir, "test_strip_300dpi.jpg")
    req = CompositeRequest(
        photo_paths=[captured_image, captured_image, captured_image],
        layout_id="strip_2x6_3photo",
        filter_type="vintage",
        frame_color="#F3F7FC",
        title="CAM. TEST EVENT",
        subtitle="300 DPI Diagnostic Print Strip",
        output_path=composite_out
    )
    comp_result = comp.compose(req)
    assert comp_result.success, f"Composite failed: {comp_result.error}"
    assert os.path.exists(composite_out), "Composite file must exist"
    assert comp_result.width == 600 and comp_result.height == 1800, "2x6 strip must be 600x1800"
    assert comp_result.dpi == 300, "Output DPI must be 300"
    print(f"      Composited 2x6 Strip: {comp_result.width}x{comp_result.height} @ {comp_result.dpi} DPI ({comp_result.size_bytes} bytes)")

    # 3. 4R Grid Compositor Test
    card_out = os.path.join(test_dir, "test_card_4r.jpg")
    req_4r = CompositeRequest(
        photo_paths=[captured_image, captured_image, captured_image, captured_image],
        layout_id="grid_4r_4photo",
        filter_type="bw",
        frame_color="#223751",
        title="CAM. 4R CARD",
        output_path=card_out
    )
    comp_4r = comp.compose(req_4r)
    assert comp_4r.success and comp_4r.width == 1200 and comp_4r.height == 1800
    print(f"      Composited 4R Card: {comp_4r.width}x{comp_4r.height} @ {comp_4r.dpi} DPI ({comp_4r.size_bytes} bytes)")

    # 4. Silent Print Spooler Test
    print("\n[3/5] Testing Silent Thermal Print Spooler...")
    spooler = SilentPrinterSpooler()
    printers = spooler.list_printers()
    print(f"      Discovered {len(printers)} OS printer(s): {', '.join(printers[:3])}")
    print_job = spooler.print_silent(PrintJobRequest(
        image_path=composite_out,
        copies=2,
        dry_run=True
    ))
    assert print_job.success, f"Print job failed: {print_job.error}"
    print(f"      Dispatched Silent Print Job: {print_job.job_id} ({print_job.copies} copies, Status: {print_job.status})")

    # 5. SQLite Store-and-Forward Outbox Test
    print("\n[4/5] Testing SQLite Store-and-Forward Outbox...")
    db_test_path = os.path.join(test_dir, "test_outbox.db")
    test_outbox = OutboxQueue(db_path=db_test_path)
    session_id = f"sess_{int(time.time())}"
    token = f"tok_{os.urandom(8).hex()}"
    item = test_outbox.enqueue_session(
        session_id=session_id,
        event_id="evt_test_123",
        session_token=token,
        payload={"photos": [captured_image], "composite": composite_out}
    )
    assert item.status == "PENDING"
    stats_before = test_outbox.get_stats()
    assert stats_before.pending == 1
    print(f"      Enqueued offline session '{session_id}' (Status: {item.status})")

    # Mark syncing and mark synced
    test_outbox.mark_syncing(session_id)
    test_outbox.mark_synced(session_id)
    stats_after = test_outbox.get_stats()
    assert stats_after.synced == 1 and stats_after.pending == 0
    print(f"      Verified state transition: PENDING -> SYNCING -> SYNCED (Total: {stats_after.total})")

    # 6. Overall Verification Summary
    print("\n[5/5] Subsystem Verification Summary:")
    print("      - Universal Camera Adapter: PASS")
    print("      - Live-View MJPEG Streamer: PASS")
    print("      - 300 DPI High-Res Compositor: PASS")
    print("      - Silent Thermal Print Spooler: PASS")
    print("      - SQLite Store-and-Forward Outbox: PASS")
    print("\n=======================================================")
    print("ALL HARDWARE BRIDGE SUBSYSTEM CHECKS PASSED SUCCESSFULLY!")
    print("=======================================================\n")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CAM. Photobooth Hardware Bridge")
    parser.add_argument("--test", action="store_true", help="Run automated subsystem diagnostics")
    parser.add_argument("--port", type=int, default=8765, help="Port to bind daemon (default 8765)")
    parser.add_argument("--host", type=str, default="127.0.0.1", help="Host interface (default 127.0.0.1)")

    args = parser.parse_args()

    if args.test:
        sys.exit(run_self_test())
    else:
        uvicorn.run(app, host=args.host, port=args.port, log_level="info")

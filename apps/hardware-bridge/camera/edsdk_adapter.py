"""
Canon EDSDK & digiCamControl Tethering Camera Adapter.
Priority 1: Native Canon EDSDK 32-bit Daemon (camera/bin/canon_edsdk_daemon.exe on :8766)
  - Direct USB sensor EVF MJPEG push stream (zero GUI queue delay, zero duplicate frames)
  - Instant physical DSLR shutter + direct PC Host JPEG transfer (no digiCamControl needed!)
  - Automatic ExtendShutDownTimer keepalive so Canon EOS never sleeps during an event
Priority 2 (Fallback): digiCamControl (:5513 / CameraControlRemoteCmd.exe)
  - Used automatically if digiCamControl is open and holding the USB lock.
"""

import asyncio
import base64
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import AsyncGenerator, Dict, Optional

from PIL import Image, ImageOps

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus
from .windows_devices import probe_windows_cameras

REMOTE_CMD_CANDIDATES = [
    r"C:\Program Files (x86)\digiCamControl\CameraControlRemoteCmd.exe",
    r"C:\Program Files\digiCamControl\CameraControlRemoteCmd.exe",
]

NATIVE_DAEMON_EXE = Path(__file__).resolve().parent / "bin" / "canon_edsdk_daemon.exe"


def _hidden_subprocess_kwargs() -> dict:
    if os.name != "nt":
        return {}
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = 0
    return {
        "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000),
        "startupinfo": si,
        "stdin": subprocess.DEVNULL,
    }


def _find_remote_cmd() -> Optional[str]:
    for cand in REMOTE_CMD_CANDIDATES:
        if os.path.exists(cand):
            return cand
    return shutil.which("CameraControlRemoteCmd.exe")


def _parse_dcc_response(stdout: str) -> Optional[str]:
    """Extract value from digiCamControl response line like ':;response:\"value\";'."""
    if not stdout:
        return None
    m = re.search(r":;response:(.*?);", stdout, flags=re.DOTALL)
    if not m:
        return None
    val = m.group(1).strip()
    if val.lower().startswith("error"):
        return None
    if len(val) >= 2 and val[0] == '"' and val[-1] == '"':
        val = val[1:-1]
    return val.replace("\\\\", "\\").strip()


class CanonEDSDKAdapter(BaseCameraAdapter):
    """
    Canon DSLR physical shutter & realtime Live View adapter on Windows.
    Uses Native Canon EDSDK Daemon (:8766) first for lowest-latency realtime streaming
    and direct shutter capture without digiCamControl GUI lag; falls back to digiCamControl (:5513).
    """

    def __init__(self, host: str = "127.0.0.1", port: int = 5513, native_port: int = 8766):
        super().__init__(ring_buffer_size=45)
        self.host = host
        self.port = port
        self.native_port = native_port
        self._base_url = f"http://{host}:{port}"
        self._native_url = f"http://{host}:{native_port}"
        self._native_proc: Optional[subprocess.Popen] = None
        self._mode: str = "none"  # "native" | "digicamcontrol" | "none"

        self._remote_cmd: Optional[str] = _find_remote_cmd()
        self._webserver_online: bool = False
        self._session_folder: Optional[str] = None
        self._camera_serial: Optional[str] = None
        self._model_name: str = "Canon EOS DSLR"
        self._fps: float = 0.0
        self._live_view_opened: bool = False
        self._last_error: Optional[str] = None
        self._capture_lock = asyncio.Lock()
        self._latest_native_frame: Optional[bytes] = None
        self._latest_native_seq: int = 0
        self._latest_native_event: Optional[asyncio.Event] = None
        self._native_reader_task: Optional[asyncio.Task] = None

    def _http_get(self, base: str, path: str, timeout: float = 1.2) -> Optional[bytes]:
        url = f"{base}{path}"
        req = urllib.request.Request(url, headers={"Cache-Control": "no-cache"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    return resp.read()
        except Exception:
            return None
        return None

    def _http_json(self, base: str, path: str, method: str = "GET", timeout: float = 2.0) -> Optional[dict]:
        url = f"{base}{path}"
        req = urllib.request.Request(url, method=method, headers={"Cache-Control": "no-cache"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="ignore")
                return json.loads(raw)
        except urllib.error.HTTPError as he:
            try:
                return json.loads(he.read().decode("utf-8", errors="ignore"))
            except Exception:
                return None
        except Exception:
            return None

    def _run_remote_cmd(self, args: list[str], timeout: float = 4.0) -> Optional[str]:
        if not self._remote_cmd or not os.path.exists(self._remote_cmd):
            return None
        try:
            proc = subprocess.run(
                [self._remote_cmd, *args],
                capture_output=True,
                text=True,
                timeout=timeout,
                **_hidden_subprocess_kwargs(),
            )
            return _parse_dcc_response(proc.stdout or "")
        except Exception:
            return None

    def _detect_canon_model_name(self) -> Optional[str]:
        """Read actual Canon EOS model name from Windows PnP (e.g. 'Canon EOS 700D') if available."""
        if os.name == "nt":
            try:
                probe = probe_windows_cameras(force_refresh=False)
                for ucam in probe.get("usb_cameras") or []:
                    name = (ucam.get("name") or "").strip()
                    low = name.lower()
                    if ("canon" in low or "eos" in low) and "webcam" not in low and "utility" not in low:
                        return name
            except Exception:
                pass
        return None

    def _ensure_native_daemon_sync(self) -> Optional[dict]:
        """Start canon_edsdk_daemon.exe if available and return its /health payload."""
        if os.name != "nt" or not NATIVE_DAEMON_EXE.exists():
            return None

        # Check if daemon is already running
        health = self._http_json(self._native_url, "/health", timeout=0.6)
        if health is None:
            # Only spawn daemon if a Canon USB camera is actually present on Windows
            if not self._detect_canon_model_name():
                return None
            try:
                self._native_proc = subprocess.Popen(
                    [
                        str(NATIVE_DAEMON_EXE),
                        "--port",
                        str(self.native_port),
                        "--parent-pid",
                        str(os.getpid()),
                    ],
                    cwd=str(NATIVE_DAEMON_EXE.parent),
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    **_hidden_subprocess_kwargs(),
                )
            except Exception as exc:
                self._last_error = f"Gagal menjalankan Native EDSDK daemon: {exc}"
                return None

            # Wait up to 3.5s for daemon HTTP + Canon session open
            deadline = time.monotonic() + 3.5
            while time.monotonic() < deadline:
                health = self._http_json(self._native_url, "/health", timeout=0.6)
                if health and health.get("connected"):
                    break
                time.sleep(0.2)

        return health

    def _stop_native_daemon_sync(self) -> None:
        try:
            self._http_json(self._native_url, "/shutdown", method="POST", timeout=1.0)
        except Exception:
            pass
        if self._native_proc is not None:
            try:
                self._native_proc.wait(timeout=1.5)
            except Exception:
                try:
                    self._native_proc.terminate()
                except Exception:
                    pass
            self._native_proc = None

    def _probe_digicamcontrol_sync(self) -> bool:
        """Fallback probe for digiCamControl Webserver (:5513) & RemoteCmd."""
        self._remote_cmd = _find_remote_cmd()
        self._webserver_online = False
        self._camera_serial = None

        folder_data = self._http_get(self._base_url, "/?slc=get&param1=session.folder", timeout=0.6)
        if folder_data is not None:
            self._webserver_online = True
            folder_str = folder_data.decode("utf-8", errors="ignore").strip().strip('"').replace("\\\\", "\\")
            if folder_str and folder_str.lower() != "ok" and os.path.isdir(folder_str):
                self._session_folder = folder_str
        else:
            root_data = self._http_get(self._base_url, "/?slc=get&param1=camera", timeout=0.6)
            if root_data is not None:
                self._webserver_online = True

        cam_serial = self._run_remote_cmd(["/c", "get", "camera"], timeout=2.5)
        if cam_serial and cam_serial.lower() not in ("ok", "true", "false"):
            self._camera_serial = cam_serial
            if not self._session_folder:
                folder = self._run_remote_cmd(["/c", "get", "session.folder"], timeout=2.5)
                if folder and os.path.isdir(folder):
                    self._session_folder = folder
        else:
            if not (self._webserver_online and self._fetch_dcc_frame_sync() is not None):
                return False

        if not self._session_folder:
            default_sess = os.path.join(os.path.expanduser("~"), "Pictures", "digiCamControl", "Session1")
            if os.path.isdir(default_sess):
                self._session_folder = default_sess

        base_model = self._detect_canon_model_name() or "Canon EOS DSLR"
        serial_hint = f" #{self._camera_serial[-4:]}" if self._camera_serial else ""
        self._model_name = f"{base_model} (digiCamControl{serial_hint})"
        return True

    def _probe_sync(self) -> bool:
        """Probe Priority 1 (Native Canon EDSDK Daemon) then Priority 2 (digiCamControl)."""
        self._last_error = None

        # Priority 1: Native Canon EDSDK Daemon (realtime push stream, no digiCamControl needed)
        native_health = self._ensure_native_daemon_sync()
        if native_health and native_health.get("connected"):
            self._mode = "native"
            self._webserver_online = True
            self._live_view_opened = bool(native_health.get("evf_active", True))
            model = (native_health.get("model") or self._detect_canon_model_name() or "Canon EOS DSLR").strip()
            self._model_name = f"{model} (Native EDSDK)"
            self._fps = float(native_health.get("fps") or 0.0)
            return True

        # If native daemon failed (e.g. digiCamControl is open and holds USB lock), try digiCamControl fallback
        if native_health and native_health.get("last_error"):
            self._last_error = str(native_health.get("last_error"))

        if self._probe_digicamcontrol_sync():
            self._mode = "digicamcontrol"
            return True

        self._mode = "none"
        return False

    async def connect(self) -> bool:
        """Connect to Canon DSLR via Native EDSDK (preferred) or digiCamControl fallback."""
        ok = await asyncio.to_thread(self._probe_sync)
        self._is_connected = ok
        if ok and self._mode == "digicamcontrol" and self._webserver_online:
            await asyncio.to_thread(self._http_get, self._base_url, "/liveview.html?CMD=LiveViewWnd_Show", 2.0)
            self._live_view_opened = True
        return ok

    async def disconnect(self) -> None:
        self._is_connected = False
        self._live_view_opened = False
        self._fps = 0.0
        if self._native_reader_task is not None:
            self._native_reader_task.cancel()
            self._native_reader_task = None
        if self._mode == "native" or self._native_proc is not None:
            await asyncio.to_thread(self._stop_native_daemon_sync)
        self._mode = "none"

    def is_connected(self) -> bool:
        return self._is_connected

    def _fetch_dcc_frame_sync(self) -> Optional[bytes]:
        if not self._webserver_online:
            return None
        data = self._http_get(self._base_url, f"/liveview.jpg?t={int(time.time() * 1000)}", timeout=1.0)
        if data and len(data) > 512 and data[:2] == b"\xff\xd8":
            return data
        return None

    async def _native_mjpeg_pump(self) -> None:
        """
        Single background TCP reader that continuously drains /stream.mjpeg into a
        latest-frame slot (max queue depth = 1 frame), eliminating TCP/WebSocket lag buildup.
        """
        frame_count = 0
        t0 = time.monotonic()

        while self._is_connected and self._mode == "native":
            reader = None
            writer = None
            try:
                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(self.host, self.native_port),
                    timeout=2.5,
                )
                req = (
                    f"GET /stream.mjpeg HTTP/1.1\r\n"
                    f"Host: {self.host}:{self.native_port}\r\n"
                    f"Connection: close\r\n\r\n"
                ).encode("ascii")
                writer.write(req)
                await writer.drain()

                while True:
                    line = await asyncio.wait_for(reader.readline(), timeout=3.0)
                    if not line or line in (b"\r\n", b"\n"):
                        break

                while self._is_connected and self._mode == "native":
                    line = await asyncio.wait_for(reader.readline(), timeout=5.0)
                    if not line:
                        break
                    if line.lower().startswith(b"content-length:"):
                        try:
                            clen = int(line.split(b":", 1)[1].strip())
                        except ValueError:
                            continue
                        await asyncio.wait_for(reader.readline(), timeout=2.0)
                        if clen <= 0 or clen > 8 * 1024 * 1024:
                            continue
                        jpeg = await asyncio.wait_for(reader.readexactly(clen), timeout=3.0)
                        await asyncio.wait_for(reader.readline(), timeout=1.0)

                        if self._is_capturing:
                            continue
                        if len(jpeg) > 512 and jpeg[:2] == b"\xff\xd8":
                            self.ring_buffer.append(jpeg)
                            self._latest_native_frame = jpeg
                            self._latest_native_seq += 1
                            if self._latest_native_event is not None:
                                self._latest_native_event.set()
                            frame_count += 1
                            now = time.monotonic()
                            if now - t0 >= 1.0:
                                self._fps = round(frame_count / (now - t0), 1)
                                frame_count = 0
                                t0 = now
            except asyncio.CancelledError:
                raise
            except Exception:
                if not self._is_connected:
                    break
                health = await asyncio.to_thread(self._http_json, self._native_url, "/health", "GET", 1.0)
                if not health or not health.get("connected"):
                    self._is_connected = False
                    self._live_view_opened = False
                    if self._latest_native_event is not None:
                        self._latest_native_event.set()
                    return
                await asyncio.sleep(0.15)
            finally:
                if writer is not None:
                    try:
                        writer.close()
                        await writer.wait_closed()
                    except Exception:
                        pass

    async def _stream_native_mjpeg(self) -> AsyncGenerator[bytes, None]:
        """Yield strictly the newest EVF frame (dropping stale intermediate frames for zero latency)."""
        if self._latest_native_event is None:
            self._latest_native_event = asyncio.Event()
        if self._native_reader_task is None or self._native_reader_task.done():
            self._native_reader_task = asyncio.create_task(self._native_mjpeg_pump())

        last_sent = -1
        while self._is_connected and self._mode == "native":
            if self._latest_native_frame is not None and self._latest_native_seq != last_sent:
                last_sent = self._latest_native_seq
                yield self._latest_native_frame
                continue
            self._latest_native_event.clear()
            try:
                await asyncio.wait_for(self._latest_native_event.wait(), timeout=1.0)
            except asyncio.TimeoutError:
                continue

    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        """Stream live JPEG frames from Native EDSDK (:8766/stream.mjpeg) or digiCamControl fallback."""
        if not self._is_connected:
            return

        if self._mode == "native":
            async for frame in self._stream_native_mjpeg():
                yield frame
            return

        # Fallback: digiCamControl HTTP polling
        if not self._webserver_online:
            await asyncio.to_thread(self._probe_digicamcontrol_sync)
        if not self._webserver_online:
            return

        if not self._live_view_opened:
            await asyncio.to_thread(self._http_get, self._base_url, "/liveview.html?CMD=LiveViewWnd_Show", 2.0)
            self._live_view_opened = True
            await asyncio.sleep(0.35)

        empty_streak = 0
        frame_count = 0
        last_frame_sig = None
        t0 = time.monotonic()

        while self._is_connected and self._mode == "digicamcontrol":
            if self._is_capturing:
                await asyncio.sleep(0.08)
                continue

            frame = await asyncio.to_thread(self._fetch_dcc_frame_sync)
            if frame:
                empty_streak = 0
                sig = (len(frame), frame[:64], frame[-64:])
                if sig != last_frame_sig:
                    last_frame_sig = sig
                    self.ring_buffer.append(frame)
                    frame_count += 1
                    now = time.monotonic()
                    if now - t0 >= 1.0:
                        self._fps = round(frame_count / (now - t0), 1)
                        frame_count = 0
                        t0 = now
                    yield frame
                await asyncio.sleep(0.025)
            else:
                empty_streak += 1
                if empty_streak == 6:
                    await asyncio.to_thread(self._http_get, self._base_url, "/?CMD=LiveViewWnd_Hide", 1.2)
                    await asyncio.sleep(0.35)
                    await asyncio.to_thread(self._http_get, self._base_url, "/liveview.html?CMD=LiveViewWnd_Show", 2.0)
                    self._live_view_opened = True
                elif empty_streak >= 22:
                    still_ok = await asyncio.to_thread(self._probe_digicamcontrol_sync)
                    if not still_ok:
                        self._is_connected = False
                        self._live_view_opened = False
                        return
                    empty_streak = 0
                await asyncio.sleep(0.15)

    def _process_captured_jpeg(
        self,
        captured_src: str,
        output_path: str,
        mirror: bool,
        max_dim: int,
    ) -> CameraCaptureResult:
        try:
            with Image.open(captured_src) as raw_im:
                im = ImageOps.exif_transpose(raw_im).convert("RGB")
                if mirror:
                    im = ImageOps.mirror(im)
                if max_dim and max(im.width, im.height) > max_dim:
                    im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

                os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=94, subsampling=0)
                jpeg_bytes = buf.getvalue()
                with open(output_path, "wb") as out_f:
                    out_f.write(jpeg_bytes)

                thumb_path = output_path.rsplit(".", 1)[0] + "_thumb.jpg"
                thumb = im.copy()
                thumb.thumbnail((480, 480), Image.Resampling.LANCZOS)
                thumb.save(thumb_path, format="JPEG", quality=85)

                b64 = "data:image/jpeg;base64," + base64.b64encode(jpeg_bytes).decode("ascii")
                return CameraCaptureResult(
                    success=True,
                    image_path=output_path,
                    thumbnail_path=thumb_path,
                    width=im.width,
                    height=im.height,
                    size_bytes=len(jpeg_bytes),
                    image_base64=b64,
                    source_file=captured_src,
                )
        except Exception as exc:
            return CameraCaptureResult(
                success=False,
                error=f"Gagal memproses file foto DSLR: {exc}",
            )

    def _capture_native_sync(
        self,
        output_path: str,
        mirror: bool = False,
        max_dim: int = 2400,
    ) -> CameraCaptureResult:
        raw_tmp = os.path.join(
            tempfile.gettempdir(),
            f"canon_native_raw_{int(time.time() * 1000)}.jpg",
        )
        qs = urllib.parse.urlencode({"output": raw_tmp})
        res = self._http_json(self._native_url, f"/capture?{qs}", method="POST", timeout=12.5)
        if not res or not res.get("success") or not os.path.exists(raw_tmp):
            err = (res or {}).get("error") or "Native EDSDK shutter gagal merespons."
            return CameraCaptureResult(
                success=False,
                error=f"Gagal memotret Canon EOS: {err}",
                hint="Pastikan lensa dalam kondisi fokus / cahaya cukup dan kamera tetap menyala.",
            )
        try:
            return self._process_captured_jpeg(raw_tmp, output_path, mirror, max_dim)
        finally:
            try:
                if os.path.exists(raw_tmp) and os.path.abspath(raw_tmp) != os.path.abspath(output_path):
                    os.remove(raw_tmp)
            except Exception:
                pass

    def _snapshot_folder_jpegs(self, folder: str) -> Dict[str, float]:
        snap: Dict[str, float] = {}
        if not folder or not os.path.isdir(folder):
            return snap
        try:
            for entry in os.scandir(folder):
                if entry.is_file() and entry.name.lower().endswith((".jpg", ".jpeg")):
                    snap[entry.path] = entry.stat().st_mtime
        except Exception:
            pass
        return snap

    def _wait_for_new_capture_sync(
        self, folder: str, before: Dict[str, float], trigger_ts: float, timeout_sec: float = 9.0
    ) -> Optional[str]:
        deadline = time.monotonic() + timeout_sec
        candidate: Optional[str] = None
        last_size = -1
        stable_hits = 0

        while time.monotonic() < deadline:
            if candidate is None:
                best_path = None
                best_mtime = 0.0
                try:
                    for entry in os.scandir(folder):
                        if not entry.is_file() or not entry.name.lower().endswith((".jpg", ".jpeg")):
                            continue
                        st = entry.stat()
                        prev_m = before.get(entry.path)
                        is_new = prev_m is None or st.st_mtime > prev_m + 0.01 or st.st_mtime >= trigger_ts - 0.5
                        if is_new and st.st_size > 20_000 and st.st_mtime > best_mtime:
                            best_mtime = st.st_mtime
                            best_path = entry.path
                except Exception:
                    pass
                if best_path:
                    candidate = best_path
                    last_size = os.path.getsize(candidate)
                    stable_hits = 0
            else:
                try:
                    cur_size = os.path.getsize(candidate)
                    if cur_size == last_size and cur_size > 20_000:
                        stable_hits += 1
                        if stable_hits >= 2:
                            with open(candidate, "rb") as f:
                                f.seek(max(0, cur_size - 16))
                                tail = f.read()
                            if b"\xff\xd9" in tail or stable_hits >= 4:
                                return candidate
                    else:
                        last_size = cur_size
                        stable_hits = 0
                except Exception:
                    pass
            time.sleep(0.08)

        return candidate

    def _capture_dcc_sync(
        self,
        output_path: str,
        mirror: bool = False,
        max_dim: int = 2400,
    ) -> CameraCaptureResult:
        if not self._session_folder or not os.path.isdir(self._session_folder):
            self._probe_digicamcontrol_sync()
        folder = self._session_folder
        if not folder or not os.path.isdir(folder):
            return CameraCaptureResult(
                success=False,
                error="Folder sesi digiCamControl tidak ditemukan.",
                hint="Tutup digiCamControl agar Native EDSDK langsung aktif, atau pastikan Session Folder valid.",
            )

        before = self._snapshot_folder_jpegs(folder)
        trigger_ts = time.time()

        triggered = False
        if self._webserver_online:
            cmd_path = "/?CMD=LiveView_Capture" if self._live_view_opened else "/?CMD=Capture"
            resp = self._http_get(self._base_url, cmd_path, timeout=5.0)
            if resp is None and self._live_view_opened:
                resp = self._http_get(self._base_url, "/?CMD=Capture", timeout=5.0)
            triggered = resp is not None

        if not triggered:
            res = self._run_remote_cmd(["/c", "capture"], timeout=8.0)
            triggered = res is not None or self._remote_cmd is not None

        if not triggered:
            return CameraCaptureResult(
                success=False,
                error="Gagal memicu shutter fisik Canon via digiCamControl.",
                hint="Tutup digiCamControl untuk memakai Native EDSDK, atau pastikan kamera siap fokus.",
            )

        captured_src = self._wait_for_new_capture_sync(folder, before, trigger_ts, timeout_sec=9.5)
        if not captured_src or not os.path.exists(captured_src):
            return CameraCaptureResult(
                success=False,
                error="Shutter dipicu tetapi file foto baru dari Canon 700D tidak diterima (timeout).",
                hint="Pastikan lensa fokus atau gunakan mode Native EDSDK (tutup digiCamControl).",
            )

        return self._process_captured_jpeg(captured_src, output_path, mirror, max_dim)

    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True,
        mirror: bool = False,
        max_dim: int = 2400,
    ) -> CameraCaptureResult:
        async with self._capture_lock:
            self._is_capturing = True
            try:
                if self._mode == "native":
                    return await asyncio.to_thread(self._capture_native_sync, output_path, mirror, max_dim)

                result = await asyncio.to_thread(self._capture_dcc_sync, output_path, mirror, max_dim)
                if self._webserver_online:
                    await asyncio.sleep(0.25)
                    probe_lv = await asyncio.to_thread(self._fetch_dcc_frame_sync)
                    if probe_lv is None:
                        await asyncio.to_thread(self._http_get, self._base_url, "/liveview.html?CMD=LiveViewWnd_Show", 2.0)
                        self._live_view_opened = True
                return result
            finally:
                self._is_capturing = False

    def get_telemetry(self) -> CameraStatus:
        if self._mode == "native":
            return CameraStatus(
                connected=self._is_connected,
                model=self._model_name,
                adapter="edsdk",
                fps=self._fps,
                live_view_active=self._is_connected,
                usb_detected=self._is_connected,
                usb_mode="CANON_NATIVE_EDSDK",
                supports_hardware_shutter=self._is_connected,
                webserver_online=True,
                session_folder=None,
                hint=None,
            )

        hint = self._last_error
        if self._is_connected and not self._webserver_online:
            hint = (
                "digiCamControl terhubung untuk shutter fisik, tapi Webserver (:5513) belum aktif. "
                "Tutup digiCamControl agar Native Canon EDSDK realtime langsung mengambil alih."
            )
        return CameraStatus(
            connected=self._is_connected,
            model=self._model_name,
            adapter="edsdk",
            fps=self._fps if self._webserver_online else 0.0,
            live_view_active=self._is_connected and self._webserver_online,
            usb_detected=self._is_connected,
            usb_mode="DIGICAMCONTROL_HTTP" if self._webserver_online else "DIGICAMCONTROL_CMD",
            supports_hardware_shutter=self._is_connected,
            webserver_online=self._webserver_online,
            session_folder=self._session_folder,
            hint=hint,
        )

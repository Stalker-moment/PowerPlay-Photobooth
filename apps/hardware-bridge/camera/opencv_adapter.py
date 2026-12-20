"""
OpenCV & External UVC / Sony Imaging Edge Camera Adapter.
Supports Windows MediaFoundation / DirectShow external cameras (Sony Camera Imaging Edge,
HDMI Capture Cards, Logitech Webcams), passive browser sharing (no camera lock conflicts),
just-in-time test capture, Sony standby splash detection, and Synthetic Test Mode.
"""

import asyncio
import os
import time
from typing import AsyncGenerator, Optional
import cv2
import numpy as np
from PIL import Image

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus
from .windows_devices import find_sony_splash_image, probe_windows_cameras


class OpenCVFallbackAdapter(BaseCameraAdapter):
    """
    Adapter using OpenCV cv2.VideoCapture for USB Webcams, Sony Imaging Edge Webcam,
    and HDMI Capture Cards (CamLink / Magewell / MiraBox).
    """

    def __init__(self, device_index: int = 0, target_fps: int = 30, width: int = 1920, height: int = 1080):
        super().__init__(ring_buffer_size=45)
        self.device_index = device_index
        self.target_fps = target_fps
        self.width = width
        self.height = height
        self.cap: Optional[cv2.VideoCapture] = None
        self.use_synthetic: bool = False
        self.passive_shared: bool = False
        self._frame_count: int = 0
        self._last_fps_calc_time = time.time()
        self._observed_fps: float = 30.0
        self._device_name: str = "Webcam / HDMI Capture"
        self._adapter_id: str = "opencv"
        self._usb_detected: bool = False
        self._usb_mode: Optional[str] = None
        self._last_standby_splash: bool = False
        self._splash_thumb: Optional[np.ndarray] = None
        self._load_sony_splash_signature()

    def _load_sony_splash_signature(self) -> None:
        splash_path = find_sony_splash_image()
        if splash_path:
            try:
                img = cv2.imread(splash_path, cv2.IMREAD_GRAYSCALE)
                if img is not None:
                    self._splash_thumb = cv2.resize(img, (64, 36), interpolation=cv2.INTER_AREA)
            except Exception:
                self._splash_thumb = None

    def is_sony_splash_frame(self, frame: Optional[np.ndarray]) -> bool:
        """Detect if Sony Imaging Edge Webcam is currently outputting its standby IEW splash logo."""
        if frame is None or frame.size == 0:
            return False
        if self._splash_thumb is None:
            self._load_sony_splash_signature()
        if self._splash_thumb is None:
            return False
        try:
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if len(frame.shape) == 3 else frame
            # Reject flat all-black DirectShow dead frames (splash logo has bright [IEW] text with std ~31, max 255)
            if float(np.max(gray)) < 20.0 or float(np.std(gray)) < 3.0:
                return False
            small = cv2.resize(gray, (64, 36), interpolation=cv2.INTER_AREA)
            diff = np.mean(np.abs(small.astype(np.float32) - self._splash_thumb.astype(np.float32)))
            return float(diff) < 12.0
        except Exception:
            return False

    def _open_capture(self, idx: int) -> Optional[cv2.VideoCapture]:
        """Open VideoCapture preferring MSMF on Windows (matches WinRT & Sony Imaging Edge) with DSHOW fallback."""
        backends = [cv2.CAP_MSMF, cv2.CAP_DSHOW] if os.name == "nt" else [cv2.CAP_ANY]
        for backend in backends:
            cap = None
            try:
                cap = cv2.VideoCapture(idx, backend)
                if cap and cap.isOpened():
                    # Warm up briefly and reject completely blank/zeroed DirectShow buffers
                    for _ in range(3):
                        ret, test_frame = cap.read()
                        if ret and test_frame is not None and test_frame.size > 0:
                            if float(np.max(test_frame)) > 0.0:
                                return cap
                if cap is not None:
                    cap.release()
            except Exception:
                if cap is not None:
                    try:
                        cap.release()
                    except Exception:
                        pass
        return None

    async def connect(
        self,
        allow_synthetic: bool = False,
        target_index: Optional[int] = None,
        target_name: Optional[str] = None,
        adapter_id: str = "opencv",
        passive: bool = False,
        usb_detected: bool = False,
        usb_mode: Optional[str] = None,
    ) -> bool:
        """
        Connect to physical webcam, Sony Imaging Edge Webcam, or HDMI capture card.
        When passive=True, records the resolved device index & metadata without holding
        an exclusive Windows camera handle open so the browser photobooth can open it too.
        """
        await self.disconnect()
        self.use_synthetic = False
        self.passive_shared = passive
        self._adapter_id = adapter_id
        self._usb_detected = usb_detected
        self._usb_mode = usb_mode
        self._last_standby_splash = False

        if target_index is not None:
            self.device_index = int(target_index)
            self._device_name = target_name or f"Camera Device #{self.device_index}"
            if passive:
                self._is_connected = True
                return True
            cap = self._open_capture(self.device_index)
            if cap is not None:
                self.cap = cap
                self._is_connected = True
                return True

        # Try Windows WinRT enumeration first so we don't blindly grab built-in idx 0 when external exists
        if os.name == "nt":
            probe = probe_windows_cameras(force_refresh=True)
            vdevs = probe.get("video_devices") or []
            if vdevs:
                chosen = next((d for d in vdevs if d.get("is_external")), None) or vdevs[0]
                self.device_index = int(chosen.get("index", 0))
                self._device_name = target_name or chosen.get("name") or f"Camera #{self.device_index}"
                if passive:
                    self._is_connected = True
                    return True
                cap = self._open_capture(self.device_index)
                if cap is not None:
                    self.cap = cap
                    self._is_connected = True
                    return True

        # Standard OpenCV index fallback
        for idx in range(4):
            cap = self._open_capture(idx)
            if cap is not None:
                self.device_index = idx
                self._device_name = target_name or f"Video Device #{idx}"
                if passive:
                    cap.release()
                    self.cap = None
                else:
                    self.cap = cap
                self._is_connected = True
                return True

        # Only if explicit synthetic simulator is requested (e.g. unit tests / mock mode)
        if allow_synthetic or os.environ.get("PHOTOBOOTH_ALLOW_SYNTHETIC") == "1":
            self.use_synthetic = True
            self.passive_shared = False
            self._is_connected = True
            self._adapter_id = "opencv_synthetic"
            self._device_name = "CAM. Synthetic Kiosk Camera Simulator (Dev Test Mode)"
            return True

        self.use_synthetic = False
        self._is_connected = False
        self._device_name = "Tidak Ada Kamera Terdeteksi (Disconnected)"
        return False

    async def disconnect(self) -> None:
        """Release video capture device."""
        self._is_connected = False
        if self.cap:
            try:
                self.cap.release()
            except Exception:
                pass
            self.cap = None

    def is_connected(self) -> bool:
        return self._is_connected

    def _generate_synthetic_frame(self) -> np.ndarray:
        """Generate animated synthetic video frame with CAM. branding."""
        self._frame_count += 1
        w, h = 1280, 720
        frame = np.full((h, w, 3), (252, 247, 243), dtype=np.uint8)
        cv2.rectangle(frame, (80, 60), (w - 80, h - 60), (220, 210, 195), -1)
        cv2.rectangle(frame, (80, 60), (w - 80, h - 60), (174, 118, 80), 2)
        cx, cy = w // 2, h // 2
        cv2.line(frame, (cx - 40, cy), (cx + 40, cy), (174, 118, 80), 1)
        cv2.line(frame, (cx, cy - 40), (cx, cy + 40), (174, 118, 80), 1)
        pulse = int(15 * np.sin(self._frame_count * 0.1))
        cv2.circle(frame, (cx, cy - 30), 75 + pulse, (81, 55, 34), -1)
        cv2.ellipse(frame, (cx, cy + 130), (120 + pulse, 90), 0, 0, 180, (81, 55, 34), -1)
        cv2.putText(frame, "CAM. PHOTOBOOTH LIVE VIEW", (120, 110),
                    cv2.FONT_HERSHEY_DUPLEX, 0.9, (81, 55, 34), 2, cv2.LINE_AA)
        cv2.putText(frame, f"Mode: Universal Camera Bridge | Device: {self._device_name}", (120, 145),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (130, 110, 90), 1, cv2.LINE_AA)
        now_str = time.strftime("%Y-%m-%d %H:%M:%S")
        cv2.putText(frame, f"REC [LIVE] | {now_str} | Frame #{self._frame_count}", (120, h - 90),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (40, 40, 200), 2, cv2.LINE_AA)
        return frame

    def _read_frame(self) -> Optional[np.ndarray]:
        """Read frame from physical camera or generate synthetic frame."""
        if not self._is_connected:
            return None

        if self.use_synthetic:
            return self._generate_synthetic_frame()

        if self.cap is not None and self.cap.isOpened():
            ret, frame = self.cap.read()
            if ret and frame is not None:
                return frame

        return None

    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        """Stream MJPEG frames at target fps and buffer to ring buffer."""
        opened_for_stream = False
        if self._is_connected and not self.use_synthetic and self.cap is None:
            self.cap = self._open_capture(self.device_index)
            opened_for_stream = self.cap is not None

        frame_interval = 1.0 / max(1, self.target_fps)
        try:
            while self._is_connected:
                start_time = time.time()
                if not self._is_capturing:
                    frame = self._read_frame()
                    if frame is not None:
                        if "sony" in self._device_name.lower() or "imaging edge" in self._device_name.lower():
                            self._last_standby_splash = self.is_sony_splash_frame(frame)
                        ret, jpeg_buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
                        if ret:
                            jpeg_bytes = jpeg_buffer.tobytes()
                            self.ring_buffer.append(jpeg_bytes)
                            yield jpeg_bytes

                elapsed = time.time() - start_time
                sleep_duration = max(0.001, frame_interval - elapsed)
                await asyncio.sleep(sleep_duration)
        finally:
            # Release handle when WebSocket viewer disconnects if we are in passive browser-shared mode
            if opened_for_stream and self.passive_shared and self.cap is not None:
                try:
                    self.cap.release()
                except Exception:
                    pass
                self.cap = None

    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True
    ) -> CameraCaptureResult:
        """
        Acquire high-res still image, write to disk, generate quick thumbnail,
        and compile live boomerang clip. Supports transient just-in-time open/release
        in passive mode so browser getUserMedia is never blocked between tests.
        """
        if not self._is_connected:
            return CameraCaptureResult(
                success=False,
                image_path="",
                error="Kamera fisik tidak terhubung. Periksa kabel USB kamera atau webcam."
            )

        self._is_capturing = True
        transient_cap: Optional[cv2.VideoCapture] = None
        try:
            frame: Optional[np.ndarray] = None

            if self.use_synthetic:
                await asyncio.sleep(0.05)
                frame = self._read_frame()
            else:
                active_cap = self.cap
                if active_cap is None or not active_cap.isOpened():
                    transient_cap = await asyncio.to_thread(self._open_capture, self.device_index)
                    active_cap = transient_cap

                if active_cap is not None and active_cap.isOpened():
                    # Warm up up to ~12 frames (~1.2s max) so Sony Imaging Edge switches past splash if camera is ready
                    is_sony = "sony" in self._device_name.lower() or "imaging edge" in self._device_name.lower()
                    max_warmup = 14 if is_sony else 5
                    for _ in range(max_warmup):
                        ret, fr = await asyncio.to_thread(active_cap.read)
                        if ret and fr is not None and fr.size > 0:
                            frame = fr
                            if is_sony and not self.is_sony_splash_frame(fr):
                                break
                        await asyncio.sleep(0.08)

            if frame is None:
                return CameraCaptureResult(
                    success=False,
                    image_path="",
                    error=(
                        f"Perangkat '{self._device_name}' terdeteksi, namun tidak dapat dibuka sekarang "
                        "(kemungkinan sedang aktif dipakai oleh browser/kiosk atau aplikasi lain)."
                    )
                )

            is_splash = False
            if "sony" in self._device_name.lower() or "imaging edge" in self._device_name.lower():
                is_splash = self.is_sony_splash_frame(frame)
            self._last_standby_splash = is_splash

            h, w = frame.shape[:2]
            if w < 1280:
                target_w = 1920 if (w * 9 == h * 16 or abs((w / max(1, h)) - (16 / 9)) < 0.08) else int(1080 * w / max(1, h))
                target_h = int(round(target_w * h / max(1, w)))
                high_res = cv2.resize(frame, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)
            else:
                high_res = frame

            out_h, out_w = high_res.shape[:2]
            os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
            cv2.imwrite(output_path, high_res, [cv2.IMWRITE_JPEG_QUALITY, 95])

            base, _ = os.path.splitext(output_path)
            thumb_path = f"{base}_thumb.webp"
            thumb_w = 320
            thumb_h = max(180, int(round(320 * out_h / max(1, out_w))))
            thumb = cv2.resize(high_res, (thumb_w, thumb_h), interpolation=cv2.INTER_AREA)
            cv2.imwrite(thumb_path, thumb, [cv2.IMWRITE_WEBP_QUALITY, 85])

            live_clip_path = None
            if generate_clip and len(self.ring_buffer) > 5:
                live_clip_path = f"{base}_live.gif"
                frames_to_gif = []
                for raw_jpeg in list(self.ring_buffer)[-20:]:
                    nparr = np.frombuffer(raw_jpeg, np.uint8)
                    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                    if img is not None:
                        rgb = cv2.cvtColor(cv2.resize(img, (480, 270)), cv2.COLOR_BGR2RGB)
                        frames_to_gif.append(Image.fromarray(rgb))
                if frames_to_gif:
                    frames_to_gif[0].save(
                        live_clip_path,
                        save_all=True,
                        append_images=frames_to_gif[1:],
                        duration=75,
                        loop=0,
                        optimize=True
                    )

            file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0
            hint_msg = None
            if is_splash:
                hint_msg = (
                    "Sony ILCE-6000 & Imaging Edge Webcam terdeteksi, namun feed masih menampilkan "
                    "logo standby (IEW). Pada kamera A6000: putar dial ke AUTO (iAuto), matikan "
                    "Ctrl w/ Smartphone / Wi-Fi, tutup Imaging Edge Desktop lain, atau jalankan USB Reset."
                )

            return CameraCaptureResult(
                success=True,
                image_path=output_path,
                thumbnail_path=thumb_path,
                live_clip_path=live_clip_path,
                width=out_w,
                height=out_h,
                size_bytes=file_size,
                is_standby_splash=is_splash,
                hint=hint_msg,
                error=None,
            )
        except Exception as e:
            return CameraCaptureResult(
                success=False,
                image_path="",
                error=str(e)
            )
        finally:
            if transient_cap is not None:
                try:
                    transient_cap.release()
                except Exception:
                    pass
            self._is_capturing = False

    def get_telemetry(self) -> CameraStatus:
        hint = None
        if self._last_standby_splash:
            hint = (
                "Sony Imaging Edge Webcam menampilkan logo standby (IEW). "
                "Pastikan dial mode A6000 di AUTO (iAuto), Ctrl w/ Smartphone OFF, "
                "dan tidak ada aplikasi kamera lain yang terbuka."
            )
        return CameraStatus(
            connected=self._is_connected,
            model=self._device_name,
            adapter="opencv_synthetic" if self.use_synthetic else self._adapter_id,
            battery_level=100 if self.use_synthetic else None,
            battery_pct=100 if self.use_synthetic else None,
            sensor_temperature=32.0 if self.use_synthetic else None,
            iso="Auto",
            shutter_speed="1/60",
            aperture="f/2.0",
            fps=float(self.target_fps) if self._is_connected else 0.0,
            live_view_active=self._is_connected,
            is_standby_splash=self._last_standby_splash,
            device_index=None if self.use_synthetic else self.device_index,
            usb_detected=self._usb_detected,
            usb_mode=self._usb_mode,
            hint=hint,
        )

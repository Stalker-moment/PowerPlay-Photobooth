"""
OpenCV Camera Adapter for USB Webcams, HDMI Capture Cards, and Synthetic Test Mode.
Provides robust fallback when physical DSLR is not plugged in.
"""

import asyncio
import os
import time
from typing import AsyncGenerator, Optional
import cv2
import numpy as np
from PIL import Image

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus


class OpenCVFallbackAdapter(BaseCameraAdapter):
    """
    Adapter using OpenCV cv2.VideoCapture.
    If physical hardware is unavailable, smoothly activates synthetic test generator.
    """

    def __init__(self, device_index: int = 0, target_fps: int = 30, width: int = 1920, height: int = 1080):
        super().__init__(ring_buffer_size=45)
        self.device_index = device_index
        self.target_fps = target_fps
        self.width = width
        self.height = height
        self.cap: Optional[cv2.VideoCapture] = None
        self.use_synthetic: bool = False
        self._frame_count: int = 0
        self._last_fps_calc_time = time.time()
        self._observed_fps: float = 30.0
        self._device_name: str = "Webcam / HDMI Capture"

    async def connect(self) -> bool:
        """
        Connect to camera.
        If USE_PHYSICAL_WEBCAM is not '1', defaults to synthetic simulator
        so the host webcam is NOT locked and remains free for browser Web photobooth.
        """
        # If physical webcam is not explicitly requested, use non-blocking synthetic mode
        use_physical = os.environ.get("USE_PHYSICAL_WEBCAM", "0") == "1"

        if use_physical:
            try:
                # Try opening device index (using DSHOW on Windows if available)
                if os.name == 'nt':
                    self.cap = cv2.VideoCapture(self.device_index, cv2.CAP_DSHOW)
                else:
                    self.cap = cv2.VideoCapture(self.device_index)

                if self.cap and self.cap.isOpened():
                    self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
                    self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
                    self.cap.set(cv2.CAP_PROP_FPS, self.target_fps)
                    self.use_synthetic = False
                    self._is_connected = True
                    self._device_name = f"OpenCV VideoCapture (Device {self.device_index})"
                    return True
            except Exception:
                pass

        # Fallback to high-quality synthetic simulation mode (zero webcam locking)
        if self.cap:
            try:
                self.cap.release()
            except Exception:
                pass
            self.cap = None

        self.use_synthetic = True
        self._is_connected = True
        self._device_name = "CAM. Synthetic Kiosk Camera Simulator (Passive)"
        return True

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
        # 1280x720 canvas
        w, h = 1280, 720
        # CAM. Calm Soft Blue background (#F3F7FC -> BGR: 252, 247, 243)
        frame = np.full((h, w, 3), (252, 247, 243), dtype=np.uint8)

        # Draw soft-blue framing card
        cv2.rectangle(frame, (80, 60), (w - 80, h - 60), (220, 210, 195), -1)
        cv2.rectangle(frame, (80, 60), (w - 80, h - 60), (174, 118, 80), 2)  # #5076AE in BGR

        # Draw camera viewfinder guidelines (crosshairs)
        cx, cy = w // 2, h // 2
        cv2.line(frame, (cx - 40, cy), (cx + 40, cy), (174, 118, 80), 1)
        cv2.line(frame, (cx, cy - 40), (cx, cy + 40), (174, 118, 80), 1)

        # Animated avatar simulation (pulsing oval circle in center)
        pulse = int(15 * np.sin(self._frame_count * 0.1))
        # Draw head / face silhouette (#223751 -> BGR: 81, 55, 34)
        cv2.circle(frame, (cx, cy - 30), 75 + pulse, (81, 55, 34), -1)
        cv2.ellipse(frame, (cx, cy + 130), (120 + pulse, 90), 0, 0, 180, (81, 55, 34), -1)

        # Header Text
        cv2.putText(frame, "CAM. PHOTOBOOTH LIVE VIEW", (120, 110),
                    cv2.FONT_HERSHEY_DUPLEX, 0.9, (81, 55, 34), 2, cv2.LINE_AA)
        
        # Mode & Telemetry info
        cv2.putText(frame, f"Mode: Universal Camera Bridge | Device: {self._device_name}", (120, 145),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (130, 110, 90), 1, cv2.LINE_AA)

        # Timestamp and frame counter
        now_str = time.strftime("%Y-%m-%d %H:%M:%S")
        cv2.putText(frame, f"REC [LIVE] | {now_str} | Frame #{self._frame_count}", (120, h - 90),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (40, 40, 200), 2, cv2.LINE_AA)

        return frame

    def _read_frame(self) -> Optional[np.ndarray]:
        """Read frame from physical camera or generate synthetic frame."""
        if not self._is_connected:
            return None

        if self.use_synthetic or self.cap is None:
            return self._generate_synthetic_frame()

        ret, frame = self.cap.read()
        if not ret or frame is None:
            return self._generate_synthetic_frame()

        return frame

    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        """Stream MJPEG frames at target fps and buffer to ring buffer."""
        frame_interval = 1.0 / max(1, self.target_fps)

        while self._is_connected:
            start_time = time.time()

            # Skip streaming frame read during physical shutter lock
            if not self._is_capturing:
                frame = self._read_frame()
                if frame is not None:
                    # Encode to JPEG
                    ret, jpeg_buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
                    if ret:
                        jpeg_bytes = jpeg_buffer.tobytes()
                        # Append to live boomerang ring buffer
                        self.ring_buffer.append(jpeg_bytes)
                        yield jpeg_bytes

            # Maintain frame pacing
            elapsed = time.time() - start_time
            sleep_duration = max(0.001, frame_interval - elapsed)
            await asyncio.sleep(sleep_duration)

    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True
    ) -> CameraCaptureResult:
        """
        Freeze live view briefly, acquire high-res still image, write to disk,
        generate quick thumbnail, and compile 1.5s live boomerang clip.
        """
        self._is_capturing = True
        try:
            # Let momentary shutter pause simulate hardware shutter lock
            await asyncio.sleep(0.05)

            frame = self._read_frame()
            if frame is None:
                frame = self._generate_synthetic_frame()

            # Resize to target high-res dimensions (e.g. 1920x1080 or native 3000x2000)
            high_res = cv2.resize(frame, (1920, 1080), interpolation=cv2.INTER_LANCZOS4)

            os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
            cv2.imwrite(output_path, high_res, [cv2.IMWRITE_JPEG_QUALITY, 95])

            # Generate thumbnail
            base, ext = os.path.splitext(output_path)
            thumb_path = f"{base}_thumb.webp"
            thumb = cv2.resize(high_res, (320, 240), interpolation=cv2.INTER_AREA)
            cv2.imwrite(thumb_path, thumb, [cv2.IMWRITE_WEBP_QUALITY, 85])

            # Generate live boomerang / animated clip from ring buffer if requested
            live_clip_path = None
            if generate_clip and len(self.ring_buffer) > 5:
                live_clip_path = f"{base}_live.gif"
                frames_to_gif = []
                # Sample recent frames from ring buffer
                for raw_jpeg in list(self.ring_buffer)[-20:]:
                    nparr = np.frombuffer(raw_jpeg, np.uint8)
                    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                    if img is not None:
                        # Convert BGR to RGB and scale down for fast GIF
                        rgb = cv2.cvtColor(cv2.resize(img, (480, 270)), cv2.COLOR_BGR2RGB)
                        frames_to_gif.append(Image.fromarray(rgb))

                if frames_to_gif:
                    # Save looping animated GIF
                    frames_to_gif[0].save(
                        live_clip_path,
                        save_all=True,
                        append_images=frames_to_gif[1:],
                        duration=75,
                        loop=0,
                        optimize=True
                    )

            file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0

            return CameraCaptureResult(
                success=True,
                image_path=output_path,
                thumbnail_path=thumb_path,
                live_clip_path=live_clip_path,
                width=1920,
                height=1080,
                size_bytes=file_size,
                error=None
            )
        except Exception as e:
            return CameraCaptureResult(
                success=False,
                image_path="",
                error=str(e)
            )
        finally:
            self._is_capturing = False

    def get_telemetry(self) -> CameraStatus:
        return CameraStatus(
            connected=self._is_connected,
            model=self._device_name,
            adapter="opencv_synthetic" if self.use_synthetic else "opencv",
            battery_level=100 if self.use_synthetic else None,
            sensor_temperature=32.0 if self.use_synthetic else None,
            iso="Auto",
            shutter_speed="1/60",
            aperture="f/2.0",
            fps=float(self.target_fps)
        )


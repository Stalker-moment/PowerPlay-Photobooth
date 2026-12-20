"""
Base Camera Adapter Interface and Data Transfer Objects.
Defines the contract for all physical and virtual camera hardware in CAM. Kiosk.
"""

from abc import ABC, abstractmethod
from collections import deque
from typing import AsyncGenerator, Deque, Optional
from pydantic import BaseModel, ConfigDict, Field


class CameraStatus(BaseModel):
    """Telemetry report of connected camera hardware."""
    model_config = ConfigDict(extra="allow")

    connected: bool = Field(default=False, description="Whether camera is active and ready")
    model: str = Field(default="Unknown", description="Camera model name or device identifier")
    adapter: str = Field(default="None", description="Underlying adapter type (gphoto2, edsdk, sony_uvc, opencv, synthetic)")
    battery_level: Optional[int] = Field(default=None, description="Battery percentage (0-100) if supported")
    battery_pct: Optional[int] = Field(default=None, description="Alias of battery percentage for UI compatibility")
    sensor_temperature: Optional[float] = Field(default=None, description="Sensor temperature in Celsius if supported")
    iso: Optional[str] = Field(default=None, description="Current ISO setting")
    shutter_speed: Optional[str] = Field(default=None, description="Current shutter speed")
    aperture: Optional[str] = Field(default=None, description="Current aperture f-number")
    fps: float = Field(default=0.0, description="Observed live-view frame rate")
    live_view_active: bool = Field(default=False, description="Whether live-view stream or UVC source is available")
    is_standby_splash: bool = Field(default=False, description="True if virtual driver shows standby/splash logo")
    device_index: Optional[int] = Field(default=None, description="Resolved DirectShow/MSMF device index")
    usb_detected: bool = Field(default=False, description="Whether physical camera is enumerated on USB/WPD")
    usb_mode: Optional[str] = Field(default=None, description="Detected USB mode (PC_REMOTE, MASS_STORAGE, PTP, etc.)")
    error: Optional[str] = Field(default=None, description="Human-readable error or disconnected detail")
    hint: Optional[str] = Field(default=None, description="Actionable setup hint for operator")


class CameraCaptureResult(BaseModel):
    """Result of a high-resolution shutter capture."""
    model_config = ConfigDict(extra="allow")

    success: bool = Field(default=False)
    image_path: str = Field(default="")
    thumbnail_path: Optional[str] = Field(default=None)
    live_clip_path: Optional[str] = Field(default=None)
    width: int = Field(default=0)
    height: int = Field(default=0)
    size_bytes: int = Field(default=0)
    is_standby_splash: bool = Field(default=False)
    error: Optional[str] = Field(default=None)
    hint: Optional[str] = Field(default=None)


class BaseCameraAdapter(ABC):
    """
    Abstract Base Class for camera adapters.
    Ensures that DSLR, Mirrorless, Webcams, and synthetic test cameras
    expose a unified API to the photobooth kiosk engine.
    """

    def __init__(self, ring_buffer_size: int = 45):
        # Ring buffer for storing recent live frames (e.g. 45 frames @ 30fps = 1.5s live boomerang)
        self.ring_buffer: Deque[bytes] = deque(maxlen=ring_buffer_size)
        self._is_connected: bool = False
        self._is_capturing: bool = False

    @abstractmethod
    async def connect(self) -> bool:
        """Initialize connection to physical camera device."""
        pass

    @abstractmethod
    async def disconnect(self) -> None:
        """Release camera hardware resources."""
        pass

    @abstractmethod
    def is_connected(self) -> bool:
        """Check if camera device is currently connected."""
        pass

    @abstractmethod
    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        """
        Yield JPEG-compressed binary byte frames for MJPEG streaming.
        Maintains ring-buffer for live boomerang compilation.
        """
        pass

    @abstractmethod
    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True
    ) -> CameraCaptureResult:
        """
        Trigger autofocus and physical shutter, download raw/high-res JPEG
        directly from camera RAM to output_path, create thumbnail, and optionally
        generate a 1.5s live boomerang clip from recent ring-buffer frames.
        """
        pass

    @abstractmethod
    def get_telemetry(self) -> CameraStatus:
        """Query and return real-time camera hardware status."""
        pass

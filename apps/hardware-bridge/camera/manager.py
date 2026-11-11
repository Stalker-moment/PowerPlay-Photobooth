"""
Camera Manager Factory & Coordinator.
Selects and manages the best available camera adapter (DSLR -> Canon EDSDK -> OpenCV/Webcam).
"""

from typing import AsyncGenerator, Optional
from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus
from .gphoto2_adapter import GPhoto2Adapter
from .edsdk_adapter import CanonEDSDKAdapter
from .opencv_adapter import OpenCVFallbackAdapter


class CameraManager:
    """
    Coordinator managing camera lifecycle and adapter switching.
    """

    def __init__(self):
        self.active_adapter: Optional[BaseCameraAdapter] = None
        self._opencv_adapter = OpenCVFallbackAdapter()
        self._gphoto2_adapter = GPhoto2Adapter()
        self._edsdk_adapter = CanonEDSDKAdapter()

    async def initialize(self) -> BaseCameraAdapter:
        """
        Auto-detect and connect best available camera hardware in priority order:
        1. GPhoto2 (Physical DSLR via USB PTP)
        2. Canon EDSDK (Windows Canon tethering)
        3. OpenCV Fallback (Webcam / HDMI capture card / Synthetic mode)
        """
        # Try gPhoto2 DSLR
        try:
            if await self._gphoto2_adapter.connect():
                self.active_adapter = self._gphoto2_adapter
                return self.active_adapter
        except Exception:
            pass

        # Try Canon EDSDK
        try:
            if await self._edsdk_adapter.connect():
                self.active_adapter = self._edsdk_adapter
                return self.active_adapter
        except Exception:
            pass

        # Fallback to OpenCV / Synthetic
        await self._opencv_adapter.connect()
        self.active_adapter = self._opencv_adapter
        return self.active_adapter

    async def shutdown(self) -> None:
        """Disconnect active camera."""
        if self.active_adapter:
            await self.active_adapter.disconnect()
            self.active_adapter = None

    def get_adapter(self) -> BaseCameraAdapter:
        """Return currently active camera adapter."""
        if self.active_adapter is None:
            # Synchronously prepare fallback if called before initialize
            self.active_adapter = self._opencv_adapter
        return self.active_adapter

    async def switch_adapter(self, adapter_name: str) -> bool:
        """Manually force switch to specific adapter (e.g. for testing)."""
        if self.active_adapter:
            await self.active_adapter.disconnect()

        if adapter_name.lower() in ("gphoto2", "dslr"):
            if await self._gphoto2_adapter.connect():
                self.active_adapter = self._gphoto2_adapter
                return True
        elif adapter_name.lower() in ("edsdk", "canon"):
            if await self._edsdk_adapter.connect():
                self.active_adapter = self._edsdk_adapter
                return True
        elif adapter_name.lower() in ("opencv", "synthetic", "webcam"):
            await self._opencv_adapter.connect()
            self.active_adapter = self._opencv_adapter
            return True

        # Revert to opencv if requested failed
        await self._opencv_adapter.connect()
        self.active_adapter = self._opencv_adapter
        return False

    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        adapter = self.get_adapter()
        async for frame in adapter.stream_live_view():
            yield frame

    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True
    ) -> CameraCaptureResult:
        adapter = self.get_adapter()
        return await adapter.capture_high_res(output_path, generate_clip=generate_clip)

    def get_telemetry(self) -> CameraStatus:
        adapter = self.get_adapter()
        return adapter.get_telemetry()


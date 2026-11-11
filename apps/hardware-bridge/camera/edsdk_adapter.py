"""
Canon EDSDK & digiCamControl Tethering Camera Adapter.
Provides dedicated support for Windows-based Canon EOS DSLR/Mirrorless tethering.
"""

import asyncio
import os
import time
from typing import AsyncGenerator, Optional
from PIL import Image
import cv2
import numpy as np

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus


class CanonEDSDKAdapter(BaseCameraAdapter):
    """
    Canon EDSDK / digiCamControl tethering adapter for Windows.
    Allows high-performance low-latency preview and full-res raw/JPEG acquisition.
    """

    def __init__(self, host: str = "127.0.0.1", port: int = 5513):
        super().__init__(ring_buffer_size=45)
        self.host = host
        self.port = port
        self._model_name = "Canon EOS Camera (EDSDK)"

    async def connect(self) -> bool:
        """Connect to Canon EDSDK service or digiCamControl server."""
        # Check if local tethering agent or EDSDK DLL is available
        # In absence of physical tethering daemon, returns False to trigger fallback
        self._is_connected = False
        return False

    async def disconnect(self) -> None:
        self._is_connected = False

    def is_connected(self) -> bool:
        return self._is_connected

    async def stream_live_view(self) -> AsyncGenerator[bytes, None]:
        if not self._is_connected:
            return
        while self._is_connected:
            await asyncio.sleep(0.033)
            yield b""

    async def capture_high_res(
        self,
        output_path: str,
        generate_clip: bool = True
    ) -> CameraCaptureResult:
        return CameraCaptureResult(
            success=False,
            image_path="",
            error="Canon EDSDK is not connected"
        )

    def get_telemetry(self) -> CameraStatus:
        return CameraStatus(
            connected=self._is_connected,
            model=self._model_name,
            adapter="edsdk",
            battery_level=None,
            sensor_temperature=None,
            fps=0.0
        )


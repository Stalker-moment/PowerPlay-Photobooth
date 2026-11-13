"""
Camera Manager Factory & Coordinator.
Provides universal multi-brand external camera support (Canon, Nikon, Sony, Fujifilm, Panasonic Lumix,
Universal HDMI Capture Cards, Webcams, and Synthetic Test Mode) for CAM. Photobooth Kiosk.
"""

import asyncio
import base64
import os
import tempfile
import time
from typing import AsyncGenerator, Optional
import cv2
import numpy as np

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus
from .gphoto2_adapter import GPhoto2Adapter
from .edsdk_adapter import CanonEDSDKAdapter
from .opencv_adapter import OpenCVFallbackAdapter


# Universal Camera Brand Driver Profiles
CAMERA_BRAND_DRIVERS = [
    {
        "id": "canon_edsdk",
        "brand": "Canon",
        "name": "Canon EOS DSLR & Mirrorless (EDSDK / PTP)",
        "adapter": "edsdk",
        "protocol": "Canon EDSDK v13.x / USB PTP",
        "description": "Dukungan resmi Canon EOS (1300D, 1500D, 200D II, 3000D, 80D, 90D, R50, R100, R10, R6)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["EOS 1300D / Rebel T6", "EOS 1500D / 2000D / T7", "EOS 200D II / SL3", "EOS 3000D / 4000D", "EOS R50", "EOS R100", "EOS R10", "EOS R8", "EOS 80D / 90D"],
    },
    {
        "id": "nikon_ptp",
        "brand": "Nikon",
        "name": "Nikon D-Series & Z-Series (USB PTP)",
        "adapter": "gphoto2",
        "protocol": "Nikon USB PTP / MTP SDK",
        "description": "Dukungan penuh Nikon DSLR & Mirrorless (D3400, D3500, D5600, D7500, Z30, Z50, Zfc, Z5)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["Nikon D3400", "Nikon D3500", "Nikon D5300 / D5600", "Nikon D7500", "Nikon D850", "Nikon Z30", "Nikon Z50", "Nikon Zfc", "Nikon Z5 / Z6 II"],
    },
    {
        "id": "sony_alpha",
        "brand": "Sony",
        "name": "Sony Alpha & ZV Mirrorless (PC Remote / UVC)",
        "adapter": "opencv",
        "protocol": "Sony USB PC Remote / UVC Streaming",
        "description": "Dukungan Sony Mirrorless & Vlog (A6000, A6100, A6400, A6700, A7 III, A7 IV, ZV-E10, ZV-1)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["Sony Alpha A6000", "Sony Alpha A6400", "Sony Alpha A6700", "Sony Alpha A7 III", "Sony Alpha A7 IV", "Sony ZV-E10", "Sony ZV-E10 II", "Sony ZV-1 / ZV-1 II"],
    },
    {
        "id": "fujifilm_ptp",
        "brand": "Fujifilm",
        "name": "Fujifilm X-Series & GFX (USB Tether)",
        "adapter": "gphoto2",
        "protocol": "Fujifilm USB PTP / X Webcam",
        "description": "Dukungan Fujifilm X-Series (X-T3, X-T4, X-T5, X-S10, X-S20, X-T30, X100V, X100VI)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["Fujifilm X-T3 / X-T4 / X-T5", "Fujifilm X-S10 / X-S20", "Fujifilm X-T30 / X-T30 II", "Fujifilm X100V / X100VI", "Fujifilm GFX 50S / 100"],
    },
    {
        "id": "lumix_ptp",
        "brand": "Panasonic",
        "name": "Panasonic Lumix G & S Series (Lumix Tether)",
        "adapter": "gphoto2",
        "protocol": "Panasonic Lumix USB PTP / Streaming",
        "description": "Dukungan Panasonic Lumix (GH4, GH5, GH6, S5, S5 II, G9, G100)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["Lumix GH4 / GH5 / GH6", "Lumix S5 / S5 II", "Lumix G9", "Lumix G100"],
    },
    {
        "id": "camlink_hdmi",
        "brand": "Universal",
        "name": "Universal HDMI Capture Card (Cam Link 4K / USB3 HDMI)",
        "adapter": "opencv",
        "protocol": "DirectShow Clean HDMI (UVC)",
        "description": "Kompatibel 100% untuk SEMUA merk kamera DSLR & Mirrorless yang memiliki output Clean HDMI (Elgato Cam Link, Magewell, MiraBox, dsb)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": False,
        "supported_models": ["Semua Kamera dengan Clean HDMI", "Elgato Cam Link 4K", "Magewell USB Capture HDMI", "MiraBox USB3.0", "Generic USB3 HDMI Dongle"],
    },
    {
        "id": "opencv_webcam",
        "brand": "Logitech / Generic",
        "name": "DirectShow Video Device / Web Camera",
        "adapter": "opencv",
        "protocol": "DirectShow UVC",
        "description": "Webcam USB plug-and-play (Logitech Brio 4K, C920, C922, Webcam Internal Laptop, OBS Virtual Camera)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": False,
        "supported_models": ["Logitech Brio 4K", "Logitech C920 / C922", "Logitech C930e", "OBS Virtual Camera", "Webcam Laptop DirectShow"],
    },
    {
        "id": "synthetic_simulator",
        "brand": "Simulator",
        "name": "CAM. Synthetic Kiosk Camera Simulator (Passive)",
        "adapter": "opencv_synthetic",
        "protocol": "In-Memory Test Generator",
        "description": "Mode uji coba simulasi interaktif tanpa mengunci hardware fisik kamera",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": False,
        "supported_models": ["Kiosk Studio Test Generator"],
    },
]


class CameraManager:
    """
    Universal Camera Manager Factory & Coordinator.
    Selects and manages the best available camera adapter with brand-specific drivers.
    """

    def __init__(self):
        self.active_adapter: Optional[BaseCameraAdapter] = None
        self._opencv_adapter = OpenCVFallbackAdapter()
        self._gphoto2_adapter = GPhoto2Adapter()
        self._edsdk_adapter = CanonEDSDKAdapter()
        self._selected_adapter_name: str = "auto"
        self._selected_brand: str = "Universal"

    async def initialize(self) -> Optional[BaseCameraAdapter]:
        """
        Auto-detect and connect best available physical camera hardware in priority order:
        1. GPhoto2 (Physical DSLR via USB PTP)
        2. Canon EDSDK (Windows Canon tethering)
        3. OpenCV Fallback (Physical USB Webcam or HDMI capture card)

        Does NOT automatically activate synthetic simulator. If no physical hardware is present,
        sets active_adapter to None and reports disconnected.
        """
        # 1. Try gPhoto2 DSLR (Canon, Nikon, Sony, Fuji via PTP)
        try:
            if await self._gphoto2_adapter.connect():
                self.active_adapter = self._gphoto2_adapter
                self._selected_brand = "DSLR / Mirrorless (PTP)"
                self._selected_adapter_name = "gphoto2"
                return self.active_adapter
        except Exception:
            pass

        # 2. Try Canon EDSDK
        try:
            if await self._edsdk_adapter.connect():
                self.active_adapter = self._edsdk_adapter
                self._selected_brand = "Canon"
                self._selected_adapter_name = "edsdk"
                return self.active_adapter
        except Exception:
            pass

        # 3. Try OpenCV (physical DirectShow webcam / HDMI capture card only, NO synthetic fallback)
        try:
            if await self._opencv_adapter.connect(allow_synthetic=False):
                self.active_adapter = self._opencv_adapter
                self._selected_brand = "Webcam / HDMI Capture"
                self._selected_adapter_name = "opencv"
                return self.active_adapter
        except Exception:
            pass

        # No physical camera detected: leave disconnected
        self.active_adapter = None
        self._selected_brand = "None"
        self._selected_adapter_name = "none"
        return None

    async def shutdown(self) -> None:
        """Disconnect active camera."""
        if self.active_adapter:
            await self.active_adapter.disconnect()
            self.active_adapter = None

    def get_adapter(self) -> BaseCameraAdapter:
        """Return currently active camera adapter or fallback disconnected adapter."""
        if self.active_adapter is not None:
            return self.active_adapter
        return self._opencv_adapter

    async def switch_adapter(self, adapter_name: str) -> bool:
        """
        Manually switch to specific camera adapter / brand driver.
        Validates real physical connectivity. Does NOT fall back to synthetic
        unless 'synthetic' / 'synthetic_simulator' is explicitly chosen.
        """
        norm = (adapter_name or "").lower().strip()
        self._selected_adapter_name = norm

        if self.active_adapter:
            await self.active_adapter.disconnect()
            self.active_adapter = None

        # 1. AUTO DETECT PHYSICAL HARDWARE
        if norm in ("auto", "auto_detect", ""):
            res = await self.initialize()
            return res is not None

        # 2. CANON EOS (EDSDK / PTP)
        if norm in ("canon", "canon_edsdk", "edsdk"):
            self._selected_brand = "Canon"
            try:
                if await self._edsdk_adapter.connect():
                    self.active_adapter = self._edsdk_adapter
                    return True
            except Exception:
                pass
            # Try gPhoto2 PTP for Canon
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            # Physical camera not detected
            self.active_adapter = None
            return False

        # 3. NIKON (PTP)
        if norm in ("nikon", "nikon_ptp", "nikon_gphoto"):
            self._selected_brand = "Nikon"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 4. SONY ALPHA & ZV
        if norm in ("sony", "sony_alpha", "sony_ptp"):
            self._selected_brand = "Sony"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 5. FUJIFILM (PTP / TETHER)
        if norm in ("fujifilm", "fujifilm_ptp", "fuji"):
            self._selected_brand = "Fujifilm"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 6. PANASONIC LUMIX
        if norm in ("lumix", "lumix_ptp", "panasonic"):
            self._selected_brand = "Panasonic"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 7. UNIVERSAL HDMI CAPTURE CARD (Cam Link / Magewell / USB3 HDMI)
        if norm in ("camlink", "camlink_hdmi", "hdmi", "capture_card"):
            self._selected_brand = "Universal HDMI"
            try:
                self._opencv_adapter.device_index = 0
                if await self._opencv_adapter.connect(allow_synthetic=False):
                    self.active_adapter = self._opencv_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 8. DIRECTSHOW WEBCAM
        if norm in ("opencv", "opencv_webcam", "webcam"):
            self._selected_brand = "Logitech / Webcam"
            try:
                if await self._opencv_adapter.connect(allow_synthetic=False):
                    self.active_adapter = self._opencv_adapter
                    return True
            except Exception:
                pass
            self.active_adapter = None
            return False

        # 9. SYNTHETIC SIMULATOR (Only when explicitly selected for dev/testing)
        if norm in ("synthetic", "synthetic_simulator", "simulator"):
            self._selected_brand = "Simulator"
            await self._opencv_adapter.connect(allow_synthetic=True)
            self.active_adapter = self._opencv_adapter
            return True

        self.active_adapter = None
        return False

    async def start_reconnect_loop(self):
        """
        Background periodic task that attempts to reconnect a disconnected physical camera
        or re-bind when a DSLR/Mirrorless camera is plugged back in.
        """
        while True:
            await asyncio.sleep(15)
            try:
                # If currently on fallback simulator or active adapter is disconnected, probe for hardware
                if self.active_adapter is None or not self.active_adapter.is_connected() or isinstance(self.active_adapter, OpenCVFallbackAdapter):
                    # 1. Probe for PTP camera (gphoto2)
                    try:
                        import gphoto2 as gp
                        context = gp.Context()
                        cameras = gp.Camera.autodetect(context)
                        if len(cameras) > 0 and self.active_adapter != self._gphoto2_adapter:
                            if await self._gphoto2_adapter.connect():
                                self.active_adapter = self._gphoto2_adapter
                                print(f"[CameraManager] Reconnected USB PTP camera: {cameras[0][0]}")
                                continue
                    except Exception:
                        pass

                    # 2. Probe Canon EDSDK
                    if self._edsdk_adapter.is_connected() and self.active_adapter != self._edsdk_adapter:
                        self.active_adapter = self._edsdk_adapter
                        print("[CameraManager] Reconnected Canon EDSDK camera")
            except asyncio.CancelledError:
                break
            except Exception:
                pass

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
        """Returns telemetry of connected camera hardware or explicit disconnected status."""
        if self.active_adapter is None or not self.active_adapter.is_connected():
            brand_label = f" ({self._selected_brand})" if self._selected_brand and self._selected_brand not in ("None", "Universal") else ""
            return CameraStatus(
                connected=False,
                model=f"Kamera Fisik Terputus{brand_label}",
                adapter=self._selected_adapter_name or "none",
                fps=0.0,
                live_view_active=False,
                battery_pct=None,
                error="Kamera eksternal tidak terhubung. Sambungkan kabel USB atau aktifkan daya kamera."
            )
        return self.active_adapter.get_telemetry()

    async def test_capture(self) -> dict:
        """
        Takes a test snapshot and returns JPEG base64 DataURL for instant operator preview.
        Accurately fails if no physical camera hardware is connected.
        """
        if self.active_adapter is None or not self.active_adapter.is_connected():
            brand_hint = f" ({self._selected_brand})" if self._selected_brand and self._selected_brand not in ("None", "Universal") else ""
            return {
                "success": False,
                "error": f"Kamera fisik{brand_hint} tidak terhubung. Pasang kabel USB kamera atau nyalakan kamera terlebih dahulu.",
                "width": 0,
                "height": 0,
                "model": f"Kamera Terputus{brand_hint}",
                "adapter": self._selected_adapter_name or "none",
                "image_base64": None,
                "telemetry": self.get_telemetry().model_dump(),
            }

        temp_dir = tempfile.gettempdir()
        temp_file = os.path.join(temp_dir, f"cam_test_shutter_{int(time.time() * 1000)}.jpg")
        
        result = await self.capture_high_res(temp_file, generate_clip=False)
        
        b64_image = None
        if result.success and os.path.exists(temp_file):
            try:
                with open(temp_file, "rb") as f:
                    raw_bytes = f.read()
                    b64_image = f"data:image/jpeg;base64,{base64.b64encode(raw_bytes).decode('ascii')}"
            except Exception:
                pass
            finally:
                try:
                    os.remove(temp_file)
                except Exception:
                    pass

        telemetry = self.get_telemetry()

        return {
            "success": result.success,
            "error": result.error if not result.success else None,
            "width": result.width or 1280,
            "height": result.height or 720,
            "model": telemetry.model,
            "adapter": telemetry.adapter,
            "image_base64": b64_image,
            "telemetry": telemetry.model_dump(),
        }

    def enumerate_devices(self) -> list[dict]:
        """
        Enumerate all detected camera devices and available brand drivers.
        Returns a list of device descriptors with capability flags.
        """
        devices = []
        active = self.get_adapter()
        active_telemetry = active.get_telemetry()

        # 1. Detect any live USB PTP camera via gphoto2
        detected_ptp_models = []
        try:
            import gphoto2 as gp
            context = gp.Context()
            camera_list = gp.Camera.autodetect(context)
            for name, addr in camera_list:
                detected_ptp_models.append((name, addr))
                devices.append({
                    "id": f"physical_ptp_{addr}",
                    "brand": "DSLR/Mirrorless",
                    "name": f"📷 {name} (USB PTP)",
                    "adapter": "gphoto2",
                    "protocol": f"USB PTP @ {addr}",
                    "description": f"Kamera fisik terdeteksi di port {addr}",
                    "can_live_view": True,
                    "can_capture_high_res": True,
                    "supports_burst": True,
                    "supports_hardware_shutter": True,
                    "battery_supported": True,
                    "is_active": (active == self._gphoto2_adapter),
                    "status": "CONNECTED_READY"
                })
        except Exception:
            pass

        # 2. Check Canon EDSDK physical status
        edsdk_connected = self._edsdk_adapter.is_connected()
        if edsdk_connected:
            devices.append({
                "id": "edsdk_canon_live",
                "brand": "Canon",
                "name": "🔴 Canon EOS Digital Camera (Active EDSDK)",
                "adapter": "edsdk",
                "protocol": "Canon EDSDK DLL",
                "description": "Kamera Canon EOS terhubung melalui EDSDK tethering",
                "can_live_view": True,
                "can_capture_high_res": True,
                "supports_burst": True,
                "supports_hardware_shutter": True,
                "battery_supported": True,
                "is_active": (active == self._edsdk_adapter),
                "status": "CONNECTED_READY"
            })

        # 3. Add all brand driver profiles
        for driver in CAMERA_BRAND_DRIVERS:
            is_active = False
            # Check if this driver matches currently active adapter
            if driver["id"] == self._selected_adapter_name:
                is_active = True
            elif active_telemetry.adapter == driver["adapter"]:
                if driver["id"] == "synthetic_simulator" and "synthetic" in active_telemetry.model.lower():
                    is_active = True
                elif driver["id"] == "opencv_webcam" and "webcam" in active_telemetry.model.lower():
                    is_active = True

            devices.append({
                "id": driver["id"],
                "brand": driver["brand"],
                "name": driver["name"],
                "adapter": driver["adapter"],
                "protocol": driver["protocol"],
                "description": driver["description"],
                "can_live_view": driver["can_live_view"],
                "can_capture_high_res": driver["can_capture_high_res"],
                "supports_burst": driver["supports_burst"],
                "supports_hardware_shutter": driver["supports_hardware_shutter"],
                "supported_models": driver.get("supported_models", []),
                "is_active": is_active,
                "status": "ACTIVE" if is_active else "AVAILABLE"
            })

        return devices

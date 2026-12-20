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
from typing import Any, AsyncGenerator, Dict, List, Optional

from .base import BaseCameraAdapter, CameraCaptureResult, CameraStatus
from .gphoto2_adapter import GPhoto2Adapter
from .edsdk_adapter import CanonEDSDKAdapter
from .opencv_adapter import OpenCVFallbackAdapter
from .windows_devices import probe_windows_cameras


CAMERA_BRAND_DRIVERS = [
    {
        "id": "canon_edsdk",
        "brand": "Canon",
        "name": "Canon EOS DSLR & Mirrorless (EDSDK / PTP)",
        "adapter": "edsdk",
        "protocol": "Canon EDSDK v13.x / USB PTP",
        "description": "Dukungan resmi Canon EOS (700D, 1300D, 1500D, 200D II, 3000D, 80D, 90D, R50, R100, R10, R6) via EOS Webcam Utility / USB",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["EOS 700D / Rebel T5i (EOS Webcam Utility)", "EOS 1300D / Rebel T6", "EOS 1500D / 2000D / T7", "EOS 200D II / SL3", "EOS 3000D / 4000D", "EOS R50", "EOS R100", "EOS R10", "EOS R8", "EOS 80D / 90D"],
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
        "name": "Sony Alpha & ZV Mirrorless (PC Remote / Imaging Edge)",
        "adapter": "sony_alpha",
        "protocol": "Sony USB PC Remote / Imaging Edge Webcam",
        "description": "Dukungan Sony Mirrorless & Vlog (A6000, A6100, A6400, A6700, A7 III, A7 IV, ZV-E10, ZV-1)",
        "can_live_view": True,
        "can_capture_high_res": True,
        "supports_burst": True,
        "supports_hardware_shutter": True,
        "supported_models": ["Sony Alpha A6000 (ILCE-6000)", "Sony Alpha A6400", "Sony Alpha A6700", "Sony Alpha A7 III", "Sony Alpha A7 IV", "Sony ZV-E10", "Sony ZV-E10 II", "Sony ZV-1 / ZV-1 II"],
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
        "adapter": "camlink_hdmi",
        "protocol": "DirectShow / MSMF Clean HDMI (UVC)",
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
        "name": "DirectShow / MSMF Video Device / Web Camera",
        "adapter": "opencv",
        "protocol": "DirectShow / MSMF UVC",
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
    Selects and manages the best available camera adapter with Windows PnP/WinRT
    detection (Sony A6000 PC Remote + Imaging Edge Webcam, HDMI capture, webcams)
    and gPhoto2 / EDSDK adapters.
    """

    def __init__(self):
        self.active_adapter: Optional[BaseCameraAdapter] = None
        self._opencv_adapter = OpenCVFallbackAdapter()
        self._gphoto2_adapter = GPhoto2Adapter()
        self._edsdk_adapter = CanonEDSDKAdapter()
        self._selected_adapter_name: str = "auto"
        self._selected_brand: str = "Universal"
        self._last_error: Optional[str] = None
        self._last_hint: Optional[str] = None
        self._last_usb_detected: bool = False
        self._last_usb_mode: Optional[str] = None
        self._last_usb_model: Optional[str] = None

    def _find_sony_windows_state(self, force_refresh: bool = True) -> Dict[str, Any]:
        probe = probe_windows_cameras(force_refresh=force_refresh)
        vdevs = probe.get("video_devices") or []
        ucams = probe.get("usb_cameras") or []

        sony_video = next((d for d in vdevs if d.get("brand") == "Sony"), None)
        sony_usb = next(
            (u for u in ucams if u.get("brand") == "Sony" and u.get("pnp_class", "").upper() == "WPD"),
            None,
        ) or next((u for u in ucams if u.get("brand") == "Sony" and u.get("usb_mode") == "MASS_STORAGE"), None)
        return {"sony_video": sony_video, "sony_usb": sony_usb, "probe": probe}

    async def initialize(self) -> Optional[BaseCameraAdapter]:
        """
        Auto-detect and connect best available physical camera hardware in priority order:
        1. GPhoto2 (Physical DSLR via USB PTP)
        2. Canon EDSDK (Windows Canon tethering)
        3. External Windows DSLR / Sony A6000 (PC Remote + Imaging Edge Webcam) / HDMI Capture Card
        4. OpenCV physical webcam (only when USE_PHYSICAL_WEBCAM == '1')
        """
        self._last_error = None
        self._last_hint = None
        self._last_usb_detected = False
        self._last_usb_mode = None
        self._last_usb_model = None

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

        # 3. Windows PnP & WinRT VideoCapture detection (Sony ILCE-6000, HDMI Capture, External UVC)
        if os.name == "nt":
            sony_state = self._find_sony_windows_state(force_refresh=True)
            sony_video = sony_state["sony_video"]
            sony_usb = sony_state["sony_usb"]
            probe = sony_state["probe"]

            if sony_usb is not None:
                self._last_usb_detected = True
                self._last_usb_mode = sony_usb.get("usb_mode")
                self._last_usb_model = sony_usb.get("name") or "Sony Alpha"

                if sony_usb.get("usb_mode") == "MASS_STORAGE":
                    self._last_error = f"Kamera {self._last_usb_model} terhubung dalam mode Mass Storage."
                    self._last_hint = "Ubah pengaturan kamera: Menu -> Setup -> USB Connection -> PC Remote."
                elif sony_video is not None:
                    passive_mode = os.environ.get("USE_PHYSICAL_WEBCAM", "0") != "1"
                    display_name = f"{sony_usb.get('name')} ({sony_video.get('name')})"
                    ok = await self._opencv_adapter.connect(
                        allow_synthetic=False,
                        target_index=sony_video["index"],
                        target_name=display_name,
                        adapter_id="sony_alpha",
                        passive=passive_mode,
                        usb_detected=True,
                        usb_mode=sony_usb.get("usb_mode") or "PC_REMOTE",
                    )
                    if ok:
                        self.active_adapter = self._opencv_adapter
                        self._selected_brand = "Sony"
                        self._selected_adapter_name = "sony_alpha"
                        return self.active_adapter
                else:
                    self._last_error = f"Kamera {self._last_usb_model} (PC Remote) terdeteksi di USB, namun driver video belum siap."
                    self._last_hint = "Pastikan layanan Sony Imaging Edge Webcam aktif atau gunakan kabel Micro-HDMI ke Capture Card."

            # Prefer other external UVC cameras (CamLink HDMI, EOS Webcam, External USB)
            ext_video = next((d for d in (probe.get("video_devices") or []) if d.get("is_external")), None)
            if ext_video is not None and sony_usb is None:
                # Only bind Sony virtual driver as active physical if a Sony USB camera is also connected;
                # otherwise prefer non-Sony external UVC (e.g. CamLink / Logitech)
                # Never auto-bind virtual camera drivers (Sony Imaging Edge, EOS Webcam Utility, NVIDIA Broadcast)
                # because EOS Webcam Utility locks the Canon USB handle and blocks Native EDSDK shutter!
                non_sony_ext = next(
                    (
                        d for d in (probe.get("video_devices") or [])
                        if d.get("is_external")
                        and d.get("brand") != "Sony"
                        and "eos webcam" not in (d.get("name") or "").lower()
                        and "nvidia" not in (d.get("name") or "").lower()
                    ),
                    None,
                )
                chosen_ext = non_sony_ext or None
                if chosen_ext is not None:
                    passive_mode = os.environ.get("USE_PHYSICAL_WEBCAM", "0") != "1"
                    ok = await self._opencv_adapter.connect(
                        allow_synthetic=False,
                        target_index=chosen_ext["index"],
                        target_name=chosen_ext["name"],
                        adapter_id="camlink_hdmi" if "hdmi" in chosen_ext["name"].lower() or "capture" in chosen_ext["name"].lower() else "opencv",
                        passive=passive_mode,
                        usb_detected=True,
                        usb_mode="UVC_CAMERA",
                    )
                    if ok:
                        self.active_adapter = self._opencv_adapter
                        self._selected_brand = chosen_ext.get("brand") or "External UVC"
                        self._selected_adapter_name = self._opencv_adapter._adapter_id
                        return self.active_adapter

        # 4. Standard physical webcam (used by self-test or explicit webcam mode)
        use_webcam = os.environ.get("USE_PHYSICAL_WEBCAM", "0") == "1"
        if use_webcam or os.environ.get("PHOTOBOOTH_ALLOW_SYNTHETIC") == "1":
            try:
                if await self._opencv_adapter.connect(allow_synthetic=(os.environ.get("PHOTOBOOTH_ALLOW_SYNTHETIC") == "1")):
                    self.active_adapter = self._opencv_adapter
                    self._selected_brand = "Webcam / HDMI Capture"
                    self._selected_adapter_name = "opencv"
                    return self.active_adapter
            except Exception:
                pass

        self.active_adapter = None
        if not self._last_usb_detected:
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
        Supports Windows Sony A6000 (PC Remote + Imaging Edge Webcam), HDMI Capture Cards,
        DirectShow/MSMF webcams, gPhoto2, and explicit device indices ('opencv:1').
        """
        norm = (adapter_name or "").lower().strip()
        self._selected_adapter_name = norm
        self._last_error = None
        self._last_hint = None

        if self.active_adapter:
            await self.active_adapter.disconnect()
            self.active_adapter = None

        # Explicit device index selector: "device:1" / "opencv:1" / "uvc:1"
        if ":" in norm and norm.split(":", 1)[1].strip().isdigit():
            target_idx = int(norm.split(":", 1)[1].strip())
            probe = probe_windows_cameras(force_refresh=True)
            vdev = next((d for d in (probe.get("video_devices") or []) if d.get("index") == target_idx), None)
            dev_name = vdev["name"] if vdev else f"Video Device #{target_idx}"
            self._selected_brand = (vdev or {}).get("brand") or "External Camera"
            passive_mode = os.environ.get("USE_PHYSICAL_WEBCAM", "0") != "1"
            if await self._opencv_adapter.connect(
                allow_synthetic=False,
                target_index=target_idx,
                target_name=dev_name,
                adapter_id=norm,
                passive=passive_mode,
                usb_detected=vdev is not None,
                usb_mode="UVC_CAMERA" if vdev else None,
            ):
                self.active_adapter = self._opencv_adapter
                return True
            self.active_adapter = None
            return False

        # 1. AUTO DETECT PHYSICAL HARDWARE
        if norm in ("auto", "auto_detect", ""):
            res = await self.initialize()
            return res is not None

        # 2. CANON EOS (EDSDK / PTP / EOS Webcam Utility)
        if norm in ("canon", "canon_edsdk", "edsdk"):
            self._selected_brand = "Canon"
            try:
                if await self._edsdk_adapter.connect():
                    self.active_adapter = self._edsdk_adapter
                    return True
            except Exception:
                pass
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            probe = probe_windows_cameras(force_refresh=True)
            canon_vid = next((d for d in (probe.get("video_devices") or []) if d.get("brand") == "Canon"), None)
            if canon_vid:
                if await self._opencv_adapter.connect(
                    allow_synthetic=False,
                    target_index=canon_vid["index"],
                    target_name=canon_vid["name"],
                    adapter_id="canon_edsdk",
                    passive=True,
                    usb_detected=True,
                    usb_mode="EOS_WEBCAM",
                ):
                    self.active_adapter = self._opencv_adapter
                    return True
            self.active_adapter = None
            self._last_error = "Kamera Canon EOS tidak terdeteksi melalui EDSDK / USB PTP / EOS Webcam Utility."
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
            probe = probe_windows_cameras(force_refresh=True)
            nikon_vid = next((d for d in (probe.get("video_devices") or []) if d.get("brand") == "Nikon"), None)
            if nikon_vid:
                if await self._opencv_adapter.connect(
                    allow_synthetic=False,
                    target_index=nikon_vid["index"],
                    target_name=nikon_vid["name"],
                    adapter_id="nikon_ptp",
                    passive=True,
                    usb_detected=True,
                ):
                    self.active_adapter = self._opencv_adapter
                    return True
            self.active_adapter = None
            return False

        # 4. SONY ALPHA & ZV (gPhoto2 on Linux/macOS OR Sony PC Remote + Imaging Edge Webcam on Windows)
        if norm in ("sony", "sony_alpha", "sony_ptp", "sony_imaging_edge"):
            self._selected_brand = "Sony"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass

            if os.name == "nt":
                sony_state = self._find_sony_windows_state(force_refresh=True)
                sony_video = sony_state["sony_video"]
                sony_usb = sony_state["sony_usb"]
                if sony_usb is not None:
                    self._last_usb_detected = True
                    self._last_usb_mode = sony_usb.get("usb_mode")
                    self._last_usb_model = sony_usb.get("name") or "Sony Alpha"

                if sony_usb and sony_usb.get("usb_mode") == "MASS_STORAGE":
                    self._last_error = f"{self._last_usb_model} terdeteksi di mode Mass Storage, bukan PC Remote."
                    self._last_hint = "Ubah di kamera: Menu -> Setup -> USB Connection -> PC Remote, lalu hubungkan ulang."
                    self.active_adapter = None
                    return False

                if sony_video is not None:
                    display_name = (
                        f"{sony_usb.get('name')} ({sony_video.get('name')})"
                        if sony_usb
                        else sony_video.get("name")
                    )
                    if await self._opencv_adapter.connect(
                        allow_synthetic=False,
                        target_index=sony_video["index"],
                        target_name=display_name,
                        adapter_id="sony_alpha",
                        passive=True,
                        usb_detected=sony_usb is not None,
                        usb_mode=(sony_usb or {}).get("usb_mode") or "IMAGING_EDGE_WEBCAM",
                    ):
                        self.active_adapter = self._opencv_adapter
                        return True

            self._last_error = "Kamera Sony Alpha / Imaging Edge Webcam tidak terdeteksi di USB maupun VideoCapture Windows."
            self._last_hint = "Pastikan kamera menyala, mode USB = PC Remote, dan Imaging Edge Webcam atau HDMI Capture Card terpasang."
            self.active_adapter = None
            return False

        # 5. FUJIFILM (PTP / TETHER / X WEBCAM)
        if norm in ("fujifilm", "fujifilm_ptp", "fuji"):
            self._selected_brand = "Fujifilm"
            try:
                if await self._gphoto2_adapter.connect():
                    self.active_adapter = self._gphoto2_adapter
                    return True
            except Exception:
                pass
            probe = probe_windows_cameras(force_refresh=True)
            fuji_vid = next((d for d in (probe.get("video_devices") or []) if d.get("brand") == "Fujifilm"), None)
            if fuji_vid:
                if await self._opencv_adapter.connect(
                    allow_synthetic=False,
                    target_index=fuji_vid["index"],
                    target_name=fuji_vid["name"],
                    adapter_id="fujifilm_ptp",
                    passive=True,
                    usb_detected=True,
                ):
                    self.active_adapter = self._opencv_adapter
                    return True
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
            probe = probe_windows_cameras(force_refresh=True)
            lumix_vid = next((d for d in (probe.get("video_devices") or []) if d.get("brand") == "Panasonic"), None)
            if lumix_vid:
                if await self._opencv_adapter.connect(
                    allow_synthetic=False,
                    target_index=lumix_vid["index"],
                    target_name=lumix_vid["name"],
                    adapter_id="lumix_ptp",
                    passive=True,
                    usb_detected=True,
                ):
                    self.active_adapter = self._opencv_adapter
                    return True
            self.active_adapter = None
            return False

        # 7. UNIVERSAL HDMI CAPTURE CARD (Cam Link / Magewell / USB3 HDMI)
        if norm in ("camlink", "camlink_hdmi", "hdmi", "capture_card"):
            self._selected_brand = "Universal HDMI"
            probe = probe_windows_cameras(force_refresh=True)
            hdmi_dev = next(
                (
                    d for d in (probe.get("video_devices") or [])
                    if any(k in d.get("name", "").lower() for k in ("cam link", "camlink", "hdmi", "capture", "magewell", "mirabox", "usb video"))
                ),
                None,
            )
            if hdmi_dev is not None:
                if await self._opencv_adapter.connect(
                    allow_synthetic=False,
                    target_index=hdmi_dev["index"],
                    target_name=hdmi_dev["name"],
                    adapter_id="camlink_hdmi",
                    passive=True,
                    usb_detected=True,
                    usb_mode="HDMI_CAPTURE",
                ):
                    self.active_adapter = self._opencv_adapter
                    return True
            self._last_error = "Perangkat HDMI Capture Card (Cam Link / USB Video) belum terdeteksi."
            self._last_hint = "Sambungkan kabel Micro-HDMI ke Capture Card USB 3.0 dan nyalakan kamera di mode Movie/Auto."
            self.active_adapter = None
            return False

        # 8. DIRECTSHOW / MSMF WEBCAM
        if norm in ("opencv", "opencv_webcam", "webcam"):
            self._selected_brand = "Webcam / Direct UVC"
            probe = probe_windows_cameras(force_refresh=True)
            vdevs = probe.get("video_devices") or []
            chosen = next((d for d in vdevs if d.get("is_external")), None) or (vdevs[0] if vdevs else None)
            if await self._opencv_adapter.connect(
                allow_synthetic=False,
                target_index=chosen["index"] if chosen else None,
                target_name=chosen["name"] if chosen else None,
                adapter_id="opencv",
                passive=True,
                usb_detected=chosen is not None,
                usb_mode="UVC_CAMERA" if chosen else None,
            ):
                self.active_adapter = self._opencv_adapter
                return True
            self.active_adapter = None
            return False

        # 9. SYNTHETIC SIMULATOR (Only when explicitly selected for dev/testing)
        if norm in ("synthetic", "synthetic_simulator", "simulator"):
            self._selected_brand = "Simulator"
            await self._opencv_adapter.connect(allow_synthetic=True, adapter_id="opencv_synthetic")
            self.active_adapter = self._opencv_adapter
            return True

        self.active_adapter = None
        return False

    async def start_reconnect_loop(self):
        """
        Background periodic task that attempts to reconnect a disconnected physical camera
        or detect newly plugged Windows Sony / HDMI / PTP cameras.
        """
        while True:
            await asyncio.sleep(15)
            try:
                # Auto-detect Canon digiCamControl hot-plug / wake from sleep, or upgrade passive webcam
                if self.active_adapter is None or not self.active_adapter.is_connected():
                    if self._selected_adapter_name in ("auto", "auto_detect", "", "sony_alpha", "none", "canon", "edsdk"):
                        if await self.switch_adapter(self._selected_adapter_name or "auto"):
                            print(f"[CameraManager] Auto-detected & connected camera: {self.get_telemetry().model}")
                            continue
                elif isinstance(self.active_adapter, CanonEDSDKAdapter):
                    # Verify camera didn't go to Auto Power Off / unplug, and pick up Webserver (:5513) if newly enabled
                    if not self._edsdk_adapter._is_capturing:
                        still_ok = await asyncio.to_thread(self._edsdk_adapter._probe_sync)
                        if not still_ok:
                            await self._edsdk_adapter.disconnect()
                            self.active_adapter = None
                            self._last_error = "Kamera Canon EOS terputus atau masuk mode sleep (Auto Power Off)."
                            self._last_hint = "Nyalakan kembali Canon 700D (atau tekan setengah tombol shutter), lalu matikan Auto Power Off di menu kamera."
                            print("[CameraManager] Canon DSLR disconnected / asleep.")
                elif (
                    self._selected_adapter_name in ("auto", "auto_detect", "", "edsdk", "opencv", "canon_edsdk")
                    and not isinstance(self.active_adapter, CanonEDSDKAdapter)
                ):
                    if await self._edsdk_adapter.connect():
                        await self.active_adapter.disconnect()
                        self.active_adapter = self._edsdk_adapter
                        self._selected_brand = "Canon"
                        print(f"[CameraManager] Auto-switched to physical DSLR shutter: {self._edsdk_adapter.get_telemetry().model}")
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
        generate_clip: bool = True,
        mirror: bool = False,
        return_base64: bool = False,
        max_dim: int = 2400,
    ) -> CameraCaptureResult:
        adapter = self.get_adapter()
        if isinstance(adapter, CanonEDSDKAdapter):
            result = await adapter.capture_high_res(
                output_path,
                generate_clip=generate_clip,
                mirror=mirror,
                max_dim=max_dim,
            )
        else:
            result = await adapter.capture_high_res(output_path, generate_clip=generate_clip)

        if return_base64 and result.success and not getattr(result, "image_base64", None):
            if result.image_path and os.path.exists(result.image_path):
                try:
                    with open(result.image_path, "rb") as f:
                        raw = f.read()
                    result.image_base64 = "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
                except Exception:
                    pass
        return result

    def get_telemetry(self) -> CameraStatus:
        """Returns telemetry of connected camera hardware or explicit disconnected status."""
        if self.active_adapter is None or not self.active_adapter.is_connected():
            brand_label = f" ({self._selected_brand})" if self._selected_brand and self._selected_brand not in ("None", "Universal") else ""
            return CameraStatus(
                connected=False,
                model=self._last_usb_model or f"Kamera Fisik Terputus{brand_label}",
                adapter=self._selected_adapter_name or "none",
                fps=0.0,
                live_view_active=False,
                usb_detected=self._last_usb_detected,
                usb_mode=self._last_usb_mode,
                error=self._last_error or "Kamera eksternal tidak terhubung. Sambungkan kabel USB atau aktifkan daya kamera.",
                hint=self._last_hint,
            )
        return self.active_adapter.get_telemetry()

    async def test_capture(self) -> dict:
        """
        Takes a test snapshot and returns JPEG base64 DataURL for instant operator preview.
        Reports Sony Imaging Edge standby splash diagnosis if camera outputs standby logo.
        """
        if self.active_adapter is None or not self.active_adapter.is_connected():
            telemetry = self.get_telemetry()
            brand_hint = f" ({self._selected_brand})" if self._selected_brand and self._selected_brand not in ("None", "Universal") else ""
            return {
                "success": False,
                "error": telemetry.error or f"Kamera fisik{brand_hint} tidak terhubung. Pasang kabel USB kamera atau nyalakan kamera terlebih dahulu.",
                "hint": telemetry.hint,
                "width": 0,
                "height": 0,
                "model": telemetry.model,
                "adapter": telemetry.adapter,
                "image_base64": None,
                "is_standby_splash": False,
                "telemetry": telemetry.model_dump(),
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
            "hint": getattr(result, "hint", None) or telemetry.hint,
            "is_standby_splash": bool(getattr(result, "is_standby_splash", False)),
            "width": result.width or 1280,
            "height": result.height or 720,
            "model": telemetry.model,
            "adapter": telemetry.adapter,
            "image_base64": b64_image,
            "telemetry": telemetry.model_dump(),
        }

    def enumerate_devices(self) -> List[Dict[str, Any]]:
        """
        Enumerate all detected physical Windows USB/WPD & VideoCapture camera devices
        plus available brand driver profiles.
        """
        devices: List[Dict[str, Any]] = []
        active = self.get_adapter()
        active_telemetry = active.get_telemetry()

        # 1. Detect live USB PTP camera via gPhoto2 (Linux/macOS or MSYS2)
        try:
            import gphoto2 as gp
            context = gp.Context()
            camera_list = gp.Camera.autodetect(context)
            for name, addr in camera_list:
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
                    "status": "CONNECTED_READY",
                })
        except Exception:
            pass

        # 2. Windows native USB/WPD + WinRT VideoCapture detection (Sony ILCE-6000, Imaging Edge, HDMI, Webcams)
        sony_usb_detected = False
        sony_usb_mode: Optional[str] = None
        sony_video_index: Optional[int] = None

        if os.name == "nt":
            probe = probe_windows_cameras(force_refresh=False)
            for ucam in probe.get("usb_cameras") or []:
                if ucam.get("pnp_class", "").upper() == "WPD" or ucam.get("usb_mode") == "MASS_STORAGE":
                    if ucam.get("brand") == "Sony":
                        sony_usb_detected = True
                        sony_usb_mode = ucam.get("usb_mode")
                    devices.append({
                        "id": f"usb_pnp_{ucam.get('vid') or 'dev'}_{ucam.get('pid') or '0'}",
                        "brand": ucam.get("brand") or "External",
                        "name": f"📸 {ucam.get('name')} ({ucam.get('usb_mode')})",
                        "adapter": "sony_alpha" if ucam.get("brand") == "Sony" else "auto",
                        "protocol": f"USB VID:{ucam.get('vid') or '-'} PID:{ucam.get('pid') or '-'} · {ucam.get('usb_mode')}",
                        "description": (
                            "Terdeteksi di mode Mass Storage — ubah kamera ke PC Remote"
                            if ucam.get("usb_mode") == "MASS_STORAGE"
                            else f"Kamera USB {ucam.get('manufacturer') or ucam.get('brand')} terhubung ({ucam.get('usb_mode')})"
                        ),
                        "usb_detected": True,
                        "usb_mode": ucam.get("usb_mode"),
                        "pnp_device_id": ucam.get("device_id"),
                        "can_live_view": ucam.get("usb_mode") != "MASS_STORAGE",
                        "can_capture_high_res": ucam.get("usb_mode") != "MASS_STORAGE",
                        "supports_burst": True,
                        "supports_hardware_shutter": True,
                        "is_active": (active == self._opencv_adapter and active_telemetry.connected and active_telemetry.adapter == "sony_alpha"),
                        "status": "WRONG_USB_MODE" if ucam.get("usb_mode") == "MASS_STORAGE" else "CONNECTED_READY",
                    })

            for vdev in probe.get("video_devices") or []:
                idx = int(vdev.get("index", 0))
                if vdev.get("brand") == "Sony":
                    sony_video_index = idx
                is_current = (
                    active == self._opencv_adapter
                    and self._opencv_adapter.is_connected()
                    and not self._opencv_adapter.use_synthetic
                    and self._opencv_adapter.device_index == idx
                )
                devices.append({
                    "id": f"device:{idx}",
                    "brand": vdev.get("brand") or "Video",
                    "name": f"{'🟠' if vdev.get('brand') == 'Sony' else '🎥'} {vdev.get('name')} [Index #{idx}]",
                    "raw_label": vdev.get("name"),
                    "video_index": idx,
                    "is_external": bool(vdev.get("is_external")),
                    "adapter": f"device:{idx}",
                    "protocol": "Windows MediaFoundation / DirectShow UVC",
                    "description": f"Sumber video aktif sistem Windows pada Index #{idx}",
                    "can_live_view": True,
                    "can_capture_high_res": True,
                    "supports_burst": True,
                    "supports_hardware_shutter": False,
                    "is_active": is_current,
                    "status": "CONNECTED_READY",
                })

        # 3. Check Canon EDSDK physical status
        if self._edsdk_adapter.is_connected():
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
                "status": "CONNECTED_READY",
            })

        # 4. Add all brand driver profiles with live readiness flags
        for driver in CAMERA_BRAND_DRIVERS:
            is_active = False
            status_str = "AVAILABLE"

            if driver["id"] == self._selected_adapter_name and active_telemetry.connected:
                is_active = True
                status_str = "ACTIVE"
            elif active_telemetry.adapter == driver["adapter"] and active_telemetry.connected:
                is_active = True
                status_str = "ACTIVE"

            if driver["id"] == "sony_alpha" and (sony_usb_detected or sony_video_index is not None):
                status_str = (
                    "WRONG_USB_MODE"
                    if sony_usb_mode == "MASS_STORAGE"
                    else ("ACTIVE" if is_active else "CONNECTED_READY")
                )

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
                "status": status_str,
            })

        return devices

"""
Windows Hardware & Virtual Camera Discovery Helper.
Enumerates Windows MediaFoundation/WinRT VideoCapture devices and USB/WPD/PTP cameras
(including Sony Alpha ILCE-6000 / Imaging Edge Webcam, Canon EOS, Nikon, Fujifilm,
Panasonic Lumix, and HDMI Capture Cards) without holding exclusive VideoCapture locks.
"""

import json
import os
import re
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional, Tuple


_CACHE_TTL_SEC = 12.0
_last_probe_ts: float = 0.0
_cached_probe: Dict[str, Any] = {"video_devices": [], "usb_cameras": [], "sony_splash_path": None}
_probe_lock = threading.Lock()
_refresh_in_progress = False


def _hidden_subprocess_kwargs() -> Dict[str, Any]:
    """Suppress console / Windows Terminal popup windows when spawning child tools on Windows."""
    if os.name != "nt":
        return {}
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = 0  # SW_HIDE
    return {
        "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000),
        "startupinfo": si,
        "stdin": subprocess.DEVNULL,
    }

SONY_SPLASH_CANDIDATES = [
    r"C:\Program Files\Sony\Imaging Edge Webcam\default.jpg",
    r"C:\Program Files (x86)\Sony\Imaging Edge Webcam\default.jpg",
]

VENDOR_IDS = {
    "054C": "Sony",
    "04A9": "Canon",
    "04B0": "Nikon",
    "04CB": "Fujifilm",
    "04DA": "Panasonic",
}

SONY_PC_REMOTE_PIDS = {
    "094E",  # ILCE-6000 PC Remote
    "094F",
    "0A6E",
    "0C1B",
    "0C3A",
    "0D14",
    "0D5B",
    "0D7F",
    "0E21",
}


def find_sony_splash_image() -> Optional[str]:
    if os.name != "nt":
        return None
    for candidate in SONY_SPLASH_CANDIDATES:
        if os.path.exists(candidate):
            return candidate
    return None


def _classify_video_device(name: str, device_id: str) -> Tuple[bool, str]:
    low = (name or "").lower()
    did = (device_id or "").lower()
    if "sony" in low or "imaging edge" in low or "imagingedgewebcam" in did:
        return True, "Sony"
    if "eos webcam" in low or "canon" in low:
        return True, "Canon"
    if "nikon" in low:
        return True, "Nikon"
    if "fujifilm" in low or "x webcam" in low:
        return True, "Fujifilm"
    if "lumix" in low or "panasonic" in low:
        return True, "Panasonic"
    if any(k in low for k in ("cam link", "camlink", "magewell", "mirabox", "elgato", "capture", "hdmi", "usb3", "usb video")):
        return True, "Universal HDMI / USB"
    if any(k in low for k in ("logitech", "brio", "c920", "c922", "c930", "razer", "insta360", "obsbot")):
        return True, "External Webcam"
    if "integrated" in low or "internal" in low or "hp " in low or "lenovo" in low or "easycamera" in low or "hd webcam" in low:
        return False, "Integrated"
    if "virtual" in low or "nvidia broadcast" in low or "obs" in low:
        return False, "Virtual"
    return False, "Webcam"


def _extract_vid_pid(device_id: str) -> Tuple[Optional[str], Optional[str]]:
    if not device_id:
        return None, None
    m_vid = re.search(r"VID_([0-9A-Fa-f]{4})", device_id)
    m_pid = re.search(r"PID_([0-9A-Fa-f]{4})", device_id)
    return (m_vid.group(1).upper() if m_vid else None, m_pid.group(1).upper() if m_pid else None)


def _classify_usb_mode(brand: str, vid: Optional[str], pid: Optional[str], pnp_class: str, device_id: str) -> str:
    did_up = (device_id or "").upper()
    if brand == "Sony":
        if "USBSTOR" in did_up or pid == "07C4":
            return "MASS_STORAGE"
        if pnp_class.upper() == "WPD" or (pid and pid in SONY_PC_REMOTE_PIDS):
            return "PC_REMOTE"
        if "IMAGINGEDGE" in did_up:
            return "IMAGING_EDGE_WEBCAM"
    if pnp_class.upper() == "WPD":
        return "PTP_MTP"
    if pnp_class.upper() == "CAMERA":
        return "UVC_CAMERA"
    return pnp_class.upper() or "USB"


def _run_windows_probe_sync() -> Dict[str, Any]:
    global _last_probe_ts, _cached_probe, _refresh_in_progress
    ps_script = r"""
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
[Windows.Devices.Enumeration.DeviceInformation,Windows.Devices.Enumeration,ContentType=WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DeviceClass,Windows.Devices.Enumeration,ContentType=WindowsRuntime] | Out-Null

$videoList = @()
if ($asTask) {
    $m = $asTask.MakeGenericMethod([Windows.Devices.Enumeration.DeviceInformationCollection])
    $op = [Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync([Windows.Devices.Enumeration.DeviceClass]::VideoCapture)
    $t = $m.Invoke($null, @($op))
    $t.Wait(3000) | Out-Null
    $idx = 0
    foreach ($d in $t.Result) {
        $videoList += [PSCustomObject]@{
            index = $idx
            name = [string]$d.Name
            id = [string]$d.Id
            enabled = [bool]$d.IsEnabled
        }
        $idx++
    }
}

$pnpList = @(Get-CimInstance Win32_PnPEntity | Where-Object {
    $_.Status -eq 'OK' -and (
        $_.PNPClass -in @('Camera', 'WPD') -or
        $_.DeviceID -match 'VID_054C|VID_04A9|VID_04B0|VID_04CB|VID_04DA'
    )
} | ForEach-Object {
    [PSCustomObject]@{
        name = [string]$_.Name
        pnp_class = [string]$_.PNPClass
        device_id = [string]$_.DeviceID
        manufacturer = [string]$_.Manufacturer
    }
})

[PSCustomObject]@{
    video_devices = $videoList
    usb_cameras = $pnpList
} | ConvertTo-Json -Depth 4 -Compress
"""

    video_devices: List[Dict[str, Any]] = []
    usb_cameras: List[Dict[str, Any]] = []

    with _probe_lock:
        try:
            proc = subprocess.run(
                [
                    "powershell",
                    "-NoLogo",
                    "-NonInteractive",
                    "-NoProfile",
                    "-WindowStyle",
                    "Hidden",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    ps_script,
                ],
                capture_output=True,
                text=True,
                timeout=6,
                **_hidden_subprocess_kwargs(),
            )
            raw = (proc.stdout or "").strip()
            if raw:
                parsed = json.loads(raw)
                raw_videos = parsed.get("video_devices") or []
                if isinstance(raw_videos, dict):
                    raw_videos = [raw_videos]
                for item in raw_videos:
                    name = item.get("name") or ""
                    dev_id = item.get("id") or ""
                    is_ext, brand = _classify_video_device(name, dev_id)
                    video_devices.append({
                        "index": int(item.get("index", 0)),
                        "name": name,
                        "id": dev_id,
                        "enabled": bool(item.get("enabled", True)),
                        "is_external": is_ext,
                        "brand": brand,
                    })

                raw_usb = parsed.get("usb_cameras") or []
                if isinstance(raw_usb, dict):
                    raw_usb = [raw_usb]
                for item in raw_usb:
                    name = item.get("name") or ""
                    dev_id = item.get("device_id") or ""
                    pnp_class = item.get("pnp_class") or ""
                    manuf = item.get("manufacturer") or ""
                    vid, pid = _extract_vid_pid(dev_id)

                    # Skip non-camera composite audio or unrelated WPD storage if obvious
                    if pnp_class == "WPD" and not vid and "sony" not in name.lower():
                        continue
                    if "composite device" in name.lower():
                        continue

                    brand = VENDOR_IDS.get(vid or "", "")
                    if not brand:
                        _, brand = _classify_video_device(name, dev_id)
                    usb_mode = _classify_usb_mode(brand, vid, pid, pnp_class, dev_id)
                    usb_cameras.append({
                        "name": name,
                        "pnp_class": pnp_class,
                        "device_id": dev_id,
                        "manufacturer": manuf,
                        "vid": vid,
                        "pid": pid,
                        "brand": brand,
                        "usb_mode": usb_mode,
                    })
        except Exception:
            pass
        finally:
            _refresh_in_progress = False

        result = {
            "video_devices": video_devices,
            "usb_cameras": usb_cameras,
            "sony_splash_path": find_sony_splash_image(),
        }
        _cached_probe = result
        _last_probe_ts = time.time()
        return result


def probe_windows_cameras(force_refresh: bool = False) -> Dict[str, Any]:
    """
    Runs a silent, non-locking WinRT + CIM probe for connected cameras on Windows.
    Never spawns a visible console window. Uses stale-while-revalidate caching so
    /health returns immediately while refreshing in a background daemon thread.
    """
    global _refresh_in_progress
    if os.name != "nt":
        return {"video_devices": [], "usb_cameras": [], "sony_splash_path": None}

    now = time.time()
    is_warm = _last_probe_ts > 0.0
    is_fresh = is_warm and (now - _last_probe_ts) < _CACHE_TTL_SEC

    if not force_refresh and is_fresh:
        return _cached_probe

    # Stale-while-revalidate: return warm snapshot immediately and refresh silently in background
    if not force_refresh and is_warm:
        if not _refresh_in_progress:
            _refresh_in_progress = True
            t = threading.Thread(target=_run_windows_probe_sync, daemon=True)
            t.start()
        return _cached_probe

    return _run_windows_probe_sync()

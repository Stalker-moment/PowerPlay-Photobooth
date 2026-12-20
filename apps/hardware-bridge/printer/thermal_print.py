"""
Silent Thermal Print Spooler for Windows and Linux.
Dispatches high-DPI photobooth strips directly to OS printer spooler
(native Windows Win32 winspool.drv + gdi32.dll via ctypes, or CUPS lp on Linux).
"""

import ctypes
import os
import subprocess
import tempfile
import time
import uuid
from typing import Dict, List, Optional, Tuple
from pydantic import BaseModel, Field


if os.name == "nt":
    from ctypes import wintypes

    _PRINTER_ENUM_LOCAL = 0x00000002
    _PRINTER_ENUM_CONNECTIONS = 0x00000004
    _HORZSIZE = 4
    _VERTSIZE = 6
    _HORZRES = 8
    _VERTRES = 10
    _PHYSICALWIDTH = 110
    _PHYSICALHEIGHT = 111
    _HALFTONE = 4
    _DIB_RGB_COLORS = 0
    _SRCCOPY = 0x00CC0020

    class _PRINTER_INFO_2W(ctypes.Structure):
        _fields_ = [
            ("pServerName", wintypes.LPWSTR),
            ("pPrinterName", wintypes.LPWSTR),
            ("pShareName", wintypes.LPWSTR),
            ("pPortName", wintypes.LPWSTR),
            ("pDriverName", wintypes.LPWSTR),
            ("pComment", wintypes.LPWSTR),
            ("pLocation", wintypes.LPWSTR),
            ("pDevMode", ctypes.c_void_p),
            ("pSepFile", wintypes.LPWSTR),
            ("pPrintProcessor", wintypes.LPWSTR),
            ("pDatatype", wintypes.LPWSTR),
            ("pParameters", wintypes.LPWSTR),
            ("pSecurityDescriptor", ctypes.c_void_p),
            ("Attributes", wintypes.DWORD),
            ("Priority", wintypes.DWORD),
            ("DefaultPriority", wintypes.DWORD),
            ("StartTime", wintypes.DWORD),
            ("UntilTime", wintypes.DWORD),
            ("Status", wintypes.DWORD),
            ("cJobs", wintypes.DWORD),
            ("AveragePPM", wintypes.DWORD),
        ]

    class _DOCINFOW(ctypes.Structure):
        _fields_ = [
            ("cbSize", ctypes.c_int),
            ("lpszDocName", wintypes.LPWSTR),
            ("lpszOutput", wintypes.LPWSTR),
            ("lpszDatatype", wintypes.LPWSTR),
            ("fwType", wintypes.DWORD),
        ]

    class _BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [
            ("biSize", wintypes.DWORD),
            ("biWidth", wintypes.LONG),
            ("biHeight", wintypes.LONG),
            ("biPlanes", wintypes.WORD),
            ("biBitCount", wintypes.WORD),
            ("biCompression", wintypes.DWORD),
            ("biSizeImage", wintypes.DWORD),
            ("biXPelsPerMeter", wintypes.LONG),
            ("biYPelsPerMeter", wintypes.LONG),
            ("biClrUsed", wintypes.DWORD),
            ("biClrImportant", wintypes.DWORD),
        ]

    _winspool = ctypes.WinDLL("winspool.drv", use_last_error=True)
    _winspool.EnumPrintersW.argtypes = [
        wintypes.DWORD, wintypes.LPWSTR, wintypes.DWORD,
        ctypes.c_void_p, wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD), ctypes.POINTER(wintypes.DWORD),
    ]
    _winspool.EnumPrintersW.restype = wintypes.BOOL
    _winspool.OpenPrinterW.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.HANDLE), ctypes.c_void_p]
    _winspool.OpenPrinterW.restype = wintypes.BOOL
    _winspool.ClosePrinter.argtypes = [wintypes.HANDLE]
    _winspool.ClosePrinter.restype = wintypes.BOOL
    _winspool.GetPrinterW.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p,
        wintypes.DWORD, ctypes.POINTER(wintypes.DWORD),
    ]
    _winspool.GetPrinterW.restype = wintypes.BOOL

    _gdi32 = ctypes.WinDLL("gdi32.dll", use_last_error=True)
    _gdi32.CreateDCW.argtypes = [wintypes.LPWSTR, wintypes.LPWSTR, wintypes.LPWSTR, ctypes.c_void_p]
    _gdi32.CreateDCW.restype = wintypes.HDC
    _gdi32.DeleteDC.argtypes = [wintypes.HDC]
    _gdi32.DeleteDC.restype = wintypes.BOOL
    _gdi32.GetDeviceCaps.argtypes = [wintypes.HDC, ctypes.c_int]
    _gdi32.GetDeviceCaps.restype = ctypes.c_int
    _gdi32.StartDocW.argtypes = [wintypes.HDC, ctypes.POINTER(_DOCINFOW)]
    _gdi32.StartDocW.restype = ctypes.c_int
    _gdi32.EndDoc.argtypes = [wintypes.HDC]
    _gdi32.EndDoc.restype = ctypes.c_int
    _gdi32.AbortDoc.argtypes = [wintypes.HDC]
    _gdi32.AbortDoc.restype = ctypes.c_int
    _gdi32.StartPage.argtypes = [wintypes.HDC]
    _gdi32.StartPage.restype = ctypes.c_int
    _gdi32.EndPage.argtypes = [wintypes.HDC]
    _gdi32.EndPage.restype = ctypes.c_int
    _gdi32.SetStretchBltMode.argtypes = [wintypes.HDC, ctypes.c_int]
    _gdi32.SetStretchBltMode.restype = ctypes.c_int
    _gdi32.SetBrushOrgEx.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    _gdi32.SetBrushOrgEx.restype = wintypes.BOOL
    _gdi32.StretchDIBits.argtypes = [
        wintypes.HDC,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT, wintypes.DWORD,
    ]
    _gdi32.StretchDIBits.restype = ctypes.c_int


def _win32_enum_printers() -> List[Dict]:
    """Enumerate Windows printers via native winspool.drv (no pywin32 required)."""
    if os.name != "nt":
        return []
    flags = _PRINTER_ENUM_LOCAL | _PRINTER_ENUM_CONNECTIONS
    needed = wintypes.DWORD(0)
    returned = wintypes.DWORD(0)
    _winspool.EnumPrintersW(flags, None, 2, None, 0, ctypes.byref(needed), ctypes.byref(returned))
    if needed.value == 0:
        return []
    buf = ctypes.create_string_buffer(needed.value)
    if not _winspool.EnumPrintersW(flags, None, 2, buf, needed.value, ctypes.byref(needed), ctypes.byref(returned)):
        raise OSError(f"EnumPrintersW failed (Win32 error {ctypes.get_last_error()})")
    arr = (_PRINTER_INFO_2W * returned.value).from_buffer(buf)
    result: List[Dict] = []
    for i in range(returned.value):
        p = arr[i]
        if p.pPrinterName:
            result.append({
                "name": p.pPrinterName,
                "status": int(p.Status),
                "attributes": int(p.Attributes),
                "jobs": int(p.cJobs),
                "port": p.pPortName or "",
                "driver": p.pDriverName or "",
            })
    return result


def _win32_get_printer_status(printer_name: str) -> Tuple[int, int]:
    """Query (Status, Attributes) for a single Windows printer via winspool.drv."""
    hprinter = wintypes.HANDLE()
    if not _winspool.OpenPrinterW(printer_name, ctypes.byref(hprinter), None):
        err = ctypes.get_last_error()
        raise OSError(f"OpenPrinterW gagal (kode Win32 {err})")
    try:
        needed = wintypes.DWORD(0)
        _winspool.GetPrinterW(hprinter, 2, None, 0, ctypes.byref(needed))
        if needed.value == 0:
            return 0, 0
        buf = ctypes.create_string_buffer(needed.value)
        if not _winspool.GetPrinterW(hprinter, 2, buf, needed.value, ctypes.byref(needed)):
            err = ctypes.get_last_error()
            raise OSError(f"GetPrinterW gagal (kode Win32 {err})")
        info = _PRINTER_INFO_2W.from_buffer(buf)
        return int(info.Status), int(info.Attributes)
    finally:
        _winspool.ClosePrinter(hprinter)


def _flatten_to_rgb(img):
    """Flatten RGBA/LA/palette transparency onto white RGB so GDI never prints black margins."""
    from PIL import Image
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        return bg
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def _win32_print_image_gdi(
    printer_name: str,
    image_path: str,
    copies: int,
    layout: str,
    job_id: str,
    output_file: Optional[str] = None,
) -> None:
    """Render an image directly to a Windows printer DC using native gdi32.StretchDIBits."""
    from PIL import Image

    with Image.open(image_path) as src:
        src.load()
        base_img = _flatten_to_rgb(src.copy())

    hdc = _gdi32.CreateDCW("WINSPOOL", printer_name, None, None)
    if not hdc:
        err = ctypes.get_last_error()
        if err == 995:
            raise ConnectionError(
                f"Printer '{printer_name}' tidak merespons / belum terhubung (kode Win32 995). "
                "Pastikan printer menyala dan kabel USB tercolok ke laptop."
            )
        raise OSError(f"CreateDCW gagal membuka driver printer '{printer_name}' (kode Win32 {err}).")

    try:
        di = _DOCINFOW()
        di.cbSize = ctypes.sizeof(_DOCINFOW)
        di.lpszDocName = f"CAM_Kiosk_{job_id}"
        di.lpszOutput = output_file
        di.lpszDatatype = None
        di.fwType = 0

        if _gdi32.StartDocW(hdc, ctypes.byref(di)) <= 0:
            err = ctypes.get_last_error()
            raise OSError(f"StartDocW gagal memulai antrean cetak (kode Win32 {err}).")

        doc_started = True
        try:
            width_pixels = _gdi32.GetDeviceCaps(hdc, _HORZRES) or _gdi32.GetDeviceCaps(hdc, _PHYSICALWIDTH)
            height_pixels = _gdi32.GetDeviceCaps(hdc, _VERTRES) or _gdi32.GetDeviceCaps(hdc, _PHYSICALHEIGHT)
            horz_mm = _gdi32.GetDeviceCaps(hdc, _HORZSIZE)
            vert_mm = _gdi32.GetDeviceCaps(hdc, _VERTSIZE)

            print_img = base_img
            # For A5 photos on an A4 sheet (210x297mm): print 2 identical A5 copies side-by-side
            # (top + bottom on A4 portrait, or left + right on A4 landscape) so cutting A4 in half
            # immediately produces 2 full-size A5 prints with balanced margins.
            is_a4_portrait_sheet = (vert_mm >= 250 and height_pixels > width_pixels)
            is_a4_landscape_sheet = (horz_mm >= 250 and width_pixels > height_pixels)

            draw_rects: List[Tuple[int, int, int, int]] = []
            if layout == "paper_a5" and is_a4_portrait_sheet:
                if print_img.height > print_img.width:
                    print_img = print_img.rotate(90, expand=True)
                half_h = max(1, height_pixels // 2)
                img_w, img_h = print_img.size
                scale = min(width_pixels / max(1, img_w), half_h / max(1, img_h))
                draw_w = max(1, int(round(img_w * scale)))
                draw_h = max(1, int(round(img_h * scale)))
                left = (width_pixels - draw_w) // 2
                top_1 = max(0, (half_h - draw_h) // 2)
                top_2 = max(half_h, half_h + (height_pixels - half_h - draw_h) // 2)
                draw_rects = [
                    (left, top_1, draw_w, draw_h),
                    (left, top_2, draw_w, draw_h),
                ]
            elif layout == "paper_a5" and is_a4_landscape_sheet:
                if print_img.width > print_img.height:
                    print_img = print_img.rotate(90, expand=True)
                half_w = max(1, width_pixels // 2)
                img_w, img_h = print_img.size
                scale = min(half_w / max(1, img_w), height_pixels / max(1, img_h))
                draw_w = max(1, int(round(img_w * scale)))
                draw_h = max(1, int(round(img_h * scale)))
                left_1 = max(0, (half_w - draw_w) // 2)
                left_2 = max(half_w, half_w + (width_pixels - half_w - draw_w) // 2)
                top = max(0, (height_pixels - draw_h) // 2)
                draw_rects = [
                    (left_1, top, draw_w, draw_h),
                    (left_2, top, draw_w, draw_h),
                ]
            else:
                img_w, img_h = print_img.size
                scale = min(width_pixels / max(1, img_w), height_pixels / max(1, img_h))
                draw_w = max(1, int(round(img_w * scale)))
                draw_h = max(1, int(round(img_h * scale)))
                left = (width_pixels - draw_w) // 2
                top = max(0, (height_pixels - draw_h) // 2)
                draw_rects = [(left, top, draw_w, draw_h)]

            # Bottom-up 24-bit BGR DIB with 4-byte DWORD row alignment (universally supported by GDI/IPP drivers)
            stride = (img_w * 3 + 3) & ~3
            dib_bytes = print_img.tobytes("raw", "BGR", stride, -1)

            bmi = _BITMAPINFOHEADER()
            bmi.biSize = ctypes.sizeof(_BITMAPINFOHEADER)
            bmi.biWidth = img_w
            bmi.biHeight = img_h  # positive = bottom-up DIB
            bmi.biPlanes = 1
            bmi.biBitCount = 24
            bmi.biCompression = 0  # BI_RGB
            bmi.biSizeImage = len(dib_bytes)

            for _ in range(copies):
                if _gdi32.StartPage(hdc) <= 0:
                    err = ctypes.get_last_error()
                    raise OSError(f"StartPage gagal memulai halaman cetak (kode Win32 {err}).")

                _gdi32.SetStretchBltMode(hdc, _HALFTONE)
                _gdi32.SetBrushOrgEx(hdc, 0, 0, None)

                for (rx, ry, rw, rh) in draw_rects:
                    scanlines = _gdi32.StretchDIBits(
                        hdc,
                        rx, ry, rw, rh,
                        0, 0, img_w, img_h,
                        dib_bytes,
                        ctypes.byref(bmi),
                        _DIB_RGB_COLORS,
                        _SRCCOPY,
                    )
                    if scanlines <= 0:
                        err = ctypes.get_last_error()
                        raise OSError(f"StretchDIBits gagal menggambar halaman cetak (kode Win32 {err}).")

                if _gdi32.EndPage(hdc) <= 0:
                    err = ctypes.get_last_error()
                    raise OSError(f"EndPage gagal menyelesaikan halaman cetak (kode Win32 {err}).")

            if _gdi32.EndDoc(hdc) <= 0:
                err = ctypes.get_last_error()
                raise OSError(f"EndDoc gagal mengirim dokumen ke spooler (kode Win32 {err}).")
            doc_started = False
        finally:
            if doc_started:
                _gdi32.AbortDoc(hdc)
    finally:
        _gdi32.DeleteDC(hdc)


def classify_printer_error(err_str: str) -> str:
    lower = (err_str or "").lower()
    if "paper" in lower or "out of paper" in lower or "kertas" in lower:
        return "OUT_OF_PAPER"
    if "ribbon" in lower or "tinta" in lower:
        return "RIBBON_EMPTY"
    if "door" in lower or "cover" in lower or "tutup" in lower:
        return "COVER_OPEN"
    if "offline" in lower or "not found" in lower or "terputus" in lower:
        return "PRINTER_OFFLINE"
    return "FAILED"


class PrintJobRequest(BaseModel):
    image_path: Optional[str] = None
    printer_name: Optional[str] = None
    copies: int = Field(default=1, ge=1, le=10)
    layout: str = "strip_2x6"  # strip_2x6, card_4r, or paper_a5
    cut_after_print: bool = True
    dry_run: bool = False


class PrintJobResult(BaseModel):
    success: bool
    job_id: str
    printer_name: str
    copies: int
    status: str
    error: Optional[str] = None


class SilentPrinterSpooler:
    """
    Manages silent print queue without displaying Windows or CUPS user dialogs.
    """

    def __init__(self, default_printer: Optional[str] = None):
        self.default_printer = default_printer or os.environ.get("PHOTOBOOTH_PRINTER")
        self.cleanup_temp_spools(max_age_hours=4)

    def cleanup_temp_spools(self, max_age_hours: int = 4):
        """Clean up old temporary photobooth strip print files from system temp."""
        temp_dir = tempfile.gettempdir()
        now = time.time()
        try:
            for f in os.listdir(temp_dir):
                if f.startswith("cam_spool_") or f.startswith("cam_composite_") or f.startswith("cam_test_shutter_"):
                    fp = os.path.join(temp_dir, f)
                    try:
                        if os.path.isfile(fp) and (now - os.path.getmtime(fp)) > (max_age_hours * 3600):
                            os.remove(fp)
                    except Exception:
                        pass
        except Exception:
            pass

    def list_printers(self) -> List[str]:
        """Discover available OS printers. Returns empty list if no printers exist."""
        printers: List[str] = []

        # Windows printer discovery (native winspool.drv via ctypes — instant, no pywin32 needed)
        if os.name == 'nt':
            try:
                return [p["name"] for p in _win32_enum_printers()]
            except Exception:
                pass

            try:
                import win32print
                for p in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS):
                    printers.append(p[2])
                return printers
            except Exception:
                pass

            # Fallback to PowerShell Get-Printer (strictly hidden console window)
            try:
                cmd = [
                    "powershell",
                    "-NoLogo",
                    "-NonInteractive",
                    "-NoProfile",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "Get-Printer | Select-Object -ExpandProperty Name",
                ]
                si = subprocess.STARTUPINFO()
                si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                si.wShowWindow = 0
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=5,
                    stdin=subprocess.DEVNULL,
                    startupinfo=si,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000),
                )
                if proc.returncode == 0:
                    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
                    return lines
            except Exception:
                pass

        # Linux CUPS discovery
        else:
            try:
                proc = subprocess.run(["lpstat", "-a"], capture_output=True, text=True, timeout=5)
                if proc.returncode == 0:
                    for line in proc.stdout.splitlines():
                        parts = line.split()
                        if parts:
                            printers.append(parts[0])
                    return printers
            except Exception:
                pass

        return printers

    def get_printers_detailed(self) -> List[dict]:
        """
        Discover available OS printers with hardware status:
        Checks online/offline state, paper out, door open via Win32 spooler API.
        """
        detailed = []
        if os.name == 'nt':
            try:
                for p in _win32_enum_printers():
                    name = p["name"]
                    raw_status = p["status"]
                    raw_attr = p["attributes"]
                    status_str = "ONLINE"
                    is_online = True

                    # PRINTER_STATUS_OFFLINE = 128 (0x80)
                    # PRINTER_ATTRIBUTE_WORK_OFFLINE = 1024 (0x400)
                    if (raw_status & 0x00000080) or (raw_attr & 0x00000400):
                        status_str = "OFFLINE"
                        is_online = False
                    elif (raw_status & 0x00000010):  # PRINTER_STATUS_PAPER_OUT
                        status_str = "PAPER_OUT"
                        is_online = False
                    elif (raw_status & 0x00000008):  # PRINTER_STATUS_PAPER_JAM
                        status_str = "PAPER_JAM"
                        is_online = False
                    elif (raw_status & 0x00400000):  # PRINTER_STATUS_DOOR_OPEN
                        status_str = "DOOR_OPEN"
                        is_online = False
                    elif raw_status != 0:
                        status_str = "WARNING"

                    detailed.append({
                        "name": name,
                        "is_online": is_online,
                        "status": status_str,
                        "is_default": (name == self.default_printer),
                    })
                return detailed
            except Exception:
                pass
        
        # Fallback for non-win32 or failure
        for p in self.list_printers():
            detailed.append({
                "name": p,
                "is_online": True,
                "status": "ONLINE",
                "is_default": (p == self.default_printer)
            })
        return detailed

    def generate_test_calibration_strip(self, printer_name: str) -> str:
        """
        Generate a high-contrast 300 DPI calibration pattern test strip for hardware verification.
        Returns the absolute path of the generated temp image file.
        """
        from PIL import Image, ImageDraw
        w, h = 600, 1800  # 2x6 photobooth strip at 300 DPI
        img = Image.new("RGB", (w, h), color=(255, 255, 255))
        draw = ImageDraw.Draw(img)

        # Outer border
        draw.rectangle([10, 10, w - 10, h - 10], outline=(34, 55, 81), width=4)
        
        # Header banner
        draw.rectangle([14, 14, w - 14, 140], fill=(34, 55, 81))
        draw.text((w // 2, 50), "CAM. PHOTOBOOTH", fill=(255, 255, 255), anchor="mm")
        draw.text((w // 2, 95), "HARDWARE PRINT CALIBRATION", fill=(174, 214, 241), anchor="mm")

        # Details
        y = 170
        draw.text((30, y), f"Target Printer: {printer_name}", fill=(20, 20, 20))
        y += 35
        draw.text((30, y), f"Timestamp: {time.strftime('%Y-%m-%d %H:%M:%S')}", fill=(60, 60, 60))
        y += 35
        draw.text((30, y), "Resolution: 300 DPI High-Res Spooler", fill=(60, 60, 60))
        y += 35
        draw.text((30, y), "Silent Thermal Spool Pipeline: PASS", fill=(0, 120, 60))

        # Color Test Bars (Cyan, Magenta, Yellow, Black, Red, Green, Blue)
        colors = [
            ((0, 255, 255), "CYAN"),
            ((255, 0, 255), "MAGENTA"),
            ((255, 255, 0), "YELLOW"),
            ((30, 30, 30), "BLACK"),
            ((220, 50, 50), "RED"),
            ((50, 180, 50), "GREEN"),
            ((50, 80, 220), "BLUE"),
        ]
        y_bar = 340
        bar_h = 45
        for col, _ in colors:
            draw.rectangle([40, y_bar, w - 40, y_bar + bar_h], fill=col, outline=(150, 150, 150))
            y_bar += bar_h + 8

        # Grayscale Gradient
        y_grad = y_bar + 20
        for x in range(40, w - 40):
            val = int(255 * (x - 40) / (w - 80))
            draw.line([(x, y_grad), (x, y_grad + 60)], fill=(val, val, val))
        draw.rectangle([40, y_grad, w - 40, y_grad + 60], outline=(100, 100, 100))

        # Grid alignment test pattern
        y_grid = y_grad + 85
        draw.rectangle([40, y_grid, w - 40, y_grid + 140], outline=(0, 0, 0), width=2)
        for gx in range(40, w - 40, 40):
            draw.line([(gx, y_grid), (gx, y_grid + 140)], fill=(200, 200, 200))
        for gy in range(y_grid, y_grid + 140, 20):
            draw.line([(40, gy), (w - 40, gy)], fill=(200, 200, 200))
        draw.line([(40, y_grid), (w - 40, y_grid + 140)], fill=(200, 0, 0), width=2)
        draw.line([(w - 40, y_grid), (40, y_grid + 140)], fill=(200, 0, 0), width=2)

        # Footer
        draw.text((w // 2, h - 80), "CALIBRATION OK - OPERATOR SIGN-OFF", fill=(34, 55, 81), anchor="mm")
        draw.line([(60, h - 45), (w - 60, h - 45)], fill=(180, 180, 180), width=1)

        temp_path = os.path.join(tempfile.gettempdir(), f"cam_calibration_{int(time.time()*1000)}.jpg")
        img.save(temp_path, quality=95)
        return temp_path

    def print_silent(self, req: PrintJobRequest) -> PrintJobResult:
        # Browser exports arrive as PNG data URLs, remote VPS reprints arrive as HTTP(S) URLs,
        # and local jobs arrive as filesystem paths. Never replace a missing participant image
        # with a calibration sheet (only None / "" / explicit CALIBRATION_TEST_STRIP sentinel).
        temporary_path = None
        try:
            raw_path = (req.image_path or "").strip() if isinstance(req.image_path, str) else None
            if not raw_path or raw_path == "CALIBRATION_TEST_STRIP":
                req = req.model_copy(update={"image_path": None})
            elif raw_path.startswith("data:"):
                import base64
                import io
                from PIL import Image
                if not raw_path.startswith("data:image/png;base64,") or len(raw_path) > 24 * 1024 * 1024:
                    raise ValueError("Berkas cetak harus PNG dan maksimal 24 MB.")
                data = base64.b64decode(raw_path.split(",", 1)[1], validate=True)
                with Image.open(io.BytesIO(data)) as image:
                    if image.format != "PNG" or image.width * image.height > 20000000:
                        raise ValueError("Ukuran gambar cetak tidak valid.")
                    image.verify()
                with tempfile.NamedTemporaryFile(prefix="cam_print_", suffix=".png", delete=False) as handle:
                    temporary_path = handle.name
                    handle.write(data)
                req = req.model_copy(update={"image_path": temporary_path})
            elif raw_path.startswith("http://") or raw_path.startswith("https://"):
                import io
                import requests
                from PIL import Image
                resp = requests.get(
                    raw_path,
                    timeout=(15, 90),
                    stream=True,
                    headers={"User-Agent": "PowerPlay-HardwareBridge/3.1"},
                )
                if resp.status_code != 200:
                    raise ValueError(f"Gagal mengunduh foto dari server (HTTP {resp.status_code}).")
                chunks = bytearray()
                max_bytes = 24 * 1024 * 1024
                for chunk in resp.iter_content(chunk_size=65536):
                    if not chunk:
                        continue
                    chunks.extend(chunk)
                    if len(chunks) > max_bytes:
                        raise ValueError("Ukuran foto unduhan melebihi batas 24 MB.")
                data = bytes(chunks)
                with Image.open(io.BytesIO(data)) as image:
                    if image.format not in ("PNG", "JPEG", "WEBP") or image.width * image.height > 20000000:
                        raise ValueError("Format atau ukuran foto unduhan tidak valid.")
                    ext = ".png" if image.format == "PNG" else ".jpg"
                    image.verify()
                with tempfile.NamedTemporaryFile(prefix="cam_print_url_", suffix=ext, delete=False) as handle:
                    temporary_path = handle.name
                    handle.write(data)
                req = req.model_copy(update={"image_path": temporary_path})
            elif not os.path.isfile(raw_path):
                raise ValueError(f"Foto untuk dicetak belum tersedia pada komputer printer ({raw_path}).")
            return self._print_silent_path(req)
        except Exception as err:
            print(f"[CAM. Print] Input/dispatch error: {err}")
            return PrintJobResult(
                success=False,
                job_id=str(uuid.uuid4()),
                printer_name=req.printer_name or self.default_printer or "",
                copies=req.copies,
                status="INVALID_IMAGE",
                error=str(err) or "Foto belum dapat dicetak. Periksa berkas dan koneksi printer.",
            )
        finally:
            if temporary_path:
                try:
                    os.unlink(temporary_path)
                except OSError:
                    pass

    def _print_silent_path(self, req: PrintJobRequest) -> PrintJobResult:
        """
        Send high-DPI image to OS print spooler silently.
        Validates real physical printer connectivity and returns accurate errors.
        """
        job_id = f"job-{uuid.uuid4().hex[:8]}"

        available = self.list_printers()
        if not available:
            return PrintJobResult(
                success=False,
                job_id=job_id,
                printer_name=req.printer_name or "None",
                copies=req.copies,
                status="NO_PRINTER_INSTALLED",
                error="Tidak ada printer terpasang di sistem operasi Windows. Pasang driver printer fisik atau USB printer."
            )

        target_printer = req.printer_name or self.default_printer
        if not target_printer:
            target_printer = available[0]

        if target_printer not in available:
            return PrintJobResult(
                success=False,
                job_id=job_id,
                printer_name=target_printer,
                copies=req.copies,
                status="PRINTER_NOT_FOUND",
                error=f"Printer '{target_printer}' tidak ditemukan di sistem Windows. Pastikan driver terpasang."
            )

        # If dry-run requested or mock environment explicitly set
        if req.dry_run or os.environ.get("PHOTOBOOTH_MOCK_HARDWARE") == "1":
            return PrintJobResult(
                success=True,
                job_id=job_id,
                printer_name=target_printer,
                copies=req.copies,
                status="SPOOLED_MOCK"
            )

        # Windows native Win32 GDI silent dispatch (winspool.drv + gdi32.dll via ctypes, zero pywin32 dependency)
        if os.name == 'nt':
            auto_generated_test = False
            image_to_print = req.image_path
            try:
                # 1. Inspect real hardware status before spooling
                try:
                    raw_status, raw_attr = _win32_get_printer_status(target_printer)
                    if (raw_status & 0x00000080) or (raw_attr & 0x00000400):
                        return PrintJobResult(
                            success=False,
                            job_id=job_id,
                            printer_name=target_printer,
                            copies=req.copies,
                            status="PRINTER_OFFLINE",
                            error=f"Printer '{target_printer}' sedang OFFLINE. Pastikan kabel daya menyala dan kabel USB terhubung ke komputer."
                        )
                    if (raw_status & 0x00000010):
                        return PrintJobResult(
                            success=False,
                            job_id=job_id,
                            printer_name=target_printer,
                            copies=req.copies,
                            status="PAPER_OUT",
                            error=f"Printer '{target_printer}' kehabisan kertas (Paper Out). Isi ulang kertas foto."
                        )
                    if (raw_status & 0x00000008):
                        return PrintJobResult(
                            success=False,
                            job_id=job_id,
                            printer_name=target_printer,
                            copies=req.copies,
                            status="PAPER_JAM",
                            error=f"Printer '{target_printer}' mengalami kertas macet (Paper Jam)."
                        )
                    if (raw_status & 0x00400000):
                        return PrintJobResult(
                            success=False,
                            job_id=job_id,
                            printer_name=target_printer,
                            copies=req.copies,
                            status="DOOR_OPEN",
                            error=f"Tutup printer '{target_printer}' terbuka (Cover / Door Open)."
                        )
                except Exception as e:
                    return PrintJobResult(
                        success=False,
                        job_id=job_id,
                        printer_name=target_printer,
                        copies=req.copies,
                        status="CANNOT_OPEN_PRINTER",
                        error=f"Gagal membuka koneksi ke printer '{target_printer}': {str(e)}"
                    )

                # 2. Determine image to print (generate test calibration strip if image_path is None)
                if not image_to_print:
                    image_to_print = self.generate_test_calibration_strip(target_printer)
                    auto_generated_test = True

                # 3. Dispatch directly to Windows GDI printer spooler
                _win32_print_image_gdi(
                    printer_name=target_printer,
                    image_path=image_to_print,
                    copies=req.copies,
                    layout=req.layout,
                    job_id=job_id,
                )
                return PrintJobResult(
                    success=True,
                    job_id=job_id,
                    printer_name=target_printer,
                    copies=req.copies,
                    status="SPOOLED"
                )
            except ConnectionError as e:
                return PrintJobResult(
                    success=False,
                    job_id=job_id,
                    printer_name=target_printer,
                    copies=req.copies,
                    status="PRINTER_OFFLINE",
                    error=str(e)
                )
            except Exception as e:
                return PrintJobResult(
                    success=False,
                    job_id=job_id,
                    printer_name=target_printer,
                    copies=req.copies,
                    status="SPOOL_ERROR",
                    error=f"Gagal mencetak ke '{target_printer}': {str(e)}"
                )
            finally:
                if auto_generated_test and image_to_print:
                    try:
                        os.remove(image_to_print)
                    except Exception:
                        pass

        # Linux CUPS silent dispatch
        else:
            try:
                cmd = ["lp", "-d", target_printer, "-n", str(req.copies)]
                if req.layout == "paper_a5":
                    cmd.extend(["-o", "media=A5", "-o", "fit-to-page"])
                cmd.append(req.image_path)
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
                if proc.returncode == 0:
                    return PrintJobResult(
                        success=True,
                        job_id=job_id,
                        printer_name=target_printer,
                        copies=req.copies,
                        status="SPOOLED_CUPS"
                    )
                else:
                    return PrintJobResult(
                        success=False,
                        job_id=job_id,
                        printer_name=target_printer,
                        copies=req.copies,
                        status="FAILED",
                        error=proc.stderr
                    )
            except Exception as e:
                return PrintJobResult(
                    success=False,
                    job_id=job_id,
                    printer_name=target_printer,
                    copies=req.copies,
                    status="FAILED",
                    error=str(e)
                )


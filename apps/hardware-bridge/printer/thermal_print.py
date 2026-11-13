"""
Silent Thermal Print Spooler for Windows and Linux.
Dispatches high-DPI photobooth strips directly to OS printer spooler (win32print, PowerShell Out-Printer, or CUPS lp).
"""

import os
import subprocess
import tempfile
import time
import uuid
from typing import List, Optional
from pydantic import BaseModel, Field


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
    layout: str = "strip_2x6"  # strip_2x6 or card_4r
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

        # Windows printer discovery
        if os.name == 'nt':
            try:
                import win32print
                for p in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS):
                    printers.append(p[2])
                return printers
            except Exception:
                pass

            # Fallback to PowerShell Get-Printer
            try:
                cmd = ["powershell", "-NoProfile", "-Command", "Get-Printer | Select-Object -ExpandProperty Name"]
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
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
                import win32print
                for p in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS):
                    name = p[2]
                    status_str = "ONLINE"
                    is_online = True
                    try:
                        h = win32print.OpenPrinter(name)
                        info = win32print.GetPrinter(h, 2)
                        win32print.ClosePrinter(h)
                        
                        raw_status = info.get("Status", 0)
                        raw_attr = info.get("Attributes", 0)
                        
                        # PRINTER_STATUS_OFFLINE = 128 (0x80)
                        # PRINTER_ATTRIBUTE_WORK_OFFLINE = 1024 (0x400)
                        if (raw_status & 0x00000080) or (raw_attr & 0x00000400):
                            status_str = "OFFLINE"
                            is_online = False
                        elif (raw_status & 0x00000010): # PRINTER_STATUS_PAPER_OUT
                            status_str = "PAPER_OUT"
                            is_online = False
                        elif (raw_status & 0x00000008): # PRINTER_STATUS_PAPER_JAM
                            status_str = "PAPER_JAM"
                            is_online = False
                        elif (raw_status & 0x00400000): # PRINTER_STATUS_DOOR_OPEN
                            status_str = "DOOR_OPEN"
                            is_online = False
                        elif raw_status != 0:
                            status_str = "WARNING"
                    except Exception:
                        status_str = "UNKNOWN"

                    detailed.append({
                        "name": name,
                        "is_online": is_online,
                        "status": status_str,
                        "is_default": (name == self.default_printer)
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

        # Windows win32print silent dispatch
        if os.name == 'nt':
            try:
                import win32print
                import win32ui
                from PIL import Image, ImageWin

                # 1. Inspect real hardware status before spooling
                try:
                    hcheck = win32print.OpenPrinter(target_printer)
                    try:
                        info = win32print.GetPrinter(hcheck, 2)
                        raw_status = info.get("Status", 0)
                        raw_attr = info.get("Attributes", 0)
                        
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
                    finally:
                        win32print.ClosePrinter(hcheck)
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
                auto_generated_test = False
                if not req.image_path or not os.path.exists(req.image_path):
                    image_to_print = self.generate_test_calibration_strip(target_printer)
                    auto_generated_test = True
                else:
                    image_to_print = req.image_path

                img = Image.open(image_to_print)
                hprinter = win32print.OpenPrinter(target_printer)
                try:
                    pdc = win32ui.CreateDC()
                    pdc.CreatePrinterDC(target_printer)
                    pdc.StartDoc(f"CAM_Kiosk_{job_id}")

                    for _ in range(req.copies):
                        pdc.StartPage()
                        dib = ImageWin.Dib(img)
                        width_pixels = pdc.GetDeviceCaps(110)   # HORZRES
                        height_pixels = pdc.GetDeviceCaps(111)  # VERTRES
                        dib.draw(pdc.GetHandleOutput(), (0, 0, width_pixels, height_pixels))
                        pdc.EndPage()

                    pdc.EndDoc()
                    pdc.DeleteDC()
                    return PrintJobResult(
                        success=True,
                        job_id=job_id,
                        printer_name=target_printer,
                        copies=req.copies,
                        status="SPOOLED"
                    )
                finally:
                    win32print.ClosePrinter(hprinter)
                    if auto_generated_test:
                        try:
                            os.remove(image_to_print)
                        except Exception:
                            pass
            except Exception as e:
                return PrintJobResult(
                    success=False,
                    job_id=job_id,
                    printer_name=target_printer,
                    copies=req.copies,
                    status="SPOOL_ERROR",
                    error=f"Gagal mencetak ke '{target_printer}': {str(e)}"
                )

        # Linux CUPS silent dispatch
        else:
            try:
                cmd = ["lp", "-d", target_printer, "-n", str(req.copies), req.image_path]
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


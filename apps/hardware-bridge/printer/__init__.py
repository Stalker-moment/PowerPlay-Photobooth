"""
Silent Thermal Printer Spooler Subsystem.
Dispatches high-DPI print jobs directly to OS print spooler without UI dialogs.
"""

from .thermal_print import SilentPrinterSpooler, PrintJobRequest, PrintJobResult

__all__ = ["SilentPrinterSpooler", "PrintJobRequest", "PrintJobResult"]


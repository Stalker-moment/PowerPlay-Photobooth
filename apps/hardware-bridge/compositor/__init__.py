"""
High-Resolution Print Compositor Subsystem.
Renders 300 DPI multi-photo strips and 4R layouts with filters and overlays.
"""

from .high_res_compositor import HighResCompositor, CompositeRequest, CompositeResult

__all__ = ["HighResCompositor", "CompositeRequest", "CompositeResult"]


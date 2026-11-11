"""
300 DPI High-Resolution Compositor for Print and Digital Delivery.
Renders 4R (1200x1800) and 2x6 strip (600x1800) composites using Pillow and OpenCV.
"""

import os
from typing import List, Optional, Tuple
from pydantic import BaseModel, Field
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageEnhance
import numpy as np


class SlotDef(BaseModel):
    x: int
    y: int
    w: int
    h: int


class LayoutConfig(BaseModel):
    id: str
    name: str
    total_width: int
    total_height: int
    dpi: int = 300
    slots: List[SlotDef]


LAYOUTS = {
    "strip_2x6_3photo": LayoutConfig(
        id="strip_2x6_3photo",
        name="Photo Strip 2x6 (3 Pose)",
        total_width=600,
        total_height=1800,
        slots=[
            SlotDef(x=36, y=60, w=528, h=396),
            SlotDef(x=36, y=490, w=528, h=396),
            SlotDef(x=36, y=920, w=528, h=396),
        ]
    ),
    "strip_2x6_4photo": LayoutConfig(
        id="strip_2x6_4photo",
        name="Photo Strip 2x6 (4 Pose)",
        total_width=600,
        total_height=1800,
        slots=[
            SlotDef(x=36, y=50, w=528, h=350),
            SlotDef(x=36, y=425, w=528, h=350),
            SlotDef(x=36, y=800, w=528, h=350),
            SlotDef(x=36, y=1175, w=528, h=350),
        ]
    ),
    "grid_4r_4photo": LayoutConfig(
        id="grid_4r_4photo",
        name="Card 4R (4 Grid)",
        total_width=1200,
        total_height=1800,
        slots=[
            SlotDef(x=60, y=80, w=520, h=680),
            SlotDef(x=620, y=80, w=520, h=680),
            SlotDef(x=60, y=800, w=520, h=680),
            SlotDef(x=620, y=800, w=520, h=680),
        ]
    ),
    "classic_4r_2photo": LayoutConfig(
        id="classic_4r_2photo",
        name="Classic 4R (2 Big Pose)",
        total_width=1200,
        total_height=1800,
        slots=[
            SlotDef(x=70, y=90, w=1060, h=720),
            SlotDef(x=70, y=850, w=1060, h=720),
        ]
    )
}


class CompositeRequest(BaseModel):
    photo_paths: List[str]
    layout_id: str = "strip_2x6_3photo"
    filter_type: str = "original"  # original, bw, vintage, pastel
    frame_color: str = "#F3F7FC"
    border_radius: int = 12
    title: str = "CAM. EVENT PHOTOBOOTH"
    subtitle: Optional[str] = "PowerPlay Commercial Photobooth"
    frame_overlay_path: Optional[str] = None
    output_path: str


class CompositeResult(BaseModel):
    success: bool
    output_path: str
    width: int
    height: int
    dpi: int
    size_bytes: int
    error: Optional[str] = None


class HighResCompositor:
    """
    Renders production-quality 300 DPI photobooth composites.
    """

    @staticmethod
    def _apply_filter(image: Image.Image, filter_type: str) -> Image.Image:
        filter_type = filter_type.lower()
        if filter_type in ("bw", "black_and_white", "monochrome"):
            gray = ImageOps.grayscale(image)
            enhancer = ImageEnhance.Contrast(gray)
            high_contrast = enhancer.enhance(1.25)
            return high_contrast.convert("RGB")

        elif filter_type in ("vintage", "sepia", "retro"):
            # Convert to RGB array
            arr = np.array(image, dtype=np.float32)
            # Sepia transformation matrix
            sepia_matrix = np.array([
                [0.393, 0.769, 0.189],
                [0.349, 0.686, 0.168],
                [0.272, 0.534, 0.131]
            ])
            sepia_arr = arr.dot(sepia_matrix.T)
            np.clip(sepia_arr, 0, 255, out=sepia_arr)
            sepia_img = Image.fromarray(sepia_arr.astype(np.uint8))
            enhancer = ImageEnhance.Color(sepia_img)
            return enhancer.enhance(0.9)

        elif filter_type in ("pastel", "soft", "korean"):
            # Soft pastel: increase brightness slightly, reduce contrast, lift shadows
            enhancer_bright = ImageEnhance.Brightness(image)
            bright = enhancer_bright.enhance(1.08)
            enhancer_contrast = ImageEnhance.Contrast(bright)
            soft = enhancer_contrast.enhance(0.92)
            enhancer_color = ImageEnhance.Color(soft)
            return enhancer_color.enhance(0.95)

        return image

    @staticmethod
    def _crop_and_fit(image: Image.Image, target_w: int, target_h: int) -> Image.Image:
        """Center crop and resize image to exact slot aspect ratio with Lanczos resampling."""
        img_w, img_h = image.size
        aspect_target = target_w / target_h
        aspect_img = img_w / img_h

        if aspect_img > aspect_target:
            # Crop sides
            new_w = int(img_h * aspect_target)
            offset_x = (img_w - new_w) // 2
            cropped = image.crop((offset_x, 0, offset_x + new_w, img_h))
        else:
            # Crop top and bottom
            new_h = int(img_w / aspect_target)
            offset_y = (img_h - new_h) // 2
            cropped = image.crop((0, offset_y, img_w, offset_y + new_h))

        return cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)

    @staticmethod
    def _hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
        clean = hex_color.lstrip('#')
        if len(clean) == 3:
            clean = "".join([c * 2 for c in clean])
        return tuple(int(clean[i:i+2], 16) for i in (0, 2, 4))

    def compose(self, req: CompositeRequest) -> CompositeResult:
        try:
            layout = LAYOUTS.get(req.layout_id, LAYOUTS["strip_2x6_3photo"])
            canvas_w = layout.total_width
            canvas_h = layout.total_height

            bg_rgb = self._hex_to_rgb(req.frame_color)
            canvas = Image.new("RGB", (canvas_w, canvas_h), color=bg_rgb)

            # Draw photos into layout slots
            for i, slot in enumerate(layout.slots):
                if i < len(req.photo_paths) and os.path.exists(req.photo_paths[i]):
                    try:
                        raw_img = Image.open(req.photo_paths[i]).convert("RGB")
                        filtered = self._apply_filter(raw_img, req.filter_type)
                        fitted = self._crop_and_fit(filtered, slot.w, slot.h)

                        # Paste photo onto canvas
                        canvas.paste(fitted, (slot.x, slot.y))
                    except Exception:
                        pass
                else:
                    # Draw empty placeholder slot with CAM. muted color
                    slot_ph = Image.new("RGB", (slot.w, slot.h), color=(230, 235, 245))
                    canvas.paste(slot_ph, (slot.x, slot.y))

            # Draw footer branding & metadata
            draw = ImageDraw.Draw(canvas)
            footer_y = canvas_h - 140

            # Title
            draw.text(
                (canvas_w // 2, footer_y),
                req.title,
                fill=(34, 55, 81),  # #223751
                anchor="mm"
            )

            # Subtitle / Date
            if req.subtitle:
                draw.text(
                    (canvas_w // 2, footer_y + 35),
                    req.subtitle,
                    fill=(80, 118, 174),  # #5076AE
                    anchor="mm"
                )

            # Small CAM. watermark pill
            draw.text(
                (canvas_w // 2, canvas_h - 35),
                "CAM. SELF-PHOTOBOOTH | 300 DPI HIGH-RES",
                fill=(120, 140, 165),
                anchor="mm"
            )

            # If external transparent PNG overlay is specified, composite over canvas
            if req.frame_overlay_path and os.path.exists(req.frame_overlay_path):
                try:
                    overlay = Image.open(req.frame_overlay_path).convert("RGBA")
                    if overlay.size != (canvas_w, canvas_h):
                        overlay = overlay.resize((canvas_w, canvas_h), Image.Resampling.LANCZOS)
                    canvas.paste(overlay, (0, 0), overlay)
                except Exception:
                    pass

            # Ensure parent output directory exists
            os.makedirs(os.path.dirname(os.path.abspath(req.output_path)), exist_ok=True)

            # Save with 300 DPI metadata
            canvas.save(req.output_path, "JPEG", quality=95, dpi=(layout.dpi, layout.dpi))
            file_size = os.path.getsize(req.output_path)

            return CompositeResult(
                success=True,
                output_path=req.output_path,
                width=canvas_w,
                height=canvas_h,
                dpi=layout.dpi,
                size_bytes=file_size,
                error=None
            )
        except Exception as e:
            return CompositeResult(
                success=False,
                output_path="",
                width=0,
                height=0,
                dpi=300,
                size_bytes=0,
                error=str(e)
            )


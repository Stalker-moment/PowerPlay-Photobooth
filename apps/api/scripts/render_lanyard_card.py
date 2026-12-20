#!/usr/bin/env python3
"""
PowerPlay 3.0 Automated Lanyard Print Card Generator (Ultra-HD 600+ DPI / 2046x3220 PNG).

Generates the exact production directory structure:
  <out_dir>/
    lanyard.png          (14173x315 @ 400 DPI)
    lanyard.pdf          (Vector print-ready PDF)
    preview_lanyard.png  (2400x3000 vendor visual preview)
    card/
      <NIM3>_<Nama Lengkap>/
        Depan_<NIM3>.png
        Belakang_<NIM3>.png
"""

import argparse
import json
import math
import os
import re
import shutil
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
import qrcode

SCALE = 2
CARD_W, CARD_H = 1023 * SCALE, 1610 * SCALE
PRINT_DPI = (600, 600)

# Exact colors sampled from Canva DAHc4BolgZ4 (Page 3 & Page 4)
CREAM_TEXT = (255, 244, 197, 255)      # #FFF4C5
GOLD_TEXT = (228, 164, 46, 255)        # #E4A42E
SHADOW_PLUM = (78, 22, 52, 130)        # soft editorial drop shadow
UNDERLINE_CREAM = (255, 240, 194, 210) # thin divider line
BACK_QR_CREAM = (255, 252, 237)        # #FFFCED exact Canva QR box fill
BACK_QR_DARK = (78, 27, 66)            # #4E1B42 deep PowerPlay berry-plum QR modules


def get_nim_suffix(nim: str) -> str:
    digits = re.sub(r"\D+", "", str(nim or ""))
    if len(digits) >= 3:
        return digits[-3:]
    if digits:
        return digits.zfill(3)
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "", str(nim or "")).upper()
    return (cleaned[-3:] if len(cleaned) >= 3 else cleaned) or "000"


def sanitize_folder_name(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", str(name or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    return cleaned[:90] or "Peserta"


def load_highlight_word(nim: str, assets_dir: str) -> str:
    """Look up the official PP-post highlighted nickname for this NIM."""
    map_path = os.path.join(assets_dir, "name_highlights.json")
    if not os.path.exists(map_path):
        return ""
    try:
        mapping = json.load(open(map_path, encoding="utf-8"))
    except Exception:
        return ""
    norm = re.sub(r"\s+", "", str(nim or "")).strip()
    if norm in mapping:
        return str(mapping[norm]).strip()
    suffix = get_nim_suffix(norm)
    for k, v in mapping.items():
        if get_nim_suffix(k) == suffix:
            return str(v).strip()
    return ""


def build_display_words(full_name: str, highlight: str) -> list[str]:
    """Build concise display tokens while NEVER abbreviating any word in the official highlight."""
    words = [w for w in str(full_name or "").strip().split() if w]
    if not words:
        return ["PowerPlay", "3.0"]

    hl_tokens = {t.lower() for t in highlight.split() if t}
    total_chars = sum(len(w) for w in words)

    # For very long names (5+ words and >26 chars), abbreviate common leading 'Muhammad' and non-highlighted tail
    if len(words) >= 5 and total_chars > 26:
        out = list(words)
        if out[0].lower() in ("muhammad", "muhamad", "mochammad", "mohamad", "mohammad") and out[0].lower() not in hl_tokens:
            out[0] = "M."
        # Find highest index of any highlighted word so we keep everything up through it intact
        hl_max_idx = -1
        for i, w in enumerate(out):
            if w.lower() in hl_tokens:
                hl_max_idx = i
        # Abbreviate trailing words strictly AFTER index max(2, hl_max_idx) into compact initials (e.g. C.U.S.)
        cut = max(2, hl_max_idx)
        if len(out) - 1 > cut and len(out) - 1 - cut >= 2:
            tail_words = out[cut + 1:]
            tail_initials = ".".join(w[0].upper() for w in tail_words) + "."
            out = out[: cut + 1] + [tail_initials]
        return out

    return words


def split_name_two_lines(full_name: str, highlight: str = "") -> tuple[str, str]:
    """Split participant name into 2 balanced display lines without splitting a multi-word highlight."""
    words = build_display_words(full_name, highlight)
    if len(words) == 1:
        return ("", words[0])
    if len(words) == 2:
        return (words[0], words[1])

    hl_lower = highlight.strip().lower()
    best_i = 1
    best_score = 10**9
    for i in range(1, len(words)):
        l1 = " ".join(words[:i])
        l2 = " ".join(words[i:])
        # Avoid splitting multi-word highlights (e.g. "Al Mughniy") across two lines
        if hl_lower and " " in hl_lower and hl_lower not in l1.lower() and hl_lower not in l2.lower():
            continue
        score = abs(len(l1) - len(l2))
        if score < best_score:
            best_score = score
            best_i = i
    return (" ".join(words[:best_i]), " ".join(words[best_i:]))


def colorize_line_segments(line_text: str, highlight: str) -> list[tuple[str, tuple[int, int, int, int]]]:
    """Highlight ONLY the official PP-post nickname word/phrase in gold; all other words stay cream."""
    if not line_text:
        return []
    hl = highlight.strip()
    if not hl:
        return [(line_text, CREAM_TEXT)]

    pattern = re.compile(rf"(?i)(?<!\w)({re.escape(hl)})(?!\w)")
    segments: list[tuple[str, tuple[int, int, int, int]]] = []
    pos = 0
    for m in pattern.finditer(line_text):
        if m.start() > pos:
            segments.append((line_text[pos : m.start()], CREAM_TEXT))
        segments.append((m.group(0), GOLD_TEXT))
        pos = m.end()
    if pos < len(line_text):
        segments.append((line_text[pos:], CREAM_TEXT))
    return segments or [(line_text, CREAM_TEXT)]


def fit_cover_portrait(photo: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Cover-fit portrait photo biased slightly upward so head/peci is never cropped, with crisp print sharpening."""
    photo = ImageOps.exif_transpose(photo).convert("RGB")
    pw, ph = photo.size
    scale = max(target_w / pw, target_h / ph)
    nw, nh = int(round(pw * scale)), int(round(ph * scale))
    resized = photo.resize((nw, nh), Image.Resampling.LANCZOS)
    left = max(0, (nw - target_w) // 2)
    # Bias vertical crop to 22% from top (preserves headroom & face framing)
    top = max(0, min(nh - target_h, int((nh - target_h) * 0.22)))
    cropped = resized.crop((left, top, left + target_w, top + target_h))
    # Gentle print-optimized unsharp mask so portrait details print crisp without haloing
    return cropped.filter(ImageFilter.UnsharpMask(radius=1.1 * SCALE * 0.65, percent=45, threshold=3))


def build_front_gradient_overlay(w: int, h: int) -> Image.Image:
    """Reproduces Canva Page 3 top soft tint + bottom rose-mauve smooth gradient fade (fast 1px column stretch)."""
    col = Image.new("RGBA", (1, h), (0, 0, 0, 0))
    px = col.load()

    # 1. Subtle top vignette (y=0..260*SCALE) so top-right logo stands out cleanly
    top_h = int(260 * SCALE)
    for y in range(0, top_h):
        t = 1.0 - (y / float(top_h))
        a = int(78 * (t ** 1.7))
        if a > 0:
            px[0, y] = (72, 24, 52, a)

    # 2. Smooth bottom rose-plum fade matching front_reference.png (y=830*SCALE..h)
    y_start = int(830 * SCALE)
    span = h - y_start
    for y in range(y_start, h):
        t = (y - y_start) / float(span)
        if t < 0.64:
            u = t / 0.64
            alpha = int(255 * (u * u * (3.0 - 2.0 * u)))
        else:
            alpha = 255
        r = int(132 + (211 - 132) * (t ** 1.15))
        g = int(62 + (126 - 62) * (t ** 1.2))
        b = int(92 + (149 - 92) * (t ** 1.15))
        px[0, y] = (r, g, b, alpha)

    return col.resize((w, h), Image.Resampling.NEAREST)


def draw_halftone_dots(canvas: Image.Image) -> Image.Image:
    """Reproduces Canva Page 3 bottom-right growing halftone dot matrix at native Ultra-HD resolution."""
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay, "RGBA")
    rows = [
        (1347 * SCALE, 1.9 * SCALE, 280 * SCALE),
        (1399 * SCALE, 2.9 * SCALE, 280 * SCALE),
        (1452 * SCALE, 4.0 * SCALE, 207 * SCALE),
        (1504 * SCALE, 5.1 * SCALE, 207 * SCALE),
        (1556 * SCALE, 6.1 * SCALE, 205 * SCALE),
    ]
    step_x = 71.35 * SCALE
    for y, radius, x_start in rows:
        x = float(x_start)
        while x < CARD_W - (10 * SCALE):
            d.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(255, 240, 206, 78))
            x += step_x
    return Image.alpha_composite(canvas, overlay)


def draw_decorative_flower(canvas: Image.Image, cx: float, cy: float, petal_w: float, petal_h: float,
                           petal_color, center_color, base_angle: float = -12) -> Image.Image:
    """Draws a 4-petal PowerPlay pastel flower matching Canva Page 3's right-edge floral cluster."""
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    # Create a single oval petal and paste 4 rotated copies around (cx, cy)
    for k in range(4):
        ang = base_angle + k * 90
        rad = math.radians(ang)
        dist = petal_w * 0.56
        px = cx + math.cos(rad) * dist
        py = cy + math.sin(rad) * dist
        pw, ph = int(round(petal_w * 1.4)), int(round(petal_h * 1.4))
        pet = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
        pd = ImageDraw.Draw(pet, "RGBA")
        mx, my = (pw - petal_w) / 2, (ph - petal_h) / 2
        pd.ellipse((mx, my, mx + petal_w, my + petal_h), fill=petal_color)
        rot = pet.rotate(-ang, resample=Image.Resampling.BICUBIC, expand=True)
        layer.alpha_composite(rot, (int(round(px - rot.width / 2)), int(round(py - rot.height / 2))))

    cd = ImageDraw.Draw(layer, "RGBA")
    cr = petal_h * 0.28
    cd.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=center_color)
    return Image.alpha_composite(canvas, layer)


def render_rotated_text_line(segments: list[tuple[str, tuple[int, int, int, int]]],
                             font_path: str, max_width: int, max_size: int, min_size: int,
                             angle_deg: float) -> Image.Image:
    """Renders multi-colored text (e.g. gold accent + cream) at optimal size with soft shadow & gentle tilt."""
    full_str = "".join(s for s, _ in segments)
    chosen_font = None
    for size in range(max_size, min_size - 1, -2):
        f = ImageFont.truetype(font_path, size)
        tmp = Image.new("RGBA", (10, 10))
        d = ImageDraw.Draw(tmp)
        bbox = d.textbbox((0, 0), full_str, font=f)
        tw = bbox[2] - bbox[0]
        if tw <= max_width:
            chosen_font = f
            break
    if chosen_font is None:
        chosen_font = ImageFont.truetype(font_path, min_size)

    tmp = Image.new("RGBA", (10, 10))
    d0 = ImageDraw.Draw(tmp)
    full_bbox = d0.textbbox((0, 0), full_str, font=chosen_font)
    tw = full_bbox[2] - full_bbox[0]
    th = full_bbox[3] - full_bbox[1]

    pad = 48 * SCALE
    img = Image.new("RGBA", (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))

    # Draw shadow layer first
    shadow_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer, "RGBA")
    ox = pad - full_bbox[0]
    oy = pad - full_bbox[1]
    sd.text((ox + 4 * SCALE, oy + 7 * SCALE), full_str, font=chosen_font, fill=SHADOW_PLUM)
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(5 * SCALE))
    img = Image.alpha_composite(img, shadow_layer)

    # Draw crisp colored segments
    td = ImageDraw.Draw(img, "RGBA")
    cursor_x = float(ox)
    for text, color in segments:
        td.text((cursor_x, oy), text, font=chosen_font, fill=color)
        cursor_x += td.textlength(text, font=chosen_font)

    if abs(angle_deg) > 0.01:
        img = img.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    return img


def render_front_card(photo_path: str | None, name: str, division: str, nim: str, assets_dir: str, out_path: str, highlight_override: str = ""):
    font_path = os.path.join(assets_dir, "berkshire.woff2")
    logo_path = os.path.join(assets_dir, "powerplay.webp")

    if photo_path and os.path.exists(photo_path):
        base = fit_cover_portrait(Image.open(photo_path), CARD_W, CARD_H).convert("RGBA")
    else:
        # Clean berry gradient fallback if participant has no photo yet
        base = Image.new("RGBA", (CARD_W, CARD_H), (90, 30, 66, 255))

    # 1. Top subtle vignette + smooth bottom rose-plum fade
    grad = build_front_gradient_overlay(CARD_W, CARD_H)
    canvas = Image.alpha_composite(base, grad)

    # 2. Halftone dots in bottom right
    canvas = draw_halftone_dots(canvas)

    # 3. Right-edge decorative floral cluster (matches Canva Page 3)
    canvas = draw_decorative_flower(
        canvas, cx=985 * SCALE, cy=900 * SCALE, petal_w=78 * SCALE, petal_h=54 * SCALE,
        petal_color=(244, 214, 178, 225), center_color=(232, 148, 162, 235), base_angle=-16
    )
    canvas = draw_decorative_flower(
        canvas, cx=908 * SCALE, cy=975 * SCALE, petal_w=42 * SCALE, petal_h=30 * SCALE,
        petal_color=(255, 238, 170, 235), center_color=(242, 184, 96, 240), base_angle=22
    )

    # 4. Top-right official PowerPlay 3.0 logo (Canva: L=141.73, T=14.28, W=54.23, rot=-4)
    if os.path.exists(logo_path):
        logo = Image.open(logo_path).convert("RGBA")
        target_lw = 272 * SCALE
        target_lh = int(round(logo.height * (target_lw / logo.width)))
        logo = logo.resize((target_lw, target_lh), Image.Resampling.LANCZOS)
        logo = logo.rotate(4, resample=Image.Resampling.BICUBIC, expand=True)
        # Soft drop shadow under logo
        alpha = logo.split()[3]
        lsh = Image.new("RGBA", logo.size, (32, 10, 24, 130))
        lsh.putalpha(alpha.point(lambda a: int(a * 0.45)))
        lsh = lsh.filter(ImageFilter.GaussianBlur(7 * SCALE))
        lx, ly = 704 * SCALE, 66 * SCALE
        canvas.alpha_composite(lsh, (lx + 3 * SCALE, ly + 6 * SCALE))
        canvas.alpha_composite(logo, (lx, ly))

    # 5. Smart 2-line Name in Berkshire Swash with user-chosen OR official PP-post gold highlight
    highlight = (highlight_override or "").strip() or load_highlight_word(nim, assets_dir)
    line1, line2 = split_name_two_lines(name, highlight)
    l1_segments = colorize_line_segments(line1, highlight) if line1 else []
    l2_segments = colorize_line_segments(line2, highlight)
    # Fallback if participant NIM is newly added and not in highlight table: highlight first word of line 2
    has_any_gold = any(c == GOLD_TEXT for _, c in l1_segments + l2_segments)
    if not has_any_gold and line2:
        l2_words = line2.split()
        if len(l2_words) >= 2:
            l2_segments = [(l2_words[0] + " ", GOLD_TEXT), (" ".join(l2_words[1:]), CREAM_TEXT)]
        else:
            l2_segments = [(line2, GOLD_TEXT)]

    if line1:
        l1_img = render_rotated_text_line(
            l1_segments,
            font_path=font_path, max_width=860 * SCALE, max_size=142 * SCALE, min_size=74 * SCALE, angle_deg=4.2
        )
        canvas.alpha_composite(l1_img, ((CARD_W - l1_img.width) // 2, 1010 * SCALE))

    l2_img = render_rotated_text_line(
        l2_segments,
        font_path=font_path, max_width=880 * SCALE, max_size=142 * SCALE, min_size=72 * SCALE, angle_deg=-2.2
    )
    l2_y = (1175 if line1 else 1105) * SCALE
    canvas.alpha_composite(l2_img, ((CARD_W - l2_img.width) // 2, l2_y))

    # 6. Division label uppercase in Berkshire Swash
    div_label = str(division or "PANITIA").strip().upper()
    div_img = render_rotated_text_line(
        [(div_label, CREAM_TEXT)],
        font_path=font_path, max_width=760 * SCALE, max_size=56 * SCALE, min_size=34 * SCALE, angle_deg=1.5
    )
    canvas.alpha_composite(div_img, ((CARD_W - div_img.width) // 2, 1396 * SCALE))

    # 7. Crisp horizontal cream divider line (matches Canva LB6hhSCqDjrNbhBz)
    d = ImageDraw.Draw(canvas, "RGBA")
    d.line((230 * SCALE, 1528 * SCALE, 793 * SCALE, 1528 * SCALE), fill=UNDERLINE_CREAM, width=4 * SCALE)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.convert("RGB").save(out_path, "PNG", optimize=True, compress_level=6, dpi=PRINT_DPI)


def render_back_card(profile_url: str, assets_dir: str, out_path: str):
    master_path = os.path.join(assets_dir, "back_master.png")
    canvas = Image.open(master_path).convert("RGB")
    if canvas.size != (CARD_W, CARD_H):
        canvas = canvas.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(canvas)

    # 1. Cleanly erase placeholder "QR PROFIL" text inside the 4 corner brackets
    d.rectangle((356 * SCALE, 806 * SCALE, 660 * SCALE, 1108 * SCALE), fill=BACK_QR_CREAM)

    # 2. Generate razor-sharp QR Code (Error Correction H) matching the cream card palette
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=12 * SCALE,
        border=1,
    )
    qr.add_data(profile_url)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color=BACK_QR_DARK, back_color=BACK_QR_CREAM).convert("RGB")

    target_qr = 294 * SCALE
    qr_img = qr_img.resize((target_qr, target_qr), Image.Resampling.NEAREST)
    qx = 508 * SCALE - target_qr // 2
    qy = 957 * SCALE - target_qr // 2
    canvas.paste(qr_img, (qx, qy))

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path, "PNG", optimize=True, compress_level=6, dpi=PRINT_DPI)


def main():
    parser = argparse.ArgumentParser(description="Render PowerPlay 3.0 print-ready front & back lanyard cards.")
    parser.add_argument("--photo", default="", help="Path to participant photo image (optional)")
    parser.add_argument("--name", required=True, help="Participant full name")
    parser.add_argument("--division", required=True, help="Participant division")
    parser.add_argument("--nim", required=True, help="Participant NIM")
    parser.add_argument("--highlight", default="", help="Optional custom gold-highlighted word(s) in participant name")
    parser.add_argument("--profile-url", required=True, help="Full profile URL for QR code")
    parser.add_argument("--assets-dir", required=True, help="Directory with lanyard.png, back_master.png, berkshire.woff2, powerplay.webp")
    parser.add_argument("--out-dir", required=True, help="Root output directory containing lanyard.png and card/")
    args = parser.parse_args()

    nim3 = get_nim_suffix(args.nim)
    safe_name = sanitize_folder_name(args.name)
    folder_name = f"{nim3}_{safe_name}"

    os.makedirs(args.out_dir, exist_ok=True)
    card_root = os.path.join(args.out_dir, "card")
    os.makedirs(card_root, exist_ok=True)

    # Ensure root vendor files (lanyard.png 400 DPI, lanyard.pdf vector, preview_lanyard.png) exist & stay up to date
    dst_lanyard = os.path.join(args.out_dir, "lanyard.png")
    for asset_name in ("lanyard.png", "lanyard.pdf", "preview_lanyard.png"):
        src_asset = os.path.join(args.assets_dir, asset_name)
        dst_asset = os.path.join(args.out_dir, asset_name)
        if os.path.exists(src_asset):
            if not os.path.exists(dst_asset) or os.path.getsize(src_asset) != os.path.getsize(dst_asset):
                shutil.copy2(src_asset, dst_asset)

    # Remove stale folder for the same NIM suffix if participant name changed
    prefix = f"{nim3}_"
    for entry in os.listdir(card_root):
        full_entry = os.path.join(card_root, entry)
        if os.path.isdir(full_entry) and entry.startswith(prefix) and entry != folder_name:
            shutil.rmtree(full_entry, ignore_errors=True)

    person_dir = os.path.join(card_root, folder_name)
    os.makedirs(person_dir, exist_ok=True)

    front_file = os.path.join(person_dir, f"Depan_{nim3}.png")
    back_file = os.path.join(person_dir, f"Belakang_{nim3}.png")

    render_front_card(args.photo or None, args.name, args.division, args.nim, args.assets_dir, front_file, args.highlight)
    render_back_card(args.profile_url, args.assets_dir, back_file)

    print(json.dumps({
        "ok": True,
        "nimSuffix": nim3,
        "folderName": folder_name,
        "lanyardPath": dst_lanyard,
        "frontPath": front_file,
        "backPath": back_file,
    }))


if __name__ == "__main__":
    main()

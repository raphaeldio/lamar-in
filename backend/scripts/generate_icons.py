"""Membuat ikon PWA: kartu kuning dengan cap centang. Jalankan: uv run python scripts/generate_icons.py"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent.parent / "frontend"
BLUE, YELLOW, STAMP, INK = "#1F3FD1", "#FFD84D", "#C4264E", "#2B2300"


def icon(size: int, margin: float) -> Image.Image:
    s = 1024
    img = Image.new("RGB", (s, s), BLUE)
    card = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    m = int(s * margin)
    top, bottom = int(s * 0.3), int(s * 0.7)
    d.rounded_rectangle((m, top, s - m, bottom), 48, fill=YELLOW)
    for i, width in enumerate((0.26, 0.2, 0.14)):
        y = top + 90 + i * 80
        d.rounded_rectangle((m + 70, y, m + 70 + int(s * width), y + 34), 17, fill=INK)
    cx, cy, r = s - m - 170, (top + bottom) // 2 + 20, 120
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=STAMP, width=26)
    d.line((cx - 55, cy + 5, cx - 12, cy + 48, cx + 60, cy - 42), fill=STAMP, width=30, joint="curve")
    card = card.rotate(6, resample=Image.BICUBIC)
    img.paste(card, (0, 0), card)
    return img.resize((size, size), Image.LANCZOS)


public = ROOT / "public"
public.mkdir(exist_ok=True)
icon(192, 0.12).save(public / "icon-192.png")
icon(512, 0.12).save(public / "icon-512.png")
icon(512, 0.2).save(public / "icon-maskable.png")
icon(180, 0.12).save(public / "apple-touch-icon.png")
icon(1024, 0.12).save(ROOT / "assets" / "images" / "icon.png")
icon(48, 0.06).save(ROOT / "assets" / "images" / "favicon.png")

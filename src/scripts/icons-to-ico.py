"""Convert the 1024px snow-desk icon renders to PNG sizes and Windows ICO files."""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "screenshots" / "_icon_render"
OUT = ROOT / "public" / "icons" / "snow-desk"

for icon in ("laoyou-front", "laoyou-leads", "laoyou-sources"):
    master = Image.open(SRC / f"{icon}-1024.png").convert("RGBA")
    for size in (512, 256, 128, 64, 32):
        master.resize((size, size), Image.Resampling.LANCZOS).save(OUT / f"{icon}-{size}.png")
    master.save(
        OUT / f"{icon}.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("wrote", icon)

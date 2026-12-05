"""Place two complete benchmark frames at the same displayed height."""
from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageFont

uploads = Path(__file__).resolve().parents[1] / "uploads"
parser = argparse.ArgumentParser()
parser.add_argument("--refined", action="store_true")
refined = parser.parse_args().refined
run = uploads / ("vray-kitchen-neutral-refined" if refined else "vray-kitchen-neutral-rebuild")
panels = []
for src in (uploads / "vray-kitchen-neutral/reference.jpg", run / "cycles.png"):
    with Image.open(src) as img:
        if refined and panels:
            width = round(img.height * panels[0].width / panels[0].height)
            left = (img.width - width) // 2
            img = img.crop((left, 0, left + width, img.height))
            img.save(run / "reference-aspect.png")
        panels.append(img.convert("RGB").resize(
            (round(img.width * 680 / img.height), 680), Image.Resampling.LANCZOS))
w = panels[0].width
board = Image.new("RGB", (w + 6 + panels[1].width, 730), "#202224")
draw = ImageDraw.Draw(board)
try:
    font = ImageFont.truetype("arial.ttf", 22)
except OSError:
    font = ImageFont.load_default()
for panel, x, label in zip(panels, (0, w + 6), ("Aleso3D | V-Ray reference", "Lamna | Cycles, reference-aspect crop" if refined else "Lamna | native Cycles render")):
    board.paste(panel, (x, 50))
    draw.text((x + 14, 12), label, font=font, fill="white")
board.save(run / "comparison.png")

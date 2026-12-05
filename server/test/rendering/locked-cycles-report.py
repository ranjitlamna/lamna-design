"""Generate an uncropped reference/before/after board and descriptive A/B pixel deltas."""
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

root = Path(sys.argv[1]).resolve()
rows = [('vray-kitchen-neutral','Island kitchen','reference.jpg'),
        ('vray-kitchen-benchmark','Piccini kitchen','piccini-reference.jpg'),
        ('vray-benchmark','Living room (control)','reference.jpg'),
        ('vray-kitchen-neutral-refined','Previously tuned island','reference.jpg')]
board = Image.new('RGB',(1740,364*len(rows)),'#242628')
draw = ImageDraw.Draw(board)
try:
    font = ImageFont.truetype('arial.ttf',21)
except OSError:
    font = ImageFont.load_default()
metrics = {}
for j,(case,title,ref) in enumerate(rows):
    folder = root / case
    with Image.open(folder/'before.png') as a, Image.open(folder/'after.png') as b:
        delta = np.abs(np.array(a.convert('RGB'),dtype=np.int16) - np.array(b.convert('RGB'),dtype=np.int16))
        metrics[case] = dict(meanAbsRGB=float(delta.mean()), pctPixelsOver8=float(100*(delta.max(axis=2)>8).mean()),
                             identical=not bool(delta.any()))
    ref_case = 'vray-kitchen-neutral' if case == 'vray-kitchen-neutral-refined' else case
    refs = Path(__file__).resolve().parents[2] / 'uploads'
    for i,(label,file) in enumerate([('V-Ray reference',refs/ref_case/ref),('Lamna before',folder/'before.png'),('Lamna after',folder/'after.png')]):
        draw.text((i*580+8,j*364+6),title+' | '+label,font=font,fill='white')
        with Image.open(file) as src:
            im = ImageOps.contain(src.convert('RGB'),(578,324))
            board.paste(im,(i*580+(580-im.width)//2,j*364+36+(324-im.height)//2))
board.save(root/'comparison.jpg',quality=94)
(root/'deltas.json').write_text(json.dumps(metrics,indent=2))
print(json.dumps(metrics,indent=2))

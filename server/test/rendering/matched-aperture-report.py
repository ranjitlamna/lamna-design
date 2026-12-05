"""Compare full reference images against same-aspect crops, and isolate floor specular response."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps
import json
import numpy as np

uploads=Path(__file__).resolve().parents[2]/'uploads'
root=uploads/'matched-aperture-01'
board=Image.new('RGB',(1600,800),'#232526')
draw=ImageDraw.Draw(board)
report={}
for j,(case,ref,label,suffix,roi) in enumerate([
    ('vray-kitchen-benchmark','piccini-reference.jpg','Piccini','',(381,394,440,449)),
    ('vray-benchmark','reference.jpg','Living room','-v2',(384,393,455,448))]):
    reference=Image.open(uploads/case/ref).convert('RGB')
    ratio=reference.width/reference.height
    report[case]={'floorRoiPixels':roi}
    for i,(title,mode) in enumerate([('V-Ray',None),('Lamna before','before'),
                                    ('Camera only','camera'+suffix),('Camera + glass','matched'+suffix)]):
        im=reference
        if mode:
            folder=root/case/mode
            im=Image.open(folder/'render.png').convert('RGB')
            if i>=2:
                off=Image.open(folder/'no-spec.png').convert('RGB')
                delta=np.asarray(im.crop(roi),float)-np.asarray(off.crop(roi),float)
                report[case][mode]={'floorMeanY8':float(np.asarray(im.crop(roi).convert('L')).mean()),
                                     'meanAbsSpecularDeltaRGB8':float(np.abs(delta).mean())}
            w=round(im.height*ratio)
            left=(im.width-w)//2
            im=im.crop((left,0,left+w,im.height))
        fit=ImageOps.contain(im,(396,366))
        board.paste(fit,(400*i+(400-fit.width)//2,400*j+30+(366-fit.height)//2))
        draw.text((400*i+8,400*j+8),label+' | '+title,fill='white')
board.save(root/'comparison.jpg',quality=95)
(root/'floor-probe.json').write_text(json.dumps(report,indent=2))
print(report)

"""Compare like-for-like floor crops; image metrics describe differences, not realism."""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

out=Path(sys.argv[1])
cases=[('vray-kitchen-benchmark','Piccini',(.49,.80,.56,.94)),
       ('vray-benchmark','Living room',(.50,.88,.60,.96))]
labels={'before':'Original','after':'Correct oak','grain':'900 mm repeat','roughness':'Roughness x 0.70','reflections':'Added clear coat'}
board=Image.new('RGB',(5*296,2*168),'#242628')
draw=ImageDraw.Draw(board)
results={}
def crop(im,box):
    return im.crop(tuple(round(x*(im.width if i%2==0 else im.height)) for i,x in enumerate(box)))
for j,(case,title,roi) in enumerate(cases):
    images={mode:Image.open(out/case/(mode+'.png')).convert('RGB') for mode in labels}
    base=np.array(crop(images['after'],roi),dtype=float)
    results[case]={}
    for i,(mode,label) in enumerate(labels.items()):
        im=images[mode]
        detail=crop(im,(roi[0]-.095,roi[1]-.10,roi[2]+.095,1))
        panel=ImageOps.contain(detail,(294,138))
        board.paste(panel,(i*296+(296-panel.width)//2,j*168+27))
        draw.text((i*296+5,j*168+6),title+' | '+label,fill='white')
        region=crop(im,roi)
        y=np.array(region.convert('L'),float)
        blurred=np.array(region.convert('L').filter(ImageFilter.GaussianBlur(2)),float)
        results[case][mode]={'meanY8':round(y.mean(),2),'detailRMS8':round(np.sqrt(np.mean((y-blurred)**2)),2),
                             'meanAbsRGBvsOak':round(float(np.abs(np.asarray(region,float)-base).mean()),2)}
board.save(out/'floor-tests.png')
(out/'floor-metrics.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results,indent=2))

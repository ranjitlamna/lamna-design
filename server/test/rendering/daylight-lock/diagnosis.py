"""Summarize observed camera rays and light-isolation passes (display-space units)."""
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw

root=Path(sys.argv[1])
cases={'vray-kitchen-benchmark':((.67,.34,.80,.51),(.49,.80,.56,.94)),
       'vray-benchmark':((.045,.30,.13,.65),(.50,.88,.60,.96))}
results={}
board=Image.new('RGB',(1600,510),'#242628')
draw=ImageDraw.Draw(board)
for j,(case,(window,floor)) in enumerate(cases.items()):
    folder=root/case
    rays=json.loads((folder/'rays.json').read_text())
    res={'rays':len(rays),'paneThenWorld':sum(bool(r['hits']) and all(h.startswith('Window-') for h in r['hits']) for r in rays)}
    images={}
    for i,mode in enumerate(('no-sky','before','no-reflections','after')):
        with Image.open(folder/(mode+'.png')) as f:
            rgb=f.convert('RGB')
            images[mode]=np.asarray(rgb,dtype=float)
            board.paste(rgb.resize((400,225)),(i*400,255*j+28))
        draw.text((i*400+6,255*j+8),case+' | '+mode,fill='white')
    def roi(a,box):
        h,w=a.shape[:2]
        l,t,r,b=box
        return a[int(t*h):int(b*h),int(l*w):int(r*w)]
    def luma(a):
        return a@np.array([.2126,.7152,.0722])
    for mode,a in images.items():
        res[mode]={'floorMeanY8':round(float(luma(roi(a,floor)).mean()),2),
                   'windowStdY8':round(float(luma(roi(a,window)).std()),2)}
    res['floorMeanAbsRGBWithVsWithoutReflections']=round(float(np.abs(roi(images['after']-images['no-reflections'],floor)).mean()),3)
    res['floorROI']=floor
    res['windowROI']=window
    results[case]=res
board.save(root/'diagnostic.jpg',quality=94)
(root/'diagnosis.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results,indent=2))

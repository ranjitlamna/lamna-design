"""Create a portable lock once; stage verifies it and never changes the originals."""
from pathlib import Path
import hashlib
import json
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
UPLOADS = ROOT / 'server/uploads'
CASES = {'vray-kitchen-benchmark':'piccini-reference.jpg', 'vray-benchmark':'reference.jpg',
         'vray-kitchen-neutral':'reference.jpg','vray-kitchen-neutral-refined':'reference.jpg'}

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def convert(obj, fn):
    if isinstance(obj, list): return [convert(v,fn) for v in obj]
    if isinstance(obj, dict): return {k:convert(v,fn) for k,v in obj.items()}
    return fn(obj) if isinstance(obj,str) else obj

def holdout(night):
    w,d,h=(3300,3800,2500) if night else (2600,3000,2450)
    pane=dict(key='holdout-window',kind='window',width=1050,height=1050,depth=6,
              x=160,z=-3,y=1425,rotation=0,color='#ffffff')
    def wall(x,z,length,angle,height=h,bottom=0):
        return dict(x=x,z=z,length=length,angleDeg=angle,height=height,bottom=bottom,thickness=90)
    walls=[wall(0,0,160,0),wall(1210,0,w-1210,0),wall(160,0,1050,0,900),
           wall(160,0,1050,0,h-1950,1950),wall(0,0,d,90),wall(w,0,d,90),wall(0,d,w,0)]
    room=dict(width=w,depth=d,height=h,trim=[pane],walls=walls,
              floorOutline=[dict(x=x,y=y) for x,y in [(0,0),(w,0),(w,d),(0,d)]],
              modules=[dict(x=600,z=450,width=1600,depth=580,height=820,roughness=.2 if night else .85,
                            color='#252528' if night else '#d8cdbf'),
                       dict(x=580,z=435,width=1640,depth=610,height=35,y=837.5,roughness=.12,
                            metallic=.7,color='#9ca4ac')])
    if night: room['lights']=[dict(id='lamp',kind='strip',x=1400,z=560,y=1650,color='#ffcf94',size=1.3,power=5)]
    return dict(rooms=[room],camera=dict(pos=[w/1000-.4,d/1000-.4,1.45],target=[1.15,.65,1.1],fovDeg=58),
                lighting=dict(timeOfDay='night' if night else 'noon',hdriStrength=.1 if night else 1,exposure=0))

def freeze():
    lockfile=HERE/'lock.json'
    if lockfile.exists(): raise RuntimeError('Existing suite is immutable. Version a new lock.')
    lock={'cases':{},'assets':{},'profile':dict(samples=48,seed=17,resolutionPercent=65)}
    for name in [*CASES,'holdout-small-day','holdout-dark-gloss-night']:
        assets=lock['assets']
        def portable(s):
            p=Path(s)
            if not p.is_absolute(): return s
            rel=p.resolve().relative_to(ROOT).as_posix()
            assets[rel]=sha(p)
            return '@root/'+rel
        if name in CASES:
            old=UPLOADS/'engine-ab-round1'
            src=old/name/'scene.json'
            assert sha(src)==json.loads((old/'manifest.json').read_text())['cases'][name]['scene']
            data=convert(json.loads(src.read_bytes()),portable)
            ref=UPLOADS/('vray-kitchen-neutral' if name.endswith('-refined') else name)/CASES[name]
            ref_key=ref.relative_to(ROOT).as_posix()
            assets[ref_key]=sha(ref)
        else:
            data=holdout(name.endswith('night'))
            ref_key=None
        dst=HERE/(name+'.json')
        dst.write_bytes(json.dumps(data,sort_keys=True,separators=(',',':')).encode())
        lock['cases'][name]=dict(scene=sha(dst),reference=ref_key)
    for dirname in ['server/scripts/lighting-hq','server/scripts/surfaces','server/scripts/ies','web/public/lighting']:
        for p in (ROOT/dirname).rglob('*'):
            if p.is_file(): lock['assets'][p.relative_to(ROOT).as_posix()]=sha(p)
    lockfile.write_text(json.dumps(lock,indent=2,sort_keys=True))

def verify(run=None):
    lock=json.loads((HERE/'lock.json').read_text())
    for rel,h in lock['assets'].items():
        if sha(ROOT/rel)!=h: raise RuntimeError('Asset drift: '+rel)
    for case,entry in lock['cases'].items():
        p=HERE/(case+'.json')
        if sha(p)!=entry['scene']: raise RuntimeError('Scene drift: '+case)
        if run:
            dst=run/case/'scene.json'
            dst.parent.mkdir(parents=True,exist_ok=True)
            scene=convert(json.loads(p.read_bytes()),lambda s: str(ROOT/s[6:]) if s.startswith('@root/') else s)
            if dst.exists(): raise FileExistsError(dst)
            dst.write_bytes(json.dumps(scene,separators=(',',':')).encode())
    print('Verified',len(lock['cases']),'scenes and',len(lock['assets']),'assets')

if __name__=='__main__':
    if sys.argv[1]=='freeze': freeze()
    elif sys.argv[1]=='stage': verify(Path(sys.argv[2]).resolve())
    elif sys.argv[1]=='verify': verify()
    else: raise ValueError('Expected freeze, stage or verify')

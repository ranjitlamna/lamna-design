"""One command to compare renderer versions against the immutable daylight suite."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
from suite import HERE, verify

p=argparse.ArgumentParser()
p.add_argument('output',type=Path)
p.add_argument('before',type=Path)
p.add_argument('after',type=Path)
p.add_argument('blender')
args=p.parse_args()
dest=args.output.resolve()
dest.mkdir(parents=True,exist_ok=False)
verify(dest)
for name,src in [('before',args.before),('after',args.after)]:
    shutil.copyfile(src,dest/(name+'.py'))
subprocess.run([sys.executable,str(HERE.parent/'locked-cycles-ab.py'),str(dest),args.blender],check=True)
verify()
subprocess.run([sys.executable,str(HERE.parent/'locked-cycles-report.py'),str(dest)],check=True)

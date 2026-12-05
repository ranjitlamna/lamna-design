"""Run the locked floor experiment with isolated renderer snapshots and no scene edits."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
suite = runpy.run_path(str(HERE.parent / 'daylight-lock/suite.py'))
run, previous = (Path(v).resolve() for v in sys.argv[1:3])
blender = sys.argv[3]
sha = suite['sha']
suite['verify'](run)
prior = json.loads((previous/'manifest.json').read_text())
cases = ['vray-kitchen-benchmark','vray-benchmark','vray-kitchen-neutral-refined','vray-kitchen-neutral']
variants = {
    'grain': "tile = {**tile, 'woodRepeatMm': 900}",
    'roughness': """bsdf = mat.node_tree.nodes.get('Principled BSDF')
        socket = bsdf.inputs['Roughness']
        old = socket.links[0].from_socket
        factor = mat.node_tree.nodes.new('ShaderNodeMath')
        factor.operation = 'MULTIPLY'
        factor.inputs[1].default_value = .7
        mat.node_tree.links.new(old, factor.inputs[0])
        mat.node_tree.links.new(factor.outputs[0], socket)""",
    'reflections': """bsdf = mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Coat Weight'].default_value = .35
        bsdf.inputs['Coat Roughness'].default_value = .18""",
}
for mode,code in variants.items():
    pre = code if mode=='grain' else 'pass'
    post = code if mode!='grain' else 'pass'
    suffix = f"""
_stock_tile = tile_surface_material
def tile_surface_material(tile):
    if tile.get('surfaceMaterial') != 'natural-oak':
        return _stock_tile(tile)
    {pre}
    mat = _stock_tile(tile)
    if not mat.get('floor_probe_done'):
        {post}
        mat['floor_probe_done'] = True
    return mat
"""
    (run/(mode+'.py')).write_bytes((run/'after.py').read_bytes()+suffix.encode())

records = {}
for case in cases:
    folder = run/case
    old = prior['cases'][case]
    assert sha(folder/'scene.json') == old['scene']
    assert old['after']['renderer'] == sha(run/'before.py')
    assert sha(previous/case/'after.png') == old['after']['image']
    shutil.copyfile(previous/case/'after.png',folder/'before.png')
    records[case] = {'scene':old['scene'],'before':old['after']}
for mode in ['after',*variants]:
    for case in (cases if mode=='after' else cases[:2]):
        folder = run/case
        snap = run/(mode+'.py')
        out = folder/(mode+'.png')
        env=dict(os.environ,BLENDER_USE_CYCLES='1',BLENDER_CYCLES_DEVICE='CPU',LAMNA_AB_SOURCE=str(snap))
        with (folder/(mode+'.log')).open('w') as log:
            subprocess.run([blender,'-b','-t','6','--python-exit-code','1','-P',
                            str(HERE.parent/'locked-cycles-ab.py'),'--','--scene',str(folder/'scene.json'),
                            '--output',str(out),'--kind','still_hd'],env=env,stdout=log,stderr=subprocess.STDOUT,check=True)
        records[case][mode]={'renderer':sha(snap),'image':sha(out)}
        (run/'manifest.json').write_text(json.dumps(records,indent=2))
        print(case,mode,flush=True)
suite['verify']()

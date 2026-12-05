"""Locked A/B diagnostic: remove only the wood floor's dielectric specular lobe."""
import os
from pathlib import Path
import bpy

live=Path(__file__).resolve().parents[2]/'scripts/blender-render.py'
src=Path(os.environ['LAMNA_AB_SOURCE'])
ns={'__name__':'render_probe','__file__':str(live)}
exec(compile(src.read_bytes(),str(src),'exec'),ns)
stock=ns['tile_surface_material']
def no_spec(tile):
    mat=stock(tile)
    if tile.get('surfaceMaterial')=='natural-oak':
        mat.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=0
        print('[floor-probe] disabled wood specular',flush=True)
    return mat
ns['tile_surface_material']=no_spec
setup=ns['configure_render']
def locked(*args,**kw):
    setup(*args,**kw)
    scene=bpy.context.scene
    scene.render.resolution_percentage=65
    scene.cycles.samples=48
    scene.cycles.seed=17
    scene.cycles.use_animated_seed=False
ns['configure_render']=locked
ns['main']()

"""Trace aperture sight lines or render diagnostic light-path passes, never editing a fixture."""
import json
import os
from pathlib import Path
import sys
import bpy
from mathutils import Vector

here=Path(__file__).resolve()
root=here.parents[4]
run=Path(os.environ['DAYLIGHT_RUN']).resolve()
args=sys.argv[sys.argv.index('--')+1:]
case,mode=args
folder=run/case
live=root/'server/scripts/blender-render.py'
snap=run/('after.py' if mode=='no-reflections' else 'before.py')
ns={'__name__':'probe_renderer','__file__':str(live)}
exec(compile(snap.read_bytes(),str(snap),'exec'),ns)
scene=json.loads((folder/'scene.json').read_bytes())
if mode=='rays':
    ns['reset_scene']()
    ns['build_scene'](scene)
    bpy.context.view_layer.update()
    world=bpy.context.scene
    deps=bpy.context.evaluated_depsgraph_get()
    room=scene['rooms'][0]
    eye=Vector(ns['blender_point'](scene['camera']['pos']))
    paths=[]
    import math
    for pane in (m for m in room['trim'] if m.get('kind')=='window'):
        a=math.radians(pane.get('rotation',0))
        center=Vector(ns['blender_point'](((pane['x']+pane['width']/2)/1000,
                       (pane['z']+pane['depth']/2)/1000,pane['y']/1000)))
        for u in (-.39,-.20,0,.20,.39):
            for v in (-.35,0,.35):
                aim=center+Vector((math.cos(a)*u*pane['width']/1000,-math.sin(a)*u*pane['width']/1000,v*pane['height']/1000))
                direction=(aim-eye).normalized()
                origin=eye.copy()
                hits=[]
                for i in range(30):
                    hit,pt,_,_,obj,_=world.ray_cast(deps,origin,direction,distance=40)
                    if not hit: break
                    hits.append(obj.name)
                    origin=pt+direction*.00015
                paths.append(dict(uv=[u,v],hits=hits))
    (folder/'rays.json').write_text(json.dumps(paths,indent=2))
else:
    # Same runner profile/seed. Hooks only cut the named contribution.
    original=ns['configure_world']
    def environment(data,*args):
        if mode=='no-reflections':
            data['lighting']=dict(data['lighting'],backdropReflections=False)
        original(data,*args)
        if mode=='no-sky':
            for node in bpy.context.scene.world.node_tree.nodes:
                if node.type=='BACKGROUND': node.inputs['Strength'].default_value=0
    ns['configure_world']=environment
    fill=ns['add_presentation_fill']
    def diagnostic_fill(*args,**kwargs):
        result=fill(*args,**kwargs)
        if mode=='no-sky':
            for obj in bpy.context.scene.objects:
                if obj.type=='LIGHT' and obj.name.startswith('Window sky bounce'): obj.data.energy=0
        return result
    ns['add_presentation_fill']=diagnostic_fill
    configure=ns['configure_render']
    def locked(*args,**kwargs):
        configure(*args,**kwargs)
        s=bpy.context.scene
        s.render.resolution_percentage=65
        s.cycles.samples=48
        s.cycles.seed=17
        s.cycles.use_animated_seed=False
    ns['configure_render']=locked
    sys.argv=['blender','--','--scene',str(folder/'scene.json'),'--output',str(folder/(mode+'.png')),'--kind','still_hd']
    ns['main']()

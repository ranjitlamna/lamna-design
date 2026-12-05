"""Night roll-off still applies when the automatic exposure meter has no midtones."""
import math
from pathlib import Path
import runpy
import tempfile

import bpy
import numpy as np


r = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
r['reset_scene']()
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 16
s.cycles.use_denoising = False
s.render.resolution_x, s.render.resolution_y = (144, 96)
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'
s.view_settings.view_transform = 'AgX'
s.view_settings.exposure = .65
s.world.use_nodes = True
s.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0
bpy.ops.object.camera_add(location=(0, 0, 0))
s.camera = bpy.context.object
s.camera.rotation_euler = (0, 0, 0)

# A narrow bright view through glass occupies too little of the frame to meter.
mesh = bpy.data.meshes.new('Bright exterior')
mesh.from_pydata([(-.2,-.3,-3),(.2,-.3,-3),(.2,.3,-3),(-.2,.3,-3)], [], [(0,1,2,3)])
outside = bpy.data.objects.new(mesh.name, mesh)
bpy.context.collection.objects.link(outside)
mat = bpy.data.materials.new('Bright exterior')
mat.use_nodes = True
nodes = mat.node_tree.nodes
emit = nodes.new('ShaderNodeEmission')
emit.inputs['Color'].default_value = (1, .7, .4, 1)
emit.inputs['Strength'].default_value = 30
mat.node_tree.links.new(emit.outputs[0], nodes.get('Material Output').inputs['Surface'])
mesh.materials.append(mat)


def pixels(path):
    im = bpy.data.images.load(path, check_existing=False)
    try:
        values = np.empty(len(im.pixels), dtype=np.float32)
        im.pixels.foreach_get(values)
        return values
    finally:
        bpy.data.images.remove(im)


with tempfile.TemporaryDirectory() as folder:
    out = lambda name: str(Path(folder) / (name + '.png'))
    r['render_exposed_still'](s, out('flat'), night=False, meter=False)
    r['render_exposed_still'](s, out('manual'), night=True, meter=False)
    r['render_exposed_still'](s, out('auto'), night=True, meter=True)
    assert math.isclose(s.view_settings.exposure, .65, abs_tol=1e-5), 'Meter must fall back to the saved EV'
    assert np.max(np.abs(pixels(out('flat')) - pixels(out('manual')))) > .08, 'Expected visible shoulder roll-off'
    assert np.max(np.abs(pixels(out('auto')) - pixels(out('manual')))) <= 1/255, 'Auto fallback lost night roll-off'
print('Passed: auto fallback matches manual night roll-off at the same saved exposure.')

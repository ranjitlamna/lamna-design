"""A six-mm frosted pane applies the nominal loss once over both interfaces."""
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
for engine, power in (('CYCLES', .5), ('BLENDER_EEVEE', 1)):
    worker['reset_scene']()
    bpy.context.scene.render.engine = engine
    mat = worker['window_glazing']('frosted')
    nodes = mat.node_tree.nodes
    optical = nodes.get('Principled BSDF')
    assert math.isclose(optical.inputs['Roughness'].default_value, .46, abs_tol=1e-6)
    assert optical.inputs['Transmission Weight'].default_value == 1
    passes = sorted(n.inputs['Color'].default_value[0] for n in nodes if n.type == 'BSDF_TRANSPARENT')
    assert len(passes) == 2
    assert all(math.isclose(a, b**power, abs_tol=1e-6) for a, b in zip(passes, (.42, .94)))
    glass = worker['window_glazing']('clear')
    transparent = next(n for n in glass.node_tree.nodes if n.type == 'BSDF_TRANSPARENT')
    assert tuple(transparent.inputs['Color'].default_value) == (1., 1., 1., 1.)
print('Frosted pane optical path, Cycles transmission and preview policy verified.')


worker['reset_scene']()
bpy.context.scene.render.engine = 'CYCLES'
center = Vector((0, 0, 1))
inward = Vector((0, 1, 0))
toward_sun = -inward
scene = bpy.context.scene
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -.25, 1.5))
shade = bpy.context.object
shade.scale = (2.1, .1, 1)
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
rectangles = list(worker['exposed_window_rectangles'](scene, graph, center, inward, 2, 2, .012, toward_sun))
assert len(rectangles) == 1
position, width, height = rectangles[0]
assert math.isclose(position.z, .5, abs_tol=1e-6)
assert math.isclose(position.y, .012, abs_tol=1e-6)
assert math.isclose(width, 2, abs_tol=1e-6)
assert math.isclose(height, 1, abs_tol=1e-6)

bpy.data.objects.remove(shade, do_unlink=True)
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
rectangles = list(worker['exposed_window_rectangles'](scene, graph, center, inward, 2, 2, .012, toward_sun))
assert len(rectangles) == 1
position, width, height = rectangles[0]
assert math.isclose(position.z, 1, abs_tol=1e-6)
assert (width, height) == (2, 2)
print('Frosted pane transfer retains the transmitting footprint and full clear-aperture control.')

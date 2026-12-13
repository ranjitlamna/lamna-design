"""A frosted pane attenuates grazing light across its two interfaces."""
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
for engine in ('CYCLES', 'BLENDER_EEVEE'):
    worker['reset_scene']()
    bpy.context.scene.render.engine = engine
    mat = worker['window_glazing']('frosted')
    nodes = mat.node_tree.nodes
    optical = nodes.get('Principled BSDF')
    assert math.isclose(optical.inputs['Roughness'].default_value, .46, abs_tol=1e-6)
    assert optical.inputs['Transmission Weight'].default_value == 1
    passes = [n.inputs['Color'] for n in nodes if n.type == 'BSDF_TRANSPARENT']
    assert len(passes) == 2
    if engine == 'CYCLES':
        for socket, normal in zip(passes, (.92, .42)):
            ramp = socket.links[0].from_node.color_ramp
            actual = [element.color[0] ** 2 for element in ramp.elements]
            expected = [worker['frosted_window_transmittance'](i / 20, normal) for i in range(21)]
            assert all(math.isclose(a, b, abs_tol=1e-6) for a, b in zip(actual, expected, strict=True))
            assert actual[0] == 0 and math.isclose(actual[-1], normal, abs_tol=1e-6)
            assert actual == sorted(actual)
            assert .8 * normal < actual[10] < .96 * normal
    else:
        assert all(math.isclose(socket.default_value[0], normal, abs_tol=1e-6)
                   for socket, normal in zip(passes, (.94, .42)))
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

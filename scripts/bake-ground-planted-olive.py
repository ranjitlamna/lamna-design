"""Derive a ground-planted olive GLB from the bundled potted olive.

Pass the input and output GLB paths after Blender's -- separator.
"""
import sys
from pathlib import Path

import bpy
from mathutils import Vector

source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))

for name in ("Plain ceramic planter", "Planter foot", "Soil surface"):
    bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)

root = bpy.data.objects["Potted olive tree"]
root.name = "Ground-planted olive tree"
trunk = bpy.data.objects["Young olive trunk"]
bpy.context.view_layer.update()
root.location.z -= min((trunk.matrix_world @ vertex.co).z for vertex in trunk.data.vertices)
bpy.context.view_layer.update()
corners = [
    obj.matrix_world @ Vector(corner)
    for obj in bpy.context.scene.objects if obj.type == "MESH"
    for corner in obj.bound_box
]
minimum = [min(point[axis] for point in corners) for axis in range(3)]
maximum = [max(point[axis] for point in corners) for axis in range(3)]
assert abs(minimum[2]) < 0.000001
print("Tree dimensions in millimetres (width, depth, height):",
      [round((hi - lo) * 1000) for lo, hi in zip(minimum, maximum)])

bpy.ops.export_scene.gltf(
    filepath=str(output), export_format="GLB",
    export_materials="EXPORT", export_animations=False,
)

"""Make an upholstered ottoman using the bundled pillow's linen material.

Pass the bundled pillow GLB and output GLB paths after Blender's -- separator.
"""
from math import cos, radians, sin, tau
from pathlib import Path
import sys

import bpy

source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
linen = bpy.data.materials["Washed linen"]
for obj in list(bpy.context.scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

# (radius, height, fold depth), in metres. The straight seam separates
# the cushioned top band from the softly pleated upholstery below.
profile = [
    (.205, .018, 0), (.245, .018, 0), (.274, .031, .002), (.296, .060, .005),
    (.302, .105, .009), (.303, .160, .013), (.302, .218, .014),
    (.301, .278, .012), (.300, .329, .008), (.299, .359, .003),
    (.300, .371, .001), (.312, .380, 0), (.320, .402, 0), (.319, .419, 0),
    (.308, .435, 0), (.283, .444, 0), (.244, .449, 0), (.181, .451, 0),
    (.103, .452, 0), (.027, .452, 0),
]
segments = 192
vertices = []
for radius, height, fold in profile:
    for i in range(segments):
        angle = tau * i / segments
        pleat = (.5 + .5 * cos(16 * angle + .4 * sin(4 * angle))) ** 5
        r = radius - fold * pleat
        rise = .002 * sin(3 * angle) * min(1.0, r / .28) if height > .37 else 0
        vertices.append((r * cos(angle), r * sin(angle), height + rise))

faces = [tuple(reversed(range(segments)))]
for ring in range(len(profile) - 1):
    for i in range(segments):
        j = (i + 1) % segments
        faces.append((ring * segments + i, ring * segments + j,
                      (ring + 1) * segments + j, (ring + 1) * segments + i))
faces.append(tuple(range((len(profile) - 1) * segments, len(vertices))))

mesh = bpy.data.meshes.new("Pleated ottoman upholstery")
mesh.from_pydata(vertices, [], faces)
mesh.update()
body = bpy.data.objects.new(mesh.name, mesh)
bpy.context.collection.objects.link(body)
body.data.materials.append(linen)
uv_layer = mesh.uv_layers.new(name="Upholstery weave")
for face in mesh.polygons:
    face.use_smooth = len(face.vertices) == 4
    side = face.center.z < .428 and face.center.z > .019 and face.use_smooth
    for corner_index, loop_index in enumerate(face.loop_indices):
        vertex = mesh.loops[loop_index].vertex_index
        x, y, z = vertices[vertex]
        if side:
            step = (face.index - 1) % segments + (corner_index in (1, 2))
            uv_layer.data[loop_index].uv = (step / segments * 5, z / .385)
        else:
            uv_layer.data[loop_index].uv = ((x + .32) / .385, (y + .32) / .385)

bpy.ops.mesh.primitive_torus_add(major_segments=192, minor_segments=12,
                               major_radius=.301, minor_radius=.0033,
                               location=(0, 0, .372))
piping = bpy.context.object
piping.name = "Sewn seat piping"
piping.data.materials.append(linen)
for face in piping.data.polygons:
    face.use_smooth = True

foot = bpy.data.materials.new("Recessed timber plinth")
foot.use_nodes = True
bsdf = foot.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (.025, .017, .011, 1)
bsdf.inputs["Roughness"].default_value = .55
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.208, depth=.022, location=(0, 0, .011))
base = bpy.context.object
base.name = foot.name
base.data.materials.append(foot)

bpy.ops.export_scene.gltf(
    filepath=str(output), export_format="GLB",
    export_materials="EXPORT", export_animations=False,
)

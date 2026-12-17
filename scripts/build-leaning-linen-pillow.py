"""Build an upright cushion from Lamna's original layered bed pillows."""

from math import radians
from pathlib import Path

import bpy
from mathutils import Matrix


furniture = Path(__file__).resolve().parents[1] / 'web' / 'public' / 'furniture'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(furniture / 'studio-layered-bed-pillows.glb'))
pillow, = (obj for obj in bpy.context.scene.objects
           if obj.type == 'MESH' and any(mat.name == 'a69d8100.92' for mat in obj.data.materials))

# Start in the original flat fabric plane so the grain bends with the cushion.
uv = pillow.data.uv_layers.new(name='Linen')
for loop in pillow.data.loops:
    point = pillow.matrix_world @ pillow.data.vertices[loop.vertex_index].co
    uv.data[loop.index].uv = (point.x / .64 + .5, point.y / .39 + .5)
bpy.ops.import_scene.gltf(filepath=str(furniture / 'studio-bed-channel.glb'))
linen = bpy.data.materials['Washed linen']
pillow.data.materials[0] = linen
# The paired maps describe the same weave and must repeat at the same scale.
nodes, links = linen.node_tree.nodes, linen.node_tree.links
shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
normal_map = shader.inputs['Normal'].links[0].from_node
normal_texture = normal_map.inputs['Color'].links[0].from_node
color_texture, = [node for node in nodes if node.type == 'TEX_IMAGE' and node != normal_texture]
links.new(normal_texture.inputs['Vector'].links[0].from_socket, color_texture.inputs['Vector'])
for obj in list(bpy.context.scene.objects):
    if obj != pillow:
        bpy.data.objects.remove(obj, do_unlink=True)
pillow.data.transform(Matrix.Rotation(radians(48), 4, 'X') @ pillow.matrix_world)
pillow.matrix_world = Matrix.Identity(4)
bottom = min(vertex.co.z for vertex in pillow.data.vertices)
for vertex in pillow.data.vertices:
    height = vertex.co.z - bottom
    # Compact the lower edge into a contact patch under the cushion's weight.
    compression = max(0, 1 - height / .068)
    vertex.co.z = height * (1 - .93 * compression ** 2)
pillow.data.update()
pillow.name = 'Leaning linen pillow'
dimensions = [round(1000 * (max(v.co[i] for v in pillow.data.vertices) -
                            min(v.co[i] for v in pillow.data.vertices))) for i in (0, 1, 2)]
print('Width, depth and height in mm:', dimensions)
bpy.ops.export_scene.gltf(filepath=str(furniture / 'studio-leaning-linen-pillow.glb'), export_format='GLB')

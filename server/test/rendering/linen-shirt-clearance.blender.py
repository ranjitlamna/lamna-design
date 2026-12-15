"""Check the actual exported woven shirt against its wooden hanger in Blender."""
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree


def surface(obj):
    points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    return BVHTree.FromPolygons(points, [list(face.vertices) for face in obj.data.polygons])


root = Path(__file__).resolve().parents[3]
asset = root / 'web/public/furniture/studio-hanging-linen-shirt-woven.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(asset))
bpy.context.view_layer.update()
hanger = surface(bpy.data.objects['Walnut hanger'])
sleeves = [obj for obj in bpy.context.scene.objects if obj.name.startswith('Short sleeve')]
assert len(sleeves) == 2
for sleeve in sleeves:
    cloth = surface(sleeve)
    crossings = cloth.overlap(hanger)
    assert not crossings, f'{sleeve.name} crosses the wood in {len(crossings)} triangle pairs'
    # A sleeve detached from the shoulder could also pass an overlap check.
    assert cloth.overlap(surface(bpy.data.objects['Linen shirt body'])), sleeve.name
print('Both sleeves meet the bodice and clear the wooden hanger.')

"""Verify the catalog duvet edge keeps outward shading on the existing mesh."""
from pathlib import Path
import runpy

import bpy

root = Path(__file__).resolve().parents[3]
native = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / 'web/public/furniture/studio-bed-channel.glb'))
duvet = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH'
             and any(mat.name.startswith('Washed linen') for mat in obj.data.materials))
mesh = duvet.data
positions = [vertex.co.copy() for vertex in mesh.vertices]
uvs = [loop.vector.copy() for loop in mesh.uv_layers.active.uv]
normals = [normal.vector.copy() for normal in mesh.corner_normals]

native['shade_catalog_duvet_hem'](duvet)

assert positions == [vertex.co for vertex in mesh.vertices]
assert uvs == [loop.vector for loop in mesh.uv_layers.active.uv]
changed = {index for index, normal in enumerate(mesh.corner_normals)
           if (normal.vector - normals[index]).length > .01}
assert len(changed) >= 300
assert all(abs(mesh.corner_normals[index].vector.z) < .01 for index in changed)
print(f'Catalog duvet hem: corrected {len(changed)} corner normals.')

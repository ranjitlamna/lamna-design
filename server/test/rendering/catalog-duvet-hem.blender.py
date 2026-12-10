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


# The baked cloth side walls have coincident UVs along the thickness edge,
# but their geometry does not share the legacy model's vertical orientation.
for style in ('long-drape', 'long-drape-throw'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root / f'web/public/furniture/studio-bed-channel-{style}.glb'))
    duvet = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH'
                 and any(mat.name.startswith('Washed linen') for mat in obj.data.materials))
    mesh = duvet.data
    positions = [vertex.co.copy() for vertex in mesh.vertices]
    uvs = [loop.vector.copy() for loop in mesh.uv_layers.active.uv]
    before = [normal.vector.copy() for normal in mesh.corner_normals]
    seam = set()
    for face in mesh.polygons:
        points = [uvs[i] for i in face.loop_indices]
        uv_area = sum(a.x * b.y - b.x * a.y for a, b in zip(points, points[1:] + points[:1]))
        if abs(uv_area) < 1e-8:
            seam.update(face.loop_indices)

    native['shade_catalog_duvet_hem'](duvet)

    assert positions == [vertex.co for vertex in mesh.vertices]
    assert uvs == [loop.vector for loop in mesh.uv_layers.active.uv]
    changed = {i for i, normal in enumerate(mesh.corner_normals)
               if (normal.vector - before[i]).length > .01}
    assert len(seam) >= 1000
    assert changed == seam, (style, len(changed), len(seam))
    print(f'Catalog {style} duvet hem: corrected {len(changed)} seam corners.')

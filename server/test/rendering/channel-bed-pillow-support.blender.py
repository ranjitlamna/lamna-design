"""Check the contact patch of the paired pillows in exported channel beds."""
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def parts(obj):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=.00001)
    unseen = set(mesh.verts)
    groups = []
    while unseen:
        stack = [unseen.pop()]
        group = set(stack)
        while stack:
            vertex = stack.pop()
            for edge in vertex.link_edges:
                other = edge.other_vert(vertex)
                if other in unseen:
                    unseen.remove(other)
                    group.add(other)
                    stack.append(other)
        ids = {vertex: i for i, vertex in enumerate(group)}
        points = [obj.matrix_world @ vertex.co for vertex in group]
        faces = [[ids[v] for v in face.verts] for face in mesh.faces if face.verts[0] in group]
        groups.append((points, BVHTree.FromPolygons(points, faces)))
    mesh.free()
    return sorted(groups, key=lambda part: min(v.z for v in part[0]))


def check(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    cotton, = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH'
               and any(m.name == 'Cotton pillowcase' for m in obj.data.materials)]
    mattress, left, right = parts(cotton)
    assert not left[1].overlap(right[1]), path
    for points, pillow in (left, right):
        assert not pillow.overlap(mattress[1]), f'{path.name} intersects mattress'
        # Sample projected area, independent of the local vertex density.
        x0, y0 = [min(v[k] for v in points) for k in range(2)]
        dx, dy = [(max(v[k] for v in points) - origin) / 32
                  for k, origin in enumerate((x0, y0))]
        gaps = []
        for i in range(32):
            for j in range(32):
                xy = (x0 + (i + .5) * dx, y0 + (j + .5) * dy)
                bottom = pillow.ray_cast(Vector((*xy, 0)), Vector((0, 0, 1)))[0]
                if bottom is not None:
                    top = mattress[1].ray_cast(Vector((*xy, 2)), Vector((0, 0, -1)))[0]
                    assert top is not None, path
                    gaps.append(bottom.z - top.z)
        assert min(gaps) >= 0 and sum(gap <= .003 for gap in gaps) >= .15 * len(gaps), path


folder = Path(__file__).resolve().parents[3] / 'web/public/furniture'
if '--' in sys.argv:
    folder = Path(sys.argv[sys.argv.index('--') + 1])
beds = sorted(folder.glob('studio-bed-channel-*.glb'))
assert len(beds) >= 14
for bed in beds:
    check(bed)
print(f'Verified paired pillow support on {len(beds)} beds.')

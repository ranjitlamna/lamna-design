"""Prototype fuller cushion loft while preserving the Lamna prop envelope."""

from math import cos, exp, pi, radians, sin
from pathlib import Path
import runpy

import bpy
from mathutils import Matrix, Vector

scripts = Path(__file__).resolve().parent
catalogue = scripts.parent / 'web' / 'public' / 'furniture'
add_variant = runpy.run_path(str(scripts / 'generate-calla-clear-vase.py'))['add_variant']
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(catalogue / 'studio-leaning-linen-pillow.glb'))
source = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH')
original = bpy.data.objects.new('Original textile', source.data)
bpy.context.collection.objects.link(original)
material = next(mat for mat in source.data.materials if mat.name.startswith('Washed linen'))
for obj in list(bpy.context.scene.objects):
    if obj != original:
        bpy.data.objects.remove(obj, do_unlink=True)

resolution = 52
coordinates = []
uvs = []
cached = {}
faces = []
lean = Matrix.Rotation(radians(48), 3, 'X')

def point(i, j, face):
    u, v = 2*i/resolution-1, 2*j/resolution-1
    edge = i in (0, resolution) or j in (0, resolution)
    key = (i, j, 0 if edge else face)
    if key not in cached:
        # The base is stitched around the seam. The middle remains lofted and
        # the lower corner carries a small slanted fold from its contact load.
        x = .32*u*(.93+.07*abs(v)**1.9) - .008*(1-v*v)
        y = .195*v*(.91+.09*abs(u)**1.8) + .013*u*(1-v*v)
        outline = max(0, (1-u*u)*(1-v*v))
        bulk = .082 if face > 0 else .059
        fill = bulk*outline**.44
        tuck = .012*exp(-((u+.52+.33*v)/.22)**2-((v+.47)/.37)**2)
        waves = .0065*sin(13*u+5*v)*outline**.64
        z = face*max(0,fill + waves - tuck*outline**.35)
        z += .008*u*v
        p = lean@Vector((x,y,z))
        cached[key] = len(coordinates)
        coordinates.append(p)
        uvs.append(((u+1)/2,(v+1)/2))
    return cached[key]

for face in (1,-1):
    for i in range(resolution):
        for j in range(resolution):
            region = [point(i,j,face),point(i+1,j,face),point(i+1,j+1,face),point(i,j+1,face)]
            faces.append(region if face > 0 else region[::-1])

low = [min(p[i] for p in coordinates) for i in range(3)]
high = [max(p[i] for p in coordinates) for i in range(3)]
source_low = [min(v.co[i] for v in original.data.vertices) for i in range(3)]
source_high = [max(v.co[i] for v in original.data.vertices) for i in range(3)]
for i,p in enumerate(coordinates):
    coords = [(p[axis]-low[axis])/(high[axis]-low[axis])*
              (source_high[axis]-source_low[axis])+source_low[axis] for axis in range(3)]
    compression = max(0,1-(coords[2]-source_low[2])/.046)
    coords[2] = source_low[2]+(coords[2]-source_low[2])*(1-.65*compression*compression)
    coordinates[i] = coords

mesh = bpy.data.meshes.new('Full loft sewn cushion')
mesh.from_pydata(coordinates,[],faces)
mesh.materials.append(material)
layer=mesh.uv_layers.new(name='Linen')
for corner in mesh.loops:
    layer.data[corner.index].uv=uvs[corner.vertex_index]
for face in mesh.polygons:
    face.use_smooth=True
mesh.update()
cushion=bpy.data.objects.new('Full loft linen cushion',mesh)
bpy.context.collection.objects.link(cushion)
bpy.ops.object.select_all(action='DESELECT')
cushion.select_set(True)
output = catalogue / 'studio-leaning-linen-pillow-full-loft.glb'
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB',
                          use_selection=True, export_animations=False)
add_variant(output, 'Full loft', material.name)

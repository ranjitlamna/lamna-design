"""Build the original Lamna clear-glass coffee table at its catalogue dimensions."""

from math import cos, pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector


output = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness):
    finish = bpy.data.materials.new(name)
    finish.use_nodes = True
    surface = finish.node_tree.nodes.get('Principled BSDF')
    surface.inputs['Base Color'].default_value = (*color, 1)
    surface.inputs['Roughness'].default_value = roughness
    return finish, surface


glass, optics = material('Polished clear glass', (1, 1, 1), .035)
optics.inputs['Transmission Weight'].default_value = 1
optics.inputs['IOR'].default_value = 1.52
frame, _ = material('Graphite powder-coated frame', (.045, .036, .031), .37)
pad, _ = material('Clear support pads', (.55, .52, .47), .46)


def slab():
    """A closed planar 12 mm sheet with rounded corners and polished arrises."""
    vertices = []
    radius = .062
    steps = 16
    for z, inset in [(.433, .0014), (.4344, 0), (.4436, 0), (.445, .0014)]:
        for quarter, (x, y) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            cx, cy = x * (.590 - radius), y * (.320 - radius)
            for index in range(steps + 1):
                angle = (quarter + index / steps) * pi / 2
                vertices.append((cx + (radius - inset) * cos(angle), cy + (radius - inset) * sin(angle), z))
    count = 4 * (steps + 1)
    faces = [tuple(reversed(range(count)))]
    for lower in range(0, 3 * count, count):
        for index in range(count):
            following = (index + 1) % count
            faces.append((lower + index, lower + following, lower + count + following, lower + count + index))
    faces.append(tuple(range(3 * count, 4 * count)))
    mesh = bpy.data.meshes.new('Rounded structural glass')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    piece = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(piece)
    piece.data.materials.append(glass)


def beam(name, start, end, width, depth, finish=frame, radius=.004):
    start, end = Vector(start), Vector(end)
    direction = end - start
    bpy.ops.mesh.primitive_cube_add(size=1, location=(start + end) / 2)
    part = bpy.context.object
    part.name = name
    part.dimensions = (width, depth, direction.length)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    part.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    part.data.materials.append(finish)
    bevel = part.modifiers.new('Softened arris', 'BEVEL')
    bevel.width, bevel.segments = radius, 3


slab()
for side in [-1, 1]:
    for leg in [-1, 1]:
        beam('Splayed frame leg', (side * .445, leg * .219, .009), (side * .340, leg * .146, .406), .033, .031)
        beam('Glazing pad', (side * .361, leg * .156, .429), (side * .361, leg * .156, .433), .039, .039, pad, .001)
    beam('Cross bearer', (side * .361, -.174, .403), (side * .361, .174, .403), .032, .044)
    beam('Long frame rail', (-.361, side * .156, .409), (.361, side * .156, .409), .024, .040)

bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_materials='EXPORT', export_animations=False)

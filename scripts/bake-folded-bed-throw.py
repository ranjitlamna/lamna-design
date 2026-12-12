"""Bake a fabric throw over the bundled folded-duvet channel bed.

After Blender's -- separator, pass the folded bed GLB, output GLB and
long-drape-with-throw GLB in that order. The latter supplies the fabric.
Append --floor-throw to bake the longer and heavier drop.
"""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

arguments = sys.argv[sys.argv.index("--") + 1:]
floor_throw = arguments[-1:] == ["--floor-throw"]
source, output, material_source = map(Path, arguments[:-1] if floor_throw else arguments)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.context.view_layer.update()
bed = [o for o in bpy.context.scene.objects if o.type == "MESH"]
folded = bpy.data.objects["Rumpled duvet"]
folded.modifiers.new("Underlying duvet contact", "COLLISION")
folded.collision.thickness_outer = .012
folded.collision.cloth_friction = 15
foot_limit = min((obj.matrix_world @ v.co).y for obj in bed for v in obj.data.vertices)
originals = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=str(material_source))
linen = next(m for m in bpy.data.materials if m.name.startswith("Woven accent throw"))
for obj in set(bpy.context.scene.objects) - originals:
    bpy.data.objects.remove(obj, do_unlink=True)


def collider(name, center, size, edge):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    body = bpy.context.object
    body.name = name
    body.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if edge:
        bevel = body.modifiers.new("Rounded mattress edge", "BEVEL")
        bevel.width, bevel.segments = edge, 4
        bpy.ops.object.modifier_apply(modifier=bevel.name)
    body.modifiers.new("Fabric contact", "COLLISION")
    body.collision.thickness_outer = .004
    body.collision.cloth_friction = 11
    body.hide_render = True
    return body

proxies = [
    collider("Rounded mattress", (0, -.027, .4166), (1.820, 1.966, .200), .038),
    collider("Frame rail", (0, -.007, .245), (1.915, 2.087, .134), .024),
    collider("Bedroom floor", (0, 0, -.025), (5, 5, .05), 0),
]


def cloth_surface(obj):
    points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    faces = [face.vertices[:] for face in obj.data.polygons]
    return BVHTree.FromPolygons(points, faces)


duvet_surface = cloth_surface(folded)
rows, columns = 73, 51
left_x, width, foot_offset = (-.54, 1.16, .66) if floor_throw else (-.48, 1.04, .60)
foot_y, length, diagonal = (-1.48, 1.32, .18) if floor_throw else (-1.38, 1.21, .17)
fold_depth, fold_frequency, fold_phase = (.052, 25, 16) if floor_throw else (.039, 29, 15)
vertices, faces, coordinates = [], [], []
for row in range(rows):
    t = row/(rows-1)
    for col in range(columns):
        s = col/(columns-1)
        x = left_x + width*s + foot_offset*(1-t)
        y = foot_y + length*t + diagonal*(s-.48)
        # Bias the fabric diagonally and feed a little slack into the foot
        # and shoulder. The simulation resolves the sheet against the bed.
        x += .042*math.sin(2.9*t+.42) * (2*s-1)**2
        side = max(0, (abs(x)-.81)/.45)
        foot = max(0, (-y-.84)/.55)
        z = .74 + .09*math.exp(-((t-.78-.12*s)/.12)**2)*(.37+.63*math.sin(math.pi*s)**2)
        z += .043*math.sin(16*s+13*t) * math.sin(math.pi*t) * (.35+.65*side)
        z += fold_depth*math.sin(fold_frequency*s-fold_phase*t)*min(1, side+foot)
        if row >= rows - 14:
            below, _, _, _ = duvet_surface.ray_cast(Vector((x, y, 1)), Vector((0, 0, -1)))
            if below is not None:
                distance_to_hem = (rows - 1 - row) / 13
                z = min(z, below.z + .027 + .16 * distance_to_hem)
        vertices.append((x,y,z))
        coordinates.append((x*2.2,y*2.2))
        if row and col:
            i = row*columns+col
            faces.append((i-columns-1,i-columns,i,i-1))

mesh = bpy.data.meshes.new("Simulated linen grid")
mesh.from_pydata(vertices, [], faces)
mesh.update()
uv = mesh.uv_layers.new(name="Woven linen")
for loop in mesh.loops:
    uv.data[loop.index].uv = coordinates[loop.vertex_index]
duvet = bpy.data.objects.new("Draped woven throw", mesh)
bpy.context.collection.objects.link(duvet)
mesh.materials.append(linen)

hold = duvet.vertex_groups.new(name="Head seam")
for row in range(rows-4,rows):
    for col in range(int(columns*.14),int(columns*.84)):
        hold.add([row*columns+col],(.08,.21,.31,.56)[row-(rows-4)],"REPLACE")
cloth = duvet.modifiers.new("Linen settle", "CLOTH")
cloth.settings.quality = 8
cloth.settings.mass = .43 if floor_throw else .32
cloth.settings.tension_stiffness = 25
cloth.settings.compression_stiffness = 21
cloth.settings.shear_stiffness = 11
cloth.settings.bending_stiffness = .34 if floor_throw else .25
cloth.settings.vertex_group_mass = hold.name
cloth.collision_settings.distance_min = .009
cloth.collision_settings.use_self_collision = True
cloth.collision_settings.self_distance_min = .009
cloth.collision_settings.collision_quality = 4

scene = bpy.context.scene
scene.render.fps = 24
for frame in range(1, 49 if floor_throw else 43):
    scene.frame_set(frame)
    if frame % 6 == 0:
        print("Settled frame", frame, flush=True)

bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = duvet
duvet.select_set(True)
bpy.ops.object.modifier_apply(modifier=cloth.name)
skin = duvet.modifiers.new("Throw thickness", "SOLIDIFY")
skin.thickness = .012
skin.offset = -0.25
bpy.ops.object.modifier_apply(modifier=skin.name)
# Keep the bed's catalog bounds by fitting the hanging hem below the mattress edge.
foot_edge = -1.173
simulated_hem = min(v.co.y for v in duvet.data.vertices)
if simulated_hem < foot_limit < foot_edge:
    hem_fit = (foot_limit - foot_edge) / (simulated_hem - foot_edge)
    for vertex in duvet.data.vertices:
        if vertex.co.y < foot_edge:
            vertex.co.y = foot_edge + (vertex.co.y - foot_edge) * hem_fit
for face in duvet.data.polygons:
    face.use_smooth = True
if cloth_surface(folded).overlap(cloth_surface(duvet)):
    raise RuntimeError("The fitted throw intersects the folded duvet.")
for proxy in proxies:
    bpy.data.objects.remove(proxy, do_unlink=True)
for obj in bed:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", use_selection=True)

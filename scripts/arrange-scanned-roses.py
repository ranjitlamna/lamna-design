"""Arrange the CC BY rose scans listed in web/public/furniture/Rose credits.txt.

Pass the directory of decoded, lit GLBs after Blender's -- separator.
All placement and vessel profile dimensions below are in millimetres.
"""
import json
import math
import runpy
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
LIBRARY = ROOT / "web/public/furniture"
SOURCE = Path(sys.argv[sys.argv.index("--") + 1])
preview = runpy.run_path(str(Path(__file__).with_name("generate-flower-arrangements.py")))["preview"]
IVORY = "48ed9064870c4f339b7d708d72641b04"
CORAL = "48bc8f9448184489807301064d5dd538"


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


def vessel(profile, mat):
    vertices, faces = [], []
    segments = 96
    for radius, z in profile:
        for k in range(segments):
            angle = math.tau * k / segments
            vertices.append((radius * math.cos(angle) / 1000, radius * math.sin(angle) / 1000, z / 1000))
    for ring in range(len(profile) - 1):
        for k in range(segments):
            a, b = ring * segments + k, ring * segments + (k + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    mesh = bpy.data.meshes.new("Thrown vessel")
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new("Stoneware bud vase", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    for face in mesh.polygons:
        face.use_smooth = True


def curved_stem(point, mat):
    curve = bpy.data.curves.new("Cut stem", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 12
    curve.bevel_depth = .0016
    curve.bevel_resolution = 3
    end = Vector(point) / 1000
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(2)
    for knot, co in zip(spline.bezier_points, [Vector((0, 0, .075)), end * .37 + Vector((0, 0, .067)), end]):
        knot.co = co
        knot.handle_left_type = knot.handle_right_type = "AUTO"
    obj = bpy.data.objects.new("Stem", curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)


def specimen(source_id, height_mm, basal_position, yaw):
    bpy.ops.import_scene.gltf(filepath=str(SOURCE / (source_id + "-decoded.glb")))
    obj = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    mesh = obj.data
    mesh.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    z_min = min(v.co.z for v in mesh.vertices)
    height = max(v.co.z for v in mesh.vertices) - z_min
    base = [v.co for v in mesh.vertices if v.co.z <= z_min + .018 * height]
    anchor = sum(base, Vector()) / len(base)
    anchor.z = z_min
    tilt = Matrix.Identity(4)
    if source_id == CORAL:
        # The capture includes a straight display peg below the sepals.
        # Remove the peg so that the real calyx meets the cut stem.
        anchor.z += .15 * height
        editable = bmesh.new()
        editable.from_mesh(mesh)
        geometry = [*editable.verts, *editable.edges, *editable.faces]
        bmesh.ops.bisect_plane(editable, geom=geometry, plane_co=anchor,
                               plane_no=(0, 0, 1), clear_inner=True)
        editable.to_mesh(mesh)
        editable.free()
    if source_id == IVORY:
        # This branch was scanned on its side. Its lowest vertex is a leaf.
        # Register the cut end of the actual stem to the stem in the vase.
        low = Vector([min(v.co[i] for v in mesh.vertices) for i in range(3)])
        high = Vector([max(v.co[i] for v in mesh.vertices) for i in range(3)])
        stem_tip = (.4621, .9995, .4729)
        anchor = Vector([low[i] + stem_tip[i] * (high[i] - low[i]) for i in range(3)])
        tilt = Matrix.Rotation(math.radians(-56), 4, "X")
    scale = height_mm / (1000 * height)
    mesh.transform(Matrix.Translation(Vector(basal_position) / 1000)
                   @ Matrix.Rotation(math.radians(yaw), 4, "Z")
                   @ tilt @ Matrix.Scale(scale, 4) @ Matrix.Translation(-anchor))
    for poly in mesh.polygons:
        poly.use_smooth = True
    for mat in mesh.materials:
        shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Roughness"].default_value = .58
        mat.name = "Ivory rose and foliage" if source_id == IVORY else "Coral rose petals"
    bpy.ops.object.select_all(action="DESELECT")


def build(slug, name, palette, profile, blooms):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    vessel(profile, material("Fired stoneware", palette, .28))
    stem = material("Rose stem", (.052, .115, .027), .65)
    for source_id, height, anchor, yaw in blooms:
        specimen(source_id, height, anchor, yaw)
        curved_stem((anchor[0], anchor[1], anchor[2] + 2), stem)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    bpy.ops.object.join()
    model = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(LIBRARY / (slug + ".glb")), export_format="GLB", export_animations=False)
    # Render the exported UVs and materials exactly as they enter the library.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(LIBRARY / (slug + ".glb")))
    model = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    dims = preview(slug, model)
    print("CATALOGUE", json.dumps([slug, name, *dims]), flush=True)


# Closed profiles include the inside lip and bottom, visible from above.
build("studio-flowers-ivory-rose", "Ivory garden rose in a celadon vase", (.26, .39, .32),
      [(0,0),(25,0),(28,2),(34,12),(40,39),(41,60),(38,76),(23,94),(12,105),
       (12,132),(13,135),(13,137),(10,137),(9,134),(9,107),(17,98),(30,79),(35,61),(0,6)],
      [(IVORY,126,(-2,-1,152),-50)])
build("studio-flowers-two-garden-roses", "Coral and ivory roses in a charcoal bud vase", (.051, .047, .043),
      [(0,0),(27,0),(30,2),(33,11),(39,22),(43,43),(42,68),(36,87),(24,102),(15,111),
       (15,122),(16,124),(16,126),(13,126),(12,122),(12,113),(22,104),(32,88),(37,62),(0,6)],
      [(IVORY,102,(5,9,155),24),(CORAL,64,(-24,-12,205.6),115)])

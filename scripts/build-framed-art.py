"""Build the public-domain National Gallery prints listed in furniture/CREDITS.txt.

Pass the directory containing orchid.jpg, magnolias.jpg and marshes.jpg after --.
"""
import runpy
import shutil
import sys
from pathlib import Path

import bpy

root = Path(__file__).resolve().parents[1]
library = root / "web/public/furniture"
photos = Path(sys.argv[sys.argv.index("--") + 1])
preview = runpy.run_path(str(Path(__file__).with_name("generate-flower-arrangements.py")))["preview"]


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


def box(name, dimensions, center, mat, chamfer):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = dimensions
    obj.data.materials.append(mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = obj.modifiers.new("Moulded edge", "BEVEL")
    bevel.width = chamfer
    bevel.segments = 3
    bpy.ops.object.modifier_apply(modifier=bevel.name)


def build(name, width, height, wood_color):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    border, depth = .028, .032
    frame = material("Satin moulding", wood_color, .45)
    back = material("Backing board", (.11, .07, .04), .85)
    for z in (border / 2, height - border / 2):
        box("Horizontal rail", (width, depth, border), (0, 0, z), frame, .002)
    for x in (-width / 2 + border / 2, width / 2 - border / 2):
        box("Vertical stile", (border, depth, height - 2 * border), (x, 0, height / 2), frame, .002)
    box("Backing", (width - border, .012, height - border), (0, .006, height / 2), back, .001)
    mat = material("Pigment print", (.68, .68, .68), .59)
    image_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    image_node.image = bpy.data.images.load(str(photos / (name + ".jpg")))
    image_node.image.pack()
    mat.node_tree.links.new(image_node.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    left, right = -.5 * width + border - .0002, .5 * width - border + .0002
    y = -.010
    mesh = bpy.data.meshes.new("Printed canvas")
    mesh.from_pydata([(left, y, border), (right, y, border), (right, y, height - border), (left, y, height - border)],
                     [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="Artwork")
    for i, corner in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.uv[i].vector = corner
    art = bpy.data.objects.new("Artwork", mesh)
    bpy.context.collection.objects.link(art)
    mesh.materials.append(mat)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = art
    bpy.ops.object.join()
    bpy.context.view_layer.update()
    slug = "studio-framed-" + name
    path = library / (slug + ".glb")
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_animations=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    art = next(obj for obj in bpy.context.selected_objects if obj.type == "MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    dims = preview(slug, art)
    thumb = "built-in-decor-" + slug + ".webp"
    shutil.copyfile(library / "previews" / thumb, root / "packages/parametric/assets/thumbs" / thumb)
    print(slug, dims, flush=True)


build("orchid", .960, .743, (.052, .040, .029))
build("magnolias", .960, .613, (.024, .022, .020))
build("marshes", 1.180, .567, (.24, .13, .060))

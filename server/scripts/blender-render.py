"""
Headless Blender renderer for Lamna Design.

Run with:

    blender --background --python blender-render.py -- \
        --scene  path/to/scene.json \
        --output path/to/out.png  \
        --kind   still_4k|panorama_360

The scene JSON format:

{
  "rooms": [
    {
      "width": 4000, "depth": 3500, "height": 2700,
      "walls":   [ {"x":0,"z":0,"length":4000,"angleDeg":0,"thickness":120}, ... ],
      "modules": [ {"x":500,"z":300,"width":600,"height":720,"depth":580,
                     "rotation":0, "color":"#c69c6d"} , ... ],
      "lights":  [ {"x":2000,"z":1500,"y":2400,"power":600,"size":1.5,"color":"#fff8e8"}, ... ]
    }
  ],
  "lighting": {
    "hdri":      "studio_small_03_4k.exr",     // optional, looked up under HDRI_DIR
    "hdriStrength": 1.0,
    "sun": {                                   // optional sun light
      "azimuthDeg":   135,
      "elevationDeg": 35,
      "strength":     5.0,
      "color":        "#fff2d5"
    },
    "exposure": 0.0,
    "timeOfDay": "noon"                        // "dawn"|"noon"|"dusk"|"night" - convenience preset
  }
}

All units are millimetres; we convert to metres for Blender.

Environment overrides (read from os.environ):

  HDRI_DIR              - directory holding .hdr/.exr files referenced by name
  BLENDER_USE_CYCLES=1  - force Cycles even for stills (default: Eevee for stills,
                          Cycles for panoramas)
"""

import argparse
import json
import math
import os
import re
import sys
from typing import Tuple

import bpy  # type: ignore  (provided by Blender runtime)
from mathutils import Vector


TIME_OF_DAY_PRESETS = {
    "dawn":  {"azimuthDeg":  90, "elevationDeg": 10, "strength": 2.0,
              "color": "#ffd0a0", "hdriStrength": 0.4, "exposure": -0.5},
    "noon":  {"azimuthDeg": 135, "elevationDeg": 60, "strength": 6.0,
              "color": "#ffffff", "hdriStrength": 1.0, "exposure":  0.0},
    "dusk":  {"azimuthDeg": 270, "elevationDeg": 12, "strength": 2.5,
              "color": "#ffb070", "hdriStrength": 0.5, "exposure": -0.3},
    "night": {"azimuthDeg": 315, "elevationDeg": -8, "strength": 0.4,
              "color": "#5070b0", "hdriStrength": 0.15, "exposure": -1.0},
}


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--scene", required=True)
    p.add_argument("--output", required=True)
    p.add_argument("--kind", default="still_4k")
    # Equirectangular width for panorama_360 / bake_view (height = width/2).
    # Must match RenderPanel + enqueueRender (4k / 6k / 8k).
    p.add_argument(
        "--pano-resolution",
        dest="pano_resolution",
        default="4k",
        choices=("4k", "6k", "8k"),
        help="Panorama horizontal resolution (2:1 equirectangular)",
    )
    # When set, the script builds the scene as usual but instead of
    # rendering it saves the current Blender file to `--output`. Closes
    # the "designs persist forever, downloadable as .blend" parity gap.
    p.add_argument("--save-blend", action="store_true")
    return p.parse_args(argv)


def hex_to_rgba(h: str):
    h = (h or "#cccccc").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    def linear(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (linear(r), linear(g), linear(b), 1.0)


material_cache = {}


def make_pbr_material(name: str, color_hex: str, roughness: float = 0.55, metallic: float = 0.0, albedo_path=None, finish='', plan_mapping=False, plan_rotation=0, plan_repeat=(1000, 1000), sheen=0):
    key = (color_hex, roughness, metallic, albedo_path, finish, plan_mapping, plan_rotation, plan_repeat, sheen)
    if key in material_cache:
        return material_cache[key]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = metallic
        if sheen:
            bsdf.inputs["Sheen Weight"].default_value = sheen
        if albedo_path and os.path.isfile(albedo_path):
            try:
                img = bpy.data.images.load(albedo_path, check_existing=True)
                tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
                tex.image = img
                if plan_mapping:
                    coords = mat.node_tree.nodes.new('ShaderNodeTexCoord')
                    mapping = mat.node_tree.nodes.new('ShaderNodeVectorMath')
                    mapping.operation = 'MULTIPLY'
                    mapping.inputs[1].default_value = (1, -1, 1)
                    mat.node_tree.links.new(coords.outputs['Object'], mapping.inputs[0])
                    vector = mapping.outputs[0]
                    if plan_rotation:
                        rotate = mat.node_tree.nodes.new('ShaderNodeVectorRotate')
                        rotate.rotation_type = 'Z_AXIS'
                        rotate.inputs['Angle'].default_value = -math.radians(plan_rotation)
                        mat.node_tree.links.new(vector, rotate.inputs['Vector'])
                        vector = rotate.outputs['Vector']
                    if plan_repeat != (1000, 1000):
                        scale = mat.node_tree.nodes.new('ShaderNodeVectorMath')
                        scale.operation = 'MULTIPLY'
                        scale.inputs[1].default_value = (1000 / plan_repeat[0], 1000 / plan_repeat[1], 1)
                        mat.node_tree.links.new(vector, scale.inputs[0])
                        vector = scale.outputs[0]
                    mat.node_tree.links.new(vector, tex.inputs['Vector'])
                mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            except Exception:
                pass
        elif re.search(r'\b(walnut|oak|teak|ash)\b', finish.lower().replace('-', ' ')):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            tex = nodes.new('ShaderNodeTexCoord')
            mapping = nodes.new('ShaderNodeVectorMath')
            mapping.operation = 'MULTIPLY'
            mapping.inputs[1].default_value = (30, 30, 2)
            links.new(tex.outputs['Object'], mapping.inputs[0])
            noise = nodes.new('ShaderNodeTexNoise')
            noise.inputs['Scale'].default_value = 3.0
            noise.inputs['Detail'].default_value = 3.0
            links.new(mapping.outputs[0], noise.inputs['Vector'])
            ramp = nodes.new('ShaderNodeValToRGB')
            base = hex_to_rgba(color_hex)[:3]
            for element, scale in zip(ramp.color_ramp.elements, (0.54, 1.5)):
                element.color = tuple(min(1.0, c*scale) for c in base) + (1.0,)
            links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
            links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    material_cache[key] = mat
    return mat


def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images, bpy.data.worlds):
        for item in list(block):
            try:
                block.remove(item)
            except Exception:
                pass
    bpy.context.scene.world = bpy.data.worlds.new("World")


def add_catalogue_hinge(fitting):
    sku = fitting['sku']
    runner = fitting.get('runnerAsset')
    if runner:
        allowed = ('/hardware/blum-560H4500B/left.glb', '/hardware/blum-560H4800B/left.glb',
                   '/hardware/blum-560H3500B/left.glb', '/hardware/blum-560H3500B/right.glb',
                   '/hardware/blum-560H3800B/left.glb', '/hardware/blum-560H3800B/right.glb',
                   '/hardware/blum-560H5000B/left.glb', '/hardware/blum-560H5000B/right.glb',
                   '/hardware/blum-560H2700B/left.glb', '/hardware/blum-560H2700B/right.glb',
                   '/hardware/blum-560H2500B/left.glb', '/hardware/blum-560H2500B/right.glb',
                   '/hardware/blum-560H5500B/left.glb', '/hardware/blum-560H5500B/right.glb',
                   '/hardware/blum-560H4800B/right.glb', '/hardware/hafele-433.03.005/left.glb',
                   '/hardware/hafele-433.03.005/right.glb', '/hardware/hafele-433.03.754/left.glb',
                    '/hardware/hafele-433.03.754/right.glb',
                   *(f'/hardware/hafele-{article}/{side}.glb'
                     for article in ('433.03.750', '433.03.751', '433.03.752', '433.03.753', '433.03.755', '433.03.756') for side in ('left', 'right')))
        if runner not in allowed:
            raise ValueError('Unknown runner asset')
    elif sku not in ('9071205', '9071206', '9071207'):
        raise ValueError('Unknown hinge article')
    name = runner or ('Hettich-' + sku)
    collection = bpy.data.collections.get(name)
    if collection is None:
        folder = os.path.dirname(os.path.abspath(__file__))
        filename = runner.lstrip('/') if runner else os.path.join('hardware', 'hettich-' + sku, 'hinge.glb')
        packed = os.path.join(folder, filename)
        source = packed if os.path.isfile(packed) else os.path.join(folder, '..', '..', 'web', 'public', filename)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=source)
        collection = bpy.data.collections.new(name)
        for obj in set(bpy.data.objects) - before:
            for old in list(obj.users_collection):
                old.objects.unlink(obj)
            collection.objects.link(obj)
    instance = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(instance)
    instance.instance_type = 'COLLECTION'
    instance.instance_collection = collection
    instance.location = (fitting['x'] / 1000, fitting['z'] / 1000, fitting['y'] / 1000)
    instance.scale.y = -1  # Plan depth increases along Blender Y.
    if fitting.get('mirror'):
        instance.scale.x = -1
    if fitting.get('right'):
        instance.scale.x = -1
        instance.scale.z = -1
    instance.rotation_euler.z = math.radians(fitting['yaw'])


def import_supplier(item):
    """Use self-contained GLB data and preserve the supplier's local transforms and material slots."""
    import struct
    model = item.get('supplier') or {}
    if not model.get('file'):
        return False
    previous = set(bpy.data.objects)
    try:
        with open(model['file'], 'rb') as asset:
            header = asset.read(20)
            magic, version, total, length, chunk = struct.unpack('<4sIIII', header)
            if magic != b'glTF' or version != 2 or chunk != 0x4E4F534A or length > min(total-20, 32*1024*1024):
                return False
            doc = json.loads(asset.read(length))
            if any('uri' in resource and not resource['uri'].startswith('data:') for resource in doc.get('buffers', []) + doc.get('images', [])):
                return False
            if doc.get('animations') or doc.get('skins') or doc.get('cameras') or 'KHR_lights_punctual' in doc.get('extensionsUsed', []):
                return False
            if model.get('variant'):
                import tempfile
                import os
                variants = doc.get('extensions', {}).get('KHR_materials_variants', {}).get('variants', [])
                variant = [entry['name'] for entry in variants].index(model['variant'])
                for mesh in doc['meshes']:
                    for primitive in mesh['primitives']:
                        mappings = primitive.get('extensions', {}).get('KHR_materials_variants', {}).get('mappings', [])
                        for mapping in mappings:
                            if variant in mapping['variants']:
                                primitive['material'] = mapping['material']
                                break
                body = json.dumps(doc, separators=(',', ':')).encode()
                body += b' ' * (-len(body) % 4)
                tail = asset.read()
                with tempfile.NamedTemporaryFile(suffix='.glb', dir=os.path.dirname(model['file']), delete=False) as tmp:
                    tmp.write(struct.pack('<4sIIII', magic, version, 20+len(body)+len(tail), len(body), chunk) + body + tail)
                try:
                    bpy.ops.import_scene.gltf(filepath=tmp.name)
                finally:
                    os.unlink(tmp.name)
            else:
                bpy.ops.import_scene.gltf(filepath=model['file'])
        imported = set(bpy.data.objects) - previous
        points = [obj.matrix_world @ Vector(corner) for obj in imported if obj.type == 'MESH' for corner in obj.bound_box]
        low = [min(p[i] for p in points) for i in range(3)]
        high = [max(p[i] for p in points) for i in range(3)]
        scales = [mm / 1000 / (high[i]-low[i]) for i, mm in enumerate(model['size'])]
        outer = bpy.data.objects.new('Supplier-'+item['id'], None)
        bpy.context.collection.objects.link(outer)
        anchor = bpy.data.objects.new('Supplier-origin', None)
        bpy.context.collection.objects.link(anchor)
        for obj in imported:
            if obj.parent is None:
                obj.parent = anchor
        anchor.parent = outer
        anchor.location = (-(low[0]+high[0])/2, -(low[1]+high[1])/2, -low[2])
        outer.scale = scales
        outer.location = blender_point([v/1000 for v in model['center']])
        outer.rotation_euler.z = model['yaw']
        return True
    except (OSError, RuntimeError, ValueError, ZeroDivisionError, KeyError, TypeError, struct.error) as error:
        print('Supplier asset fallback:', item['id'], error)
        for obj in set(bpy.data.objects) - previous:
            bpy.data.objects.remove(obj, do_unlink=True)
        return False


def blender_point(plan_point):
    """Stored points use (plan x, plan depth, height). Preserve the editor's handedness."""
    x, depth, height = plan_point
    return (x, -depth, height)


def add_box(name, size_m, location_m, rotation_z=0.0, color="#dddddd", roughness=0.55, metallic=0.0, albedo=None, finish='', corner_radius=0, sheen=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=blender_point(location_m))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size_m
    obj.rotation_euler = (0, 0, -rotation_z)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(make_pbr_material(f"{name}-mat", color, roughness, metallic, albedo_path=albedo, finish=finish, sheen=sheen))
    if corner_radius > 0 or (name.startswith('Mod') and min(size_m) > 0.003):
        bevel = obj.modifiers.new('Rounded edge', 'BEVEL')
        bevel.width = corner_radius or min(0.0012, min(size_m) / 8)
        bevel.segments = 5 if corner_radius else 2
        bevel.harden_normals = True
    return obj


def add_custom_body(name, module, location):
    body = module['geometry']
    positions = body['positions']
    # The Y-up to Z-up rotation preserves the source mesh's outward winding.
    vertices = [(positions[i], -positions[i + 2], positions[i + 1]) for i in range(0, len(positions), 3)]
    indices = body.get('index') or range(len(vertices))
    faces = [(indices[i], indices[i + 1], indices[i + 2]) for i in range(0, len(indices), 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    uv = body.get("uv")
    if uv and len(uv) == 2 * len(vertices):
        uv_layer = mesh.uv_layers.new(name="Face UV")
        for loop in mesh.loops:
            i = 2 * loop.vertex_index
            uv_layer.data[loop.index].uv = (uv[i], uv[i + 1])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(location)
    mesh.materials.append(make_pbr_material(
        name + '-mat', module.get('color') or '#a47551', module.get('roughness', 0.45),
        module.get('metallic', 0.0), albedo_path=module.get('albedo'), finish=module.get('materialName') or ''))
    return obj


def add_worktop(top):
    curve = bpy.data.curves.new('Worktop outline', 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = top['thickness'] / 2000
    for index, ring in enumerate([top['polygon']] + (top.get('cutouts') or [])):
        if len(ring) < 3:
            continue
        area2 = sum(a['x'] * b['y'] - b['x'] * a['y'] for a, b in zip(ring, ring[1:] + ring[:1]))
        if (area2 < 0) != (index == 0):
            ring = list(reversed(ring))
        spline = curve.splines.new('POLY')
        spline.points.add(len(ring) - 1)
        for point, coords in zip(spline.points, ring):
            point.co = (coords['x'] / 1000, -coords['y'] / 1000, 0, 1)
        spline.use_cyclic_u = True
    obj = bpy.data.objects.new('Worktop-' + top['id'], curve)
    bpy.context.collection.objects.link(obj)
    obj.location.z = (top['topZ'] - top['thickness'] / 2) / 1000
    repeat = top.get('finishRepeat') or {}
    curve.materials.append(make_pbr_material('Worktop finish', top['color'], roughness=0.35,
        albedo_path=top.get('albedo'), finish=top.get('materialName') or '', plan_mapping=True,
        plan_rotation=top.get('finishRotationDeg', 0), plan_repeat=(repeat.get('widthMm', 1000), repeat.get('heightMm', 1000))))


def horizontal_surface(name, ring, z, facing_up):
    vertices = [(p['x']/1000, -p['y']/1000, z) for p in ring]
    indices = list(range(len(ring)))
    area = sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(vertices, vertices[1:] + vertices[:1]))
    if (area > 0) != facing_up:
        indices.reverse()
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [indices])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return mesh


def ceiling_emission(name, color, strength):
    mat = make_pbr_material(name, color).copy()
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Emission Color'].default_value = hex_to_rgba(color)
    bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def add_false_ceiling(ceiling):
    z = ceiling['height'] / 1000
    mesh = horizontal_surface('False ceiling', ceiling['polygon'], z, facing_up=False)
    mesh.materials.append(make_pbr_material('Ceiling finish', ceiling['color'], roughness=0.95))
    if ceiling['fixtures']:
        lamp = ceiling_emission('Downlight diffuser', '#fff2cc', 2)
        for pt in ceiling['fixtures']:
            bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.05, depth=0.02,
                location=blender_point((pt['x']/1000, pt['y']/1000, z-0.05)))
            obj = bpy.context.active_object
            obj.name = 'Downlight diffuser'
            obj.data.materials.append(lamp)
    if ceiling['cove']:
        strip = ceiling_emission('Cove strip', ceiling['coveColor'], 1.4)
        height = ceiling['coveHeight'] / 1000
        for edge in ceiling['cove']:
            obj = add_box('Cove strip', (edge['length']/1000, 0.02, height),
                (edge['x']/1000, edge['y']/1000, z-height/2), edge['angle'])
            obj.data.materials[0] = strip


def add_floor_tiling(tile):
    ring = tile['polygon']
    mesh = horizontal_surface('Floor tile area-' + tile['id'], ring, 0.001, facing_up=True)
    finish = make_pbr_material('Floor tile', tile['color'])
    pattern = tile.get('pattern', 'grid')
    gap = tile['grout']
    if gap <= 0 or pattern not in ('grid', 'running-bond'):
        mesh.materials.append(finish)
        return

    pitch_x = tile['tileWidth'] + gap
    pitch_y = tile['tileHeight'] + gap
    angle = math.radians(tile.get('rotation', 0))
    c, s = math.cos(angle), math.sin(angle)
    uv = mesh.uv_layers.new(name='Tile pitches')
    for loop in mesh.loops:
        p = ring[loop.vertex_index]
        dx, dy = p['x'] - tile['origin']['x'], p['y'] - tile['origin']['y']
        uv.data[loop.index].uv = ((dx*c + dy*s)/pitch_x, (-dx*s + dy*c)/pitch_y)

    mat = finish.copy()
    mesh.materials.append(mat)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coords = nodes.new('ShaderNodeSeparateXYZ')
    links.new(nodes.new('ShaderNodeTexCoord').outputs['UV'], coords.inputs[0])

    def math_node(operation, first, second=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        links.new(first, node.inputs[0])
        if isinstance(second, (float, int)):
            node.inputs[1].default_value = second
        elif second is not None:
            links.new(second, node.inputs[1])
        return node.outputs[0]

    x, y = coords.outputs['X'], coords.outputs['Y']
    if pattern == 'running-bond':
        # Half a pitch per whole course also handles courses before the origin.
        x = math_node('ADD', x, math_node('MULTIPLY', math_node('FLOOR', y), 0.5))
    # A ping-pong wave of period one measures distance to the nearest joint.
    vertical = math_node('LESS_THAN', math_node('PINGPONG', x, 0.5), gap/(2*pitch_x))
    horizontal = math_node('LESS_THAN', math_node('PINGPONG', y, 0.5), gap/(2*pitch_y))
    mix = nodes.new('ShaderNodeMixRGB')
    links.new(math_node('MAXIMUM', vertical, horizontal), mix.inputs[0])
    mix.inputs[1].default_value = hex_to_rgba(tile['color'])
    mix.inputs[2].default_value = hex_to_rgba('#1f2937')
    links.new(mix.outputs[0], nodes.get('Principled BSDF').inputs['Base Color'])


def inside_room(eye, ring, ceiling_height):
    if not eye or not (0 < eye[2] < ceiling_height):
        return False
    x, y = eye[0] * 1000, eye[1] * 1000
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a['y'] > y) != (b['y'] > y):
            cross = a['x'] + (y-a['y']) * (b['x']-a['x']) / (b['y']-a['y'])
            if cross > x:
                inside = not inside
    return inside


def build_scene(scene):
    rooms = scene.get("rooms") or []
    if not rooms:
        return (4.0, 3.0, 2.7)
    room = rooms[0]
    rw = float(room.get("width", 4000)) / 1000.0
    rd = float(room.get("depth", 3500)) / 1000.0
    rh = float(room.get("height", 2700)) / 1000.0

    outline = room.get('floorOutline')
    if outline:
        deck = horizontal_surface('Floor', outline, 0, facing_up=True)
        deck.materials.append(make_pbr_material('Default floor', '#cbb18a', roughness=0.7))
        eye = (scene.get('camera') or {}).get('pos')
        if not room.get('ceiling') and inside_room(eye, outline, rh):
            lid = horizontal_surface('Room ceiling', outline, rh, facing_up=False)
            lid.materials.append(make_pbr_material('Ceiling paint', '#f8f6f2', roughness=0.85))
    else:
        add_box('Floor', (rw, rd, 0.02), (room.get('minX', 0)/1000 + rw/2, room.get('minZ', 0)/1000 + rd/2, -0.01),
                color='#cbb18a', roughness=0.7)
    floor = room.get('floorFinish')
    if floor:
        surface = horizontal_surface('Room floor finish', floor['polygon'], 0.0005, facing_up=True)
        surface.materials.append(make_pbr_material('Floor finish', floor['color'], roughness=0.7,
            finish=floor['materialName'], albedo_path=floor.get('albedo'), plan_mapping=True))
    for tile in room.get('floorTilings', []):
        add_floor_tiling(tile)
    if room.get('ceiling'):
        add_false_ceiling(room['ceiling'])

    for i, w in enumerate(room.get("walls", [])):
        wx = float(w.get("x", 0)) / 1000.0
        wz = float(w.get("z", 0)) / 1000.0
        wl = float(w.get("length", 1000)) / 1000.0
        wt = float(w.get("thickness", 120)) / 1000.0
        ang = math.radians(float(w.get("angleDeg", 0)))
        cx = wx + math.cos(ang) * wl / 2
        cz = wz + math.sin(ang) * wl / 2
        height = float(w.get('height', rh * 1000)) / 1000.0
        bottom = float(w.get('bottom', 0)) / 1000.0
        add_box(
            f"Wall{i}",
            (wl, wt, height),
            (cx, cz, bottom + height / 2),
            rotation_z=ang,
            color=w.get("color") or "#e9e3d8",
            roughness=0.85,
        )

    for i, m in enumerate(room.get("modules", []) + room.get("trim", [])):
        mx = float(m.get("x", 0)) / 1000.0
        mz = float(m.get("z", 0)) / 1000.0
        mw = float(m.get("width", 600)) / 1000.0
        md = float(m.get("depth", 580)) / 1000.0
        mh = float(m.get("height", 720)) / 1000.0
        rot = math.radians(float(m.get("rotation", 0)))
        cy = float(m["y"]) / 1000.0 if m.get("y") is not None else mh / 2
        if m.get('geometry'):
            add_custom_body(f"Mod{i}", m, (mx + mw / 2, mz + md / 2, cy))
            continue
        add_box(
            f"Mod{i}",
            (mw, md, mh),
            (mx + mw / 2, mz + md / 2, cy),
            rotation_z=rot,
            color=m.get("color") or "#a47551",
            roughness=float(m.get("roughness", 0.45)),
            metallic=float(m.get("metallic", 0.0)),
            albedo=m.get("albedo"),
            finish=m.get('materialName') or '',
        )

    for fitting in room.get('fittings', []):
        add_catalogue_hinge(fitting)

    for item in room.get('furniture', []):
        if item.get('supplier'):
            if not import_supplier(item):
                raise RuntimeError('Could not render the supplier model for ' + item['id'])
            continue
        for index, part in enumerate(item['parts']):
            name = f"Furniture-{item['id']}-{index}"
            x, height, depth = [v / 1000 for v in part['center']]
            w, h, d = [v / 1000 for v in part['size']]
            location = (x, depth, height)
            if part['shape'] == 'box':
                add_box(name, (w, d, h), location, -part['yaw'], part['color'], part['roughness'], part.get('metalness', 0),
                        corner_radius=part.get('cornerRadiusMm', 0) / 1000, sheen=part.get('sheen', 0))
                continue
            if part['shape'] == 'sphere':
                bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, location=blender_point(location))
            else:
                bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.5, depth=1, location=blender_point(location))
            obj = bpy.context.active_object
            obj.name = name
            obj.scale = (w, d, h)
            obj.rotation_euler.z = part['yaw']
            obj.data.materials.append(make_pbr_material(name, part['color'], part['roughness'], part.get('metalness', 0)))

    for worktop in room.get('worktops', []):
        add_worktop(worktop)

    # Per-room point/area lights described in JSON. Each light may declare an
    # `ies` preset key (q6); when set, we look up scripts/ies/<file> and load
    # it via a SPOT light's profile distribution, falling back to a plain SPOT
    # with the preset's beam angle if the .ies file is missing.
    ies_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ies")
    ies_presets = {
        "recessed-narrow": ("recessed-narrow.ies", 24),
        "recessed-wide":   ("recessed-wide.ies",   60),
        "wall-wash":       ("wall-wash.ies",       90),
        "spot-track":      ("spot-track.ies",      18),
        "cove-strip":      ("cove-strip.ies",     140),
        "pendant":         ("pendant.ies",         70),
    }
    for i, lt in enumerate(room.get("lights") or []):
        lx = float(lt.get("x", rw * 500)) / 1000.0
        lz = float(lt.get("z", rd * 500)) / 1000.0
        ly = float(lt.get("y", rh * 1000 - 100)) / 1000.0
        ies_key = (lt.get("ies") or "").strip().lower()
        if lt.get('iesText') or ies_key in ies_presets or lt.get('kind') in ('spot', 'track', 'wall-wash'):
            ies_file, beam_deg = ies_presets.get(ies_key, ('', 35))
            bpy.ops.object.light_add(type="SPOT", location=blender_point((lx, lz, ly)))
            light = bpy.context.active_object
            light.data.energy = float(lt.get("power", 600.0))
            light.data.color = hex_to_rgba(lt.get("color") or "#fff8e8")[:3]
            light.data.spot_size = math.radians(lt.get('beamDeg', beam_deg))
            light.data.spot_blend = 0.25
            ies_path = os.path.join(ies_dir, ies_file)
            ies_text = lt.get('iesText')
            if not ies_text and ies_file and os.path.isfile(ies_path):
                with open(ies_path, encoding='utf-8', errors='replace') as profile:
                    ies_text = profile.read()
            if ies_text:
                text = bpy.data.texts.new(name=f'IES-{i}')
                text.from_string(ies_text)
                light.data.use_nodes = True
                tree = light.data.node_tree
                node = tree.nodes.new('ShaderNodeTexIES')
                node.mode = 'INTERNAL'
                node.ies = text
                emission = next(n for n in tree.nodes if n.type == 'EMISSION')
                tree.links.new(node.outputs['Fac'], emission.inputs['Strength'])
            aim = lt.get("aim")
            if aim and isinstance(aim, dict):
                ax = float(aim.get("x", 0))
                ay = float(aim.get("y", -1))
                az = float(aim.get("z", 0))
                direction = Vector(blender_point((ax, az, ay)))
                if direction.length > 1e-6:
                    light.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        else:
            point = lt.get('kind') in ('pendant', 'recessed')
            bpy.ops.object.light_add(type='POINT' if point else 'AREA', location=blender_point((lx, lz, ly)))
            light = bpy.context.active_object
            light.data.energy = float(lt.get("power", 600.0))
            if not point:
                light.data.size = float(lt.get('size', 1.5))
                if lt.get('kind') in ('strip', 'cove'):
                    light.data.shape = 'RECTANGLE'
                    light.data.size_y = 0.04
            light.data.color = hex_to_rgba(lt.get("color") or "#fff8e8")[:3]

    # Reflection probes (q6). EEVEE only — Cycles ignores LightProbes but we
    # add them anyway so the same scene file works either way.
    for j, pb in enumerate(room.get("reflectionProbes") or []):
        try:
            bpy.ops.object.lightprobe_add(
                type="SPHERE" if bpy.app.version >= (4, 1, 0) else "CUBEMAP",
                location=(
                    float(pb.get("x", rw * 500)) / 1000.0,
                    -float(pb.get("z", rd * 500)) / 1000.0,
                    float(pb.get("y", 1500)) / 1000.0,
                ),
            )
            probe = bpy.context.active_object
            probe.name = "ReflProbe_%d" % j
            size_m = max(float(pb.get("size", 4000)) / 1000.0, 0.5)
            probe.scale = (size_m, size_m, size_m)
            if hasattr(probe.data, "intensity"):
                probe.data.intensity = float(pb.get("intensity", 1.0))
            if hasattr(probe.data, "influence_distance"):
                probe.data.influence_distance = size_m
        except Exception:
            # Older Blender or LightProbe API change — fail soft so renders
            # never abort because of a missing op.
            pass

    return (rw, rd, rh)


def add_default_lighting_if_empty(scene_data, rw, rd, rh):
    room = (scene_data.get('rooms') or [{}])[0]
    if room.get('lights') or (scene_data.get('lighting') or {}).get('timeOfDay') == 'night':
        return
    cx = room.get('minX', 0) / 1000 + rw / 2
    cy = room.get('minZ', 0) / 1000 + rd / 2
    bpy.ops.object.light_add(type="AREA", location=blender_point((cx, cy, max(rh - 0.1, 1.0))))
    light = bpy.context.active_object
    light.data.energy = max(120.0, min(650.0, rw * rd * 17.0))
    light.data.size = max(1.0, min(rw, rd) * 0.72)


def add_sun(sun_cfg):
    az = math.radians(float(sun_cfg.get("azimuthDeg", 135)))
    el = math.radians(float(sun_cfg.get("elevationDeg", 45)))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 10))
    sun = bpy.context.active_object
    sun.data.energy = float(sun_cfg.get("strength", 5.0))
    sun.data.angle = math.radians(0.53)
    sun.data.color = hex_to_rgba(sun_cfg.get("color") or "#ffffff")[:3]
    # Direction: convert azimuth/elevation to rotation. Sun shines along -Z by
    # default; we rotate it so -Z points toward (cos(az)cos(el), sin(az)cos(el), -sin(el)).
    sun.rotation_euler = (-math.pi / 2 + el, 0, -az)


def configure_world(scene):
    lighting = scene.get("lighting") or {}
    preset_name = (lighting.get("timeOfDay") or "noon").lower()
    preset = TIME_OF_DAY_PRESETS.get(preset_name, TIME_OF_DAY_PRESETS["noon"])
    merged = {**preset, **{k: v for k, v in lighting.items() if v is not None}}

    world = bpy.context.scene.world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    for n in list(nodes):
        nodes.remove(n)
    output = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    links.new(bg.outputs["Background"], output.inputs["Surface"])
    bg.inputs["Strength"].default_value = float(merged.get("hdriStrength", 1.0))

    hdri_name = merged.get("hdri")
    hdri_dir = os.environ.get("HDRI_DIR", "")
    hdri_loaded = False
    if hdri_name and hdri_dir:
        hdri_path = os.path.join(hdri_dir, hdri_name)
        if os.path.exists(hdri_path):
            try:
                env_tex = nodes.new("ShaderNodeTexEnvironment")
                env_tex.image = bpy.data.images.load(hdri_path)
                links.new(env_tex.outputs["Color"], bg.inputs["Color"])
                hdri_loaded = True
                print(f"[blender-render] HDRI loaded: {hdri_path}", file=sys.stderr)
            except Exception as exc:
                print(f"[blender-render] HDRI load failed: {exc}", file=sys.stderr)
    if not hdri_loaded:
        # Sky-ish gradient fallback so renders don't go pitch black without an HDRI.
        bg.inputs["Color"].default_value = (0.55, 0.65, 0.78, 1.0)

    bpy.context.scene.view_settings.exposure = float(merged.get("exposure", 0.0))

    sun_cfg = merged.get("sun") or {
        "azimuthDeg":   merged.get("azimuthDeg", 135),
        "elevationDeg": merged.get("elevationDeg", 45),
        "strength":     merged.get("strength", 4.0),
        "color":        merged.get("color", "#ffffff"),
    }
    if sun_cfg.get("strength", 0) > 0:
        add_sun(sun_cfg)


def aim_camera(cam, target):
    """Point the camera at the subject. Local -Z is the Blender view axis."""
    try:
        import mathutils
        direction = mathutils.Vector((float(target[0]), float(target[1]), float(target[2]))) - cam.location
        if direction.length < 1e-4:
            return
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.data.clip_start = 0.05
        cam.data.clip_end = max(30.0, direction.length * 4.0)
    except Exception:
        dx = float(target[0]) - cam.location.x
        dy = float(target[1]) - cam.location.y
        dz = float(target[2]) - cam.location.z
        yaw = math.atan2(dy, dx)
        pitch = math.atan2(dz, math.hypot(dx, dy))
        cam.rotation_euler = (math.pi / 2 - pitch, 0, yaw - math.pi / 2)


def add_camera(kind, rw, rd, rh, camera=None, origin=(0, 0)):
    if camera and kind != "panorama_360":
        loc = tuple(float(x) for x in camera.get("pos", (-rw * 0.4, -rd * 0.6, rh * 0.9)))
        target = tuple(float(x) for x in camera.get("target", (rw / 2, rd / 2, rh / 3)))
        fov = float(camera.get("fovDeg", 45))
        bpy.ops.object.camera_add(location=blender_point(loc))
        cam = bpy.context.active_object
        aim_camera(cam, blender_point(target))
        try:
            # Three.js PerspectiveCamera supplies a vertical FOV; widescreen
            # Blender AUTO uses the horizontal sensor and clips tall cabinets.
            cam.data.sensor_fit = "VERTICAL"
            vertical_fov = math.radians(max(10.0, min(120.0, fov)))
            cam.data.lens = cam.data.sensor_height / (2 * math.tan(vertical_fov / 2))
        except Exception:
            pass
        bpy.context.scene.camera = cam
        return
    if kind == "panorama_360":
        loc = camera["pos"] if camera else (origin[0] + rw / 2, origin[1] + rd / 2, 1.6)
        bpy.ops.object.camera_add(location=blender_point(loc), rotation=(math.radians(90), 0, math.pi))
        cam = bpy.context.active_object
        cam.data.type = "PANO"
        if camera:
            aim_camera(cam, blender_point(camera['target']))
        if hasattr(cam.data, 'panorama_type'):
            cam.data.panorama_type = 'EQUIRECTANGULAR'
        elif hasattr(cam.data, 'cycles'):
            cam.data.cycles.panorama_type = 'EQUIRECTANGULAR'
    else:
        loc = (-rw * 0.4, -rd * 0.6, rh * 0.9)
        bpy.ops.object.camera_add(location=blender_point(loc))
        cam = bpy.context.active_object
        target = (rw / 2, rd / 2, rh / 3)
        aim_camera(cam, blender_point(target))
    bpy.context.scene.camera = cam


def _pano_dims(pano_res: str) -> Tuple[int, int]:
    """Return (width, height) for 2:1 equirectangular pano."""
    if pano_res == "8k":
        return 8192, 4096
    if pano_res == "6k":
        return 6144, 3072
    return 4096, 2048


def configure_render(kind, output_path, pano_res: str = "4k"):
    scene = bpy.context.scene
    use_cycles = (kind == "panorama_360") or os.environ.get("BLENDER_USE_CYCLES") == "1"
    if use_cycles:
        scene.render.engine = "CYCLES"
        try:
            scene.cycles.samples = 96 if kind == "panorama_360" else 128
            scene.cycles.use_denoising = True
        except Exception:
            pass
        # Phase 12 — Cycles GPU rendering. When `BLENDER_CYCLES_DEVICE=GPU`
        # we walk the available compute devices in the user's preferences
        # and enable the first vendor we recognise (OPTIX > CUDA > HIP >
        # METAL > ONEAPI). Falls back to CPU silently if none are present.
        if os.environ.get("BLENDER_CYCLES_DEVICE", "").upper() == "GPU":
            try:
                prefs = bpy.context.preferences.addons["cycles"].preferences
                for backend in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
                    try:
                        prefs.compute_device_type = backend
                    except TypeError:
                        continue
                    devices = prefs.get_devices_for_type(backend) if hasattr(prefs, "get_devices_for_type") else []
                    enabled = 0
                    for d in devices:
                        d.use = True
                        if d.type != "CPU":
                            enabled += 1
                    if enabled > 0:
                        scene.cycles.device = "GPU"
                        print(f"[lamna] cycles GPU enabled via {backend} ({enabled} device(s))")
                        break
                else:
                    print("[lamna] no Cycles GPU device available — falling back to CPU")
            except Exception as e:  # pragma: no cover - depends on host
                print(f"[lamna] Cycles GPU init failed: {e}")
    else:
        engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output_path
    if kind == "panorama_360":
        pw, ph = _pano_dims(pano_res)
        scene.render.resolution_x = pw
        scene.render.resolution_y = ph
    elif kind == "still_hd":
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
    elif kind == "still_fhd":
        scene.render.resolution_x = 1920
        scene.render.resolution_y = 1080
    elif kind == "still_4k":
        scene.render.resolution_x = 3840
        scene.render.resolution_y = 2160
    else:
        scene.render.resolution_x = 3840
        scene.render.resolution_y = 2160
    scene.render.resolution_percentage = 100
    try:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"
    except Exception:
        pass


def main():
    args = parse_args()
    with open(args.scene, "r", encoding="utf-8") as f:
        scene_data = json.load(f)
    reset_scene()
    room = (scene_data.get('rooms') or [{}])[0]
    if args.kind == 'panorama_360' and (not scene_data.get('camera') or scene_data.get('renderTrace', {}).get('camera') == 'automatic'):
        cx = (room.get('minX', 0) + room.get('width', 4000) / 2) / 1000
        cy = (room.get('minZ', 0) + room.get('depth', 3500) / 2) / 1000
        scene_data['camera'] = {'pos': (cx, cy, 1.6), 'target': (cx, cy-1, 1.6)}
    rw, rd, rh = build_scene(scene_data)
    configure_world(scene_data)
    add_default_lighting_if_empty(scene_data, rw, rd, rh)
    camera = scene_data.get('camera')
    add_camera(args.kind, rw, rd, rh, camera, (room.get('minX', 0)/1000, room.get('minZ', 0)/1000))
    os.makedirs(os.path.dirname(args.output) or ".", exist_ok=True)
    if args.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.output, compress=True)
        print(f"[blender-render] saved blend {args.output}", file=sys.stderr)
        return
    configure_render(args.kind, args.output, args.pano_resolution)
    bpy.ops.render.render(write_still=True)
    print(f"[blender-render] wrote {args.output}", file=sys.stderr)


if __name__ == "__main__":
    main()

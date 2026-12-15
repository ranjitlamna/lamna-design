"""Build Lamna's original hanging garments for the furniture catalogue."""
from copy import deepcopy
import json
from math import cos, dist, exp, pi, sin, sqrt
from pathlib import Path
import struct
import sys

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
woven_shirt = '--woven-shirt' in sys.argv
textured_wool = '--textured-wool' in sys.argv
wool_repeat = .008
weave_repeat = .0096


def material(name, color, roughness, metallic=0):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    result.use_nodes = True
    bsdf = result.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return result


linen = material('Stone linen', (.38, .34, .27), .87)
seam = material('Linen seam', (.31, .27, .22), .9)
button = material('Horn buttons', (.13, .095, .065), .43)
wood = material('Walnut hanger', (.12, .058, .027), .53)
metal = material('Satin hanger hook', (.46, .43, .37), .24, .83)


def add_linen_weave():
    size = 128
    threads = 8
    normal_pixels, roughness_pixels = [], []
    for row in range(size):
        v = 2 * pi * threads * row / size
        for column in range(size):
            u = 2 * pi * threads * column / size
            # Alternating warp and weft, on an eight-yarn, 9.6 mm repeat.
            nx, ny = .16 * sin(u) * cos(v / 2), .16 * sin(v) * cos(u / 2)
            nz = sqrt(1 - nx * nx - ny * ny)
            normal_pixels.extend((.5 + .5 * nx, .5 + .5 * ny, .5 + .5 * nz, 1))
            roughness = .86 + .045 * cos(u) * cos(v / 2) + .035 * cos(v) * cos(u / 2)
            roughness_pixels.extend((roughness, roughness, roughness, 1))

    nodes, links = linen.node_tree.nodes, linen.node_tree.links
    shader = nodes.get('Principled BSDF')
    for name, pixels in [('Linen weave normal', normal_pixels), ('Linen weave roughness', roughness_pixels)]:
        image = bpy.data.images.new(name, size, size)
        image.colorspace_settings.name = 'Non-Color'
        image.pixels.foreach_set(pixels)
        image.pack()
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        if pixels is normal_pixels:
            normal = nodes.new('ShaderNodeNormalMap')
            links.new(texture.outputs['Color'], normal.inputs['Color'])
            links.new(normal.outputs['Normal'], shader.inputs['Normal'])
        else:
            links.new(texture.outputs['Color'], shader.inputs['Roughness'])


if woven_shirt:
    add_linen_weave()


def add_wool_weave(wool):
    size = 160
    normal_pixels, roughness_pixels = [], []
    for row in range(size):
        v = 2 * pi * row / size
        for column in range(size):
            u = 2 * pi * column / size
            # The diagonal repeat modulates the warp and weft. Small slopes
            # model the compact, napped yarn surface of a tailored coat.
            twill = cos(2 * (u - v))
            nx = .095 * sin(8 * u) * (.72 + .28 * twill)
            ny = .075 * sin(8 * v) * (.72 - .28 * twill)
            nz = sqrt(1 - nx * nx - ny * ny)
            normal_pixels.extend((.5 + .5 * nx, .5 + .5 * ny, .5 + .5 * nz, 1))
            roughness = .82 + .038 * twill + .013 * cos(8 * v)
            roughness_pixels.extend((roughness, roughness, roughness, 1))

    nodes, links = wool.node_tree.nodes, wool.node_tree.links
    shader = nodes.get('Principled BSDF')
    for name, pixels in [('Wool twill normal', normal_pixels), ('Wool twill roughness', roughness_pixels)]:
        image = bpy.data.images.new(name, size, size)
        image.colorspace_settings.name = 'Non-Color'
        image.pixels.foreach_set(pixels)
        image.pack()
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        if pixels is normal_pixels:
            normal = nodes.new('ShaderNodeNormalMap')
            links.new(texture.outputs['Color'], normal.inputs['Color'])
            links.new(normal.outputs['Normal'], shader.inputs['Normal'])
        else:
            links.new(texture.outputs['Color'], shader.inputs['Roughness'])

def solid(name, vertices, faces, finish, thickness):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(finish)
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) == 4
    if thickness:
        skin = obj.modifiers.new('Cloth thickness', 'SOLIDIFY')
        skin.thickness = thickness
    return obj


def weave_uv(mesh, coordinate, repeat=weave_repeat, name='Linen yarns'):
    layer = mesh.uv_layers.new(name=name)
    for face in mesh.polygons:
        for loop_index in face.loop_indices:
            loop = mesh.loops[loop_index]
            u, v = coordinate(face, loop.vertex_index)
            layer.data[loop_index].uv = (u / repeat, v / repeat)


def seam_curve(name, points, radius, finish):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    spline = curve.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, vector in zip(spline.points, points):
        point.co = (*vector, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(finish)


def skin_rings(name, rings, thickness, finish=linen, closed=True, surface_repeat=None):
    count = len(rings[0])
    faces = [(j * count + i, j * count + (i + 1) % count,
              (j + 1) * count + (i + 1) % count, (j + 1) * count + i)
             for j in range(len(rings) - 1) for i in range(count if closed else count - 1)]
    obj = solid(name, [vertex for ring in rings for vertex in ring], faces, finish, thickness)
    if surface_repeat is not None or (woven_shirt and finish == linen):
        along, down = [], [0]
        for row, ring in enumerate(rings):
            steps = [0]
            for index in range(count):
                steps.append(steps[-1] + dist(ring[index], ring[(index + 1) % count]))
            along.append(steps)
            if row:
                down.append(down[-1] + sum(dist(a, b) for a, b in zip(rings[row - 1], ring)) / count)

        def coordinate(face, vertex_index):
            row, column = divmod(vertex_index, count)
            if column == 0 and any(index % count == count - 1 for index in face.vertices):
                column = count
            return along[row][column], down[row]

        weave_uv(obj.data, coordinate, surface_repeat or weave_repeat,
                 name='Wool yarns' if surface_repeat is not None else 'Linen yarns')


def build_cardigan():
    knit = material('Merino knit', (.205, .214, .182), .86)
    rib = material('Ribbed knit trim', (.151, .155, .13), .92)
    rows, columns = 49, 72
    panels = []
    for row in range(rows):
        t = row / (rows - 1)
        shoulder = max(0, (t - .84) / .16)
        width = (.188 + .024 * t) * (1 - shoulder) + .081 * shoulder
        opening = .21 + .55 * t ** 5
        ring = []
        for column in range(columns):
            phi = -pi / 2 + opening + (2 * pi - 2 * opening) * column / (columns - 1)
            hanging = (1 - .72 * t) * (.016 * sin(6 * phi + 2.1 * t) + .007 * sin(11 * phi - t))
            x = width * cos(phi) + .008 * sin(pi * t)
            y = (.058 + .012 * sin(pi * t) + hanging) * sin(phi)
            z = .668 * t + (1 - t) ** 4 * .011 * sin(3 * phi)
            ring.append((x, y, z))
        panels.append(ring)
    faces = [(row * columns + col, row * columns + col + 1,
              (row + 1) * columns + col + 1, (row + 1) * columns + col)
             for row in range(rows - 1) for col in range(columns - 1)]
    solid('Open cardigan', [p for ring in panels for p in ring], faces, knit, .0022)
    for index in (0, -1):
        seam_curve('Folded front edge', [ring[index] for ring in panels], .005, rib)
    seam_curve('Waist hem', panels[0], .005, rib)
    seam_curve('Collar band', panels[-1], .006, rib)

    for side in (-1, 1):
        sleeve = []
        for row in range(36):
            t = row / 35
            shoulder_join = sin(min(1, t / .22) * pi / 2)
            ring = []
            for column in range(40):
                phi = 2 * pi * column / 40
                gather = (.003 + .006 * t) * sin(5 * phi + 9 * t + side)
                radius = (.039 + .024 * shoulder_join) - .029 * t + gather
                x = side * (.149 + .120 * sin(t * pi / 2) + radius * cos(phi))
                y = (.015 + side * .011) * t + (.62 + .28 * shoulder_join) * radius * sin(phi)
                z = .552 - (.487 + .013 * side) * t + .31 * radius * cos(phi)
                ring.append((x, y, z))
            sleeve.append(ring)
        faces = [(row * 40 + col, row * 40 + (col + 1) % 40,
                  (row + 1) * 40 + (col + 1) % 40, (row + 1) * 40 + col)
                 for row in range(35) for col in range(40)]
        solid('Long knit sleeve', [p for ring in sleeve for p in ring], faces, knit, .0022)
        seam_curve('Rolled cuff', sleeve[-1] + sleeve[-1][:1], .006, rib)

    seam_curve('Walnut hanger', [(-.197, 0, .552), (0, 0, .666), (.197, 0, .552)], .012, wood)
    hook = [(0, 0, .664), (0, 0, .707)] + [
        (.022 + .022 * cos(pi - 1.61 * pi * i / 32), 0, .718 + .022 * sin(pi - 1.61 * pi * i / 32))
        for i in range(33)]
    seam_curve('Metal hanger hook', hook, .0032, metal)


def build_coat():
    wool = material('Camel wool', (.29, .167, .087), .82)
    edge = material('Topstitched wool', (.227, .118, .057), .88)
    if textured_wool:
        add_wool_weave(wool)
    surface_repeat = wool_repeat if textured_wool else None
    panels = []
    for row in range(57):
        t = row / 56
        shoulder = max(0, (t - .88) / .12)
        width = (.234 - .018 * sin(pi * t)) * (1 - shoulder) + .078 * shoulder
        opening = .065 + .65 * t ** 7 + .14 * (1 - t) ** 3
        ring = []
        for col in range(72):
            phi = -pi / 2 + opening + (2 * pi - 2 * opening) * col / 71
            folds = (1 - t) * (.013 * sin(5 * phi + 3 * t) + .006 * sin(9 * phi - 1.4 * t))
            x = width * cos(phi) + .009 * (1 - t) ** 2
            y = (.052 + .012 * sin(pi * t) + folds) * sin(phi)
            z = .883 * t + .012 * (1 - t) ** 4 * sin(3 * phi + .7)
            ring.append((x, y, z))
        panels.append(ring)
    skin_rings('Hanging wool coat body', panels, .0032, wool, closed=False, surface_repeat=surface_repeat)
    seam_curve('Coat hem', panels[0], .0026, edge)
    for side, column in ((1, 0), (-1, -1)):
        seam_curve('Topstitched front edge', [ring[column] for ring in panels], .0028, edge)
        lapel = []
        columns = 7
        for row in range(22):
            t = row / 21
            x, y, z = panels[35 + row][column]
            # Width stays positive at the two sewn ends, with a notch at the collar.
            notch = .020 * exp(-((t - .76) / .06) ** 2)
            width = .006 + .073 * sin(pi * t) ** .72 - notch
            for col in range(columns):
                u = col / (columns - 1)
                start = min(1, max(0, (u - .24) / .51))
                seam_roll = start * start * (3 - 2 * start)
                roll = sin(pi * u * .77) * sin(pi * t) ** .6 * seam_roll
                # Keep the stock coat depth so supplier fitting preserves placement.
                lapel.append((x + side * width * u,
                              y - .006 * u - .00819 * roll,
                              z - .018 * u * sin(pi * t) + .006 * u * exp(-((t - .76) / .06) ** 2)))
        faces = [(row * columns + col, row * columns + col + 1,
                  (row + 1) * columns + col + 1, (row + 1) * columns + col)
                 for row in range(21) for col in range(columns - 1)]
        if side < 0:
            faces = [tuple(reversed(face)) for face in faces]
        lapel_mesh = solid('Turned lapel', lapel, faces, wool, .0034)
        if surface_repeat:
            weave_uv(lapel_mesh.data, lambda _face, i: (lapel[i][0], lapel[i][2]), surface_repeat, name='Wool yarns')
        seam_curve('Lapel edge', lapel[columns-1::columns], .0021, edge)
        sleeve = []
        for row in range(43):
            t = row / 42
            shoulder = sin(min(1, t / .22) * pi / 2)
            ring = []
            for col in range(48):
                phi = 2 * pi * col / 48
                fold = .006 * sin(5 * phi + 7 * t + side) * sin(pi * t)
                radius = .045 + .018 * shoulder - .024 * t + fold
                ring.append((side * (.164 + .108 * sin(t * pi / 2) + radius * cos(phi)),
                             (.65 + .25 * shoulder) * radius * sin(phi) - .014 * t ** 2,
                             .744 - (.566 + side * .012) * t + .37 * radius * cos(phi)))
            sleeve.append(ring)
        skin_rings('Tapered wool sleeve', sleeve, .0034, wool, surface_repeat=surface_repeat)
        seam_curve('Cuff stitching', sleeve[-1] + sleeve[-1][:1], .0024, edge)
    for z in (.44, .53, .62):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1, location=(.031, -.066, z))
        fastening = bpy.context.object
        fastening.name = 'Horn coat button'
        fastening.scale = (.008, .003, .008)
        fastening.data.materials.append(button)
    seam_curve('Walnut hanger', [(-.197, 0, .772), (0, 0, .883), (.197, 0, .772)], .012, wood)
    hook = [(0, 0, .881), (0, 0, .935)] + [
        (.036 + .036 * cos(pi - 1.61 * pi * i / 32), 0, .935 + .036 * sin(pi - 1.61 * pi * i / 32))
        for i in range(33)]
    seam_curve('Metal hanger hook', hook, .0032, metal)


def build_pleated_skirt():
    wool = material('Olive twill', (.105, .122, .076), .83)
    thread = material('Matched waistband stitching', (.086, .102, .065), .88)
    clip = material('Brushed nickel clips', (.46, .44, .4), .33, .82)
    pad = material('Graphite clip pad', (.035, .032, .028), .62)
    add_wool_weave(wool)

    def pleat_ring(t, point_count=192):
        ring = []
        for i in range(point_count):
            theta = i * 2 * pi / point_count
            wave = 13 * theta + .19 * sin(3 * theta + pi * t) + .26 * t
            pleat = (.002 + .014 * t ** .78) * (.70 * sin(wave) + .23 * sin(2 * wave + .64))
            waist = .162 + .106 * t ** .82 - .004 * sin(pi * t)
            depth = .019 + .024 * t
            x = (waist + .40 * pleat) * cos(theta) + .008 * t ** 1.8
            y = (depth + pleat) * sin(theta) + .008 * t ** 2 * cos(2 * theta + .7)
            hem = t ** 7 * (.0042 * sin(wave) + .004 * cos(3 * theta))
            z = .71 * (1 - t) + hem + .0038 * t * cos(theta - .5)
            ring.append((x, y, z))
        return ring

    rows = [pleat_ring(i / 64) for i in range(64, -1, -1)]
    skin_rings('Pressed wool pleats', rows, .0017, wool, surface_repeat=wool_repeat)
    band = []
    for height, ease in ((.673, .0032), (.678, .0039), (.704, .0044), (.713, .0035)):
        starts_at = max(0, (.71 - height) / .71)
        ring = []
        for i, (x, y, _) in enumerate(pleat_ring(starts_at)):
            angle = i * 2 * pi / 192
            ring.append((x + ease * cos(angle), y + ease * sin(angle), height + .001 * x / .16))
        band.append(ring)
    skin_rings('Stitched waistband', band, .0034, wool, surface_repeat=wool_repeat)
    for label, ring in [('Waistband topstitch', band[1]), ('Turned hem', rows[1])]:
        seam_curve(label, ring + ring[:1], .00065, thread)

    def rounded_block(name, center, size, finish, radius):
        bpy.ops.mesh.primitive_cube_add(size=1, location=center)
        obj = bpy.context.object
        obj.name = name
        obj.dimensions = size
        obj.data.uv_layers.remove(obj.data.uv_layers.active)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bevel = obj.modifiers.new('Rounded edge', 'BEVEL')
        bevel.width = radius
        bevel.segments = 3
        bevel.harden_normals = True
        obj.data.materials.append(finish)

    rounded_block('Walnut clip hanger beam', (0, 0, .756), (.375, .026, .021), wood, .004)
    for x in (-.117, .117):
        rounded_block('Hanger clip loop', (x, 0, .753), (.027, .033, .026), clip, .003)
        for sign in (-1, 1):
            rounded_block('Clip spring jaw', (x, .018 * sign, .726), (.026, .009, .054), clip, .002)
            rounded_block('Clip pad', (x, .015 * sign, .705), (.023, .013, .015), pad, .002)
    hook = [(0, 0, .756), (0, 0, .799)] + [
        (.036 + .036 * cos(pi - 1.61 * pi * i / 32), 0, .799 + .036 * sin(pi - 1.61 * pi * i / 32))
        for i in range(33)
    ]
    seam_curve('Metal hanger hook', hook, .0032, metal)


def read_glb(path):
    data = path.read_bytes()
    json_size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + json_size]), data[20 + json_size:]


def write_glb_variant(path, model, binary_chunk):
    encoded = json.dumps(model, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 20 + len(encoded) + len(binary_chunk), len(encoded), b'JSON')
    path.write_bytes(header + encoded + binary_chunk)


def set_material_variant(model, name, original_index, selected_index):
    extension = 'KHR_materials_variants'
    model.setdefault('extensionsUsed', []).append(extension)
    model.setdefault('extensions', {})[extension] = {'variants': [{'name': name}]}
    for mesh in model['meshes']:
        for primitive in mesh['primitives']:
            if primitive.get('material') == original_index:
                primitive.setdefault('extensions', {})[extension] = {
                    'mappings': [{'material': selected_index, 'variants': [0]}],
                }


def finish_coat_export(path, textured):
    model, binary_chunk = read_glb(path)
    sheen = 'KHR_materials_sheen'
    stock_sheen = {'sheenColorFactor': [.22, .16, .11], 'sheenRoughnessFactor': .72}
    for surface in model['materials']:
        if surface['name'] in ('Camel wool', 'Topstitched wool'):
            surface.setdefault('extensions', {})[sheen] = stock_sheen
    model.setdefault('extensionsUsed', []).append(sheen)
    if not textured:
        write_glb_variant(path, model, binary_chunk)
        return
    raw_index = next(index for index, surface in enumerate(model['materials']) if surface['name'] == 'Camel wool')
    smooth_wool = model['materials'][raw_index]
    twill_wool = deepcopy(smooth_wool)
    twill_wool['name'] = 'Camel wool twill'
    del smooth_wool['normalTexture']
    del smooth_wool['pbrMetallicRoughness']['metallicRoughnessTexture']
    smooth_wool['pbrMetallicRoughness']['roughnessFactor'] = .82
    twill_index = len(model['materials'])
    model['materials'].append(twill_wool)
    set_material_variant(model, 'Wool twill', raw_index, twill_index)
    write_glb_variant(path, model, binary_chunk)

catalogue_root = Path(__file__).resolve().parents[1] / 'web/public/furniture'
root = catalogue_root
if '--output-directory' in sys.argv:
    root = Path(sys.argv[sys.argv.index('--output-directory') + 1]).resolve()
if '--skirt' in sys.argv:
    build_pleated_skirt()
    bpy.ops.export_scene.gltf(filepath=str(root / 'studio-hanging-pleated-skirt.glb'), export_format='GLB', export_apply=True)
    sys.exit(0)
if '--cardigan' in sys.argv:
    build_cardigan()
    bpy.ops.export_scene.gltf(filepath=str(root / 'studio-hanging-cardigan.glb'), export_format='GLB', export_apply=True)
    sys.exit(0)
if '--coat' in sys.argv or textured_wool:
    build_coat()
    coat = root / ('studio-hanging-wool-coat-twill.glb' if textured_wool else 'studio-hanging-wool-coat.glb')
    bpy.ops.export_scene.gltf(filepath=str(coat), export_format='GLB', export_apply=True)
    finish_coat_export(coat, textured_wool)
    sys.exit(0)


samples = 72
body = []
for row in range(45):
    t = row / 44
    # A wider chest gives way to the shaped shoulders, then the collar.
    neck = max(0, (t - .87) / .13)
    width = (.205 + .018 * sin(t * pi * .8)) * (1 - neck) + .074 * neck
    depth = (.046 + .018 * sin(t * pi)) * (1 - neck) + .048 * neck
    ring = []
    for i in range(samples):
        phi = 2 * pi * i / samples
        pinch = .011 * sin(8 * phi + 1.4 * t) + .005 * cos(13 * phi - 3 * t)
        y = (depth + pinch * (1 - .74 * t)) * sin(phi)
        # Fold lines trail down from the shoulders and soften towards the free hem.
        x_ratio = cos(phi)
        front = max(0, -sin(phi)) ** 2
        for side in (-1, 1):
            fold = x_ratio - side * (.30 + .26 * t) - .04 * (1 - t)
            amount = exp(-(((t - .60) / .24) ** 2))
            ridge = exp(-((fold / .08) ** 2)) - .58 * exp(-(((fold - side * .11) / .10) ** 2))
            y -= front * amount * (.008 + .002 * side) * ridge
        z = .64 * t + .013 * cos(4 * phi + .6) * (1 - t) ** 5
        ring.append((width * cos(phi), y, z))
    body.append(ring)
skin_rings('Linen shirt body', body, .0013)
seam_curve('Turned hem', body[0] + body[0][:1], .002, seam)
seam_curve('Collar edge', body[-1] + body[-1][:1], .0028, seam)

for side in (-1, 1):
    # The two collar leaves rest on the chest, with a raised fold at the neckline.
    collar_rows, collar_columns = 7, 9
    collar = []
    for row in range(collar_rows):
        t = row / (collar_rows - 1)
        for column in range(collar_columns):
            u = column / (collar_columns - 1)
            x = (.012 + .058 * u) * (1 - t) + (.045 + .043 * u) * t
            y = (-.048 + .027 * u) * (1 - t) + (-.070 + .006 * u) * t
            y -= .006 * sin(pi * t) * sin(pi * u)
            z = (.642 + .004 * u) * (1 - t) + (.570 + .037 * u) * t
            collar.append((side * x, y, z))
    collar_faces = [(row * collar_columns + col, row * collar_columns + col + 1,
                     (row + 1) * collar_columns + col + 1, (row + 1) * collar_columns + col)
                    for row in range(collar_rows - 1) for col in range(collar_columns - 1)]
    collar_leaf = solid('Folded collar leaf', collar, collar_faces if side > 0 else [face[::-1] for face in collar_faces], linen, .0017)
    if woven_shirt:
        weave_uv(collar_leaf.data, lambda _face, i: (collar[i][0], collar[i][2]))
    seam_curve('Collar point seam', collar[-collar_columns:], .0011, seam)

    sleeve = []
    for row in range(25):
        t = row / 24
        ring = []
        for i in range(40):
            phi = 2 * pi * i / 40
            wave = (.004 + .004 * t) * sin(5 * phi + 3.4 * t + side)
            curve = sin(pi * t)
            ring.append((side * (.181 + .092 * t + .013 * curve + (.046 + wave) * cos(phi)),
                         (.071 - .026 * t + wave) * sin(phi) + side * .010 * t ** 2,
                         .514 - (.21 + .015 * side) * t + .045 * cos(phi) + .008 * t ** 3 * sin(3 * phi)))
        sleeve.append(ring)
    if woven_shirt:
        # Extend the sleeve back into the bodice to close the shoulder opening
        # while keeping the garment's fitted catalogue envelope.
        # Lift the sleeve cap over the wooden hanger while keeping the underarm fixed.
        sleeve_root = [(side * (.148 + .036 * cos(phi)), .034 * sin(phi), .515 + .043 * cos(phi))
                       for phi in (2 * pi * i / 40 for i in range(40))]
        armhole = [[tuple(a + t * (b - a) for a, b in zip(start, end))
                    for start, end in zip(sleeve_root, sleeve[0])]
                   for t in (0, .25, .5, .75)]
        sleeve = armhole + sleeve
    skin_rings('Short sleeve', sleeve, .0012)
    seam_curve('Sleeve hem', sleeve[-1] + sleeve[-1][:1], .002, seam)

if woven_shirt:
    rows = [ring[55:62] for ring in body[29:37]]
    cloth = [(x, y - .0018, z) for row in rows for x, y, z in row]
    width = len(rows[0])
    faces = [(j * width + i, j * width + i + 1, (j + 1) * width + i + 1, (j + 1) * width + i)
             for j in range(len(rows) - 1) for i in range(width - 1)]
    pocket = solid('Linen patch pocket', cloth, faces, linen, .0009)
    weave_uv(pocket.data, lambda _face, i: (cloth[i][0], cloth[i][2]))
    edges = [cloth[-width:], cloth[::width], cloth[width - 1::width], cloth[:width]]
    for edge in edges:
        seam_curve('Pocket topstitch', [(x, y - .0007, z) for x, y, z in edge], .00065, seam)

placket = [(0, ring[54][1] - .002, ring[54][2]) for ring in body]
seam_curve('Button placket', placket, .004, seam)
for row in (9, 15, 21, 27, 33, 39):
    x, y, z = placket[row]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1, location=(x, y - .002, z))
    obj = bpy.context.object
    obj.name = 'Horn button'
    obj.scale = (.005, .0025, .005)
    obj.data.materials.append(button)

seam_curve('Walnut hanger', [(-.196, 0, .53), (0, 0, .637), (.196, 0, .53)], .011, wood)
hook = [(0, 0, .634), (0, 0, .678)] + [
    (.022 + .022 * cos(pi - 1.61 * pi * i / 32), 0, .689 + .022 * sin(pi - 1.61 * pi * i / 32))
    for i in range(33)]
seam_curve('Metal hanger hook', hook, .0032, metal)

output = root / ('studio-hanging-linen-shirt-woven.glb' if woven_shirt else 'studio-hanging-linen-shirt.glb')
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_apply=True)

if woven_shirt:
    model, binary_chunk = read_glb(output)
    material_index = next(i for i, entry in enumerate(model['materials']) if entry['name'] == linen.name)
    smooth_linen = model['materials'][material_index]
    textured_linen = deepcopy(smooth_linen)
    textured_linen['name'] = 'Textured linen with pocket'
    del smooth_linen['normalTexture']
    del smooth_linen['pbrMetallicRoughness']['metallicRoughnessTexture']
    textured_index = len(model['materials'])
    model['materials'].append(textured_linen)
    set_material_variant(model, textured_linen['name'], material_index, textured_index)
    write_glb_variant(output, model, binary_chunk)

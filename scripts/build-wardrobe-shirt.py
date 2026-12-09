"""Build Lamna's original hanging linen shirt for the furniture catalogue."""
from math import cos, exp, pi, sin
from pathlib import Path
import sys

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)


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


def skin_rings(name, rings, thickness, finish=linen, closed=True):
    count = len(rings[0])
    faces = [(j * count + i, j * count + (i + 1) % count,
              (j + 1) * count + (i + 1) % count, (j + 1) * count + i)
             for j in range(len(rings) - 1) for i in range(count if closed else count - 1)]
    solid(name, [vertex for ring in rings for vertex in ring], faces, finish, thickness)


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
    skin_rings('Hanging wool coat body', panels, .0032, wool, closed=False)
    seam_curve('Coat hem', panels[0], .0026, edge)
    for side, column in ((1, 0), (-1, -1)):
        seam_curve('Topstitched front edge', [ring[column] for ring in panels], .0028, edge)
        lapel = []
        for row in range(25):
            t = row / 24
            x, y, z = panels[34 + round(22 * t)][column]
            spread = .064 * sin(pi * t) ** .8
            lapel.extend([(x, y, z), (x + side * spread, y - .012 * sin(pi * t), z - .017 * sin(pi * t))])
        faces = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(24)]
        solid('Turned lapel', lapel, faces, wool, .0034)
        seam_curve('Lapel edge', lapel[1::2], .0021, edge)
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
        skin_rings('Tapered wool sleeve', sleeve, .0034, wool)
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


root = Path(__file__).resolve().parents[1] / 'web/public/furniture'
if '--output-directory' in sys.argv:
    root = Path(sys.argv[sys.argv.index('--output-directory') + 1]).resolve()
if '--cardigan' in sys.argv:
    build_cardigan()
    bpy.ops.export_scene.gltf(filepath=str(root / 'studio-hanging-cardigan.glb'), export_format='GLB', export_apply=True)
    sys.exit(0)
if '--coat' in sys.argv:
    build_coat()
    bpy.ops.export_scene.gltf(filepath=str(root / 'studio-hanging-wool-coat.glb'), export_format='GLB', export_apply=True)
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
    solid('Folded collar leaf', collar, collar_faces if side > 0 else [face[::-1] for face in collar_faces], linen, .0017)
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
    skin_rings('Short sleeve', sleeve, .0012)
    seam_curve('Sleeve hem', sleeve[-1] + sleeve[-1][:1], .002, seam)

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

output = root / 'studio-hanging-linen-shirt.glb'
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_apply=True)

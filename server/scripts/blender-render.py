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
import hashlib
import json
import math
import os
import re
import sys
from array import array
from functools import lru_cache
from typing import Tuple

import bpy  # type: ignore  (provided by Blender runtime)
from mathutils import Matrix, Quaternion, Vector


TIME_OF_DAY_PRESETS = {
    "dawn":  {"azimuthDeg":  90, "elevationDeg": 10, "strength": 2.0,
              "color": "#ffd0a0", "hdriStrength": 0.4, "exposure": -0.5},
    "noon":  {"azimuthDeg": 135, "elevationDeg": 60, "strength": 6.0,
              "color": "#ffffff", "hdriStrength": 1.0, "exposure":  0.0},
    "dusk":  {"azimuthDeg": 270, "elevationDeg": 12, "strength": 2.5,
              "color": "#ffb070", "hdriStrength": 0.5, "exposure": -0.3},
    "night": {"azimuthDeg": 315, "elevationDeg": 24, "strength": 0.0,
              "color": "#5070b0", "hdriStrength": 0.035, "exposure": -1.0},
}


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument('--probe-cycles-device', action='store_true')
    p.add_argument('--gpu-memory-retry', action='store_true')
    p.add_argument("--scene")
    p.add_argument("--output")
    p.add_argument("--kind", default="still_4k")
    p.add_argument('--still-format', choices=('landscape', 'portrait', 'square'), default='landscape')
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
    p.add_argument("--capture-shot-blend")
    p.add_argument("--capture-shot-exr")
    args = p.parse_args(argv)
    if not args.probe_cycles_device and not (args.scene and args.output):
        p.error('--scene and --output are required to render')
    return args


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


@lru_cache(maxsize=128)
def fixture_temperature_rgb(kelvin):
    probe = bpy.data.lights.new('Fixture temperature sample', 'POINT')
    try:
        if not hasattr(probe, 'temperature_color'):
            return None
        probe.temperature = kelvin
        probe.use_temperature = True
        chromaticity = tuple(probe.temperature_color)
        peak = max(chromaticity)
        return tuple(channel / peak for channel in chromaticity)
    finally:
        bpy.data.lights.remove(probe)


def fixture_rgb(color, kelvin=None):
    return (fixture_temperature_rgb(kelvin) if kelvin is not None else None) or hex_to_rgba(color)[:3]


def fixture_luminance(rgb):
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]


def set_fixture_output(light, color, power, normalize_lumens=False, kelvin=None, *, tint=None):
    rgb = fixture_rgb(color, kelvin)
    if tint is not None:
        rgb = tuple(channel * tint_channel for channel, tint_channel in zip(rgb, hex_to_rgba(tint)))
    light.color = rgb
    # Blender power is radiometric. Compensate the luminance of the linear
    # RGB tint when a designer specified photometric output in lumens.
    luminance = fixture_luminance(rgb)
    light.energy = power / max(.05, luminance) if normalize_lumens else power
    if normalize_lumens and power > 0:
        # Preserve the dimmed photometric weight before any spotlight or IES gain.
        light['lamna_white_balance_weight'] = power


def apply_render_white_balance(view, lighting, is_night):
    if not hasattr(view, 'use_white_balance'):
        return
    manual_temperature = lighting.get('whiteBalanceKelvin')
    view.use_white_balance = manual_temperature is not None or is_night
    if not view.use_white_balance:
        return
    view.white_balance_temperature = manual_temperature if manual_temperature is not None else 4100
    view.white_balance_tint = lighting.get('whiteBalanceTint', 10)
    if manual_temperature is not None or not hasattr(view, 'white_balance_whitepoint'):
        return
    illuminant = Vector((0, 0, 0))
    total_weight = 0.0
    for obj in bpy.context.scene.objects:
        if obj.hide_render:
            continue
        source = obj.data if obj.type == 'LIGHT' else obj
        weight = source.get('lamna_white_balance_weight', 0)
        if weight <= 0:
            continue
        radiance = Vector(source.color if obj.type == 'LIGHT' else source['lamna_fixture_rgb'])
        luminance = radiance.dot(Vector((.2126, .7152, .0722)))
        illuminant += radiance * (weight / max(.05, luminance))
        total_weight += weight
    if total_weight > 0:
        # Explicit RGB accents stay out of the illuminant estimate. Retaining
        # some of the cast lets warm fixtures and cool exteriors coexist.
        warmth = lighting.get('fixtureWarmthPercent', 15) / 100
        view.white_balance_whitepoint = (illuminant / total_weight).lerp(Vector((1, 1, 1)), warmth)


def normalize_spotlight_power(light):
    # Both Blender engines attenuate point-light power outside the cone.
    # The feather transmits half its portion of the cone's solid angle.
    solid_angle = 2 * math.pi * (1 - math.cos(light.spot_size / 2)) * (1 - light.spot_blend / 2)
    if solid_angle > 0:
        light.energy *= 4 * math.pi / solid_angle


material_cache = {}
cabinet_data_images = {}
roughness_map_means = {}
catalogue_photo_bounds_cache = {}
SHEER_FABRIC_PASS = 'Sheer fabric'
CURTAIN_WEAVE_UV = 'Curtain weave metres'
CURTAIN_HEM_UV = 'Curtain hem distances'
LINEN_WEAVE_UV = 'Linen weave'
TRAVERTINE_HEIGHT_MAP = 'travertine-recovered-height.png'
TRAVERTINE_RELIEF_METRES = .000133
MARBLE_MAPS = {
    'beige travertine': 'travertine-beige',
    'white marble': 'marble-white',
    'black marble': 'marble-black',
    'grey marble': 'marble-grey',
    'gray marble': 'marble-grey',
}

def diamond_wool_color(nodes, links, coordinates, pile_color):
    # Dye the pile in rug-local metres, independently of the fibre image repeat.
    def math_node(operation, first, second):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        links.new(first, node.inputs[0])
        if isinstance(second, (float, int)):
            node.inputs[1].default_value = second
        else:
            links.new(second, node.inputs[1])
        return node.outputs[0]

    axes = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coordinates, axes.inputs[0])
    x, y = axes.outputs['X'], axes.outputs['Y']
    diagonal_a = math_node('DIVIDE', math_node('ADD', x, y), .72)
    diagonal_b = math_node('DIVIDE', math_node('SUBTRACT', x, y), .72)
    distance = math_node('MINIMUM', math_node('PINGPONG', diagonal_a, .5),
                         math_node('PINGPONG', diagonal_b, .5))
    dye = nodes.new('ShaderNodeMapRange')
    dye.label = 'Two-dye woven diamond'
    dye.interpolation_type = 'SMOOTHSTEP'
    dye.inputs['From Min'].default_value = .012
    dye.inputs['From Max'].default_value = .028
    dye.inputs['To Min'].default_value = .68
    dye.inputs['To Max'].default_value = 1.025
    links.new(distance, dye.inputs['Value'])
    color = nodes.new('ShaderNodeVectorMath')
    color.operation = 'SCALE'
    links.new(pile_color, color.inputs[0])
    links.new(dye.outputs['Result'], color.inputs['Scale'])
    return color.outputs['Vector']


def surface_map(mat, filename, coordinates, box_projection=False, color_space='Non-Color'):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'surfaces', filename)
    image = bpy.data.images.load(path, check_existing=True)
    image.colorspace_settings.name = color_space
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    if box_projection:
        tex.projection = 'BOX'
        tex.projection_blend = 0.12
    mat.node_tree.links.new(coordinates, tex.inputs['Vector'])
    return tex.outputs['Color']


def stone_coordinates(mat, panel_uv, rotation, repeat, slab_top=None, photo_plan=False, smooth_return=False):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    if panel_uv:
        # The panel UVs already include each side's physical repeat, offsets and rotation.
        return nodes.new('ShaderNodeTexCoord').outputs['UV']
    geometry = nodes.new('ShaderNodeNewGeometry')
    position = geometry.outputs['Position']
    if slab_top is not None:
        # Unfold the exposed return into the slab plane. Rotating a box projection
        # by 90 degrees collapses the grain along one of its vertical edges.
        separate = nodes.new('ShaderNodeSeparateXYZ')
        links.new(position, separate.inputs[0])
        depth = nodes.new('ShaderNodeMath')
        depth.operation = 'SUBTRACT'
        depth.inputs[0].default_value = slab_top
        links.new(separate.outputs['Z'], depth.inputs[1])
        return_offset = nodes.new('ShaderNodeVectorMath')
        return_offset.operation = 'SCALE'
        # A bullnose is smooth across its bevel segments, not a set of stone facets.
        links.new(geometry.outputs['Normal' if smooth_return else 'True Normal'], return_offset.inputs[0])
        links.new(depth.outputs[0], return_offset.inputs['Scale'])
        unfolded = nodes.new('ShaderNodeVectorMath')
        unfolded.operation = 'ADD'
        links.new(position, unfolded.inputs[0])
        links.new(return_offset.outputs[0], unfolded.inputs[1])
        position = unfolded.outputs[0]
    if photo_plan:
        plan = nodes.new('ShaderNodeVectorMath')
        plan.operation = 'MULTIPLY'
        plan.inputs[1].default_value = (1, -1, 1)
        links.new(position, plan.inputs[0])
        position = plan.outputs[0]
    if rotation:
        rotate = nodes.new('ShaderNodeVectorRotate')
        rotate.rotation_type = 'Z_AXIS'
        # Positive plan depth runs along negative Blender Y.
        rotate.inputs['Angle'].default_value = math.radians(-rotation if photo_plan else rotation)
        links.new(position, rotate.inputs['Vector'])
        position = rotate.outputs['Vector']
    if repeat != (1000, 1000):
        scale = nodes.new('ShaderNodeVectorMath')
        scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = (1000 / repeat[0], 1000 / repeat[1], 1)
        links.new(position, scale.inputs[0])
        position = scale.outputs[0]
    return position


def tint_albedo(nodes, links, albedo, tint):
    if not tint or tint.lower() == '#ffffff':
        return albedo
    color_filter = nodes.new('ShaderNodeVectorMath')
    color_filter.operation = 'MULTIPLY'
    color_filter.inputs[1].default_value = hex_to_rgba(tint)[:3]
    links.new(albedo, color_filter.inputs[0])
    return color_filter.outputs[0]


def material_with_albedo_filter(original, tint):
    key = ('albedo-filter', original.name, tint)
    if key in material_cache:
        return material_cache[key]
    material = original.copy()
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes.get('Principled BSDF').inputs['Base Color']
    if base.is_linked:
        links.new(tint_albedo(nodes, links, base.links[0].from_socket, tint), base)
    else:
        filter_color = hex_to_rgba(tint)
        color = base.default_value
        base.default_value = tuple(color[i] * filter_color[i] for i in range(3)) + (color[3],)
    material_cache[key] = material
    return material


def apply_marble_maps(mat, shader, prefix, roughness, position, box_projection, tint=None, relief_percent=100):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    # One repeat represents one metre. World coordinates align the veins on
    # adjoining pieces and avoid stretching a slab photo across a narrow edge.
    albedo = surface_map(mat, prefix + '-color.jpg', position, box_projection, 'sRGB')
    if prefix == 'marble-black':
        # Keep the veins below the broad pale highlights of polished white stone.
        shade = nodes.new('ShaderNodeMixRGB')
        shade.inputs[0].default_value = .56
        shade.inputs[1].default_value = hex_to_rgba('#1b1b1c')
        links.new(albedo, shade.inputs[2])
        albedo = shade.outputs[0]
    links.new(tint_albedo(nodes, links, albedo, tint), shader.inputs['Base Color'])
    polish = nodes.new('ShaderNodeMapRange')
    # The stock scans have different average roughness values. Centre each
    # around the selected finish so a honed white stone does not read polished.
    scan_mean = {'marble-white': .116, 'marble-grey': .066, 'marble-black': .366, 'travertine-beige': .026}[prefix]
    spread = .65 * min(roughness, 1 - roughness)
    polish.inputs['To Min'].default_value = roughness - scan_mean * spread
    polish.inputs['To Max'].default_value = roughness + (1 - scan_mean) * spread
    links.new(surface_map(mat, prefix + '-roughness.jpg', position, box_projection), polish.inputs['Value'])
    links.new(polish.outputs[0], shader.inputs['Roughness'])
    relief = nodes.new('ShaderNodeBump')
    if prefix == 'travertine-beige':
        # The source displacement JPEG is nearly flat. Reconstruct its height
        # from the companion normal field at the stock 1.2 m sample scale.
        height_map, distance, strength = TRAVERTINE_HEIGHT_MAP, TRAVERTINE_RELIEF_METRES, 1
    else:
        height_map, distance, strength = prefix + '-height.jpg', .00024, .3
    relief.inputs['Distance'].default_value = distance * relief_percent / 100
    relief.inputs['Strength'].default_value = strength
    links.new(surface_map(mat, height_map, position, box_projection), relief.inputs['Height'])
    links.new(relief.outputs['Normal'], shader.inputs['Normal'])


def map_linen_uvs(mesh, vertices, cols, rows, width_mm, curtain, length_mm=None):
    fabric = mesh.uv_layers.new(name='Fabric')
    weave = mesh.uv_layers.new(name=CURTAIN_WEAVE_UV if curtain else LINEN_WEAVE_UV)
    skin_size = rows * cols
    if curtain:
        hem = mesh.uv_layers.new(name=CURTAIN_HEM_UV)
        across = []
        down = [[0.0] * cols for _ in range(rows)]
        for r in range(rows):
            distances = [0.0]
            for c in range(cols):
                i = r*cols + c
                if c:
                    distances.append(distances[-1] + math.dist(vertices[i-1], vertices[i]))
                if r:
                    down[r][c] = down[r-1][c] + math.dist(vertices[i-cols], vertices[i])
            across.append(distances)
        width_mm = max(1, 1000 * sum(row[-1] for row in across) / rows)
    elif length_mm:
        # Follow the upper skin's material coordinates. The lower skin uses
        # the same chart so the weave does not drift across the sewn edge.
        widths = [0.0] * cols
        fall = [0.0] * skin_size
        for r in range(rows):
            for c in range(cols):
                i = r * cols + c
                if c:
                    widths[c] += math.dist(vertices[i-1], vertices[i])
                if r:
                    fall[i] = fall[i-cols] + math.dist(vertices[i-cols], vertices[i])
        # Use common column positions so the chart cannot fold over when
        # adjacent rows have very different widths at a tightly draped edge.
        run = [0.0] * cols
        for c in range(1, cols):
            run[c] = run[c-1] + widths[c] / rows
    for loop in mesh.loops:
        r, c = divmod(loop.vertex_index % skin_size, cols)
        u = c / (cols - 1)
        if curtain:
            # Preserve physical texel density through folds. Keep the original
            # normalized chart for the hem, which owns different boundaries.
            travelled, span = across[r][c], across[r][-1]
            u = travelled / span if span > 0 else u
            fall = down[r][c]
            weave.data[loop.index].uv = (travelled - span/2, fall)
            # Edge widths are sewn into the cloth and follow the draped surface.
            hem.data[loop.index].uv = (min(travelled, span - travelled), min(fall, down[-1][c] - fall))
        elif length_mm:
            i = r * cols + c
            # Centre each surface-distance chart on the original fabric.
            # Keep the separate Fabric UVs for stripes and end details.
            weave.data[loop.index].uv = (
                .5 + (run[c] - run[-1]/2) * 1000 / width_mm,
                .5 + (fall[i] - fall[(rows-1)*cols + c]/2) * 1000 / length_mm,
            )
        else:
            weave.data[loop.index].uv = (u, r / (rows - 1))
        fabric.data[loop.index].uv = (u, r / (rows - 1))
    if not curtain and length_mm and len(vertices) == 2 * skin_size:
        # Sewn strips need two texture axes. Preserve the original fabric
        # layout for sewn bands and unwrap only the hem's weave separately.
        borders = (
            list(range(cols)),
            [r * cols + cols - 1 for r in range(rows)],
            [(rows - 1) * cols + c for c in range(cols - 1, -1, -1)],
            [r * cols for r in range(rows - 1, -1, -1)],
        )
        along = {}
        distance = 0
        for border in borders:
            for a, b in zip(border, border[1:]):
                step = math.dist(vertices[a], vertices[b])
                along[frozenset((a,b))] = {a: distance, b: distance + step}
                distance += step
        for face in mesh.polygons:
            indices = list(face.vertices)
            if max(indices) < skin_size or min(indices) >= skin_size:
                continue
            segment = along.get(frozenset(index % skin_size for index in indices))
            if segment is None:
                continue
            for i in face.loop_indices:
                index = mesh.loops[i].vertex_index
                top = index % skin_size
                drop = math.dist(vertices[index], vertices[top])
                weave.data[i].uv = (segment[top] * 1000 / width_mm, drop * 1000 / length_mm)
    mesh.uv_layers.active = fabric
    fabric.active_render = True
    return width_mm


def add_linen_edges(obj, geometry, kind, color):
    """Follow the fitted cloth, including where a placed throw passes over an armrest."""
    cols, rows = geometry.get('columns'), geometry.get('rows')
    if not cols or not rows or kind not in ('throw', 'cushion', 'pillow', 'duvet', 'quilt'):
        return
    vertices = obj.data.vertices
    yarn = bpy.data.curves.new(obj.name + '-sewing', 'CURVE')
    yarn.dimensions = '3D'
    yarn.bevel_depth = {'cushion': .0015, 'pillow': .0009}.get(kind, .0011)
    yarn.bevel_resolution = 1

    def strand(points, closed=False):
        spline = yarn.splines.new('POLY')
        spline.points.add(len(points)-1)
        for point, coord in zip(spline.points, points):
            point.co = (*coord, 1)
        spline.use_cyclic_u = closed
        return spline

    # The throw mesh already bends along the room floor. Curve control points
    # still need contact of their own because the tassels extend past that mesh.
    floor = -obj.location.z + yarn.bevel_depth

    def lay_segment(start, span, fallback):
        end = start + span
        if end.z >= floor:
            return end
        rise = floor - start.z
        along = math.sqrt(max(0, span.length_squared - rise * rise))
        direction = Vector((span.x, span.y, 0))
        if direction.length_squared < 1e-12:
            direction = fallback
        end = start + direction.normalized() * along
        end.z = floor
        return end

    if kind != 'throw':
        border = (list(range(cols)) + [i*cols+cols-1 for i in range(1, rows)]
                  + list(range(rows*cols-2, (rows-1)*cols-1, -1))
                  + [i*cols for i in range(rows-2, 0, -1)])
        # The stitching follows the seam between the front and reverse faces.
        strand([(vertices[i].co + vertices[i+rows*cols].co)/2 for i in border], True)
        if kind in ('duvet', 'quilt') and cols >= 16 and rows >= 16:
            # Sew the top face just inside the turned hem. Use the fitted
            # vertices so the seam bends with the fabric at the mattress edge.
            inset = 4
            left, right = inset, cols - 1 - inset
            head, foot = inset, rows - 1 - inset
            hem = ([head*cols+c for c in range(left, right)]
                   + [r*cols+right for r in range(head, foot)]
                   + [foot*cols+c for c in range(right, left, -1)]
                   + [r*cols+left for r in range(foot, head, -1)])
            points = []
            for index in hem:
                vertex = vertices[index]
                point = vertex.co + vertex.normal * .0007
                points.append(point)
            seam = strand(points, True)
            for point in seam.points:
                point.radius = .57
    else:
        for row, inside in [(0, 1), (rows-1, rows-2)]:
            for col in range(cols-1):
                i, j = row*cols+col, inside*cols+col
                a, b = vertices[i].co, vertices[i+1].co
                length = (b-a).length
                count = max(1, round(length/.008))
                for n in range(count):
                    t = (n+.5)/count
                    root = a.lerp(b, t)
                    outward = root - vertices[j].co.lerp(vertices[j+1].co, t)
                    if outward.length < 1e-6:
                        continue
                    outward.normalize()
                    wave = math.sin((col+t)*1.73+row)
                    reach = .027+.006*wave
                    across = (b-a).normalized()
                    mid = root + outward*reach*.55 + across*.0017*wave
                    tip = root + outward*reach + across*.003*wave
                    # A tassel climbing over a ridge falls back under gravity.
                    tip.z = min(tip.z, mid.z+.001) - .0025
                    if root.z >= floor and min(mid.z, tip.z) < floor:
                        ival = tip - mid
                        edge = Vector((b.y - a.y, a.x - b.x, 0))
                        mid = lay_segment(root, mid - root, edge)
                        tip = lay_segment(mid, ival, edge)
                    spline = strand([root, mid, tip])
                    spline.points[-1].radius = .48
    detail = bpy.data.objects.new(yarn.name, yarn)
    bpy.context.collection.objects.link(detail)
    detail.parent = obj
    yarn.materials.append(make_pbr_material(yarn.name, color, .91, sheen=.42))


def add_rug_stitches(name, part, w, d, h, location):
    """One yarn object per rug. Lay whipstitches across the bound selvedge in metres."""
    thread = bpy.data.curves.new(name + '-overcast', 'CURVE')
    thread.dimensions = '3D'
    thread.bevel_depth = min(.00065, h / 7)
    thread.bevel_resolution = 1
    if part['shape'] == 'cylinder':
        segments = 128
        path = [(w/2*math.cos(i*math.tau/segments), d/2*math.sin(i*math.tau/segments)) for i in range(segments)]
    else:
        path = [(-w/2,-d/2), (w/2,-d/2), (w/2,d/2), (-w/2,d/2)]
    band = min(.009, w*.02, d*.02)
    for start, end in zip(path, path[1:]+path[:1]):
        dx, dy = end[0]-start[0], end[1]-start[1]
        length = math.hypot(dx, dy)
        if length <= 0:
            continue
        tx, ty = dx/length, dy/length
        nx, ny = -ty, tx
        count = max(1, round(length/.006))
        for i in range(count):
            fraction = (i+.5)/count
            x, y = start[0]+fraction*dx, start[1]+fraction*dy
            points = [(x,y,-h*.28,1), (x,y,h*.32,1),
                      (x+.001*nx,y+.001*ny,h/2+.00025,1),
                      (x+band*nx+.0015*tx,y+band*ny+.0015*ty,h/2,1)]
            spline = thread.splines.new('POLY')
            spline.points.add(len(points)-1)
            for point, coord in zip(spline.points, points):
                point.co = coord
    obj = bpy.data.objects.new(thread.name, thread)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(location)
    obj.rotation_euler.z = part['yaw']
    thread.materials.append(make_pbr_material(thread.name, part['color'], .89, sheen=.3))


def fabric_pore_visibility(nodes, links, open_area):
    """Overlap of circular pore openings as an oblique ray crosses the weave."""
    geometry = nodes.new('ShaderNodeNewGeometry')
    incidence = nodes.new('ShaderNodeVectorMath')
    incidence.operation = 'DOT_PRODUCT'
    links.new(geometry.outputs['Normal'], incidence.inputs[0])
    links.new(geometry.outputs['Incoming'], incidence.inputs[1])

    def scalar(operation, first, second=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        if isinstance(first, (int, float)):
            node.inputs[0].default_value = first
        else:
            links.new(first, node.inputs[0])
        if isinstance(second, (int, float)):
            node.inputs[1].default_value = second
        elif second is not None:
            links.new(second, node.inputs[1])
        return node.outputs[0]

    cosine = scalar('MINIMUM', scalar('ABSOLUTE', incidence.outputs['Value']), 1)
    angle = scalar('ARCCOSINE', scalar('MAXIMUM', cosine, .001))
    # At fixed pitch, pore diameter scales with the square root of its area.
    # Retain the calibrated thickness ratio of .28 at .28 open area.
    diameter = scalar('SQRT', scalar('MAXIMUM', open_area, .000001))
    thickness_ratio = scalar('DIVIDE', .28 * math.sqrt(.28), diameter)
    # Bound the offset to the point where the aperture overlap reaches zero.
    shift = scalar('MINIMUM', scalar('MULTIPLY', scalar('TANGENT', angle), thickness_ratio), 1)
    arc = scalar('ARCCOSINE', shift)
    chord = scalar('MULTIPLY', shift, scalar('SINE', arc))
    return scalar('MULTIPLY', scalar('SUBTRACT', arc, chord), 2 / math.pi)


WALNUT_VENEER_STOCK = {
    'walnut veneer': 'walnut-veneer-scan',
    'smoked walnut veneer': 'smoked-walnut-veneer-scan',
}
WALNUT_VENEER_FINISHES = tuple(WALNUT_VENEER_STOCK.values())
CABINET_VENEER_SCANS = ('horizontal-oak-front', 'long-grain-oak-front', *WALNUT_VENEER_FINISHES)

RUG_MAPPED_SURFACES = {
    'rug-chevron-weave': ('chevron-weave.png', .112),
    'rug-scanned-wool': ('wool-rug-color.png', 1.7),
    'rug-diamond-wool': ('wool-rug-color.png', 1.7),
}


# Room-temperature optical constants fitted to D65/1931 linear RGB.
# Querry Cu70Zn30, Karlsson-Ribbing austenitic stainless, Johnson-Christy Cr.
CONDUCTOR_IOR = {
    'brass': ((.438, .522, 1.124), (4.122, 2.664, 1.810)),
    # Cu90Zn10, Querry (1985), integrated with D65 and the 1931 2-degree observer.
    'commercial-bronze': ((.236, .578, 1.032), (4.614, 2.360, 1.888)),
    'stainless': ((2.406, 2.020, 1.652), (4.184, 3.640, 3.068)),
    'chromium': ((3.246, 3.114, 2.286), (3.288, 3.336, 3.116)),
}


def apply_conductor_optics(material, surface, kind):
    if not hasattr(bpy.types, 'ShaderNodeBsdfMetallic'):
        return
    nodes, links = material.node_tree.nodes, material.node_tree.links
    conductor = nodes.new('ShaderNodeBsdfMetallic')
    conductor.fresnel_type = 'PHYSICAL_CONDUCTOR'
    conductor.distribution = surface.distribution
    ior, extinction = CONDUCTOR_IOR[kind]
    conductor.inputs['IOR'].default_value = ior
    conductor.inputs['Extinction'].default_value = extinction
    anisotropy = surface.inputs.get('Anisotropic') or surface.inputs.get('Anisotropic IOR Level')
    for old, new in ((surface.inputs['Roughness'], conductor.inputs['Roughness']),
                     (anisotropy, conductor.inputs['Anisotropy']),
                     (surface.inputs['Anisotropic Rotation'], conductor.inputs['Rotation'])):
        if old is None:
            continue
        if old.is_linked:
            links.new(old.links[0].from_socket, new)
        else:
            new.default_value = old.default_value
    for name in ('Normal', 'Tangent'):
        socket = surface.inputs[name]
        if socket.is_linked:
            links.new(socket.links[0].from_socket, conductor.inputs[name])
    links.new(conductor.outputs['BSDF'], nodes.get('Material Output').inputs['Surface'])


def centered_roughness_map_range(image, target, bounds):
    import numpy as np

    # Roughness maps are data. Use the green channel, as in the shader.
    if image.name not in roughness_map_means:
        values = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(values)
        roughness_map_means[image.name] = float(values[1::image.channels].mean(dtype=np.float64))
    mean = roughness_map_means[image.name]
    span = min(bounds[1] - bounds[0], target / max(mean, 1e-6),
               (1 - target) / max(1 - mean, 1e-6))
    return target - mean * span, target + (1 - mean) * span


def make_pbr_material(name: str, color_hex: str, roughness: float = 0.55, metallic: float = 0.0, albedo_path=None, finish='', plan_mapping=False, plan_rotation=0, plan_repeat=(1000, 1000), sheen=0, emission=0, curtain_fabric='linen', clearcoat=0, repeat_bounds=None, panel_uv=False, slab_top=None, surface_relief=None, mirror_photo=False, smooth_slab_return=False, cabinet_roughness=None, cabinet_normal=None, cabinet_roughness_range=None, photo_uv_map=None, brush_yaw=None, surface_tint=None, stone_relief_percent=100, veneer_roughness_override=False, plaster_variation_percent=100, curtain_yarn_width_percent=100, subsurface_mm=0, coat_roughness=None, rug_texture_scale_percent=100, coat_follows_base_normal=False, preserve_box_cap=False, center_mapped_roughness=False, cabinet_metalness=None):
    cabinet_roughness_range = tuple(cabinet_roughness_range) if cabinet_roughness and cabinet_roughness_range else None
    key = (color_hex, roughness, metallic, albedo_path, finish, plan_mapping, plan_rotation, plan_repeat, sheen, emission, curtain_fabric, clearcoat, repeat_bounds, panel_uv, slab_top, surface_relief, mirror_photo, smooth_slab_return, cabinet_roughness, cabinet_normal, cabinet_roughness_range, photo_uv_map, brush_yaw, surface_tint, stone_relief_percent, veneer_roughness_override, plaster_variation_percent, curtain_yarn_width_percent, subsurface_mm, coat_roughness, rug_texture_scale_percent, coat_follows_base_normal, preserve_box_cap, center_mapped_roughness, cabinet_metalness)
    if key in material_cache:
        return material_cache[key]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
        if emission:
            mat['lamna_fixture_emission'] = True
            bsdf.inputs["Emission Color"].default_value = hex_to_rgba(color_hex)
            bsdf.inputs["Emission Strength"].default_value = emission
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = metallic
        if sheen:
            bsdf.inputs["Sheen Weight"].default_value = sheen
        if clearcoat:
            bsdf.inputs["Coat Weight"].default_value = clearcoat
            bsdf.inputs["Coat Roughness"].default_value = roughness * .7 if coat_roughness is None else coat_roughness
        if subsurface_mm and bpy.context.scene.render.engine == 'CYCLES':
            # The scene is in metres. The saved length controls diffusion through
            # the stone's diffuse lobe without changing its surface reflection.
            bsdf.inputs['Subsurface Weight'].default_value = 1
            bsdf.inputs['Subsurface Scale'].default_value = subsurface_mm / 1000
            bsdf.inputs['Subsurface Radius'].default_value = (1, .75, .5)
        if finish == 'appliance-enamel':
            bsdf.inputs['Coat Weight'].default_value = .35
            bsdf.inputs['Coat Roughness'].default_value = .18
        if finish == 'brushed-steel':
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coords = nodes.new('ShaderNodeTexCoord')
            brush = nodes.new('ShaderNodeVectorMath')
            brush.operation = 'MULTIPLY'
            # The meshes have their scale baked. Use metre-based coordinates so
            # a handle and a door have the same grain pitch after resizing.
            position = coords.outputs['Object']
            brush_axis = (0, 0, 1)
            brush.inputs[1].default_value = (3100, 3100, 18)
            if brush_yaw is not None:
                # Box transforms bake -yaw into the mesh. Recover the pull's
                # stock axes for roughness, and use its world-space long axis for the lobe.
                stock = nodes.new('ShaderNodeVectorRotate')
                stock.rotation_type = 'AXIS_ANGLE'
                stock.inputs['Axis'].default_value = (0, 0, 1)
                stock.inputs['Angle'].default_value = brush_yaw
                links.new(position, stock.inputs['Vector'])
                position = stock.outputs['Vector']
                brush.inputs[1].default_value = (18, 3100, 3100)
                brush_axis = (math.cos(brush_yaw), -math.sin(brush_yaw), 0)
            links.new(position, brush.inputs[0])
            noise = nodes.new('ShaderNodeTexNoise')
            noise.inputs['Scale'].default_value = 1
            noise.inputs['Detail'].default_value = 0
            links.new(brush.outputs[0], noise.inputs['Vector'])
            variation = nodes.new('ShaderNodeMapRange')
            variation.inputs['To Min'].default_value = roughness * .91
            variation.inputs['To Max'].default_value = min(1, roughness * 1.09)
            links.new(noise.outputs['Fac'], variation.inputs['Value'])
            links.new(variation.outputs[0], bsdf.inputs['Roughness'])
            anisotropy = bsdf.inputs.get('Anisotropic') or bsdf.inputs.get('Anisotropic IOR Level')
            if anisotropy:
                # The brush direction projects into the surface. Its tangent
                # degenerates on end caps, where there is no in-plane brush axis.
                across = nodes.new('ShaderNodeVectorMath')
                across.operation = 'CROSS_PRODUCT'
                across.inputs[1].default_value = brush_axis
                links.new(nodes.new('ShaderNodeNewGeometry').outputs['Normal'], across.inputs[0])
                links.new(across.outputs['Vector'], bsdf.inputs['Tangent'])
                bsdf.inputs['Anisotropic Rotation'].default_value = .25
                projection = nodes.new('ShaderNodeVectorMath')
                projection.operation = 'LENGTH'
                links.new(across.outputs['Vector'], projection.inputs[0])
                strength = nodes.new('ShaderNodeMath')
                strength.operation = 'MULTIPLY'
                strength.inputs[1].default_value = .62
                links.new(projection.outputs['Value'], strength.inputs[0])
                links.new(strength.outputs['Value'], anisotropy)
        if finish == 'circular-brushed-stainless':
            anisotropy = bsdf.inputs.get('Anisotropic') or bsdf.inputs.get('Anisotropic IOR Level')
            if anisotropy:
                nodes, links = mat.node_tree.nodes, mat.node_tree.links
                tangent = nodes.new('ShaderNodeTangent')
                tangent.direction_type = 'RADIAL'
                tangent.axis = 'Z'
                links.new(tangent.outputs[0], bsdf.inputs['Tangent'])
                anisotropy.default_value = .32
        if finish == 'trowelled-clay':
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
            repeat = nodes.new('ShaderNodeVectorMath')
            repeat.operation = 'SCALE'
            repeat.inputs['Scale'].default_value = .5  # One 2 m scan tile.
            links.new(position, repeat.inputs[0])
            coordinates = repeat.outputs[0]
            albedo = surface_map(mat, 'clay-plaster-color.jpg', coordinates, True, 'sRGB')
            luma = nodes.new('ShaderNodeRGBToBW')
            links.new(albedo, luma.inputs[0])
            pigment = nodes.new('ShaderNodeMath')
            pigment.operation = 'MULTIPLY_ADD'
            variation = .7 * plaster_variation_percent / 100
            pigment.inputs[1].default_value = variation / .298635
            pigment.inputs[2].default_value = 1 - variation
            links.new(luma.outputs[0], pigment.inputs[0])
            color = nodes.new('ShaderNodeVectorMath')
            color.operation = 'SCALE'
            color.inputs[0].default_value = hex_to_rgba(color_hex)[:3]
            links.new(pigment.outputs[0], color.inputs['Scale'])
            clamp = nodes.new('ShaderNodeVectorMath')
            clamp.operation = 'MINIMUM'
            clamp.inputs[1].default_value = (1, 1, 1)
            links.new(color.outputs[0], clamp.inputs[0])
            links.new(clamp.outputs[0], bsdf.inputs['Base Color'])
            relief = surface_map(mat, 'clay-plaster-height.png', coordinates, True)
            bump = nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value = .002
            bump.inputs['Strength'].default_value = .65 * plaster_variation_percent / 100
            links.new(relief, bump.inputs['Height'])
            links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
            links.new(surface_map(mat, 'clay-plaster-roughness.png', coordinates, True), bsdf.inputs['Roughness'])
        if finish in ('interior-paint', 'limewash', 'fine-plaster'):
            # The scan covers a metre. World positions keep its scale continuous over wall openings.
            sheen_scale = roughness / .85
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
            relief = surface_map(mat, 'paint-displacement.png', position, True)
            bump = nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value = .00065 * math.sqrt(sheen_scale)
            bump.inputs['Strength'].default_value = .42
            links.new(relief, bump.inputs['Height'])
            links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
            rough = nodes.new('ShaderNodeMapRange')
            rough.inputs['To Min'].default_value = .51 * sheen_scale
            rough.inputs['To Max'].default_value = .86 * sheen_scale
            links.new(surface_map(mat, 'paint-rough.png', position, True), rough.inputs['Value'])
            links.new(rough.outputs[0], bsdf.inputs['Roughness'])
            if finish == 'fine-plaster':
                # Vary the scan's phase in world space so its metre-wide pattern does not
                # recur at regular intervals or restart at a wall opening.
                drift = nodes.new('ShaderNodeTexNoise')
                drift.inputs['Scale'].default_value = .65
                drift.inputs['Detail'].default_value = 1
                links.new(position, drift.inputs['Vector'])
                offset = nodes.new('ShaderNodeVectorMath')
                offset.operation = 'MULTIPLY_ADD'
                offset.inputs[1].default_value = (.75, .75, .75)
                offset.inputs[2].default_value = (-.375, -.375, -.375)
                links.new(drift.outputs['Color'], offset.inputs[0])
                scan_position = nodes.new('ShaderNodeVectorMath')
                scan_position.operation = 'ADD'
                links.new(position, scan_position.inputs[0])
                links.new(offset.outputs['Vector'], scan_position.inputs[1])
                albedo = surface_map(mat, 'plaster-albedo.jpg', scan_position.outputs['Vector'], True, 'sRGB')
                luminance = nodes.new('ShaderNodeRGBToBW')
                links.new(albedo, luminance.inputs[0])
                tint = nodes.new('ShaderNodeMath')
                tint.operation = 'MULTIPLY_ADD'
                variation = .55 * plaster_variation_percent / 100
                tint.inputs[1].default_value = variation / .248
                tint.inputs[2].default_value = 1 - variation
                links.new(luminance.outputs[0], tint.inputs[0])
                color = nodes.new('ShaderNodeVectorMath')
                color.operation = 'SCALE'
                color.inputs[0].default_value = hex_to_rgba(color_hex)[:3]
                links.new(tint.outputs[0], color.inputs['Scale'])
                clamp = nodes.new('ShaderNodeVectorMath')
                clamp.operation = 'MINIMUM'
                clamp.inputs[1].default_value = (1, 1, 1)
                links.new(color.outputs[0], clamp.inputs[0])
                links.new(clamp.outputs[0], bsdf.inputs['Base Color'])
            if finish == 'limewash':
                # Uneven pigment in overlapping brush passes, in metres so
                # the finish is continuous at wall joints and cut openings.
                spread = nodes.new('ShaderNodeVectorMath')
                spread.operation = 'MULTIPLY'
                spread.inputs[1].default_value = (3.5, 3.5, 2.4)
                links.new(position, spread.inputs[0])
                pigment = nodes.new('ShaderNodeTexNoise')
                pigment.inputs['Scale'].default_value = 1
                pigment.inputs['Detail'].default_value = 2
                links.new(spread.outputs[0], pigment.inputs['Vector'])
                tone = nodes.new('ShaderNodeMapRange')
                variation = plaster_variation_percent / 100
                tone.inputs['To Min'].default_value = 1 - .22 * variation
                tone.inputs['To Max'].default_value = 1 + .18 * variation
                links.new(pigment.outputs['Fac'], tone.inputs['Value'])
                tinted = nodes.new('ShaderNodeVectorMath')
                tinted.operation = 'SCALE'
                tinted.inputs[0].default_value = hex_to_rgba(color_hex)[:3]
                links.new(tone.outputs[0], tinted.inputs['Scale'])
                links.new(tinted.outputs[0], bsdf.inputs['Base Color'])
        if finish in ('ceiling-cast-concrete', 'ceiling-panel-formed-concrete'):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            plan_uv = nodes.new('ShaderNodeVectorMath')
            plan_uv.operation = 'MULTIPLY'
            # Blender's negative Y corresponds to positive plan depth.
            plan_uv.inputs[1].default_value = (.25, -.25, 0)
            links.new(nodes.new('ShaderNodeNewGeometry').outputs['Position'], plan_uv.inputs[0])
            surface = surface_map(mat, 'ceiling-concrete-continuous.png', plan_uv.outputs['Vector'], color_space='sRGB')
            tint = nodes.new('ShaderNodeVectorMath')
            tint.operation = 'MULTIPLY'
            tint.inputs[1].default_value = hex_to_rgba(color_hex)[:3]
            links.new(surface, tint.inputs[0])
            links.new(tint.outputs['Vector'], bsdf.inputs['Base Color'])
            bump = nodes.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = .26
            bump.inputs['Distance'].default_value = .0014
            links.new(surface, bump.inputs['Height'])
            links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
            if finish == 'ceiling-panel-formed-concrete':
                # Plan-space seams retain their dimensions on clipped ceiling panels.
                plan = nodes.new('ShaderNodeSeparateXYZ')
                links.new(plan_uv.outputs['Vector'], plan.inputs[0])
                distance = nodes.new('ShaderNodeMath')
                distance.operation = 'MINIMUM'
                for index, (axis, pitch) in enumerate((('X', 1.2), ('Y', .6))):
                    repeat = nodes.new('ShaderNodeMath')
                    repeat.operation = 'MULTIPLY'
                    repeat.inputs[1].default_value = 4 / pitch
                    links.new(plan.outputs[axis], repeat.inputs[0])
                    nearest = nodes.new('ShaderNodeMath')
                    nearest.operation = 'PINGPONG'
                    nearest.inputs[1].default_value = .5
                    links.new(repeat.outputs[0], nearest.inputs[0])
                    metres = nodes.new('ShaderNodeMath')
                    metres.operation = 'MULTIPLY'
                    metres.inputs[1].default_value = pitch
                    links.new(nearest.outputs[0], metres.inputs[0])
                    links.new(metres.outputs[0], distance.inputs[index])
                seam = nodes.new('ShaderNodeMapRange')
                seam.interpolation_type = 'SMOOTHSTEP'
                seam.inputs['From Min'].default_value = .002
                seam.inputs['From Max'].default_value = .006
                links.new(distance.outputs[0], seam.inputs['Value'])
                grade = nodes.new('ShaderNodeMixRGB')
                grade.blend_type = 'MULTIPLY'
                grade.inputs[2].default_value = (.73, .73, .73, 1)
                inverse = nodes.new('ShaderNodeMath')
                inverse.operation = 'SUBTRACT'
                inverse.inputs[0].default_value = 1
                links.new(seam.outputs[0], inverse.inputs[1])
                links.new(inverse.outputs[0], grade.inputs[0])
                links.new(tint.outputs[0], grade.inputs[1])
                links.new(grade.outputs[0], bsdf.inputs['Base Color'])
                recess = nodes.new('ShaderNodeBump')
                recess.inputs['Distance'].default_value = .001
                links.new(seam.outputs[0], recess.inputs['Height'])
                links.new(bump.outputs['Normal'], recess.inputs['Normal'])
                links.new(recess.outputs['Normal'], bsdf.inputs['Normal'])
        marble = MARBLE_MAPS.get(re.sub(r'[\s_-]+', ' ', finish.strip().lower()))
        if marble and (not albedo_path or not os.path.isfile(albedo_path)):
            position = stone_coordinates(mat, panel_uv, plan_rotation, plan_repeat, slab_top, smooth_return=smooth_slab_return)
            box_projection = not panel_uv and slab_top is None
            if marble == 'travertine-beige' and box_projection and not plan_mapping:
                # Box projection samples all three axes, including the vertical panel faces.
                scale = mat.node_tree.nodes.new('ShaderNodeVectorMath')
                scale.operation = 'SCALE'
                scale.inputs['Scale'].default_value = 1 / 1.2
                mat.node_tree.links.new(position, scale.inputs[0])
                position = scale.outputs[0]
            if preserve_box_cap:
                # Keep Cycles' top-facing BOX texture orientation on the cap
                # after unfolding the rounded edge into the plan.
                nodes, links = mat.node_tree.nodes, mat.node_tree.links
                axes = nodes.new('ShaderNodeSeparateXYZ')
                links.new(position, axes.inputs[0])
                flipped = nodes.new('ShaderNodeMath')
                flipped.operation = 'SUBTRACT'
                flipped.inputs[0].default_value = 1
                links.new(axes.outputs['Y'], flipped.inputs[1])
                cap = nodes.new('ShaderNodeCombineXYZ')
                links.new(flipped.outputs[0], cap.inputs['X'])
                links.new(axes.outputs['X'], cap.inputs['Y'])
                links.new(axes.outputs['Z'], cap.inputs['Z'])
                position = cap.outputs[0]
            apply_marble_maps(mat, bsdf, marble, roughness, position, box_projection, surface_tint, stone_relief_percent)
        if finish == 'engineered-quartz':
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            if plan_mapping and panel_uv and slab_top is not None and (plan_rotation or plan_repeat != (1000, 1000)):
                # Use the authored return UVs while keeping the existing noise phase on the cap.
                frame = nodes.new('ShaderNodeVectorMath')
                frame.operation = 'MULTIPLY_ADD'
                frame.inputs[1].default_value = (1, -1, 0)
                frame.inputs[2].default_value = (0, 0, slab_top)
                links.new(nodes.new('ShaderNodeTexCoord').outputs['UV'], frame.inputs[0])
                position = frame.outputs[0]
            else:
                position = stone_coordinates(mat, panel_uv and not plan_mapping, plan_rotation, plan_repeat)
            crystals = nodes.new('ShaderNodeTexNoise')
            crystals.inputs['Scale'].default_value = 510
            crystals.inputs['Detail'].default_value = 2
            links.new(position, crystals.inputs['Vector'])
            polished = nodes.new('ShaderNodeMapRange')
            spread = min(roughness, 1 - roughness)
            polished.inputs['To Min'].default_value = roughness - .24 * spread
            polished.inputs['To Max'].default_value = roughness + .32 * spread
            links.new(crystals.outputs['Fac'], polished.inputs['Value'])
            links.new(polished.outputs[0], bsdf.inputs['Roughness'])
            relief = nodes.new('ShaderNodeBump')
            relief.inputs['Distance'].default_value = .000075
            relief.inputs['Strength'].default_value = .2
            links.new(crystals.outputs['Fac'], relief.inputs['Height'])
            links.new(relief.outputs['Normal'], bsdf.inputs['Normal'])
            if not albedo_path or not os.path.isfile(albedo_path):
                # Keep the stock colour. Small aggregates supply depth at close range.
                aggregate = nodes.new('ShaderNodeValToRGB')
                base = hex_to_rgba(color_hex)
                ramp = aggregate.color_ramp.elements
                ramp[0].position = .22
                ramp[0].color = tuple(channel * .72 for channel in base[:3]) + (1,)
                ramp[1].position = .46
                ramp[1].color = base
                links.new(crystals.outputs['Fac'], aggregate.inputs['Fac'])
                links.new(aggregate.outputs['Color'], bsdf.inputs['Base Color'])
        if finish in RUG_MAPPED_SURFACES:
            texture_name, repeat_m = RUG_MAPPED_SURFACES[finish]
            repeat_m *= rug_texture_scale_percent / 100
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coordinates = nodes.new('ShaderNodeTexCoord')
            repeat = nodes.new('ShaderNodeVectorMath')
            repeat.operation = 'SCALE'
            repeat.inputs['Scale'].default_value = 1 / repeat_m
            links.new(coordinates.outputs['Object'], repeat.inputs[0])
            scanned = finish != 'rug-chevron-weave'
            uv = repeat.outputs[0]
            textile = surface_map(mat, texture_name, uv, color_space='sRGB' if scanned else 'Non-Color')
            if scanned:
                luminance = nodes.new('ShaderNodeRGBToBW')
                links.new(textile, luminance.inputs[0])
                tone = nodes.new('ShaderNodeMath')
                tone.operation = 'DIVIDE'
                tone.inputs[1].default_value = .4396  # Mean scene-linear luma of Carpet016.
                links.new(luminance.outputs[0], tone.inputs[0])
                links.new(surface_map(mat, 'wool-rug-roughness.png', uv), bsdf.inputs['Roughness'])
            else:
                tone = nodes.new('ShaderNodeMapRange')
                tone.inputs['To Min'].default_value = .58
                tone.inputs['To Max'].default_value = 1.04
                links.new(textile, tone.inputs['Value'])
            dyed = nodes.new('ShaderNodeVectorMath')
            dyed.operation = 'SCALE'
            dyed.inputs[0].default_value = hex_to_rgba(color_hex)[:3]
            links.new(tone.outputs[0], dyed.inputs['Scale'])
            pile_color = dyed.outputs[0]
            if finish == 'rug-diamond-wool':
                pile_color = diamond_wool_color(nodes, links, coordinates.outputs['Object'], pile_color)
            links.new(pile_color, bsdf.inputs['Base Color'])
            weave = nodes.new('ShaderNodeBump')
            weave.inputs['Distance'].default_value = .0012 if scanned else .00065
            weave.inputs['Strength'].default_value = .6 if scanned else .45
            relief = surface_map(mat, 'wool-rug-height.png', uv) if scanned else textile
            links.new(relief, weave.inputs['Height'])
            links.new(weave.outputs['Normal'], bsdf.inputs['Normal'])
            bsdf.inputs['Sheen Roughness'].default_value = .82
        if finish in ('woven', 'curtain-linen', 'curtain-sheet', 'lamp-shade', 'rug-binding', 'rug-pile', 'rug-heathered-pile', 'throw-weave', 'cushion-weave', 'duvet-weave', 'pillow-weave', 'mattress-ticking'):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coords = nodes.new('ShaderNodeTexCoord')
            mapping = nodes.new('ShaderNodeVectorMath')
            mapping.operation = 'SCALE'
            mapping.inputs['Scale'].default_value = 2  # The weave scan spans 500 mm.
            use_fabric_uv = finish in ('curtain-sheet', 'throw-weave', 'cushion-weave', 'duvet-weave', 'pillow-weave')
            if finish == 'curtain-sheet':
                weave_uv = nodes.new('ShaderNodeUVMap')
                weave_uv.uv_map = CURTAIN_WEAVE_UV
                links.new(weave_uv.outputs['UV'], mapping.inputs[0])
            elif use_fabric_uv:
                # Follow the warp and weft even around the deepest folds.
                mapping.operation = 'MULTIPLY'
                mapping.inputs[1].default_value = (plan_repeat[0]/500, plan_repeat[1]/500, 1)
                weave_uv = nodes.new('ShaderNodeUVMap')
                weave_uv.uv_map = LINEN_WEAVE_UV
                links.new(weave_uv.outputs['UV'], mapping.inputs[0])
            else:
                links.new(coords.outputs['Object'], mapping.inputs[0])
            # UVs already describe the fabric in two dimensions. Box projection
            # can discard one of those axes on folds that face sideways.
            box_projection = not use_fabric_uv
            yarn = surface_map(mat, 'weave-tone.png', mapping.outputs[0], box_projection)
            dye = nodes.new('ShaderNodeMixRGB')
            dye.blend_type = 'MULTIPLY'
            dye.inputs[0].default_value = .28
            dye.inputs[1].default_value = hex_to_rgba(color_hex)
            links.new(yarn, dye.inputs[2])
            links.new(dye.outputs[0], bsdf.inputs['Base Color'])
            if finish in ('throw-weave', 'cushion-weave'):
                dye.inputs[0].default_value = .58
                if finish == 'throw-weave':
                    # Two narrow undyed yarn bands run parallel to each tasselled end.
                    axis = nodes.new('ShaderNodeSeparateXYZ')
                    links.new(coords.outputs['UV'], axis.inputs[0])
                    band = nodes.new('ShaderNodeValToRGB')
                    ramp = band.color_ramp
                    ramp.interpolation = 'CONSTANT'
                    mark = min(.018, 9/max(1,plan_repeat[1]))
                    ranges = [(3*mark, 3.5*mark), (4.2*mark, 5.7*mark)]
                    for low, high in ranges + [(1-b,1-a) for a,b in ranges]:
                        ramp.elements.new(low).color = (.58,.58,.58,1)
                        ramp.elements.new(high).color = (0,0,0,1)
                    ramp.elements[0].color = (0,0,0,1)
                    ramp.elements[-1].color = (0,0,0,1)
                    links.new(axis.outputs['Y'], band.inputs['Fac'])
                    weft = nodes.new('ShaderNodeMixRGB')
                    weft.inputs[1].default_value = hex_to_rgba(color_hex)
                    weft.inputs[2].default_value = hex_to_rgba('#e4d6b9')
                    links.new(band.outputs['Color'], weft.inputs[0])
                    links.new(weft.outputs[0], dye.inputs[1])
            if finish in ('duvet-weave', 'pillow-weave'):
                dye.inputs[0].default_value = .42
                bsdf.inputs['Specular IOR Level'].default_value = .27
                bsdf.inputs['Sheen Roughness'].default_value = .8
            bump = nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value = .00025 if finish == 'curtain-sheet' else .0005
            bump.inputs['Strength'].default_value = .42
            links.new(yarn, bump.inputs['Height'])
            links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
            if finish == 'duvet-weave':
                # The thread scan supplies fine relief. Uneven 10–40 mm
                # puckering stays visible in wide shots where threads resolve as colour.
                puckering = nodes.new('ShaderNodeTexNoise')
                puckering.inputs['Scale'].default_value = 15
                puckering.inputs['Detail'].default_value = 2
                puckering.inputs['Roughness'].default_value = .6
                links.new(mapping.outputs[0], puckering.inputs['Vector'])
                folds = nodes.new('ShaderNodeBump')
                folds.inputs['Strength'].default_value = .55
                folds.inputs['Distance'].default_value = .00125
                links.new(puckering.outputs['Fac'], folds.inputs['Height'])
                links.new(bump.outputs['Normal'], folds.inputs['Normal'])
                links.new(folds.outputs['Normal'], bsdf.inputs['Normal'])
            rough = nodes.new('ShaderNodeMapRange')
            rough.inputs['To Min'].default_value = .63
            rough.inputs['To Max'].default_value = .93
            links.new(surface_map(mat, 'weave-roughness.png', mapping.outputs[0], box_projection), rough.inputs['Value'])
            links.new(rough.outputs[0], bsdf.inputs['Roughness'])
            if finish.startswith('rug-'):
                # Physical coordinates keep yarn sized consistently on stretched and round rugs.
                position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
                links.new(position, mapping.inputs[0])
                if finish in ('rug-pile', 'rug-heathered-pile'):
                    tufts = nodes.new('ShaderNodeTexVoronoi')
                    tufts.inputs['Scale'].default_value = 310
                    links.new(position, tufts.inputs['Vector'])
                    pile = nodes.new('ShaderNodeBump')
                    pile.inputs['Strength'].default_value = .68
                    pile.inputs['Distance'].default_value = .0018
                    links.new(tufts.outputs['Distance'], pile.inputs['Height'])
                    links.new(bump.outputs['Normal'], pile.inputs['Normal'])
                    links.new(pile.outputs['Normal'], bsdf.inputs['Normal'])
                    if 'Sheen Roughness' in bsdf.inputs:
                        bsdf.inputs['Sheen Roughness'].default_value = .82
                    if finish == 'rug-heathered-pile':
                        # The 30 mm yarn clusters remain visible when the
                        # individual 3 mm tufts are smaller than a pixel.
                        clusters = nodes.new('ShaderNodeTexNoise')
                        clusters.inputs['Scale'].default_value = 34
                        clusters.inputs['Detail'].default_value = 2
                        links.new(position, clusters.inputs['Vector'])
                        yarn_mix = nodes.new('ShaderNodeMapRange')
                        yarn_mix.inputs['To Min'].default_value = .68
                        yarn_mix.inputs['To Max'].default_value = 1.25
                        links.new(clusters.outputs['Fac'], yarn_mix.inputs['Value'])
                        heather = nodes.new('ShaderNodeVectorMath')
                        heather.operation = 'SCALE'
                        links.new(dye.outputs[0], heather.inputs[0])
                        links.new(yarn_mix.outputs[0], heather.inputs['Scale'])
                        links.new(heather.outputs[0], bsdf.inputs['Base Color'])
            if finish in ('curtain-linen', 'curtain-sheet'):
                # Apertures transmit a small direct component, while the yarn scatters incident light.
                scatter, openness = {
                    'linen': ((.13, .26), (.055, .012)),
                    'sheer': ((.32, .56), (.28, .09)),
                    'dim-out': ((.008, .024), (0, 0)),
                }.get(curtain_fabric, ((.13, .26), (.055, .012)))
                dye.inputs[0].default_value = .46
                bsdf.inputs['IOR'].default_value = 1.46
                spec = bsdf.inputs.get('Specular IOR Level')
                if spec is not None:
                    spec.default_value = .31
                fabric_color = dye.outputs[0]
                hem_factor = None
                if finish == 'curtain-sheet':
                    hems_uv = nodes.new('ShaderNodeUVMap')
                    hems_uv.uv_map = CURTAIN_HEM_UV
                    axes = nodes.new('ShaderNodeSeparateXYZ')
                    links.new(hems_uv.outputs['UV'], axes.inputs[0])
                    edge_masks = []
                    for axis, width in [('X', .014), ('Y', .058)]:
                        hem = nodes.new('ShaderNodeMapRange')
                        hem.inputs['From Min'].default_value = width - .002
                        hem.inputs['From Max'].default_value = width + .002
                        links.new(axes.outputs[axis], hem.inputs['Value'])
                        edge_masks.append(hem.outputs[0])
                    single_layer = nodes.new('ShaderNodeMath')
                    single_layer.operation = 'MULTIPLY'
                    links.new(edge_masks[0], single_layer.inputs[0])
                    links.new(edge_masks[1], single_layer.inputs[1])
                    hem_factor = single_layer.outputs[0]
                    hem_tint = nodes.new('ShaderNodeMixRGB')
                    hem_tint.blend_type = 'MULTIPLY'
                    hem_tint.inputs[0].default_value = 1
                    links.new(fabric_color, hem_tint.inputs[1])
                    tone = nodes.new('ShaderNodeMath')
                    tone.operation = 'MULTIPLY_ADD'
                    links.new(hem_factor, tone.inputs[0])
                    tone.inputs[1].default_value = .11
                    tone.inputs[2].default_value = .89
                    links.new(tone.outputs[0], hem_tint.inputs[2])
                    fabric_color = hem_tint.outputs[0]
                    links.new(fabric_color, bsdf.inputs['Base Color'])
                if finish == 'curtain-sheet' and openness[0] > 0 and curtain_yarn_width_percent != 100:
                    # At fixed thread pitch the square pore narrows in both directions.
                    relative_yarn_width = curtain_yarn_width_percent / 100
                    openness = tuple(max(0, 1 - relative_yarn_width * (1 - math.sqrt(area))) ** 2
                                     for area in openness)
                diffuse_back = nodes.new('ShaderNodeBsdfTranslucent')
                links.new(fabric_color, diffuse_back.inputs['Color'])
                links.new(bump.outputs['Normal'], diffuse_back.inputs['Normal'])
                hem_scatter = None
                if hem_factor is not None:
                    hem_scatter = nodes.new('ShaderNodeMath')
                    hem_scatter.operation = 'MULTIPLY_ADD'
                    links.new(hem_factor, hem_scatter.inputs[0])
                    hem_scatter.inputs[1].default_value = .62
                    hem_scatter.inputs[2].default_value = .38
                opening = transparent = None
                if finish == 'curtain-sheet' and openness[0] > 0:
                    gaps = nodes.new('ShaderNodeMapRange')
                    gaps.inputs['To Min'].default_value = openness[0]
                    gaps.inputs['To Max'].default_value = openness[1]
                    links.new(yarn, gaps.inputs['Value'])
                    opening = nodes.new('ShaderNodeMath')
                    opening.operation = 'MULTIPLY'
                    links.new(gaps.outputs[0], opening.inputs[0])
                    links.new(hem_factor, opening.inputs[1])
                    if bpy.context.scene.render.engine == 'CYCLES':
                        angular_opening = nodes.new('ShaderNodeMath')
                        angular_opening.operation = 'MULTIPLY'
                        links.new(opening.outputs[0], angular_opening.inputs[0])
                        visibility = fabric_pore_visibility(nodes, links, gaps.outputs[0])
                        links.new(visibility, angular_opening.inputs[1])
                        opening = angular_opening
                    transparent = nodes.new('ShaderNodeBsdfTransparent')
                outputs = [(nodes.get('Material Output'), scatter)]
                if finish == 'curtain-sheet' and curtain_fabric == 'sheer':
                    fast_output = nodes.new('ShaderNodeOutputMaterial')
                    fast_output.target = 'EEVEE'
                    # The folded mesh is one sheet. Do not let EEVEE infer
                    # its optical thickness from the depth of the whole fold.
                    thickness = nodes.new('ShaderNodeValue')
                    thickness.outputs[0].default_value = 0
                    links.new(thickness.outputs[0], fast_output.inputs['Thickness'])
                    mask = nodes.new('ShaderNodeOutputAOV')
                    mask.aov_name = SHEER_FABRIC_PASS
                    mask.inputs['Value'].default_value = 1
                    outputs.append((fast_output, (.52, .78)))
                for output, scatter_range in outputs:
                    blend = nodes.new('ShaderNodeMixShader')
                    blend.label = 'Scattering through the yarn'
                    transmission = nodes.new('ShaderNodeMapRange')
                    transmission.inputs['To Min'].default_value, transmission.inputs['To Max'].default_value = scatter_range
                    links.new(yarn, transmission.inputs['Value'])
                    amount = transmission.outputs[0]
                    if hem_scatter is not None:
                        attenuated = nodes.new('ShaderNodeMath')
                        attenuated.operation = 'MULTIPLY'
                        links.new(hem_scatter.outputs[0], attenuated.inputs[0])
                        links.new(amount, attenuated.inputs[1])
                        amount = attenuated.outputs[0]
                    links.new(amount, blend.inputs[0])
                    links.new(bsdf.outputs[0], blend.inputs[1])
                    links.new(diffuse_back.outputs[0], blend.inputs[2])
                    fabric = blend.outputs[0]
                    if opening is not None:
                        porous = nodes.new('ShaderNodeMixShader')
                        porous.label = 'Direct light through the weave'
                        links.new(opening.outputs[0], porous.inputs[0])
                        links.new(fabric, porous.inputs[1])
                        links.new(transparent.outputs[0], porous.inputs[2])
                        fabric = porous.outputs[0]
                        if curtain_fabric == 'linen' and bpy.context.scene.render.engine != 'CYCLES':
                            # Linen pores are subpixel at room distance. In EEVEE
                            # the camera uses their average scattered contribution.
                            averaged = nodes.new('ShaderNodeMixShader')
                            links.new(opening.outputs[0], averaged.inputs[0])
                            links.new(blend.outputs[0], averaged.inputs[1])
                            links.new(diffuse_back.outputs[0], averaged.inputs[2])
                            camera = nodes.new('ShaderNodeMixShader')
                            links.new(nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'], camera.inputs[0])
                            links.new(fabric, camera.inputs[1])
                            links.new(averaged.outputs[0], camera.inputs[2])
                            fabric = camera.outputs[0]
                    links.new(fabric, output.inputs['Surface'])
            if finish == 'lamp-shade':
                # Cycles uses one diffusing fabric surface. The cloth redistributes
                # the bulb's light instead of passing a second, unscattered beam.
                translucent = nodes.new('ShaderNodeBsdfTranslucent')
                links.new(dye.outputs[0], translucent.inputs['Color'])
                fabric = nodes.new('ShaderNodeMixShader')
                fabric.inputs[0].default_value = .38
                links.new(bsdf.outputs[0], fabric.inputs[1])
                links.new(translucent.outputs[0], fabric.inputs[2])
                shadow = nodes.new('ShaderNodeBsdfTransparent')
                shadow.inputs['Color'].default_value = (.68, .62, .52, 1)
                shadow_ray = nodes.new('ShaderNodeLightPath').outputs['Is Shadow Ray']
                output = nodes.get('Material Output')
                output.target = 'CYCLES'
                links.new(fabric.outputs[0], output.inputs['Surface'])
                # EEVEE's translucent BSDF uses reversed normals without
                # scattering through the liner. Weight that lobe more strongly
                # to match the lit fabric while preserving shadow attenuation.
                fast_fabric = nodes.new('ShaderNodeMixShader')
                fast_fabric.inputs[0].default_value = .65
                links.new(bsdf.outputs[0], fast_fabric.inputs[1])
                links.new(translucent.outputs[0], fast_fabric.inputs[2])
                fast_blend = nodes.new('ShaderNodeMixShader')
                links.new(shadow_ray, fast_blend.inputs[0])
                links.new(fast_fabric.outputs[0], fast_blend.inputs[1])
                links.new(shadow.outputs[0], fast_blend.inputs[2])
                output = nodes.new('ShaderNodeOutputMaterial')
                output.target = 'EEVEE'
                links.new(fast_blend.outputs[0], output.inputs['Surface'])
        if finish in ('leather', 'velvet'):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            coords = nodes.new("ShaderNodeTexCoord")
            grain = nodes.new("ShaderNodeTexNoise")
            grain.inputs["Scale"].default_value = 520 if finish == 'woven' else 850
            grain.inputs["Detail"].default_value = 2
            links.new(coords.outputs["Object"], grain.inputs["Vector"])
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = 0.25
            bump.inputs["Distance"].default_value = 0.0005
            links.new(grain.outputs["Fac"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        photo_uv = None
        if photo_uv_map:
            photo_uv_node = mat.node_tree.nodes.new('ShaderNodeUVMap')
            photo_uv_node.uv_map = photo_uv_map
            photo_uv = photo_uv_node.outputs['UV']
        photo_texture = None
        if albedo_path and os.path.isfile(albedo_path):
            try:
                img = bpy.data.images.load(albedo_path, check_existing=True)
                if img.colorspace_settings.name == 'Non-Color':
                    img = bpy.data.images.load(albedo_path, check_existing=False)
                tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
                tex.image = img
                if mirror_photo:
                    tex.extension = 'MIRROR'
                if repeat_bounds:
                    left, bottom, right, top = repeat_bounds
                    nodes, links = mat.node_tree.nodes, mat.node_tree.links
                    uv = photo_uv if photo_uv is not None else nodes.new('ShaderNodeTexCoord').outputs['UV']
                    if mirror_photo:
                        axes = nodes.new('ShaderNodeSeparateXYZ')
                        links.new(uv, axes.inputs[0])
                        wrap = nodes.new('ShaderNodeCombineXYZ')
                        for axis in ('X', 'Y'):
                            folded = nodes.new('ShaderNodeMath')
                            folded.operation = 'PINGPONG'
                            folded.inputs[1].default_value = 1
                            links.new(axes.outputs[axis], folded.inputs[0])
                            links.new(folded.outputs[0], wrap.inputs[axis])
                    else:
                        wrap = nodes.new('ShaderNodeVectorMath')
                        wrap.operation = 'FRACTION'
                        links.new(uv, wrap.inputs[0])
                    crop = nodes.new('ShaderNodeVectorMath')
                    crop.operation = 'MULTIPLY_ADD'
                    crop.inputs[1].default_value = (right-left, top-bottom, 1)
                    crop.inputs[2].default_value = (left, bottom, 0)
                    links.new(wrap.outputs[0], crop.inputs[0])
                    links.new(crop.outputs[0], tex.inputs['Vector'])
                elif photo_uv is not None:
                    mat.node_tree.links.new(photo_uv, tex.inputs['Vector'])
                elif plan_mapping and panel_uv:
                    mat.node_tree.links.new(mat.node_tree.nodes.new('ShaderNodeTexCoord').outputs['UV'], tex.inputs['Vector'])
                elif plan_mapping and slab_top is not None:
                    vector = stone_coordinates(mat, False, plan_rotation, plan_repeat, slab_top, photo_plan=True,
                                               smooth_return=smooth_slab_return)
                    mat.node_tree.links.new(vector, tex.inputs['Vector'])
                elif plan_mapping:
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
                albedo = tint_albedo(mat.node_tree.nodes, mat.node_tree.links, tex.outputs["Color"], surface_tint)
                mat.node_tree.links.new(albedo, bsdf.inputs["Base Color"])
                photo_texture = tex
            except Exception:
                pass
        elif finish in CABINET_VENEER_SCANS:
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            uv = nodes.new('ShaderNodeTexCoord').outputs['UV']
            if photo_uv_map:
                projection = nodes.new('ShaderNodeUVMap')
                projection.uv_map = photo_uv_map
                uv = projection.outputs['UV']
            walnut = finish in WALNUT_VENEER_FINISHES
            long_oak = finish == 'long-grain-oak-front'
            scan = 'walnut-veneer' if walnut else 'oak' if long_oak else 'oak-front'
            color = surface_map(mat, scan + '-color.jpg', uv, color_space='sRGB')
            if finish == 'smoked-walnut-veneer-scan':
                stain = nodes.new('ShaderNodeVectorMath')
                stain.operation = 'MULTIPLY'
                stain.inputs[1].default_value = hex_to_rgba('#b8c2d0')[:3]
                links.new(color, stain.inputs[0])
                color = stain.outputs[0]
            links.new(color, bsdf.inputs['Base Color'])
            # Shift the scan's measured median to the selected sheen.
            satin = nodes.new('ShaderNodeMath')
            satin.operation = 'ADD'
            satin.use_clamp = True
            satin.inputs[1].default_value = roughness - (147 if walnut else 123)/255
            if long_oak:
                satin.operation = 'MULTIPLY_ADD'
                satin.inputs[1].default_value = min(1, roughness * 1.25) - roughness * .75
                satin.inputs[2].default_value = roughness * .75
            links.new(surface_map(mat, scan + '-roughness.jpg', uv), satin.inputs[0])
            links.new(satin.outputs[0], bsdf.inputs['Roughness'])
            pores = nodes.new('ShaderNodeNormalMap')
            pores.inputs['Strength'].default_value = 1.0
            # Keep the original face tangents on the walls of the cuts.
            links.new(surface_map(mat, scan + '-normal.jpg', uv), pores.inputs['Color'])
            links.new(pores.outputs['Normal'], bsdf.inputs['Normal'])
        elif finish in ('teak-veneer', 'oak-veneer', 'stained-teak-veneer'):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            uv = nodes.new('ShaderNodeTexCoord').outputs['UV']
            oak = finish == 'oak-veneer'
            color = surface_map(mat, 'oak-color.jpg' if oak else 'teak-veneer-diff.jpg', uv, color_space='sRGB')
            roughness_texture = surface_map(mat, 'oak-roughness.jpg' if oak else 'teak-veneer-rough.jpg', uv)
            if finish == 'stained-teak-veneer':
                luminance = nodes.new('ShaderNodeRGBToBW')
                links.new(color, luminance.inputs[0])
                tone = nodes.new('ShaderNodeMath')
                tone.operation = 'DIVIDE'
                # Linear median luminance of the bundled teak colour scan.
                tone.inputs[1].default_value = .263
                links.new(luminance.outputs[0], tone.inputs[0])
                stain = nodes.new('ShaderNodeVectorMath')
                stain.operation = 'SCALE'
                stain.inputs[0].default_value = hex_to_rgba(color_hex)[:3]
                links.new(tone.outputs[0], stain.inputs['Scale'])
                reflectance = nodes.new('ShaderNodeVectorMath')
                reflectance.operation = 'MINIMUM'
                reflectance.inputs[1].default_value = (1, 1, 1)
                links.new(stain.outputs[0], reflectance.inputs[0])
                color = reflectance.outputs[0]
            links.new(color, bsdf.inputs['Base Color'])
            rough = nodes.new('ShaderNodeMapRange')
            if finish == 'stained-teak-veneer' and veneer_roughness_override:
                # Keep the median scan texel at the specified tabletop sheen.
                median = 163 / 255
                spread = .65 * min(roughness, 1 - roughness)
                low, high = roughness - median * spread, roughness + (1 - median) * spread
            else:
                low = roughness * .75 if oak else .33
                high = min(1, roughness * 1.25) if oak else .57
            rough.inputs['To Min'].default_value = low
            rough.inputs['To Max'].default_value = high
            links.new(roughness_texture, rough.inputs['Value'])
            links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
            if oak:
                grain = nodes.new('ShaderNodeNormalMap')
                links.new(surface_map(mat, 'oak-normal.jpg', uv), grain.inputs['Color'])
            else:
                grain = nodes.new('ShaderNodeBump')
                grain.inputs['Distance'].default_value = .00035
                grain.inputs['Strength'].default_value = .42
                links.new(surface_map(mat, 'teak-veneer-disp.jpg', uv), grain.inputs['Height'])
            links.new(grain.outputs['Normal'], bsdf.inputs['Normal'])
        elif re.search(r'\b(wood|walnut|oak|teak|ash)\b', finish.lower().replace('-', ' ')):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            tex = nodes.new('ShaderNodeTexCoord')
            mapping = nodes.new('ShaderNodeVectorMath')
            mapping.operation = 'MULTIPLY'
            mapping.inputs[1].default_value = (2, 30, 30)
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
        if surface_relief == 'hpl-suede':
            # Nominal pressed resin relief. The catalogue photograph only describes ink colour.
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            scale = nodes.new('ShaderNodeVectorMath')
            scale.operation = 'SCALE'
            scale.inputs['Scale'].default_value = 1 / .032
            links.new(nodes.new('ShaderNodeTexCoord').outputs['Object'], scale.inputs[0])
            channels = nodes.new('ShaderNodeSeparateColor')
            links.new(surface_map(mat, 'hpl-suede.png', scale.outputs[0], True), channels.inputs['Color'])
            satin = nodes.new('ShaderNodeMapRange')
            satin.inputs['To Min'].default_value = roughness - .12
            satin.inputs['To Max'].default_value = roughness + .12
            links.new(channels.outputs['Green'], satin.inputs['Value'])
            links.new(satin.outputs['Result'], bsdf.inputs['Roughness'])
            emboss = nodes.new('ShaderNodeBump')
            emboss.inputs['Distance'].default_value = .00005
            links.new(channels.outputs['Red'], emboss.inputs['Height'])
            links.new(emboss.outputs['Normal'], bsdf.inputs['Normal'])
        slab_data_uv = None
        def linked_surface_map(path):
            nonlocal slab_data_uv
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            tex = nodes.new('ShaderNodeTexImage')
            if path not in cabinet_data_images:
                image = bpy.data.images.load(path, check_existing=False)
                image.colorspace_settings.name = 'Non-Color'
                cabinet_data_images[path] = image
            tex.image = cabinet_data_images[path]
            if photo_texture is not None and (photo_uv is not None or repeat_bounds or mirror_photo or (plan_mapping and slab_top is not None)):
                tex.extension = photo_texture.extension
                vector = photo_texture.inputs['Vector']
                if vector.is_linked:
                    links.new(vector.links[0].from_socket, tex.inputs['Vector'])
            elif photo_uv is not None:
                links.new(photo_uv, tex.inputs['Vector'])
            elif photo_texture is None and plan_mapping and slab_top is not None and not panel_uv:
                if slab_data_uv is None:
                    slab_data_uv = stone_coordinates(mat, False, plan_rotation, plan_repeat, slab_top,
                                                     photo_plan=not marble, smooth_return=smooth_slab_return)
                links.new(slab_data_uv, tex.inputs['Vector'])
            return tex.outputs['Color']

        if cabinet_roughness and os.path.isfile(cabinet_roughness):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            channels = nodes.new('ShaderNodeSeparateColor')
            roughness_map = linked_surface_map(cabinet_roughness)
            links.new(roughness_map, channels.inputs['Color'])
            mapped = channels.outputs['Green']
            if cabinet_roughness_range is not None:
                remap = nodes.new('ShaderNodeMapRange')
                bounds = (centered_roughness_map_range(roughness_map.node.image, roughness, cabinet_roughness_range)
                          if center_mapped_roughness else cabinet_roughness_range)
                remap.inputs['To Min'].default_value, remap.inputs['To Max'].default_value = bounds
                links.new(mapped, remap.inputs['Value'])
                mapped = remap.outputs['Result']
            links.new(mapped, bsdf.inputs['Roughness'])
        if cabinet_metalness and os.path.isfile(cabinet_metalness):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            channels = nodes.new('ShaderNodeSeparateColor')
            links.new(linked_surface_map(cabinet_metalness), channels.inputs['Color'])
            links.new(channels.outputs['Blue'], bsdf.inputs['Metallic'])
        if cabinet_normal and os.path.isfile(cabinet_normal):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            color = linked_surface_map(cabinet_normal)
            if mirror_photo and photo_texture is not None:
                axes = nodes.new('ShaderNodeSeparateXYZ')
                uv = photo_uv if photo_uv is not None else nodes.new('ShaderNodeTexCoord').outputs['UV']
                links.new(uv, axes.inputs[0])
                split = nodes.new('ShaderNodeSeparateColor')
                links.new(color, split.inputs['Color'])
                combined = nodes.new('ShaderNodeCombineColor')
                links.new(split.outputs['Blue'], combined.inputs['Blue'])
                for axis, channel in (('X', 'Red'), ('Y', 'Green')):
                    tile = nodes.new('ShaderNodeMath')
                    tile.operation = 'FLOOR'
                    links.new(axes.outputs[axis], tile.inputs[0])
                    parity = nodes.new('ShaderNodeMath')
                    parity.operation = 'FLOORED_MODULO'
                    parity.inputs[1].default_value = 2
                    links.new(tile.outputs[0], parity.inputs[0])
                    inverse = nodes.new('ShaderNodeMath')
                    inverse.operation = 'SUBTRACT'
                    inverse.inputs[0].default_value = 1
                    links.new(split.outputs[channel], inverse.inputs[1])
                    mix_channel = nodes.new('ShaderNodeMixRGB')
                    links.new(parity.outputs[0], mix_channel.inputs[0])
                    links.new(split.outputs[channel], mix_channel.inputs[1])
                    links.new(inverse.outputs[0], mix_channel.inputs[2])
                    links.new(mix_channel.outputs[0], combined.inputs[channel])
                color = combined.outputs['Color']
            normal = nodes.new('ShaderNodeNormalMap')
            normal.space = 'TANGENT'
            normal.inputs['Strength'].default_value = stone_relief_percent / 100
            if photo_uv_map:
                normal.uv_map = photo_uv_map
            links.new(color, normal.inputs['Color'])
            links.new(normal.outputs['Normal'], bsdf.inputs['Normal'])
        stock_coat = (coat_roughness is None and finish in CABINET_VENEER_SCANS
                      and bsdf.inputs['Roughness'].is_linked)
        if clearcoat and (stock_coat or coat_follows_base_normal) and bsdf.inputs['Normal'].is_linked:
            # An open-pore coating follows the scanned surface relief and
            # uses the selected scalar coat roughness.
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            links.new(bsdf.inputs['Normal'].links[0].from_socket, bsdf.inputs['Coat Normal'])
            if stock_coat:
                coat = nodes.new('ShaderNodeMath')
                coat.operation = 'MULTIPLY'
                coat.inputs[1].default_value = .7
                links.new(bsdf.inputs['Roughness'].links[0].from_socket, coat.inputs[0])
                links.new(coat.outputs[0], bsdf.inputs['Coat Roughness'])
        if not clearcoat and finish == 'satin-brass':
            apply_conductor_optics(mat, bsdf, 'brass')
        if not clearcoat and finish == 'commercial-bronze':
            apply_conductor_optics(mat, bsdf, 'commercial-bronze')
        if not clearcoat and metallic == 1 and finish in (
                'brushed-steel', 'stainless-steel', 'circular-brushed-stainless'):
            apply_conductor_optics(mat, bsdf, 'stainless')
    material_cache[key] = mat
    return mat


def reset_scene():
    for collection in tuple(bpy.data.collections):
        if collection.get('lamna_fixture_shadow_exclusion') or collection.get('lamna_globe_shadow_exclusion'):
            bpy.data.collections.remove(collection)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    material_cache.clear()
    cabinet_data_images.clear()
    roughness_map_means.clear()
    catalogue_photo_bounds_cache.clear()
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


def eevee_screen_reflection_scene():
    scene = bpy.context.scene
    if scene.render.engine not in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        return
    eevee = scene.eevee
    if getattr(eevee, 'use_raytracing', False) and eevee.ray_tracing_method == 'SCREEN':
        return scene


def vanity_mirror_glass(meshes):
    return next((obj for obj in meshes if obj.name.split('.')[0] == 'Silvered glass face'), None)


def apply_back_silvered_mirror(meshes, outer):
    glass = vanity_mirror_glass(meshes)
    if glass is not None:
        assign_back_silvered_faces(glass, outer, coplanar_frame=True)


def assign_back_silvered_faces(glass, outer, coplanar_frame=False):
    bpy.context.view_layer.update()
    axes = outer.matrix_world.to_3x3()
    normal = (axes @ Vector((1, 0, 0))).cross(axes @ Vector((0, 0, 1))).normalized()
    glass.data = glass.data.copy()
    face_depth = [(glass.matrix_world @ vertex.co).dot(normal) for vertex in glass.data.vertices]
    rear = min(face_depth)
    slab_depth = max(face_depth) - rear
    if slab_depth <= 0:
        return
    rear_tolerance = min(.00001, slab_depth * .1)
    rear_vertices = {index for index, depth in enumerate(face_depth) if depth - rear < rear_tolerance}
    if coplanar_frame:
        # Offset the imported oval coating so rays reach it before its coplanar frame.
        clearance = glass.matrix_world.to_3x3().inverted() @ (normal * min(.00005, slab_depth * .05))
        for index in rear_vertices:
            glass.data.vertices[index].co += clearance
        glass.data.update()
    glass.data.materials.clear()
    glass.data.materials.append(cabinet_glazing(roughness=.002))
    glass.data.materials.append(make_pbr_material('Mirror silver backing', '#f3f3f3', roughness=.002, metallic=1))
    for face in glass.data.polygons:
        face.material_index = int(all(index in rear_vertices for index in face.vertices))


def add_vanity_mirror_probe(meshes, outer):
    """Preserve the imported vanity mirror's existing EEVEE capture settings."""
    scene = eevee_screen_reflection_scene()
    if scene is None:
        return
    eevee = scene.eevee
    glass = vanity_mirror_glass(meshes)
    if glass is None:
        return
    # Preserve the edges of offscreen fixtures in a silvered mirror. Keep
    # temporal accumulation for noise, and leave rooms without mirrors alone.
    trace = eevee.ray_tracing_options
    trace.resolution_scale = '2' if max(scene.render.resolution_x, scene.render.resolution_y) > 1920 else '1'
    trace.screen_trace_thickness = .055
    trace.screen_trace_quality = .65
    trace.denoise_spatial = False
    trace.denoise_bilateral = False
    for material in glass.data.materials:
        shader = material.node_tree.nodes.get('Principled BSDF') if material and material.node_tree else None
        if shader is not None:
            shader.inputs['Roughness'].default_value = .002
    add_planar_mirror_probe(glass, outer, 'Vanity mirror reflection')


def add_planar_mirror_probe(glass, frame, name):
    bpy.context.view_layer.update()
    # Native mirror fronts face local -Y. Use the installed world-space pane.
    axes = frame.matrix_world.to_3x3()
    right = (axes @ Vector((1, 0, 0))).normalized()
    up = (axes @ Vector((0, 0, 1))).normalized()
    normal = right.cross(up)
    points = [glass.matrix_world @ Vector(corner) for corner in glass.bound_box]
    projected_x = [point.dot(right) for point in points]
    projected_z = [point.dot(up) for point in points]
    left, right_edge = min(projected_x), max(projected_x)
    bottom, top = min(projected_z), max(projected_z)
    front = max(point.dot(normal) for point in points)
    center = right * ((left + right_edge) / 2) + up * ((bottom + top) / 2)
    # Keep the glass behind the capture's near clip while inside its influence.
    center += normal * (front + .006)
    bpy.ops.object.lightprobe_add(type='PLANE', location=center)
    probe = bpy.context.active_object
    probe.name = name
    probe.rotation_euler = normal.to_track_quat('Z', 'Y').to_euler()
    probe.scale = ((right_edge - left) / 2, (top - bottom) / 2, 1)
    probe.data.influence_distance = .05
    probe.data.clip_start = .004


def allow_light_through_bulb_shadow(material):
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = next(node for node in nodes if node.type == 'OUTPUT_MATERIAL').inputs['Surface']
    # Keep the beauty shader. Only let the analytic light escape its bulb mesh.
    mix = nodes.new('ShaderNodeMixShader')
    links.new(nodes.new('ShaderNodeLightPath').outputs['Is Shadow Ray'], mix.inputs[0])
    links.new(surface.links[0].from_socket, mix.inputs[1])
    links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], surface)


def restrict_visual_emission(material, emission, strength):
    # An analytic emitter supplies the fixture flux. Keep the luminous surface
    # for the camera and specular paths without adding spill after a diffuse bounce.
    emission.default_value = strength
    nodes, links = material.node_tree.nodes, material.node_tree.links
    path = nodes.new('ShaderNodeLightPath')
    visible = nodes.new('ShaderNodeMath')
    visible.operation = 'LESS_THAN'
    visible.inputs[1].default_value = .5
    links.new(path.outputs['Diffuse Depth'], visible.inputs[0])
    radiance = nodes.new('ShaderNodeMath')
    radiance.operation = 'MULTIPLY'
    radiance.inputs[1].default_value = strength
    links.new(visible.outputs[0], radiance.inputs[0])
    links.new(radiance.outputs[0], emission)


def emitting_mesh_area(mesh, transform, material_indices=None):
    mesh.calc_loop_triangles()
    area = 0
    for triangle in mesh.loop_triangles:
        if material_indices is None or triangle.material_index in material_indices:
            a, b, c = (mesh.vertices[index].co for index in triangle.vertices)
            area += (transform @ (b - a)).cross(transform @ (c - a)).length / 2
    return area


def normalized_aperture_radiance(power, area, rgb):
    luminance = max(.05, Vector(rgb).dot(Vector((.2126, .7152, .0722))))
    return power / (math.pi * area * luminance)


def light_supplier_bulbs(meshes, optics, output, kelvin=None):
    bulb_materials = {}
    emitting_meshes = []
    # Fitted closed diffusers emit from their visible surface in Cycles.
    mesh_emitter = (optics['material'] in ('modern_ceiling_globe', 'Opal pendant bulb')
                    and bpy.context.scene.render.engine == 'CYCLES')
    radius = max(.001, optics['radiusMm'] / 1000)
    color = optics['color']
    rgb = fixture_rgb(color, kelvin)
    power = optics['lumens'] / 300
    # The point light radius controls shadow softness. The fitted emitting
    # surface determines visible radiance, including when a model is resized.
    bpy.context.view_layer.update()
    emitting_area = 0
    for mesh in meshes:
        emitting_indices = set()
        for index, slot in enumerate(mesh.material_slots):
            original = slot.material
            if original is None or original.name.split('.')[0] != optics['material']:
                continue
            emitting_indices.add(index)
            if original not in bulb_materials:
                material = original.copy()
                material['lamna_fixture_emission'] = True
                material.cycles.emission_sampling = 'FRONT' if mesh_emitter else 'NONE'
                bulb = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
                bulb.inputs['Emission Color'].default_value = (*rgb, 1)
                if not mesh_emitter:
                    allow_light_through_bulb_shadow(material)
                bulb_materials[original] = material, bulb
            # Keep this object's optical state independent of other instances.
            slot.link = 'OBJECT'
            slot.material = bulb_materials[original][0]
        if emitting_indices:
            emitting_meshes.append(mesh)
            emitting_area += emitting_mesh_area(mesh.data, mesh.matrix_world.to_3x3(), emitting_indices)
    if not bulb_materials:
        return
    if mesh_emitter and emitting_area > 1e-6:
        total_power = power * len(optics['centers']) * output
        radiance = normalized_aperture_radiance(total_power, emitting_area, rgb)
        for _, bulb in bulb_materials.values():
            bulb.inputs['Emission Strength'].default_value = radiance
        # Weight the fixture once regardless of how many meshes it uses.
        emitting_meshes[0]['lamna_white_balance_weight'] = total_power
        emitting_meshes[0]['lamna_fixture_rgb'] = rgb
        return
    if mesh_emitter:
        for material, _ in bulb_materials.values():
            material.cycles.emission_sampling = 'NONE'
            allow_light_through_bulb_shadow(material)
    area_per_source = emitting_area / max(1, len(optics['centers']))
    strength = architectural_aperture_strength(power, area_per_source or 4 * math.pi * radius**2, output, color, rgb)
    for material, bulb in bulb_materials.values():
        restrict_visual_emission(material, bulb.inputs['Emission Strength'], strength)
    for center in optics['centers']:
        emitter = bpy.data.lights.new('Catalogue lamp bulb', 'POINT')
        set_fixture_output(emitter, color, power * output, True, kelvin)
        emitter.shadow_soft_size = radius
        light = bpy.data.objects.new(emitter.name, emitter)
        bpy.context.collection.objects.link(light)
        light.location = blender_point((center[0] / 1000, center[2] / 1000, center[1] / 1000))
        light.visible_transmission = False


def apply_supplier_upholstery(doc, upholstery):
    for material in doc.get('materials', []):
        if not material.get('name', '').startswith(upholstery['materialPrefix']):
            continue
        pbr = material.setdefault('pbrMetallicRoughness', {})
        color = upholstery.get('color')
        if color:
            alpha = pbr.get('baseColorFactor', [1, 1, 1, 1])[3]
            pbr['baseColorFactor'] = [*hex_to_rgba(color)[:3], alpha]
            if not upholstery.get('keepBaseColorTexture'):
                pbr.pop('baseColorTexture', None)
            sheen = material.get('extensions', {}).get('KHR_materials_sheen')
            white_share = upholstery.get('sheenTintWhiteShare')
            if sheen is not None and white_share is not None:
                sheen['sheenColorFactor'] = [
                    channel * (1 - white_share) + white_share for channel in pbr['baseColorFactor'][:3]
                ]
        repeat_scale = upholstery.get('textureRepeatScale')
        if repeat_scale is not None:
            transforms = 'KHR_texture_transform'
            for texture in (pbr.get('baseColorTexture'), pbr.get('metallicRoughnessTexture'),
                            material.get('normalTexture')):
                if not texture:
                    continue
                transform = texture.setdefault('extensions', {}).setdefault(transforms, {})
                transform['scale'] = [axis * repeat_scale for axis in transform.get('scale', [1, 1])]
                used = doc.setdefault('extensionsUsed', [])
                if transforms not in used:
                    used.append(transforms)
        profile = upholstery.get('profile')
        if profile:
            pbr['roughnessFactor'] = profile['roughness']
            pbr.pop('metallicRoughnessTexture', None)
            if 'normalTexture' in material:
                material['normalTexture']['scale'] = profile['normalScale']
            extensions = material.setdefault('extensions', {})
            # The selected fabric owns the dielectric response. Supplier variants
            # can otherwise tint or completely suppress its specular reflection.
            extensions.pop('KHR_materials_specular', None)
            if profile['sheen'] > 0:
                extensions['KHR_materials_sheen'] = {
                    'sheenColorFactor': [profile['sheen']] * 3,
                    'sheenRoughnessFactor': profile['sheenRoughness'],
                }
            else:
                extensions.pop('KHR_materials_sheen', None)
        sheen_extension = 'KHR_materials_sheen'
        fiber_sheen = upholstery.get('fiberSheen')
        if fiber_sheen:
            material.setdefault('extensions', {})[sheen_extension] = {
                'sheenColorFactor': fiber_sheen['color'],
                'sheenRoughnessFactor': fiber_sheen['roughness'],
            }
            used = doc.setdefault('extensionsUsed', [])
            if sheen_extension not in used:
                used.append(sheen_extension)
        scale = upholstery.get('sheenScale')
        sheen = material.get('extensions', {}).get(sheen_extension)
        if scale is not None and sheen is not None and 'sheenColorFactor' in sheen:
            sheen['sheenColorFactor'] = [channel * scale for channel in sheen['sheenColorFactor']]


def shade_catalog_duvet_hem(obj):
    """Keep the sewn edge's outward normals separate from the duvet skins."""
    mesh = obj.data
    if not any(material and material.name.startswith('Washed linen') for material in mesh.materials):
        return
    hem = []
    for face in mesh.polygons:
        material = mesh.materials[face.material_index]
        if not material or not material.name.startswith('Washed linen') or abs(face.normal.z) > 1e-5:
            continue
        vertices = [mesh.vertices[index].co for index in face.vertices]
        # The two duvet skins share plan coordinates along the sewn strip.
        if any(abs(a.x - b.x) < 1e-6 and abs(a.y - b.y) < 1e-6 and abs(a.z - b.z) > 1e-6
               for a, b in zip(vertices, vertices[1:] + vertices[:1])):
            hem.append(face)
    if not hem and (uv_layer := mesh.uv_layers.active) is not None:
        # Baked drapes preserve the sewing coordinates on both sides of the
        # thickness edge, even where that edge tilts out of the vertical.
        uv = uv_layer.uv
        for face in mesh.polygons:
            material = mesh.materials[face.material_index]
            if not material or not material.name.startswith('Washed linen') or face.area <= 1e-10:
                continue
            loops = list(face.loop_indices)
            for first, second in zip(loops, loops[1:] + loops[:1]):
                if (uv[first].vector - uv[second].vector).length > 1e-7:
                    continue
                a = mesh.vertices[mesh.loops[first].vertex_index].co
                b = mesh.vertices[mesh.loops[second].vertex_index].co
                if (a - b).length > 1e-7:
                    hem.append(face)
                    break
    if not hem:
        return
    summed = {}
    for face in hem:
        for index in face.vertices:
            point = tuple(mesh.vertices[index].co)
            summed[point] = summed.get(point, Vector((0, 0, 0))) + face.normal * face.area
    normals = [normal.vector.copy() for normal in mesh.corner_normals]
    for face in hem:
        for index in face.loop_indices:
            point = tuple(mesh.vertices[mesh.loops[index].vertex_index].co)
            normals[index] = summed[point].normalized()
    mesh.normals_split_custom_set(normals)


def is_refractive_shadow_caster(obj):
    """Recognize closed, smooth dielectric solids imported from a supplier mesh."""
    if obj.type!='MESH' or not obj.data.vertices or not obj.data.materials:
        return False
    for index in {face.material_index for face in obj.data.polygons}:
        material=obj.data.materials[index]
        if not material or not material.node_tree:
            return False
        output=next((node for node in material.node_tree.nodes if node.type=='OUTPUT_MATERIAL' and node.is_active_output),None)
        if not output or not output.inputs['Surface'].is_linked:
            return False
        if output.inputs['Volume'].is_linked:
            volume = output.inputs['Volume'].links[0].from_node
            if (volume.type != 'VOLUME_ABSORPTION'
                    or volume.inputs['Color'].is_linked or volume.inputs['Density'].is_linked
                    or not all(0 <= channel <= 1 for channel in volume.inputs['Color'].default_value[:3])
                    or not math.isfinite(volume.inputs['Density'].default_value)):
                return False
        shader=output.inputs['Surface'].links[0].from_node
        if shader.type!='BSDF_PRINCIPLED':
            return False
        inputs=shader.inputs
        if any(inputs[key].is_linked for key in ('Transmission Weight','Metallic','Roughness','Alpha')):
            return False
        if (inputs['Transmission Weight'].default_value<.95 or inputs['Metallic'].default_value>.01
                or inputs['Roughness'].default_value>.15 or inputs['Alpha'].default_value<.999):
            return False
    import bmesh
    mesh=bmesh.new()
    try:
        mesh.from_mesh(obj.data)
        bmesh.ops.remove_doubles(mesh,verts=list(mesh.verts),dist=1e-7)
        return len(mesh.edges)>0 and all(e.is_manifold for e in mesh.edges) and mesh.calc_volume(signed=True)>0
    finally:
        mesh.free()

def enable_refracted_shadows(scene):
    casters = [obj for obj in scene.objects if obj.get('lamna_refractive_shadow_caster')]
    if not casters:
        return
    for obj in casters:
        obj.cycles.is_caustics_caster = True
    caster_set = set(casters)
    for obj in scene.objects:
        if obj.type == 'MESH' and obj not in caster_set and obj.visible_shadow:
            obj.cycles.is_caustics_receiver = True
        elif obj.type == 'LIGHT' and obj.data.type in {'AREA', 'POINT', 'SPOT', 'SUN'}:
            obj.data.cycles.is_caustics_light = True
    print(f'[lamna-refracted-shadows] {len(casters)} glass meshes', flush=True)


def correct_gltf_volume_absorption(material):
    """Match glTF transmission at its authored attenuation distance in Cycles."""
    if not material.use_nodes:
        return
    for node in material.node_tree.nodes:
        if node.type != 'VOLUME_ABSORPTION':
            continue
        color, density = node.inputs['Color'], node.inputs['Density']
        if color.is_linked or density.is_linked or density.default_value <= 0:
            continue
        # Blender's glTF importer passes the linear transmittance and inverse
        # distance to a shader that instead expects density times (1 - color).
        coefficients = [-math.log(max(1e-6, min(1, channel))) * density.default_value
                        for channel in color.default_value[:3]]
        maximum = max(coefficients)
        if maximum > 0:
            color.default_value = (*(1 - coefficient / maximum for coefficient in coefficients), 1)
            density.default_value = maximum


def add_diffuse_transmission(material):
    """Add a diffuse transmission lobe for an opted-in thin dielectric material."""
    weight = material.get('lamnaDiffuseTransmissionFactor', 0)
    gain = material.get('lamnaDiffuseTransmissionColorGain')
    if (not isinstance(weight, (int, float)) or not 0 < weight <= 1
            or gain is None or not hasattr(gain, '__len__') or len(gain) != 3
            or any(not isinstance(channel, (int, float)) or not 0 <= channel <= 4 for channel in gain)
            or not material.node_tree):
        return

    nodes = material.node_tree.nodes
    links = material.node_tree.links
    output = next((node for node in nodes if node.type == 'OUTPUT_MATERIAL' and node.is_active_output), None)
    if output is None or not output.inputs['Surface'].is_linked:
        return
    surface = output.inputs['Surface'].links[0].from_node
    if surface.type != 'BSDF_PRINCIPLED':
        return

    color = nodes.new('ShaderNodeVectorMath')
    color.operation = 'MULTIPLY'
    color.inputs[1].default_value = gain
    base = surface.inputs['Base Color']
    if base.is_linked:
        links.new(base.links[0].from_socket, color.inputs[0])
    else:
        color.inputs[0].default_value = base.default_value[:3]
    bounded = nodes.new('ShaderNodeVectorMath')
    bounded.operation = 'MINIMUM'
    bounded.inputs[1].default_value = (1, 1, 1)
    links.new(color.outputs[0], bounded.inputs[0])
    transmission = nodes.new('ShaderNodeBsdfTranslucent')
    links.new(bounded.outputs[0], transmission.inputs['Color'])
    normal = surface.inputs['Normal']
    if normal.is_linked:
        links.new(normal.links[0].from_socket, transmission.inputs['Normal'])

    blend = nodes.new('ShaderNodeMixShader')
    blend.inputs[0].default_value = weight
    links.new(surface.outputs[0], blend.inputs[1])
    links.new(transmission.outputs[0], blend.inputs[2])
    # Apply the original alpha mask outside both scattering lobes. A leaf
    # cutout remains transparent and a leaf surface never becomes see-through.
    alpha = surface.inputs['Alpha']
    result = blend.outputs[0]
    if alpha.is_linked or alpha.default_value < 1:
        clip = nodes.new('ShaderNodeMixShader')
        if alpha.is_linked:
            coverage = alpha.links[0].from_socket
            links.remove(alpha.links[0])
            links.new(coverage, clip.inputs[0])
        else:
            clip.inputs[0].default_value = alpha.default_value
        alpha.default_value = 1
        transparent = nodes.new('ShaderNodeBsdfTransparent')
        links.new(transparent.outputs[0], clip.inputs[1])
        links.new(result, clip.inputs[2])
        result = clip.outputs[0]
    links.new(result, output.inputs['Surface'])


def import_supplier(item, lamp_output=1):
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
            upholstery = [value for key in ('upholstery', 'throwUpholstery') if (value := model.get(key))]
            glaze = model.get('ceramicGlaze')
            varnish = model.get('tabletopVarnish')
            if model.get('variant') or upholstery or glaze or varnish:
                import tempfile
                import os
                if model.get('variant'):
                    variants = doc.get('extensions', {}).get('KHR_materials_variants', {}).get('variants', [])
                    variant = [entry['name'] for entry in variants].index(model['variant'])
                    for mesh in doc['meshes']:
                        for primitive in mesh['primitives']:
                            mappings = primitive.get('extensions', {}).get('KHR_materials_variants', {}).get('mappings', [])
                            for mapping in mappings:
                                if variant in mapping['variants']:
                                    primitive['material'] = mapping['material']
                                    break
                for finish in upholstery:
                    apply_supplier_upholstery(doc, finish)
                if glaze:
                    coat = 'KHR_materials_clearcoat'
                    used = doc.setdefault('extensionsUsed', [])
                    if coat not in used:
                        used.append(coat)
                    for surface in doc.get('materials', []):
                        surface.setdefault('extensions', {})[coat] = {
                            'clearcoatFactor': glaze['weight'],
                            'clearcoatRoughnessFactor': glaze['roughness'],
                        }
                if varnish:
                    for surface in doc.get('materials', []):
                        if surface.get('name') not in varnish['materials']:
                            continue
                        coat = surface.get('extensions', {}).get('KHR_materials_clearcoat')
                        if coat is not None:
                            coat['clearcoatFactor'] = varnish['weight']
                            coat['clearcoatRoughnessFactor'] = varnish['roughness']
                body = json.dumps(doc, separators=(',', ':')).encode()
                body += b' ' * (-len(body) % 4)
                tail = asset.read()
                with tempfile.NamedTemporaryFile(suffix='.glb', delete=False) as tmp:
                    tmp.write(struct.pack('<4sIIII', magic, version, 20+len(body)+len(tail), len(body), chunk) + body + tail)
                try:
                    bpy.ops.import_scene.gltf(filepath=tmp.name)
                finally:
                    os.unlink(tmp.name)
            else:
                bpy.ops.import_scene.gltf(filepath=model['file'])
        imported = set(bpy.data.objects) - previous
        meshes = [obj for obj in imported if obj.type == 'MESH' and obj.data.vertices]
        if bpy.context.scene.render.engine == 'CYCLES':
            materials = {slot.material for obj in meshes for slot in obj.material_slots if slot.material}
            has_volume = 'KHR_materials_volume' in doc.get('extensionsUsed', [])
            for material in materials:
                if has_volume:
                    correct_gltf_volume_absorption(material)
                add_diffuse_transmission(material)
                if model.get('porcelainBody') and material.use_nodes:
                    surface = material.node_tree.nodes.get('Principled BSDF')
                    if surface is not None:
                        # Approximate white porcelain using the thin-coupon
                        # transmission range in Sugiyama et al. (1996).
                        surface.subsurface_method = 'RANDOM_WALK'
                        surface.inputs['Subsurface Weight'].default_value = 1
                        surface.inputs['Subsurface Scale'].default_value = .0027
                        surface.inputs['Subsurface Radius'].default_value = (1, .84, .67)
            finishes = {}
            if (model.get('catalogId') == 'built-in:decor:studio-arched-mixer'
                    and model.get('url') == '/furniture/studio-arched-mixer.glb'):
                finishes = {'Satin brass': 'brass', 'Satin chrome': 'chromium', 'Polished chrome': 'chromium'}
            elif (model.get('catalogId') == 'built-in:decor:art-vanity-mirror'
                  and model.get('url') == '/furniture/oval-vanity-mirror.glb'):
                finishes = {'Satin brass frame': 'brass'}
            for material in materials:
                kind = finishes.get(material.name.partition('.')[0])
                if (model.get('catalogId') == 'built-in:decor:studio-courtyard-balustrade'
                        and model.get('url') == '/furniture/studio-courtyard-balustrade.glb'
                        and material.name.partition('.')[0] == 'Clear glass'):
                    apply_parallel_glass_transport(material)
                if kind is not None:
                    bsdf = material.node_tree.nodes.get('Principled BSDF')
                    if bsdf is not None:
                        apply_conductor_optics(material, bsdf, kind)
        if bpy.context.scene.get('lamna_refracted_shadows') and 'KHR_materials_transmission' in doc.get('extensionsUsed', ()):
            for obj in meshes:
                if is_refractive_shadow_caster(obj):
                    obj['lamna_refractive_shadow_caster'] = True
        if model.get('catalogId', '').startswith('built-in:decor:studio-bed-'):
            for obj in meshes:
                shade_catalog_duvet_hem(obj)
        # The editor fits the actual vertices. Transformed local box corners can
        # extend beyond rotated fabric, leaves, or other curved catalogue meshes.
        import numpy as np
        low = np.full(3, np.inf)
        high = np.full(3, -np.inf)
        for obj in meshes:
            xyz = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
            obj.data.vertices.foreach_get('co', xyz)
            matrix = np.asarray(obj.matrix_world)
            points = xyz.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
            low = np.minimum(low, points.min(axis=0))
            high = np.maximum(high, points.max(axis=0))
        if not np.all(high > low):
            raise ValueError('Imported model must have solid extents.')
        if (model.get('catalogId') == 'built-in:decor:studio-bed-channel-floor-length'
                and model.get('url') in (
                    '/furniture/studio-bed-channel-floor-length-folded-with-floor-throw-draped.glb',
                    '/furniture/studio-bed-channel-floor-length-gathered-with-floor-throw-boucle-draped.glb',
                    '/furniture/studio-bed-channel-floor-length-folded-with-floor-throw-narrow-draped.glb',
                    '/furniture/studio-bed-channel-floor-length-gathered-with-floor-throw-boucle-narrow-draped.glb',
                    '/furniture/studio-bed-channel-floor-length-long-drape-throw-turned-down-gathered-lower-folds.glb',
                    '/furniture/studio-bed-channel-floor-length-long-drape-wide-throw-boucle-turned-down-gathered-lower-folds.glb',
                )):
            # The authored frame anchors the bed when the fabric extends past the foot.
            bounds = doc.get('asset', {}).get('extras', {}).get('lamnaReferenceBounds', {})
            lo, hi = np.asarray(bounds.get('min', ()), dtype=float), np.asarray(bounds.get('max', ()), dtype=float)
            if lo.shape == hi.shape == (3,) and np.all(hi > lo):
                lower, upper = np.array((lo[0], -hi[2], lo[1])), np.array((hi[0], -lo[2], hi[1]))
                if np.all(lower >= low-.0001) and np.all(upper <= high+.0001):
                    low, high = lower, upper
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
        if model.get('catalogId') == 'built-in:decor:art-vanity-mirror':
            if model.get('mirrorConstruction') == 'back-silvered' and bpy.context.scene.render.engine == 'CYCLES':
                apply_back_silvered_mirror(meshes, outer)
            add_vanity_mirror_probe(meshes, outer)
        if item.get('lampOptics') and lamp_output > 0:
            light_supplier_bulbs(meshes, item['lampOptics'], lamp_output, item.get('lampKelvin'))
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


def catalogue_swatch_photo_bounds(image):
    """Exclude catalogue paper around a contrasting finish, including narrow partial rims."""
    import numpy as np

    width, height = image.size
    full = (0., 0., 1., 1.)
    if min(width, height) < 64:
        return full
    if width * height > 4_000_000:
        # Inspect the frame on a small copy. Keep the original pixels for the
        # shader, including on full-sheet photographs with a printed border.
        probe = image.copy()
        try:
            scale = 1024 / max(width, height)
            probe.scale(max(1, round(width * scale)), max(1, round(height * scale)))
            return catalogue_swatch_photo_bounds(probe)
        finally:
            bpy.data.images.remove(probe)
    if len(image.pixels) != width * height * 4:
        return full
    values = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(values)
    rgb = values.reshape(height, width, 4)[:, :, :3]
    outer = np.concatenate((rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]))
    border = np.median(outer, axis=0)
    near_border = np.max(np.abs(rgb - border), axis=2) < .07
    edge_matches = [edge.mean() >= .9 for edge in (near_border[0], near_border[-1], near_border[:, 0], near_border[:, -1])]
    # Thin white catalogue frames can have a single antialiased outer row.
    # Require three intact white edges and a contrasting centre before accepting it.
    # Byte-image pixels from Blender use the stored channel encoding here.
    # Convert the linear-light limits to that encoding for catalogue JPEG/WebP.
    def limit(linear):
        return linear if image.is_float else 1.055 * linear ** (1 / 2.4) - .055
    thin_white = (min(border) > limit(.82) and sum(edge_matches) >= 3 and
                  all((edge.min(axis=1) > limit(.42)).mean() >= .9 for edge in (rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1])) and
                  np.percentile(rgb[height//4:3*height//4, width//4:3*width//4], 90) < limit(.35))
    if not all(edge_matches) and not thin_white:
        def rim(lines):
            depth, length = lines.shape[:2]
            maximum = min(12, math.ceil(depth * .016))
            transition = False
            for n in range(maximum + 1):
                line = lines[n, length // 10:math.ceil(.9 * length)]
                high, low = line.max(axis=1), line.min(axis=1)
                if ((low >= 195/255) & (high >= 238/255)).mean() < .92:
                    if not n:
                        return 0
                    if (high < 215/255).mean() >= .85:
                        return n + 1
                    if transition:
                        return 0
                    transition = True
                elif transition:
                    return 0
            return 0
        columns = rgb.swapaxes(0, 1)
        left, right, bottom, top = rim(columns), rim(columns[::-1]), rim(rgb), rim(rgb[::-1])
        if left or right or bottom or top:
            left, right, bottom, top = (max(n, 1) for n in (left, right, bottom, top))
            return ((left + .5) / width, (bottom + .5) / height,
                    (width - right - .5) / width, (height - top - .5) / height)
        return full
    if near_border[height//4:3*height//4, width//4:3*width//4].mean() > .1:
        return full

    rows = near_border[:, width//4:3*width//4].mean(axis=1) >= .9
    columns = near_border[height//4:3*height//4, :].mean(axis=0) >= .9
    bottom, top = np.flatnonzero(~rows)[[0, -1]]
    left, right = np.flatnonzero(~columns)[[0, -1]]
    if not thin_white and min(left, bottom, width - 1 - right, height - 1 - top) < 2:
        return full
    if min((right - left + 1) / width, (top - bottom + 1) / height) < .72:
        return full
    # Move past rounded corners and antialiased borders into the actual finish.
    for inset in range(2, max(3, round(min(width, height) * .06))):
        l, r, b, t = left + inset, right - inset, bottom + inset, top - inset
        if not near_border[np.ix_([b, t], [l, r])].any():
            return ((l + .5) / width, (b + .5) / height, (r + .5) / width, (t + .5) / height)
    return full


def catalogue_photo_repeat_bounds(photo):
    """Repeat the finish itself, excluding the photographed sample's frame."""
    if not photo or not os.path.isfile(photo):
        return None
    if photo not in catalogue_photo_bounds_cache:
        try:
            bounds = catalogue_swatch_photo_bounds(bpy.data.images.load(photo, check_existing=True))
            catalogue_photo_bounds_cache[photo] = bounds if bounds != (0., 0., 1., 1.) else None
        except (OSError, RuntimeError):
            catalogue_photo_bounds_cache[photo] = None
    return catalogue_photo_bounds_cache[photo]


def inset_framed_swatch(bounds):
    left, bottom, right, top = bounds
    inset_x, inset_y = (right - left) * .06, (top - bottom) * .06
    return (left + inset_x, bottom + inset_y, right - inset_x, top - inset_y)


def linked_floor_photo_bounds(floor):
    if not floor.get('materialId', '').startswith('lp-'):
        return None
    bounds = catalogue_photo_repeat_bounds(floor.get('albedo'))
    return inset_framed_swatch(bounds) if bounds and floor.get('mirrored') else bounds


def catalogue_laminate_mappings(modules, registered_spans_mm=None):
    """Use the registered span of this rendition, or estimate an unmeasured photo."""
    paths = set()
    for mod in modules:
        if mod.get('geometry') and not mod['geometry'].get('cornerUvMetres'):
            continue
        inner = mod.get('innerFace') or {}
        for master, path in ((mod.get('laminateMasterId'), mod.get('albedo')), (inner.get('id'), inner.get('albedo'))):
            if master and path:
                paths.add(path)
        band_path = ((mod.get('edgeBand') or {}).get('finish') or {}).get('albedo')
        if band_path:
            paths.add(band_path)

    mappings = {}
    for path in sorted(paths):
        try:
            image = bpy.data.images.load(path, check_existing=True)
            pixels_x, pixels_y = image.size
        except (OSError, RuntimeError):
            continue
        if not pixels_x or not pixels_y:
            continue
        bounds = catalogue_swatch_photo_bounds(image)
        registered = (registered_spans_mm or {}).get(path)
        if registered:
            mappings[path] = (tuple(mm / 1000 for mm in registered), bounds, {})
            continue
        left, bottom, right, top = bounds
        aspect = pixels_x * (right - left) / (pixels_y * (top - bottom))
        # Use one nominal door envelope, not the biggest panel in this render.
        # This is framing for an unmeasured photo, not supplier sheet metadata.
        u, v = (.60, 2.10) if aspect <= 1 else (2.10, .60)
        span_y = max(u / aspect, v) * 1.10
        mappings[path] = ((aspect * span_y, span_y), bounds, {})
    return mappings


def laminate_photo_crop(mapping, face_size, face_axis, sample, broad_face, anchor=None):
    (span_x, span_y), _, recent_by_axis = mapping
    # UV units refer to the clean photo. Wrap first, then sample inside its rim.
    extent = face_size[0] / span_x, face_size[1] / span_y
    free_x, free_y = max(0, 1 - extent[0]), max(0, 1 - extent[1])
    if anchor is not None:
        return extent, (free_x * anchor[0], free_y * anchor[1])
    seed = hashlib.blake2s(repr(sample).encode(), digest_size=4).digest()
    u, v = (int.from_bytes(seed[i:i+2], 'little') / 65535 for i in (0, 2))
    offset = free_x * u, free_y * v
    if broad_face:
        recent = recent_by_axis.setdefault(face_axis, [])
        if recent:
            def overlap(candidate):
                x, y = candidate
                return sum(max(0., min(x + extent[0], px + pw) - max(x, px)) *
                           max(0., min(y + extent[1], py + ph) - max(y, py)) / (age + 1)
                           for age, (px, py, pw, ph) in enumerate(reversed(recent)))

            # Prefer different parts of the supplier photo on neighbouring faces.
            # Keep the grain direction, colour and physical scale of every crop.
            choices = [offset] + [(free_x * x, free_y * y)
                                  for x in (.05, .5, .95) for y in (.05, .5, .95)]
            offset = min(choices, key=overlap)
        recent.append((*offset, *extent))
        if len(recent) > 6:
            recent.pop(0)
    return extent, offset


def edge_tape_uv(u, v, size, span):
    """Map the photograph's grain axis along the run, not across the tape."""
    x, y = u * size[0], v * size[1]
    if size[0] > size[1]:
        x, y = -y, x
    return .5 + x / span[0], .5 + y / span[1]


def route_shutter(obj, cutters, cut_material=None):
    for bit in cutters:
        mesh = bpy.data.meshes.new('Shutter route')
        mesh.from_pydata([(x, -z, y) for x, y, z in bit['vertices']], [], bit['faces'])
        mesh.update()
        if cut_material:
            mesh.materials.append(cut_material)
        tool = bpy.data.objects.new('Shutter route', mesh)
        bpy.context.collection.objects.link(tool)
        try:
            modifier = obj.modifiers.new('Machine shutter face', 'BOOLEAN')
            modifier.operation = 'DIFFERENCE'
            modifier.solver = 'EXACT'
            if cut_material:
                modifier.material_mode = 'TRANSFER'
            modifier.object = tool
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        finally:
            bpy.data.objects.remove(tool, do_unlink=True)
            bpy.data.meshes.remove(mesh)


def round_and_route_shutter(obj, size_m, radius, cutters):
    """Machine the outside of the blank before cutting the decorative grooves."""
    stock = bpy.data.materials.new('Routing stock marker')
    cut = bpy.data.materials.new('Routing cut marker')
    obj.data.materials.append(stock)
    scale = Matrix.Diagonal((*size_m, 1))
    try:
        obj.data.transform(scale)
        bevel = obj.modifiers.new('Shutter blank roundover', 'BEVEL')
        bevel.width = min(radius, min(size_m) / 2)
        bevel.segments = 5
        bevel.limit_method = 'NONE'
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        obj.data.transform(scale.inverted())
        route_shutter(obj, cutters, cut)
        materials = obj.data.materials
        return {face.index for face in obj.data.polygons if materials[face.material_index] == cut}
    finally:
        obj.data.materials.clear()
        bpy.data.materials.remove(stock)
        bpy.data.materials.remove(cut)


def add_box(name, size_m, location_m, rotation_z=0.0, color="#dddddd", roughness=0.55, metallic=0.0, albedo=None, finish='', corner_radius=0, sheen=0, inner_face=None, clearcoat=0, laminate_mappings=None, laminate_master_id=None, edge_band=None, cabinet_front=False, panel_samples=None, shutter_routes=None, routed_core=None, surface_relief=None, photo_anchor=None, cabinet_roughness=None, cabinet_normal=None, cabinet_roughness_range=None, horizontal_brush=False, vertical_oak_grain=False, veneer_roughness_override=False, plaster_variation_percent=100, coat_roughness=None, rug_texture_scale_percent=100, coat_follows_base_normal=False, back_panel_filter=None, cabinet_metalness=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=blender_point(location_m))
    obj = bpy.context.active_object
    obj.name = name
    rounded_routes = bool(cabinet_front and shutter_routes and corner_radius > 0)
    cut_faces = None
    if shutter_routes:
        # Both the bit and stock use the same local unit cube before placement.
        obj.location = (0, 0, 0)
        if rounded_routes:
            cut_faces = round_and_route_shutter(obj, size_m, corner_radius, shutter_routes)
        else:
            route_shutter(obj, shutter_routes)
            # Exact booleans on unpainted stock may insert an empty material slot.
            obj.data.materials.clear()
        obj.location = blender_point(location_m)
    obj.scale = size_m
    obj.rotation_euler = (0, 0, -rotation_z)
    local_face_normals = ((1,0,0), (-1,0,0), (0,0,1), (0,0,-1), (0,-1,0), (0,1,0))
    inner_normal = None
    if inner_face:
        # Convert the cabinet-local face from editor Y-up to Blender Z-up before baking rotation.
        inner_normal = Vector(local_face_normals[inner_face['index']])
    band_finish = edge_band.get('finish') if edge_band else None
    band_faces = {tuple(local_face_normals[index]) for index in edge_band['faces']} if band_finish else set()
    taped_axes = [(axis, sign) for side in band_faces for axis, sign in enumerate(side) if sign]
    band_path = band_finish.get('albedo') if band_finish else None
    band_mapping = (laminate_mappings or {}).get(band_path)
    tape_span = band_mapping[0] if band_mapping else (1.22, 2.44)
    band_relief = edge_band.get('surfaceRelief') if band_finish else None
    def stock_face(face):
        if cut_faces is not None:
            return face.index not in cut_faces
        if not shutter_routes:
            return True
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        return abs(face.normal[axis]) > .99999 and abs(face.center[axis] * face.normal[axis] - .5) < 1e-5
    def tape_normal(face):
        if not band_faces or not stock_face(face):
            return None
        if not rounded_routes:
            return face.normal if tuple(face.normal) in band_faces else None
        candidates = [(face.normal[axis] * sign, axis, sign) for axis, sign in taped_axes
                      if face.normal[axis] * sign > 1e-5
                      and face.center[axis] * sign >= .5 - corner_radius / size_m[axis] - 1e-5]
        if candidates:
            _, axis, sign = max(candidates)
            normal = Vector((0, 0, 0))
            normal[axis] = sign
            return normal
    def panel_finish(label, photo, master):
        # Catalogue names identify printed decor, not procedural stock recipes.
        if master:
            return ''
        if not photo:
            return {'natural oak': 'oak-veneer', 'long grain oak veneer': 'long-grain-oak-front', **WALNUT_VENEER_STOCK}.get(label.strip().lower(), label)
        return label

    finish = panel_finish(finish, albedo, laminate_master_id)
    inner_finish = panel_finish(inner_face['name'], inner_face.get('albedo'), inner_face.get('id')) if inner_face else finish
    if cabinet_front and finish == 'oak-veneer' and not laminate_master_id:
        finish = 'horizontal-oak-front'
        # A separate UV transform does not change the scan on the reverse of
        # an otherwise identical shutter. An assigned inner finish still wins.
        if inner_finish == 'oak-veneer' and not (inner_face or {}).get('id'):
            inner_finish = finish
    veneer = ('teak-veneer', 'oak-veneer', 'stained-teak-veneer', *WALNUT_VENEER_FINISHES)
    routed_veneer_uv = None

    def front_veneer_uv(face_finish, u, v, face_size, reverse=False):
        along_run = location_m[0] * math.cos(rotation_z) + location_m[1] * math.sin(rotation_z)
        # The reverse face inverts U. Its projected origin must follow the same axis.
        sheet_u = u * face_size[0] + (-along_run if reverse else along_run)
        sheet_v = v * face_size[1] + location_m[2]
        if face_finish == 'horizontal-oak-front':
            return (sheet_v, -sheet_u) if vertical_oak_grain else (sheet_u, sheet_v)
        if face_finish == 'long-grain-oak-front':
            return (sheet_u / 1.8, sheet_v / 1.8) if vertical_oak_grain else (sheet_v / 1.8, -sheet_u / 1.8)
        # The walnut scan is 1.8 m square with its grain along V.
        if face_size[0] >= face_size[1]:
            return (-sheet_v / 1.8, sheet_u / 1.8)
        return (sheet_u / 1.8, sheet_v / 1.8)

    if panel_samples or albedo or cabinet_roughness or cabinet_normal or cabinet_metalness or band_finish or finish in CABINET_VENEER_SCANS or inner_finish in CABINET_VENEER_SCANS or finish in veneer or inner_finish in veneer or (inner_face and inner_face.get('albedo')):
        uv = obj.data.uv_layers.active
        width, depth, height = size_m
        mappings = laminate_mappings or {}
        for face in obj.data.polygons:
            band_axis = tape_normal(face)
            banded = band_axis is not None
            n = band_axis if banded else face.normal
            inner = inner_normal is not None and face.normal.dot(inner_normal) > .99 and stock_face(face)
            face_finish = inner_finish if inner else finish
            custom = (panel_samples or {}).get('inner' if inner else 'outer')
            mapping = mappings.get(inner_face.get('albedo')) if inner and inner_face.get('id') else None
            if not inner and laminate_master_id:
                mapping = mappings.get(albedo)
            if abs(n.z) > .5:
                face_size = width, depth
                across = height
            elif abs(n.y) > .5:
                face_size = width, height
                across = depth
            else:
                face_size = depth, height
                across = width
            extent, offset = (1, 1), (0, 0)
            if mapping and not custom and not banded:
                sample = (location_m, size_m, rotation_z, tuple(n))
                extent, offset = laminate_photo_crop(mapping, face_size, tuple(n), sample, across * 3 < min(face_size), photo_anchor)
            for index in face.loop_indices:
                p = obj.data.vertices[obj.data.loops[index].vertex_index].co
                if abs(n.z) > 0.5:
                    u, v = p.x, p.y * n.z
                elif abs(n.y) > 0.5:
                    u, v = -p.x * n.y, p.z
                else:
                    u, v = p.y * n.x, p.z
                if banded:
                    uv.data[index].uv = edge_tape_uv(u, v, face_size, tape_span)
                elif custom:
                    angle = math.radians(custom['rotationDeg'])
                    x = u * face_size[0] * 1000 - custom['offsetXmm']
                    y = v * face_size[1] * 1000 - custom['offsetYmm']
                    uv.data[index].uv = (.5 + (x*math.cos(angle) + y*math.sin(angle))/custom['widthMm'],
                                         .5 + (y*math.cos(angle) - x*math.sin(angle))/custom['heightMm'])
                elif face_finish in CABINET_VENEER_SCANS and not banded:
                    uv.data[index].uv = front_veneer_uv(face_finish, u, v, face_size, reverse=n.y > .5)
                elif face_finish in veneer and not banded and not mapping:
                    # Align the scanned grain with the long dimension of each face.
                    length, span = face_size
                    if span > length:
                        u, v, length, span = v, -u, span, length
                    if face_finish == 'oak-veneer':
                        # The 1.8 m oak scan runs along V. Stagger the cut across panels.
                        uv.data[index].uv = ((v * span + location_m[0]) / 1.8, (u * length + location_m[1]) / 1.8)
                    else:
                        uv.data[index].uv = (u * length + .5, v * span + .5)
                else:
                    uv.data[index].uv = ((u + .5) * extent[0] + offset[0], (v + .5) * extent[1] + offset[1])
        if (shutter_routes and not routed_core and cabinet_front and
                finish in CABINET_VENEER_SCANS and
                not (panel_samples or albedo or laminate_master_id or cabinet_roughness or cabinet_normal or cabinet_metalness)):
            # Carry the visible veneer across the groove, using the same front
            # coordinates on the cut surfaces and the original outer face.
            projected = obj.data.uv_layers.new(name='Routed veneer projection', do_init=True)
            for face in obj.data.polygons:
                if stock_face(face):
                    continue
                for index in face.loop_indices:
                    p = obj.data.vertices[obj.data.loops[index].vertex_index].co
                    projected.data[index].uv = front_veneer_uv(finish, p.x, p.z, (width, height))
            obj.data.uv_layers.active = uv
            uv.active_render = True
            routed_veneer_uv = projected.name

    def photo_wrap(side, path, master):
        mapping = (laminate_mappings or {}).get(path)
        custom = (panel_samples or {}).get(side)
        if not mapping or not (custom or master):
            return {}
        return dict(repeat_bounds=mapping[1] if mapping[1] != (0., 0., 1., 1.) else None,
                    mirror_photo=bool(master and (not custom or custom.get('wrap') == 'mirror')))

    obj.data.materials.append(make_pbr_material(
        f"{name}-mat", color, roughness, metallic, albedo_path=albedo, finish=finish, sheen=sheen,
        clearcoat=clearcoat, coat_roughness=coat_roughness, coat_follows_base_normal=coat_follows_base_normal,
        panel_uv=bool((panel_samples or {}).get('outer')), surface_relief=surface_relief,
        cabinet_roughness=cabinet_roughness, cabinet_normal=cabinet_normal, cabinet_metalness=cabinet_metalness,
        cabinet_roughness_range=cabinet_roughness_range, center_mapped_roughness=cabinet_roughness_range is not None,
        photo_uv_map=routed_veneer_uv, brush_yaw=rotation_z if horizontal_brush else None,
        veneer_roughness_override=veneer_roughness_override, plaster_variation_percent=plaster_variation_percent,
        rug_texture_scale_percent=rug_texture_scale_percent, **photo_wrap('outer', albedo, laminate_master_id)))
    if inner_face:
        obj.data.materials.append(make_pbr_material(name+'-inner', inner_face['color'], inner_face.get('roughness', .45),
                                metallic=inner_face.get('metalness', 0), albedo_path=inner_face.get('albedo'),
                                finish=inner_finish, clearcoat=inner_face.get('clearcoat', 0), coat_roughness=inner_face.get('coatRoughness'), coat_follows_base_normal=bool(inner_face.get('coatFollowsBaseNormal')), panel_uv=bool((panel_samples or {}).get('inner')), surface_relief=inner_face.get('surfaceRelief'),
                                cabinet_roughness=inner_face.get('cabinetRoughness'), cabinet_normal=inner_face.get('cabinetNormal'),
                                cabinet_roughness_range=inner_face.get('cabinetRoughnessRange'),
                                cabinet_metalness=inner_face.get('cabinetMetalness'),
                                center_mapped_roughness=inner_face.get('cabinetRoughnessRange') is not None,
                                **photo_wrap('inner', inner_face.get('albedo'), inner_face.get('id'))))
        for face in obj.data.polygons:
            if face.normal.dot(inner_normal) > 0.99 and stock_face(face):
                face.material_index = 1
    if band_finish:
        band_slot = len(obj.data.materials)
        band_bounds = band_mapping[1] if band_mapping and band_mapping[1] != (0., 0., 1., 1.) else None
        obj.data.materials.append(make_pbr_material(name+'-edge-band', band_finish['color'], edge_band.get('roughness', .48),
                                                   albedo_path=band_path, clearcoat=edge_band.get('clearcoat', 0),
                                                   repeat_bounds=band_bounds, mirror_photo=bool(band_path), surface_relief=band_relief))
        for face in obj.data.polygons:
            if tape_normal(face) is not None:
                face.material_index = band_slot
    if shutter_routes and routed_core:
        slot = len(obj.data.materials)
        obj.data.materials.append(make_pbr_material(name+'-cut-core', routed_core['color'], .85, finish=routed_core['name']))
        for face in obj.data.polygons:
            if not stock_face(face):
                face.material_index = slot
    if back_panel_filter:
        backing_normal = Vector(local_face_normals[back_panel_filter['index']])
        faces = [face for face in obj.data.polygons
                 if face.normal.dot(backing_normal) > .99 and stock_face(face)]
        if faces:
            slot = len(obj.data.materials)
            material = obj.data.materials[faces[0].material_index]
            obj.data.materials.append(material_with_albedo_filter(material, back_panel_filter['tint']))
            for face in faces:
                face.material_index = slot
    # The press map uses metre-scale object coordinates and box normals. Keep
    # its local axes on the panel instead of baking the room yaw into the mesh.
    pressed = surface_relief == 'hpl-suede' or (inner_face or {}).get('surfaceRelief') == 'hpl-suede' or band_relief == 'hpl-suede'
    bpy.ops.object.transform_apply(location=False, rotation=not pressed and finish not in RUG_MAPPED_SURFACES, scale=True)
    if rounded_routes:
        for face in obj.data.polygons:
            face.use_smooth = face.index not in cut_faces
        obj.modifiers.new('Flat front and rounded edge normals', 'WEIGHTED_NORMAL')
    elif corner_radius > 0 or ((cabinet_front or name.startswith('Mod') or finish == 'teak-veneer') and min(size_m) > 0.003):
        bevel = obj.modifiers.new('Rounded edge', 'BEVEL')
        bevel.width = corner_radius or min(.002 if cabinet_front else .0012, min(size_m) / 8)
        bevel.segments = 5 if corner_radius or cabinet_front else 2
        bevel.harden_normals = True
        if len(band_faces) == 4 and not shutter_routes and not band_path:
            # Every rounded edge touches the tape on a fully banded rectangular board.
            bevel.material = band_slot
        elif band_faces and not shutter_routes:
            # Blender splits bevel faces between adjacent materials by default.
            # A real tape wraps the round on its specified side.
            round_width = bevel.width
            bpy.ops.object.modifier_apply(modifier=bevel.name)
            to_stock = Matrix.Rotation(0 if pressed else rotation_z, 3, 'Z')
            for face in obj.data.polygons:
                normal, center = to_stock @ face.normal, to_stock @ face.center
                sides = [(abs(normal[axis]), axis, sign) for axis, sign in taped_axes
                         if normal[axis] * sign > 1e-4
                         and center[axis] * sign >= size_m[axis] / 2 - round_width - 1e-5]
                if not sides:
                    continue
                _, axis, sign = max(sides)
                face.material_index = band_slot
                if not band_path:
                    continue
                u_axis, v_axis, u_sign, v_sign = ((1, 2, sign, 1), (0, 2, -sign, 1), (0, 1, 1, sign))[axis]
                uv = obj.data.uv_layers.active
                for loop_index in face.loop_indices:
                    point = to_stock @ obj.data.vertices[obj.data.loops[loop_index].vertex_index].co
                    u_size, v_size = size_m[u_axis], size_m[v_axis]
                    uv.data[loop_index].uv = edge_tape_uv(point[u_axis] * u_sign / u_size, point[v_axis] * v_sign / v_size,
                                                           (u_size, v_size), tape_span)
        if cabinet_front:
            for face in obj.data.polygons:
                face.use_smooth = True
            obj.modifiers.new('Flat front and rounded edge normals', 'WEIGHTED_NORMAL')
        if finish == 'mattress-ticking':
            for face in obj.data.polygons:
                face.use_smooth = True
            obj.modifiers.new('Mattress seam normals', 'WEIGHTED_NORMAL')
    return obj


def add_furniture_welting(name, part, location):
    welt = part['welting']
    curve = bpy.data.curves.new(name + '-welting', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = welt['radiusMm'] / 1000
    curve.bevel_resolution = 2
    for path in welt['paths']:
        spline = curve.splines.new('POLY')
        spline.points.add(len(path) - 1)
        for point, (x, y, z) in zip(spline.points, path):
            point.co = (x / 1000, -z / 1000, y / 1000, 1)
        spline.use_cyclic_u = True
    obj = bpy.data.objects.new(curve.name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(location)
    obj.rotation_euler.z = part['yaw']
    curve.materials.append(make_pbr_material(curve.name, '#cbc9c3', .89, sheen=.32))


def add_custom_body(name, module, location, laminate_mappings=None, material=None):
    body = module['geometry']
    positions = body['positions']
    # The Y-up to Z-up rotation preserves the source mesh's outward winding.
    vertices = [(positions[i], -positions[i + 2], positions[i + 1]) for i in range(0, len(positions), 3)]
    press_yaw = math.radians(module.get('pressFrameYaw', 0))
    if press_yaw:
        c, s = math.cos(press_yaw), math.sin(press_yaw)
        vertices = [(c*x - s*y, s*x + c*y, z) for x, y, z in vertices]
    indices = body.get('index') or range(len(vertices))
    faces = [(indices[i], indices[i + 1], indices[i + 2]) for i in range(0, len(indices), 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    uv = body.get("uv")
    normals = body.get('cornerNormals')
    if normals and len(normals) == len(mesh.loops) * 3:
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        # Match the local press axes without changing the rendered world normals.
        corner_normals = [(normals[i], -normals[i + 2], normals[i + 1])
                          for i in range(0, len(normals), 3)]
        if press_yaw:
            corner_normals = [(c*x - s*y, s*x + c*y, z) for x, y, z in corner_normals]
        mesh.normals_split_custom_set(corner_normals)
    sampled = bool((module.get('sample') or {}).get('outer'))
    mapping = (laminate_mappings or {}).get(module.get('albedo'))
    corner_uv = body.get('cornerUvMetres')
    metres = bool(corner_uv and len(corner_uv) == 2 * len(mesh.loops) and mapping)
    stock_veneer = None
    if corner_uv and len(corner_uv) == 2 * len(mesh.loops) and not module.get('laminateMasterId') and not module.get('albedo'):
        stock_veneer = {'natural oak': 'horizontal-oak-front',
                        'walnut veneer': 'walnut-veneer-scan'}.get((module.get('materialName') or '').strip().lower())
    # Raised same-stock faces have UVs in the host shutter's unit rectangle,
    # even when its mesh vertices have already been rotated into the room.
    automatic = bool(mapping and not sampled and module.get('cabinetFront') and
                     module.get('laminateMasterId') and module.get('photoAnchor') is not None)
    local_sample = body.get('localFinishSampleMm')
    worktop_uv = body.get('worktopFinishUv')
    aligned_to_worktop = bool(worktop_uv and len(worktop_uv) == 2 * len(mesh.loops))
    if aligned_to_worktop:
        uv_layer = mesh.uv_layers.new(name='Continuous worktop finish')
        uv_layer.data.foreach_set('uv', worktop_uv)
    elif metres and not local_sample:
        span, _, _ = mapping
        uv_layer = mesh.uv_layers.new(name='Face UV')
        for loop in mesh.loops:
            i = 2 * loop.index
            uv_layer.data[loop.index].uv = (.5 + corner_uv[i] / span[0], .5 + corner_uv[i + 1] / span[1])
    elif module.get('localMaterialId') and not uv and corner_uv and len(corner_uv) == 2 * len(mesh.loops):
        uv_layer = mesh.uv_layers.new(name='Local material UV')
        width, height = (local_sample['widthMm'] / 1000, local_sample['heightMm'] / 1000) if local_sample else (1, 1)
        for loop in mesh.loops:
            i = 2 * loop.index
            uv_layer.data[loop.index].uv = (.5 + corner_uv[i] / width, .5 + corner_uv[i + 1] / height)
    elif stock_veneer:
        uv_layer = mesh.uv_layers.new(name='Veneer UV')
        for loop in mesh.loops:
            i = 2 * loop.index
            u, v = corner_uv[i], corner_uv[i + 1]
            # The oak scan runs along U; the walnut scan runs along V.
            uv_layer.data[loop.index].uv = (v, -u) if stock_veneer == 'horizontal-oak-front' else (u / 1.8, v / 1.8)
    elif uv and len(uv) == 2 * len(vertices):
        extent, offset = (1, 1), (0, 0)
        if automatic:
            extent, offset = laminate_photo_crop(mapping, (module['width'] / 1000, module['height'] / 1000),
                                                (0, -1, 0), None, True, module['photoAnchor'])
        oak_origin = module.get('oakStockUvOrigin') if not module.get('albedo') else None
        walnut_origin = module.get('walnutStockUvOrigin') if not module.get('albedo') else None
        origin = walnut_origin if walnut_origin is not None else oak_origin
        uv_layer = mesh.uv_layers.new(name="Face UV")
        for loop in mesh.loops:
            i = 2 * loop.vertex_index
            if origin is not None:
                sheet_u = origin[0] + (uv[i] - .5) * module['width'] / 1000
                sheet_v = origin[1] + (uv[i + 1] - .5) * module['height'] / 1000
                if walnut_origin is not None:
                    # Match the adjacent stock box: rotate the 1.8 m scan along the longer axis.
                    u, v = (-sheet_v, sheet_u) if module['width'] >= module['height'] else (sheet_u, sheet_v)
                    uv_layer.data[loop.index].uv = (u / 1.8, v / 1.8)
                else:
                    uv_layer.data[loop.index].uv = (sheet_v, -sheet_u) if module.get('verticalOakGrain') else (sheet_u, sheet_v)
            else:
                uv_layer.data[loop.index].uv = (uv[i] * extent[0] + offset[0], uv[i + 1] * extent[1] + offset[1])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(location)
    obj.rotation_euler.z = -press_yaw
    if material is not None:
        mesh.materials.append(material)
        return obj
    finish = '' if module.get('laminateMasterId') else (module.get('materialName') or '')
    if stock_veneer:
        finish = stock_veneer
    if module.get('cabinetFront') and not module.get('laminateMasterId') and not module.get('albedo'):
        finish = {'natural oak': 'horizontal-oak-front',
                  'walnut veneer': 'walnut-veneer-scan'}.get(finish.strip().lower(), finish)
    mesh.materials.append(make_pbr_material(
        name + '-mat', module.get('color') or '#a47551', module.get('roughness', 0.45),
        module.get('metallic', 0.0), albedo_path=module.get('albedo'), finish=finish,
        clearcoat=module.get('clearcoat', 0), coat_roughness=module.get('coatRoughness'), coat_follows_base_normal=bool(module.get('coatFollowsBaseNormal')), panel_uv=sampled, surface_relief=module.get('surfaceRelief'),
        cabinet_roughness=None if module.get('overrideMappedRoughness') else module.get('cabinetRoughness'),
        cabinet_normal=module.get('cabinetNormal'),
        cabinet_metalness=module.get('cabinetMetalness'),
        cabinet_roughness_range=module.get('cabinetRoughnessRange'),
        center_mapped_roughness=module.get('cabinetRoughnessRange') is not None,
        mirror_photo=not aligned_to_worktop and (metres or automatic or bool(
            module.get('laminateMasterId') and ((module.get('sample') or {}).get('outer') or {}).get('wrap') == 'mirror')),
        repeat_bounds=mapping[1] if not aligned_to_worktop and (metres or sampled or automatic) and
        mapping and mapping[1] != (0., 0., 1., 1.) else None,
        surface_tint=module.get('surfaceTint'),
        plaster_variation_percent=module.get('plasterVariationPercent', 100)))
    return obj


def add_sweep(sweep):
    name = 'Sweep-' + sweep['id']
    positions, normals, indices, uvs = (sweep[k] for k in ('positions', 'normals', 'indices', 'uvs'))
    verts = [(x/1000, -z/1000, y/1000) for x, y, z in zip(positions[::3], positions[1::3], positions[2::3])]
    faces = list(zip(indices[::3], indices[1::3], indices[2::3]))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in zip(normals[::3], normals[1::3], normals[2::3])])
    uv = mesh.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', [value for vertex in indices for value in (uvs[2*vertex], uvs[2*vertex+1])])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(make_pbr_material('Modeled profile', sweep['color'], sweep['roughness'], sweep.get('metalness', 0)))
    return obj


def is_quartz_finish(finish):
    return bool(re.search(r'\bquartz\b', finish.lower().replace('_', ' ')))


def evaluated_worktop_mesh(slab):
    if slab.type == 'MESH' and not slab.modifiers:
        return slab
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(slab.evaluated_get(depsgraph))
    name, location = slab.name, slab.location.copy()
    bpy.data.objects.remove(slab, do_unlink=True)
    slab = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(slab)
    slab.location = location
    return slab


def assign_worktop_edge_finish(slab, thickness, material):
    slab = evaluated_worktop_mesh(slab)
    mesh = slab.data
    edge_slot = len(mesh.materials)
    mesh.materials.append(material)
    half = thickness / 2000
    for face in mesh.polygons:
        levels = [mesh.vertices[index].co.z for index in face.vertices]
        is_cap = any(all(abs(z - cap) < .000001 for z in levels) for cap in (-half, half))
        if not is_cap:
            face.material_index = edge_slot
    return slab


def worktop_tangents(slab, top, repeat, smooth_return, photo_plan):
    # The normal map needs UV derivatives in the same frame as the stone photo.
    slab = evaluated_worktop_mesh(slab)
    mesh = slab.data
    angle = math.radians(top.get('finishRotationDeg', 0))
    c, s = math.cos(angle), math.sin(angle)
    u = repeat.get('widthMm', 1000) / 1000
    v = repeat.get('heightMm', 1000) / 1000
    v_sign = 1 if photo_plan else -1
    uv = mesh.uv_layers.new(name='Worktop photo tangents')
    mesh.uv_layers.active = uv
    uv.active_render = True
    for face in mesh.polygons:
        for i in face.loop_indices:
            co = mesh.vertices[mesh.loops[i].vertex_index].co
            normal = mesh.corner_normals[i].vector if smooth_return else face.normal
            depth = top['thickness'] / 2000 - co.z
            x, y = co.x + depth * normal.x, -co.y - depth * normal.y
            uv.data[i].uv = ((c*x+s*y)/u, v_sign*(c*y-s*x)/v)
    return slab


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
    finish = top.get('materialName') or top.get('material') or ''
    stone = MARBLE_MAPS.get(re.sub(r'[\s_-]+', ' ', finish.strip().lower()))
    default_repeat = 1200 if stone == 'travertine-beige' and not top.get('albedo') else 1000
    repeat = top.get('finishRepeat') or {'widthMm': default_repeat, 'heightMm': default_repeat}
    quartz = is_quartz_finish(finish)
    roughness = top.get('renderRoughness', .25 if quartz else .35)
    mapped_roughness = top.get('roughnessMap')
    mapped_normal = top.get('normalMap')
    edge_roughness = top.get('renderEdgeRoughness')
    marble = stone is not None
    # Stock stone is sampled in Blender XY. Supplier photos use plan XY.
    photo_plan = not marble or bool(top.get('albedo') and os.path.isfile(top['albedo']))
    bullnose = top.get('edgeProfile') == 'bullnose'
    profile = top.get('profileMesh') if top.get('edgeProfile') == 'ogee' else None
    plan_uv = profile.get('loopPlanUV') if profile else None

    def finish_material(value, remap):
        roughness_range = (max(0, 2*value-1), min(1, 2*value)) if mapped_roughness and remap else None
        return make_pbr_material('Worktop finish', top['color'], roughness=value,
            metallic=top.get('metallic', 0), clearcoat=top.get('clearcoat', 0),
            albedo_path=top.get('albedo'), finish='engineered-quartz' if quartz else finish, plan_mapping=True,
            surface_tint=top.get('renderBaseColor'),
            stone_relief_percent=top.get('stoneReliefPercent', 100),
            subsurface_mm=top.get('renderSubsurfaceMm', 0),
            panel_uv=bool(plan_uv), smooth_slab_return=bullnose,
            cabinet_roughness=mapped_roughness, cabinet_normal=mapped_normal, cabinet_roughness_range=roughness_range,
            center_mapped_roughness=roughness_range is not None,
            plan_rotation=top.get('finishRotationDeg', 0), plan_repeat=(repeat.get('widthMm', 1000), repeat.get('heightMm', 1000)),
            slab_top=top['topZ']/1000 if marble or top.get('albedo') or mapped_roughness or mapped_normal or top.get('finishRotationDeg') or repeat.get('widthMm', 1000) != 1000 or repeat.get('heightMm', 1000) != 1000 else None)

    def edge_finish(slab):
        if edge_roughness is None:
            return slab
        material = finish_material(edge_roughness, True)
        return assign_worktop_edge_finish(slab, top['thickness'], material)

    curve.materials.append(finish_material(roughness, 'renderRoughness' in top))
    if profile:
        mesh = bpy.data.meshes.new('Ogee worktop')
        mesh.from_pydata([(x/1000, -y/1000, (top['thickness']/2-d)/1000) for x, y, d in profile['vertices']], [], profile['faces'])
        mesh.materials.append(curve.materials[0])
        mesh.update()
        if plan_uv:
            angle = math.radians(top.get('finishRotationDeg', 0))
            c, s = math.cos(angle), math.sin(angle)
            u, v = repeat.get('widthMm', 1000), repeat.get('heightMm', 1000)
            sign = 1 if photo_plan else -1
            uv = mesh.uv_layers.new(name='Unrolled stone')
            for i, (x, y) in enumerate(plan_uv):
                uv.data[i].uv = ((c*x+s*y)/u, sign*(c*y-s*x)/v)
        for face in mesh.polygons:
            face.use_smooth = True
        mesh.normals_split_custom_set([(x,-y,-z) for x,y,z in profile['loopNormals']])
        slab = bpy.data.objects.new('Ogee worktop', mesh)
        slab.location = obj.location
        bpy.context.collection.objects.link(slab)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(curve)
        slab.name = 'Worktop-' + top['id']
        return edge_finish(slab)
    if bullnose or (top.get('edgeProfile') == 'eased' and top['thickness'] >= 6):
        # Weld the cap and perimeter so the profile cuts into the drawn slab.
        import bmesh
        depsgraph = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
        work = bmesh.new()
        work.from_mesh(mesh)
        bmesh.ops.remove_doubles(work, verts=list(work.verts), dist=.000001)
        bmesh.ops.recalc_face_normals(work, faces=list(work.faces))
        if bullnose:
            # Cutouts are separate through-cuts, not additional finished outer edges.
            outside = {tuple(Vector((p['x'] / 1000, -p['y'] / 1000))) for p in top['polygon']}
            rim = [edge for edge in work.edges if edge.is_manifold
                   and abs(edge.verts[0].co.z - edge.verts[1].co.z) < 1e-6
                   and all((v.co.x, v.co.y) in outside for v in edge.verts)
                   and any(abs(f.normal.z) > .99 for f in edge.link_faces)
                   and any(abs(f.normal.z) < .01 for f in edge.link_faces)]
            # Leave a microscopic flat at the equator to avoid coincident rings.
            roll = bmesh.ops.bevel(work, geom=rim, offset=top['thickness'] / 2000 * .99999,
                                   segments=12, profile=.5, affect='EDGES', clamp_overlap=True)
            for face in roll['faces']:
                face.smooth = True
            # Keep the mitres between adjoining perimeter runs crisp.
            for edge in work.edges:
                if edge.is_manifold and edge.calc_face_angle() > math.radians(25):
                    edge.smooth = False
        work.to_mesh(mesh)
        work.free()
        name = obj.name
        slab = bpy.data.objects.new(name, mesh)
        slab.location = obj.location
        bpy.context.collection.objects.link(slab)
        bpy.data.objects.remove(obj, do_unlink=True)
        slab.name = name
        bpy.data.curves.remove(curve)
        if not bullnose:
            bevel = slab.modifiers.new('Eased stone edge', 'BEVEL')
            bevel.width = .0015
            bevel.segments = 3
            bevel.limit_method = 'ANGLE'
            # Keep the 1.5 mm profile independent of the cap's hidden triangulation.
            bevel.loop_slide = False
            bevel.harden_normals = True
    else:
        slab = obj
    if mapped_normal:
        slab = worktop_tangents(slab, top, repeat, bullnose, photo_plan)
    return edge_finish(slab)


def horizontal_surface(name, ring, z, facing_up, thickness=0):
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
    if thickness > 0:
        solid = obj.modifiers.new('Bulkhead returns', 'SOLIDIFY')
        solid.thickness = thickness
        solid.offset = -1
    return mesh


def add_staircase(stair):
    prefix = 'Stair-' + stair['id']
    treads = sorted(stair['treads'], key=lambda tread: tread['topZ'])
    tread_mat = make_pbr_material('Stair tread', '#a16207', .85, .04)
    landing_mat = make_pbr_material('Stair landing', '#7c5a3a', .9)
    rail_mat = make_pbr_material('Stair railing', '#1f2937', .45, .6)

    def point(p, z):
        return (p['x']/1000, p['y']/1000, z/1000)

    def tube(name, points, radius, material):
        if len(points) < 2:
            return
        curve = bpy.data.curves.new(name, 'CURVE')
        curve.dimensions = '3D'
        curve.bevel_depth = radius
        curve.bevel_resolution = 2
        curve.use_fill_caps = True
        spline = curve.splines.new('POLY')
        spline.points.add(len(points)-1)
        for sample, p in zip(spline.points, points):
            sample.co = (*blender_point(p), 1)
        curve.materials.append(material)
        ob = bpy.data.objects.new(name, curve)
        bpy.context.collection.objects.link(ob)

    for i, tread in enumerate(treads):
        top = tread['topZ']
        landing = tread.get('isLanding', False)
        depth = max(top, 200) if landing else stair['riserHeight']
        name = prefix + ('-Landing-' if landing else '-Tread-') + str(i)
        mesh = horizontal_surface(name, tread['polygon'], top/1000, True, depth/1000)
        mesh.materials.append(landing_mat if landing else tread_mat)
        if not landing:
            a, b, c = (Vector((p['x'], p['y'])) for p in tread['front'])
            edge = b-a
            if edge.length > 0:
                # The front joins the lower step, not the side of the flight.
                centre = (a+b)/2 + (a-c).normalized()*12.5
                add_box(name+'-Nose', (edge.length/1000,.025,.018),
                        (centre.x/1000,centre.y/1000,(top-9)/1000), math.atan2(edge.y,edge.x),
                        '#78350f', .7, .05)

    stringer = stair.get('stringerStyle')
    if stringer == 'mono':
        drop = stair['monoStringerDropMm']
        points = [tuple(sum(v)/len(v) for v in zip(*(point(p,t['topZ']-drop) for p in t['polygon']))) for t in treads]
        tube(prefix+'-Mono', points, .08, make_pbr_material('Mono stringer', '#374151', .45, .6))
    elif stringer in ('open', 'closed'):
        for side in ('left','right'):
            base = [point(q['p'], q['z']-80) for q in stair['railPath'][side]]
            if stringer == 'closed':
                tube(prefix+'-Stringer-'+side, base, .06, make_pbr_material('Closed stringer', '#1f2937', .5, .4))
                continue
            for p,q in zip(base,base[1:]):
                span = math.hypot(q[0]-p[0], q[1]-p[1])
                if span > .001:
                    add_box(prefix+'-Open-stringer-'+side, (span,.05,abs(q[2]-p[2])+.04),
                            ((p[0]+q[0])/2,(p[1]+q[1])/2,min(p[2],q[2])),
                            math.atan2(q[1]-p[1],q[0]-p[0]), '#3f3a33', .85)

    rail = stair.get('railing')
    if rail is None:
        return
    height = rail.get('height',900)/1000
    style = rail.get('style','vertical-bar')
    sides = rail.get('sides','both')
    for side in ('left','right') if sides == 'both' else (sides,):
        base = [point(q['p'],q['z']) for q in stair['railPath'][side]]
        top = [(x,y,z+height) for x,y,z in base]
        name = prefix+'-Rail-'+side
        if len(base) < 2:
            continue
        tube(name, top, .022, rail_mat)
        for x,y,z in base:
            add_box(name+'-Post', (.025,.025,height), (x,y,z+height/2), color='#1f2937', roughness=.45, metallic=.6)
        if style == 'horizontal-cable':
            for part in (.25,.5,.75):
                tube(name+'-Cable', [(x,y,z+height*part) for x,y,z in base], .005, rail_mat)
        elif style == 'glass-panel':
            faces = [(2*i,2*i+2,2*i+3,2*i+1) for i in range(len(base)-1)]
            mesh = bpy.data.meshes.new(name+'-Glass')
            mesh.from_pydata([blender_point(p) for pair in zip(base,top) for p in pair], [], faces)
            mesh.update()
            mesh.materials.append(window_glazing('clear'))
            bpy.context.collection.objects.link(bpy.data.objects.new(mesh.name,mesh))
        else:
            spacing = max(.025, rail.get('postSpacing',900)/4000)
            for p,q in zip(base,base[1:]):
                count = min(32,max(1,round(math.hypot(q[0]-p[0],q[1]-p[1])/spacing)))
                for i in range(1,count):
                    x,y,z = (a+(b-a)*i/count for a,b in zip(p,q))
                    add_box(name+'-Bar', (.012,.012,height), (x,y,z+height/2), color='#1f2937', roughness=.45, metallic=.6)


def ceiling_emission(name, color, strength, rgb=None):
    mat = make_pbr_material(name, color).copy()
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Emission Color'].default_value = (*rgb, 1) if rgb is not None else hex_to_rgba(color)
    bsdf.inputs['Emission Strength'].default_value = strength
    mat['lamna_fixture_emission'] = True
    return mat


def architectural_aperture_strength(power, area, output, color, rgb=None):
    # An approximate Lambertian aperture, graded separately from the photometric
    # light object. Cap the full-output highlight before dimming so a dimmed
    # narrow optic does not stay clipped at the same brightness as full power.
    r, g, b = rgb if rgb is not None else hex_to_rgba(color)[:3]
    luminance = max(.05, .2126 * r + .7152 * g + .0722 * b)
    return min(24, .12 * max(0, power) / (math.pi * max(area, 1e-6) * luminance)) * output


def add_recessed_grid_optic(fixture, output, location, materials):
    """Represent the ceiling aperture of an unstyled downlight in camera and reflections."""
    nominal_diameter = fixture.get('emitterDiameterMm') or 100
    radius = max(.005, nominal_diameter / 2000)
    color = fixture.get('color') or '#fff8e8'
    rgb = fixture_rgb(color, fixture.get('kelvin'))
    strength = architectural_aperture_strength(fixture.get('power', 0), math.pi * (.8 * radius)**2, output, color, rgb)
    lens_key = (color, strength, rgb) if strength > 0 else ('#dcdbd7', 0, None)
    if lens_key not in materials:
        lens = ceiling_emission('Recessed grid lens', *lens_key)
        lens.cycles.emission_sampling = 'NONE'
        materials[lens_key] = lens
    trim = make_pbr_material('Recessed grid trim', '#a6a39d', .46)
    x, y, z = location
    for name, width, drop, material in (('Trim', radius, .004, trim),
                                        ('Diffuser', .8 * radius, .0065, materials[lens_key])):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=width, depth=.003,
                                            location=blender_point((x, y, z-drop)))
        optic = bpy.context.active_object
        optic.name = 'Recessed grid ' + name
        optic.visible_shadow = False
        optic.visible_diffuse = False
        optic.data.materials.append(material)


def default_cove_aperture(edge, lamp, mount_mm):
    # Only replace the stock unmeasured beam on a linked, unmoved strip.
    return (lamp and lamp.get('kind') == 'cove' and lamp.get('ies') == 'cove-strip'
            and not any(lamp.get(k) for k in ('iesText', 'housing', 'aim'))
            and not os.path.isfile(os.path.join(os.path.dirname(__file__), 'ies', 'cove-strip.ies'))
            and abs(lamp['x'] - edge['x']) <= 1 and abs(lamp['z'] - edge['y']) <= 1
            and abs(lamp['y'] - mount_mm) <= 1 and abs(lamp['size']*1000 - edge['length']) <= 1)


def cove_diffuser_angular_gain(nodes, links, spread):
    """Match the visible diffuser to the normalized Cycles area-light spread."""
    half = spread / 2
    tangent = math.tan(half)
    # The small-angle limit avoids subtracting nearly equal values.
    normalization = 1 / (tangent - half) if half > .05 else 3 / half**3
    geometry = nodes.new('ShaderNodeNewGeometry')
    cosine = nodes.new('ShaderNodeVectorMath')
    cosine.operation = 'DOT_PRODUCT'
    links.new(geometry.outputs['True Normal'], cosine.inputs[0])
    links.new(geometry.outputs['Incoming'], cosine.inputs[1])

    def scalar(operation, source, value=None, reverse=False):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        links.new(source, node.inputs[1 if reverse else 0])
        if value is not None:
            node.inputs[0 if reverse else 1].default_value = value
        return node.outputs[0]

    bounded_cosine = scalar('MINIMUM', scalar('MAXIMUM', cosine.outputs['Value'], 1e-5), 1)
    ray_tangent = scalar('TANGENT', scalar('ARCCOSINE', bounded_cosine))
    falloff = scalar('MAXIMUM', scalar('SUBTRACT', ray_tangent, tangent, reverse=True), 0)
    return scalar('MULTIPLY', falloff, normalization)


def add_cove_aperture(edge, z, height, strip_color, lamp, output):
    length, width = edge['length']/1000, .02
    spread = math.radians(max(1, min(180, lamp.get('beamDeg', 140))))
    watts = lamp['power'] * output
    tint = hex_to_rgba(strip_color)
    color = lamp.get('color') or '#ffffff'
    rgb = tuple(a*b for a, b in zip(hex_to_rgba(color)[:3], tint))
    radiant_watts = 0
    if watts > 0:
        # The extrusion meets the ceiling at the top. Its two luminous sides
        # wash the adjacent wall and lid; its narrow underside lights below.
        # Equal radiance over those faces divides flux in proportion to area.
        from mathutils import Euler
        center = Vector(blender_point((edge['x']/1000, edge['y']/1000, z-height/2)))
        for name, tilt, breadth, offset in [('base', 0, width, height/2),
                                            ('left', math.pi/2, height, width/2),
                                            ('right', -math.pi/2, height, width/2)]:
            rotation = Euler((tilt, 0, -edge['angle']))
            normal = rotation.to_matrix() @ Vector((0, 0, -1))
            bpy.ops.object.light_add(type='AREA', location=center + normal*(offset+.002))
            source = bpy.context.object
            source.name = 'Cove aperture ' + lamp['id'] + ' ' + name
            source.data.shape = 'RECTANGLE'
            source.data.size, source.data.size_y = length, breadth
            source.rotation_euler = rotation
            source.data.spread = spread
            set_fixture_output(source.data, color, watts*breadth/(width+2*height),
                               lamp.get('normalizeLuminousOutput'), tint=strip_color)
            radiant_watts += source.data.energy
            source.visible_glossy = False
    radiance = radiant_watts / (math.pi * length * (width + 2*height))
    mat = ceiling_emission('Cove diffuser', strip_color, radiance)
    tree = mat.node_tree
    shader = tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Color'].default_value = (*rgb, 1)
    # Keep the visible diffuser and reflections, but let the finite aperture
    # supply the actual flux. A second mesh emitter would double-light the room.
    ray = tree.nodes.new('ShaderNodeLightPath')
    visible = tree.nodes.new('ShaderNodeMath')
    visible.operation = 'MAXIMUM'
    tree.links.new(ray.outputs['Is Camera Ray'], visible.inputs[0])
    tree.links.new(ray.outputs['Is Glossy Ray'], visible.inputs[1])
    transmitted = tree.nodes.new('ShaderNodeMath')
    transmitted.operation = 'MAXIMUM'
    tree.links.new(visible.outputs[0], transmitted.inputs[0])
    tree.links.new(ray.outputs['Is Transmission Ray'], transmitted.inputs[1])
    # Diffuse transmission can still set Is Transmission Ray, and a later
    # glossy bounce does not erase an earlier diffuse reflection.
    diffuse = tree.nodes.new('ShaderNodeMath')
    diffuse.operation = 'MAXIMUM'
    tree.links.new(ray.outputs['Is Diffuse Ray'], diffuse.inputs[0])
    tree.links.new(ray.outputs['Diffuse Depth'], diffuse.inputs[1])
    optical = tree.nodes.new('ShaderNodeMath')
    optical.operation = 'LESS_THAN'
    optical.inputs[1].default_value = .5
    tree.links.new(diffuse.outputs[0], optical.inputs[0])
    appearance = tree.nodes.new('ShaderNodeMath')
    appearance.operation = 'MULTIPLY'
    tree.links.new(transmitted.outputs[0], appearance.inputs[0])
    tree.links.new(optical.outputs[0], appearance.inputs[1])
    gain = tree.nodes.new('ShaderNodeMath')
    gain.operation = 'MULTIPLY'
    gain.inputs[1].default_value = shader.inputs['Emission Strength'].default_value
    visible_response = appearance.outputs[0]
    if spread < math.pi and watts > 0:
        angular = tree.nodes.new('ShaderNodeMath')
        angular.operation = 'MULTIPLY'
        tree.links.new(visible_response, angular.inputs[0])
        tree.links.new(cove_diffuser_angular_gain(tree.nodes, tree.links, spread), angular.inputs[1])
        visible_response = angular.outputs[0]
    tree.links.new(visible_response, gain.inputs[0])
    tree.links.new(gain.outputs[0], shader.inputs['Emission Strength'])
    mat.cycles.emission_sampling = 'NONE'
    return mat


def add_false_ceiling(ceiling, fixture_output=1, soffit_top=None, lights=(), overrides=None, physical_coves=False):
    handled = set()
    z = ceiling['height'] / 1000
    # Extend the downward-facing underside up to the lid on solid partial drops.
    concealed = ceiling.get('concealedCove')
    thickness = max(0, soffit_top-z) if soffit_top is not None and not ceiling['cove'] else 0
    if concealed:
        thickness = concealed['trayThicknessMm'] / 1000
    mesh = horizontal_surface('False ceiling', ceiling['polygon'], z, facing_up=False, thickness=thickness)
    selected = ceiling.get('finish')
    concrete = selected in ('cast-concrete', 'panel-formed-concrete')
    mesh.materials.append(make_pbr_material('Ceiling finish', ceiling['color'], roughness=.9 if concrete else .85,
                                            finish='ceiling-' + selected if concrete else 'interior-paint'))
    if ceiling['fixtures']:
        fixtures = {lt['id']: lt for lt in lights if lt.get('id')}
        legacy_lamp = None
        lenses = {}
        for pt in ceiling['fixtures']:
            key = pt.get('fixtureId')
            radius, depth, drop = .05, .02, .05
            if key:
                fixture = fixtures.get(key, {})
                if fixture.get('housing'):
                    continue  # The authored fitting already supplies its own lens.
                radius = (fixture.get('emitterDiameterMm') or 100) / 2000
                depth, drop = .004, .004  # Keep the lens behind the emitting plane.
                output = 0 if fixture.get('on') is False else fixture_output * float((overrides or {}).get(key, 100)) / 100
                power = fixture.get('power', 0)
                color = (fixture.get('color') or '#fff8e8') if power * output > 0 else '#ffffff'
                rgb = fixture_rgb(color, fixture.get('kelvin')) if power * output > 0 else None
                strength = architectural_aperture_strength(power, math.pi * radius**2, output, color, rgb)
                lens_key = (color, strength, rgb)
                if lens_key not in lenses:
                    lens = ceiling_emission('Recessed aperture', *lens_key)
                    lens.cycles.emission_sampling = 'NONE'
                    lenses[lens_key] = lens
                lamp = lenses[lens_key]
            else:
                if legacy_lamp is None:
                    legacy_lamp = ceiling_emission('Downlight diffuser', '#fff2cc', 2 * fixture_output)
                lamp = legacy_lamp
            bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth,
                location=blender_point((pt['x']/1000, pt['y']/1000, z-drop)))
            obj = bpy.context.active_object
            obj.name = 'Downlight diffuser'
            if key:
                obj.visible_shadow = False
                obj.visible_diffuse = False
            obj.data.materials.append(lamp)
    if ceiling['cove']:
        fixtures = {lt['id']: lt for lt in lights if lt.get('id')}
        strips = {}
        height = ceiling['coveHeight'] / 1000
        for edge in ceiling['cove']:
            strength = 1.4 * fixture_output
            key = edge.get('fixtureId')
            if key:
                lamp = fixtures.get(key)
                # The generated 420 lm strip has nominal power 1.4. A missing
                # lamp in a linked bank is off or hidden, not an ambient source.
                strength = (lamp['power'] * fixture_output * (overrides or {}).get(key, 100) / 100
                            if lamp and lamp.get('on') is not False else 0)
            lamp = fixtures.get(key)
            if concealed and (not lamp or default_cove_aperture(edge, lamp, ceiling['height'])):
                if lamp:
                    output = fixture_output * (overrides or {}).get(key, 100) / 100 if lamp.get('on') is not False else 0
                    add_concealed_cove_light(edge, lamp, output, z + concealed['emitterOffsetMm'] / 1000,
                                             ceiling['coveColor'])
                    handled.add(key)
                continue
            if physical_coves and default_cove_aperture(edge, lamp, ceiling['height']):
                output = fixture_output * (overrides or {}).get(key, 100)/100 if lamp.get('on') is not False else 0
                material = add_cove_aperture(edge, z, height, ceiling['coveColor'], lamp, output)
                handled.add(key)
            else:
                if strength not in strips:
                    strips[strength] = ceiling_emission('Cove strip', ceiling['coveColor'], strength)
                material = strips[strength]
            obj = add_box('Cove strip', (edge['length']/1000, 0.02, height),
                (edge['x']/1000, edge['y']/1000, z-height/2), edge['angle'])
            obj.data.materials[0] = material
    return handled


def add_concealed_cove_light(edge, lamp, output, height, strip_color):
    if output <= 0 or lamp['power'] <= 0:
        return
    # The opaque tray hides the emitter from below. Light reaches the room by reflection.
    bpy.ops.object.light_add(type='AREA', location=blender_point((edge['x']/1000, edge['y']/1000, height)))
    emitter = bpy.context.object
    emitter.name = 'Concealed cove ' + lamp['id']
    emitter.rotation_euler = (math.pi, 0, -edge['angle'])
    emitter.data.shape = 'RECTANGLE'
    emitter.data.size = edge['length'] / 1000
    emitter.data.size_y = .02
    emitter.data.spread = math.radians(max(1, min(180, lamp.get('beamDeg', 95))))
    set_fixture_output(emitter.data, lamp.get('color') or '#ffffff', lamp['power'] * output,
                       lamp.get('normalizeLuminousOutput'), tint=strip_color)


def resolve_floor_tiling(tile, floor):
    """Respect explicit materials; recover named oak in older floor layouts."""
    if tile.get('surfaceMaterial') == 'room-finish' and floor:
        return {**tile, 'roomFinish': floor}
    if tile.get('surfaceMaterial') or tile.get('albedo'):
        return tile
    name = tile.get('materialName')
    if (not name and floor and not floor.get('albedo') and
            (tile.get('legacyFullRoomBoardLayout') or tile.get('polygon') == floor.get('polygon'))):
        # A legacy full-room wood layout can name its finish on the substrate.
        # Do not infer wood from colour or assign it to an arbitrary tiled inset.
        w, h = tile['tileWidth'], tile['tileHeight']
        if tile.get('pattern') in ('running-bond', 'herringbone') and max(w, h) >= 3 * min(w, h):
            name = floor.get('materialName')
    if (name or '').strip().lower() in ('natural oak', 'natural-oak'):
        return {**tile, 'surfaceMaterial': 'natural-oak'}
    return tile


def assign_room_tile_uv(mesh, tile):
    if not tile.get('roomFinish'):
        return
    primary = mesh.uv_layers.active
    repeat = tile.get('roomFinishRepeat') or {}
    u_scale = 1000 / repeat.get('widthMm', 1000)
    v_scale = 1000 / repeat.get('heightMm', 1000)
    room_uv = mesh.uv_layers.new(name='Room finish UV')
    for loop in mesh.loops:
        x, y, _ = mesh.vertices[loop.vertex_index].co
        room_uv.data[loop.index].uv = (x * u_scale, -y * v_scale)
    mesh.uv_layers.active = primary
    primary.active_render = True


def add_floor_tiling(tile):
    ring = tile['polygon']
    name = 'Floor tile area-' + tile['id']
    coverage = tile.get('coverageMesh')
    if coverage:
        xy = coverage['positions']
        ring = [{'x': x, 'y': y} for x, y in zip(xy[::2], xy[1::2])]
        indices = coverage['indices']
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(p['x']/1000, -p['y']/1000, .001) for p in ring], [],
                         list(zip(indices[::3], indices[1::3], indices[2::3])))
        mesh.update()
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    else:
        mesh = horizontal_surface(name, ring, 0.001, facing_up=True)
    pattern = tile.get('pattern', 'grid')
    gap = tile['grout']
    if pattern not in ('grid', 'running-bond'):
        if tile.get('faces'):
            mesh.materials.append(make_pbr_material('Tile grout', tile.get('groutColor', '#898681'), roughness=.8))
            add_patterned_floor_faces(tile)
            return
        mesh.materials.append(make_pbr_material('Floor tile', tile['color']))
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
    assign_room_tile_uv(mesh, tile)
    mesh.materials.append(tile_surface_material(tile))


def add_patterned_floor_faces(tile):
    layout = tile['faces']
    points = layout['positions']
    depths = layout.get('depthsMm')
    if depths:
        vertices = [(x / 1000, -y / 1000, .0014 - depth / 1000)
                    for x, y, depth in zip(points[::2], points[1::2], depths)]
    else:
        vertices = [(x / 1000, -y / 1000, .0014) for x, y in zip(points[::2], points[1::2])]
    triangles = layout['indices']
    mesh = bpy.data.meshes.new('Patterned floor faces-' + tile['id'])
    mesh.from_pydata(vertices, [], list(zip(triangles[::3], triangles[1::3], triangles[2::3])))
    mesh.update()
    layer = mesh.uv_layers.new(name='Individual tile UV')
    uvs = layout['uv']
    for loop in mesh.loops:
        start = 2 * loop.vertex_index
        layer.data[loop.index].uv = uvs[start:start + 2]
    if tile.get('surfaceMaterial') == 'natural-oak' and tile['tileWidth'] != tile['tileHeight']:
        # Some legacy parquet meshes encode UVs in plan axes, not board axes.
        # Classify by the physical length per UV unit, even on clipped triangles.
        for face in mesh.polygons:
            loops = list(face.loop_indices)
            i, j, k = [mesh.loops[n].vertex_index for n in loops]
            a, b = vertices[j][0]-vertices[i][0], vertices[j][1]-vertices[i][1]
            c, d = vertices[k][0]-vertices[i][0], vertices[k][1]-vertices[i][1]
            du, dv = uvs[2*j]-uvs[2*i], uvs[2*j+1]-uvs[2*i+1]
            eu, ev = uvs[2*k]-uvs[2*i], uvs[2*k+1]-uvs[2*i+1]
            if abs(du*ev-dv*eu) < 1e-10:
                continue
            u_longer = math.hypot(a*ev-c*dv, b*ev-d*dv) > math.hypot(c*du-a*eu, d*du-b*eu)
            if u_longer != (tile['tileWidth'] > tile['tileHeight']):
                for n in loops:
                    u,v = layer.data[n].uv
                    layer.data[n].uv = (v,u)
    assign_room_tile_uv(mesh, tile)
    mesh.materials.append(tile_surface_material({**tile, 'pattern': 'grid', 'grout': 0}))
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)


def tile_surface_material(tile):
    pattern = tile.get('pattern', 'grid')
    gap = tile['grout']
    pitch_x, pitch_y = tile['tileWidth'] + gap, tile['tileHeight'] + gap
    finish = tile.get('finish', 'satin')
    grout_color = tile.get('groutColor', '#898681')
    surface = tile.get('surfaceMaterial', 'ceramic')
    oak = surface == 'natural-oak'
    plain_oak = oak and tile.get('woodGrain') == 'plain'
    concrete = surface == 'concrete-paver'
    directional_sheen = tile.get('woodSheenPercent', 0) / 100 if oak else 0
    stone = MARBLE_MAPS.get(surface.replace('-', ' '))
    travertine = stone == 'travertine-beige'
    room_finish = tile.get('roomFinish') or {}
    finish_coat = room_finish.get('clearcoat', 0)
    room_tint = tile.get('roomFinishTint') if room_finish else None
    relief_percent = tile.get('roomFinishReliefPercent', 100) if room_finish else 100
    photo_bounds = linked_floor_photo_bounds(room_finish)
    mirrored = bool(room_finish.get('mirrored') and room_finish.get('albedo'))
    repeat = None
    if oak:
        repeat = tile.get('woodRepeatMm', 1800)
    elif stone or concrete:
        default_repeat = 4000 if concrete else 1200 if stone == 'travertine-beige' else 1000
        repeat = tile.get('stoneRepeatMm', default_repeat)
    rough_center = tile.get('surfaceRoughness')
    coat_roughness = tile.get('woodCoatRoughness') if oak and finish != 'matte' and not room_finish else None
    key = ('floor-tile', surface, plain_oak, repeat, directional_sheen, tile['color'], pitch_x, pitch_y, gap, pattern, finish, grout_color, rough_center,
           photo_bounds, mirrored, finish_coat, coat_roughness, room_tint, relief_percent, *(room_finish.get(field) for field in ('color', 'albedo', 'roughnessMap', 'normalMap')))
    if key in material_cache:
        return material_cache[key]
    rough_min, rough_span = {'matte': (.52, .24), 'polished': (.09, .10)}.get(finish, (.24, .24))
    if rough_center is not None:
        half_span = min(rough_span / 2, rough_center, 1 - rough_center)
        rough_min, rough_span = rough_center - half_span, 2 * half_span
    mat = make_pbr_material('Floor finish', room_finish.get('color', tile['color']),
        roughness=rough_min + rough_span / 2, clearcoat=finish_coat,
        albedo_path=room_finish.get('albedo'), plan_mapping=bool(room_finish), panel_uv=bool(room_finish),
        cabinet_roughness=room_finish.get('roughnessMap'), cabinet_normal=room_finish.get('normalMap'),
        cabinet_roughness_range=(rough_min, rough_min + rough_span),
        repeat_bounds=photo_bounds, mirror_photo=mirrored, photo_uv_map='Room finish UV' if room_finish else None,
        stone_relief_percent=relief_percent, center_mapped_roughness=rough_center is not None).copy()
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    coords = nodes.new('ShaderNodeSeparateXYZ')
    links.new(nodes.new('ShaderNodeTexCoord').outputs['UV'], coords.inputs[0])

    def math_node(operation, first, second=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        if isinstance(first, (float, int)):
            node.inputs[0].default_value = first
        else:
            links.new(first, node.inputs[0])
        if isinstance(second, (float, int)):
            node.inputs[1].default_value = second
        elif second is not None:
            links.new(second, node.inputs[1])
        return node.outputs[0]

    x, y = coords.outputs['X'], coords.outputs['Y']
    row = math_node('FLOOR', y)
    if pattern == 'running-bond':
        x = math_node('ADD', x, math_node('MULTIPLY', math_node('FLOORED_MODULO', row, 2), .5))
    tile_index = nodes.new('ShaderNodeCombineXYZ')
    links.new(math_node('FLOOR', x), tile_index.inputs['X'])
    links.new(row, tile_index.inputs['Y'])
    seed = nodes.new('ShaderNodeTexWhiteNoise')
    links.new(tile_index.outputs['Vector'], seed.inputs['Vector'])
    channels = nodes.new('ShaderNodeSeparateColor')
    links.new(seed.outputs['Color'], channels.inputs['Color'])

    # Quarter-turns on square tiles and half-turns on rectangles avoid cloning
    # the scan in every cell while preserving the designer's joint grid.
    tile_uv = nodes.new('ShaderNodeCombineXYZ')
    links.new(math_node('FRACT', x), tile_uv.inputs['X'])
    links.new(math_node('FRACT', y), tile_uv.inputs['Y'])
    rotate = nodes.new('ShaderNodeVectorRotate')
    rotate.rotation_type = 'Z_AXIS'
    rotate.inputs['Center'].default_value = (.5, .5, 0)
    turns = 4 if not oak and abs(tile['tileWidth'] - tile['tileHeight']) < .01 else 2
    steps = math_node('FLOOR', math_node('MULTIPLY', channels.outputs['Green'], turns))
    links.new(math_node('MULTIPLY', steps, math.tau / turns), rotate.inputs['Angle'])
    links.new(tile_uv.outputs['Vector'], rotate.inputs['Vector'])
    uv = rotate.outputs['Vector']
    surface_color = None
    if concrete:
        # Sample in plan metres so changing the layout cannot restart the scan.
        plan = nodes.new('ShaderNodeVectorMath')
        plan.operation = 'MULTIPLY'
        links.new(nodes.new('ShaderNodeNewGeometry').outputs['Position'], plan.inputs[0])
        plan.inputs[1].default_value = (1000 / repeat, -1000 / repeat, 0)
        stone_uv = plan.outputs['Vector']
        surface_color = surface_map(mat, 'ceiling-cast-concrete.png', stone_uv, color_space='sRGB')
        relief_map = surface_color
        rough_map = surface_map(mat, 'ceramic-roughness.png', stone_uv)
    elif stone:
        # UVs are in tile pitches. Keep the stone in physical units even if
        # a joint moves or a rectangular tile is cut from a square sample.
        physical_uv = nodes.new('ShaderNodeCombineXYZ')
        links.new(math_node('MULTIPLY', coords.outputs['X'], pitch_x / repeat), physical_uv.inputs['X'])
        links.new(math_node('MULTIPLY', coords.outputs['Y'], pitch_y / repeat), physical_uv.inputs['Y'])
        stone_uv = physical_uv.outputs[0]
        surface_color = surface_map(mat, stone + '-color.jpg', stone_uv, color_space='sRGB')
        relief_map = surface_map(mat, TRAVERTINE_HEIGHT_MAP if travertine else stone + '-height.jpg', stone_uv)
        rough_map = surface_map(mat, stone + '-roughness.jpg', stone_uv)
    elif oak:
        # The scan's grain runs along V. Crop a physical board from its
        # 1.8 m repeat and vary the start position deterministically by board.
        board = nodes.new('ShaderNodeSeparateXYZ')
        links.new(uv, board.inputs[0])
        long_x = tile['tileWidth'] >= tile['tileHeight']
        along, across = (board.outputs['X'], board.outputs['Y']) if long_x else (board.outputs['Y'], board.outputs['X'])
        wood = nodes.new('ShaderNodeCombineXYZ')
        links.new(math_node('ADD', math_node('MULTIPLY', across, min(pitch_x, pitch_y) / repeat),
                            channels.outputs['Blue']), wood.inputs['X'])
        links.new(math_node('ADD', math_node('MULTIPLY', along, max(pitch_x, pitch_y) / repeat),
                            channels.outputs['Green']), wood.inputs['Y'])
        uv = wood.outputs[0]
        scan = 'oak-front' if plain_oak else 'oak'
        if plain_oak:
            # The plain scan runs along U. Sample it in the floor's V-aligned grain frame.
            rotate_scan = nodes.new('ShaderNodeVectorRotate')
            rotate_scan.rotation_type = 'Z_AXIS'
            rotate_scan.inputs['Angle'].default_value = -math.pi / 2
            links.new(uv, rotate_scan.inputs['Vector'])
            uv = rotate_scan.outputs['Vector']
        scanned_color = surface_map(mat, scan + '-color.jpg', uv, color_space='sRGB')
        # Remap the scan's tangent axes into the tiling UV frame. The scan
        # runs along V even on horizontal boards, and alternate cuts rotate 180°.
        components = nodes.new('ShaderNodeSeparateXYZ')
        links.new(surface_map(mat, scan + '-normal.jpg', uv), components.inputs[0])
        tangent_color = nodes.new('ShaderNodeCombineXYZ')
        sign = math_node('SUBTRACT', 1, math_node('MULTIPLY', 2, steps))
        # Rotate the sampled normal back into the floor grain frame before
        # applying the board orientation and its seeded half turn.
        across_normal = components.outputs['X']
        along_normal = components.outputs['Y']
        if plain_oak:
            across_normal = math_node('SUBTRACT', 1, components.outputs['Y'])
            along_normal = components.outputs['X']
        axes = (along_normal, across_normal) if long_x else (across_normal, along_normal)
        for dest, source in zip(('X', 'Y'), axes):
            value = math_node('SUBTRACT', source, .5)
            links.new(math_node('ADD', .5, math_node('MULTIPLY', sign, value)), tangent_color.inputs[dest])
        links.new(components.outputs['Z'], tangent_color.inputs['Z'])
        pores = nodes.new('ShaderNodeNormalMap')
        links.new(tangent_color.outputs[0], pores.inputs['Color'])
        rough_map = surface_map(mat, scan + '-roughness.jpg', uv)
        anisotropy = bsdf.inputs.get('Anisotropic') or bsdf.inputs.get('Anisotropic IOR Level')
        if directional_sheen and anisotropy is not None:
            # The UV frame follows the laid board, including rotated and
            # alternating parquet. The grain has direction but no polarity.
            tangent = nodes.new('ShaderNodeTangent')
            tangent.direction_type = 'UV_MAP'
            links.new(tangent.outputs['Tangent'], bsdf.inputs['Tangent'])
            bsdf.inputs['Anisotropic Rotation'].default_value = 0 if long_x else .25
            anisotropy.default_value = directional_sheen * {'matte': .30, 'polished': .55}.get(finish, .45)
        # Normalize each linear channel of the oak scan so the saved stain
        # still controls the board's average colour. Preserve local hue
        # variation through the growth rings, knots and lighter sapwood.
        normalized = nodes.new('ShaderNodeVectorMath')
        normalized.operation = 'DIVIDE'
        normalized.inputs[1].default_value = (.391736, .255862, .165814) if plain_oak else (.361, .212, .099)
        links.new(scanned_color, normalized.inputs[0])
        board_color = nodes.new('ShaderNodeVectorMath')
        board_color.operation = 'SCALE'
        links.new(normalized.outputs['Vector'], board_color.inputs[0])
        grade = math_node('ADD', .82, math_node('MULTIPLY', .36, channels.outputs['Red']))
        links.new(math_node('MULTIPLY', .89, grade), board_color.inputs['Scale'])
        surface_color = board_color.outputs['Vector']
    else:
        relief_map = surface_map(mat, 'ceramic-tone.png', uv)
        rough_map = surface_map(mat, 'ceramic-roughness.png', uv)
        grain = math_node('ADD', .86, math_node('MULTIPLY', .20, relief_map))
        grade = math_node('ADD', .97, math_node('MULTIPLY', .09, channels.outputs['Red']))
    variation = nodes.new('ShaderNodeMixRGB')
    variation.blend_type = 'MULTIPLY'
    variation.inputs[1].default_value = hex_to_rgba(tile['color'])
    variation.inputs[0].default_value = 1
    links.new(surface_color if surface_color is not None else math_node('MULTIPLY', grain, grade), variation.inputs[2])
    tint = variation.outputs[0]
    if stone and not room_finish and rough_center is not None:
        low, high = centered_roughness_map_range(rough_map.node.image, rough_center, (rough_min, rough_min + rough_span))
        channels = nodes.new('ShaderNodeSeparateColor')
        links.new(rough_map, channels.inputs['Color'])
        roughness = math_node('ADD', low, math_node('MULTIPLY', high - low, channels.outputs['Green']))
    else:
        roughness = math_node('ADD', rough_min, math_node('MULTIPLY', rough_span, rough_map))
    if oak:
        normal = pores.outputs['Normal']
    else:
        finish_bump = nodes.new('ShaderNodeBump')
        if travertine:
            finish_bump.inputs['Distance'].default_value = TRAVERTINE_RELIEF_METRES
            finish_bump.inputs['Strength'].default_value = (.4 if finish == 'polished' else 1) * relief_percent / 100
        else:
            finish_bump.inputs['Distance'].default_value = .001 if concrete else .00020
            finish_bump.inputs['Strength'].default_value = (.14 if finish == 'polished' else .35) * relief_percent / 100
        links.new(relief_map, finish_bump.inputs['Height'])
        normal = finish_bump.outputs['Normal']

    tile_relief = normal.node
    # Sealed stock boards have a surface varnish above the wood pores.
    # Mapped room finishes keep their own material response.
    coat = {'satin': (.24, .27), 'polished': (.55, .14)}.get(finish) if oak and not room_finish else None
    if coat:
        weight, preset_roughness = coat
        bsdf.inputs['Coat Weight'].default_value = weight
        bsdf.inputs['Coat Roughness'].default_value = preset_roughness if coat_roughness is None else coat_roughness
    if room_finish:
        base_color = bsdf.inputs['Base Color']
        if base_color.is_linked:
            tint = base_color.links[0].from_socket
        else:
            tint = nodes.new('ShaderNodeRGB').outputs[0]
            tint.default_value = base_color.default_value
        if room_tint and room_tint.lower() != '#ffffff':
            multiplier = nodes.new('ShaderNodeMixRGB')
            multiplier.label = 'Room finish tint'
            multiplier.blend_type = 'MULTIPLY'
            multiplier.inputs[0].default_value = 1
            multiplier.inputs[2].default_value = hex_to_rgba(room_tint)
            links.new(tint, multiplier.inputs[1])
            tint = multiplier.outputs[0]
        if bsdf.inputs['Roughness'].is_linked:
            roughness = bsdf.inputs['Roughness'].links[0].from_socket
        if bsdf.inputs['Normal'].is_linked:
            normal = bsdf.inputs['Normal'].links[0].from_socket
            tile_relief = normal.node
    if gap > 0:
        # Measure from the saved joint centrelines in millimetres.
        dx = math_node('MULTIPLY', math_node('PINGPONG', x, .5), pitch_x)
        dy = math_node('MULTIPLY', math_node('PINGPONG', y, .5), pitch_y)
        shoulder = nodes.new('ShaderNodeMapRange')
        shoulder.interpolation_type = 'SMOOTHSTEP'
        shoulder.inputs['From Min'].default_value = gap / 2
        shoulder.inputs['From Max'].default_value = gap / 2 + 1
        links.new(math_node('MINIMUM', dx, dy), shoulder.inputs['Value'])
        face = shoulder.outputs[0]
        coat_weight = bsdf.inputs['Coat Weight']
        if coat_weight.default_value > 0:
            # The finish coating covers each tile and stops at the grout.
            links.new(math_node('MULTIPLY', face, coat_weight.default_value), coat_weight)
        # Keep face relief off the joint while retaining its independent recess.
        links.new(math_node('MULTIPLY', face, tile_relief.inputs['Strength'].default_value),
                  tile_relief.inputs['Strength'])
        joint_mix = nodes.new('ShaderNodeMixRGB')
        joint_mix.inputs[1].default_value = hex_to_rgba(grout_color)
        links.new(face, joint_mix.inputs[0])
        links.new(tint, joint_mix.inputs[2])
        tint = joint_mix.outputs[0]
        roughness = math_node('SUBTRACT', .8, math_node('MULTIPLY', face, math_node('SUBTRACT', .8, roughness)))
        joint_bump = nodes.new('ShaderNodeBump')
        joint_bump.inputs['Distance'].default_value = .0008
        links.new(face, joint_bump.inputs['Height'])
        links.new(normal, joint_bump.inputs['Normal'])
        normal = joint_bump.outputs['Normal']

    if oak:
        # Bound the reflectance of light stains without clipping the channels
        # separately or changing the response of darker stains.
        channels = nodes.new('ShaderNodeSeparateColor')
        links.new(tint, channels.inputs['Color'])
        peak = math_node('MAXIMUM', channels.outputs['Red'],
                         math_node('MAXIMUM', channels.outputs['Green'], channels.outputs['Blue']))
        excess = math_node('MAXIMUM', 0, math_node('SUBTRACT', peak, .8))
        reduction = math_node('DIVIDE', math_node('MULTIPLY', excess, excess), math_node('ADD', .2, excess))
        scale = math_node('SUBTRACT', 1, math_node('DIVIDE', reduction, math_node('MAXIMUM', peak, 1e-6)))
        bounded = nodes.new('ShaderNodeVectorMath')
        bounded.operation = 'SCALE'
        links.new(tint, bounded.inputs[0])
        links.new(scale, bounded.inputs['Scale'])
        tint = bounded.outputs[0]

    links.new(tint, bsdf.inputs['Base Color'])
    links.new(roughness, bsdf.inputs['Roughness'])
    links.new(normal, bsdf.inputs['Normal'])
    material_cache[key] = mat
    return mat


def add_wall_finish(name, face, start_x, start_y, length, thickness, angle):
    dx, dy = math.cos(angle), math.sin(angle)
    side = face['side']
    offset = side * (thickness / 2 + .00025 + face['layer'] * .00010)
    x, y = start_x - dy * offset, start_y + dx * offset
    first, last = face['from'] * length, face['to'] * length
    bottom, top = face['bottom'] / 1000, face['top'] / 1000
    vertices = [blender_point((x + dx * u, y + dy * u, z))
                for u, z in [(first, bottom), (last, bottom), (last, top), (first, top)]]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [(0, 1, 2, 3) if side == 1 else (3, 2, 1, 0)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    tile = face.get('tilePattern')
    laminate = face.get('laminate')
    if tile or laminate:
        u, v = face['u'], face['v']
        span_mm = face['width']
        height_mm = face['top'] - face['bottom']
        pitch_x = laminate['sampleWidthMm'] if laminate else tile['tileWidth'] + tile['grout']
        pitch_y = laminate['sampleHeightMm'] if laminate else tile['tileHeight'] + tile['grout']
        end_u = face.get('uEnd', u + span_mm)
        coords = [(u / pitch_x, v / pitch_y), (end_u / pitch_x, v / pitch_y),
                  (end_u / pitch_x, (v + height_mm) / pitch_y), (u / pitch_x, (v + height_mm) / pitch_y)]
        layer = mesh.uv_layers.new(name='Laminate sample' if laminate else 'Tile pitches')
        for loop in mesh.loops:
            layer.data[loop.index].uv = coords[loop.vertex_index]
        if laminate:
            roughness_map, normal_map = face.get('laminateRoughnessMap'), face.get('laminateNormalMap')
            photo = face.get('laminateAlbedo')
            bounds = catalogue_photo_repeat_bounds(photo)
            repeat = laminate.get('renderRepeat')
            continuous = repeat == 'continuous' or (repeat == 'automatic' and bounds is not None)
            if continuous and bounds:
                # A photographed swatch can retain a shaded bevel inside the detected frame.
                # Trim that band before folding the repeat, so mirrored edges do not deepen it.
                bounds = inset_framed_swatch(bounds)
            mesh.materials.append(make_pbr_material(name + '-laminate', face.get('paintColor') or '#e9e3d8',
                roughness=face.get('laminateRoughness') or .55, albedo_path=photo,
                clearcoat=face.get('laminateClearcoat') or 0, plan_mapping=True, panel_uv=True,
                repeat_bounds=bounds, mirror_photo=continuous,
                cabinet_roughness=roughness_map, cabinet_normal=normal_map,
                cabinet_roughness_range=face.get('laminateRoughnessRange') if roughness_map else None,
                center_mapped_roughness=bool(face.get('centerMappedLaminateRoughness')),
                photo_uv_map=layer.name if roughness_map or normal_map else None))
        else:
            mesh.materials.append(tile_surface_material(tile))
    else:
        finish = wall_paint_finish(face)
        mesh.materials.append(make_pbr_material(name + '-paint', face['paintColor'],
            roughness=face.get('paintRoughness', .85), finish=finish,
            plaster_variation_percent=face.get('plasterVariationPercent', 100)))
    return obj


def wall_paint_finish(wall):
    sheen = wall.get('paintSheen')
    return sheen if sheen in ('limewash', 'fine-plaster', 'trowelled-clay') else 'interior-paint'


def ies_profile_flux(values):
    vertical_count, horizontal_count, photometric_type = values[3:6]
    if (not vertical_count.is_integer() or not horizontal_count.is_integer() or vertical_count < 2
            or horizontal_count < 1 or photometric_type not in (1, 2, 3)):
        return None
    nv, nh = int(vertical_count), int(horizontal_count)
    data_start = 13 + nv + nh
    if len(values) != data_start + nv * nh or min(values[2], values[10], values[11]) <= 0:
        return None
    vertical = values[13:13 + nv]
    horizontal = values[13 + nv:data_start]
    intensities = values[data_start:]
    if (any(b <= a for a, b in zip(vertical, vertical[1:]))
            or any(b <= a for a, b in zip(horizontal, horizontal[1:]))
            or min(intensities) < 0 or max(intensities) <= 0):
        return None
    # Other coordinate systems can still use Blender's measured distribution.
    if photometric_type != 1:
        return 0.0
    if vertical[0] < 0 or vertical[-1] > 180 or horizontal[0] < 0 or horizontal[-1] > 360:
        return None
    polar = [math.radians(angle) for angle in vertical]
    weights = [(math.cos(a) - math.cos(b), (math.sin(b) - math.sin(a)) / (b - a) - math.cos(b))
               for a, b in zip(polar, polar[1:])]
    totals = []
    for start in range(0, nv * nh, nv):
        row = intensities[start:start + nv]
        totals.append(sum(a * weight + (b - a) * slope_weight
                          for a, b, (weight, slope_weight) in zip(row, row[1:], weights)))
    if nh == 1:
        average = totals[0]
    else:
        span = horizontal[-1] - horizontal[0]
        if horizontal[0] == 0 and span not in (90, 180, 360):
            horizontal = [*horizontal, 360]
            totals.append(totals[0])
            span = 360
        average = sum((right - left) * (a + b) / 2
                      for left, right, a, b in zip(horizontal, horizontal[1:], totals, totals[1:])) / span
    flux = 2 * math.pi * average * values[2] * values[10] * values[11]
    return flux if math.isfinite(flux) and flux > 0 else None


def symmetric_beam_profile(beam_deg):
    """Analytic downlight distribution with half peak intensity at half the rated beam angle."""
    half = min(90, max(.5, beam_deg / 2))
    exponent = math.log(.5) / math.log(math.cos(math.radians(half)))
    # Resolve narrow spots, including the exact half-intensity direction. The
    # existing IES integrator normalizes the shape to the designer's lumens.
    angles = sorted(set(range(91)) | {round(half * i / 8, 5) for i in range(1, 25) if half * i / 8 < 90})
    candela = [1000 * max(0, math.cos(math.radians(a))) ** exponent for a in angles]
    return ('IESNA:LM-63-2002\n[TEST] Lamna analytic symmetric beam\nTILT=NONE\n'
            f'1 -1 1 {len(angles)} 1 1 2 0 0 0\n1 1 1\n'
            + ' '.join(f'{a:.8g}' for a in angles) + '\n0\n'
            + ' '.join(f'{cd:.8g}' for cd in candela))


def attach_ies(emitter, fixture, presets, sequence, use_ies=True):
    if not use_ies:
        return False
    preset = (fixture.get('ies') or '').strip().lower()
    preset_file, default_angle = presets.get(preset, ('', 35))
    ies_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ies', preset_file)
    ies_text = fixture.get('iesText')
    if not ies_text and preset_file and os.path.isfile(ies_path):
        with open(ies_path, encoding='utf-8', errors='replace') as profile:
            ies_text = profile.read()
    if (not ies_text and not fixture.get('housing') and fixture.get('normalizeBeamFlux')
            and preset in ('recessed-narrow', 'recessed-wide', 'spot-track')):
        ies_text = symmetric_beam_profile(fixture.get('beamDeg') or default_angle)
    if not ies_text:
        return False
    lines = ies_text.splitlines()
    tilt = next((index for index, line in enumerate(lines) if line.strip().upper() == 'TILT=NONE'), None)
    if tilt is None:
        return False
    try:
        values = [float(token) for token in ' '.join(lines[tilt + 1:]).replace(',', ' ').split()]
    except ValueError:
        return False
    if len(values) < 13 or not all(map(math.isfinite, values)):
        return False
    flux = ies_profile_flux(values)
    if flux is None:
        return False
    # The photometry already defines the beam. A separate spot cone would
    # clip off-axis lobes. A point emitter leaves the full distribution intact.
    emitter.data.type = 'POINT'
    if flux > 0 and fixture.get('normalizeBeamFlux', fixture.get('normalizeLuminousOutput')):
        # Blender converts IES candela using the efficacy of D65. Rescale
        # the measured shape to the fixture's requested power and dimming.
        emitter.data.energy *= 177.83 / flux
    text = bpy.data.texts.new(name=f'IES-{sequence}')
    lines[tilt] = 'TILT=NONE'
    text.from_string('\n'.join(lines))
    emitter.data.use_nodes = True
    tree = emitter.data.node_tree
    node = tree.nodes.new('ShaderNodeTexIES')
    node.mode = 'INTERNAL'
    node.ies = text
    emission = next(n for n in tree.nodes if n.type == 'EMISSION')
    tree.links.new(node.outputs['Fac'], emission.inputs['Strength'])
    rotation = fixture.get('iesRotationDeg', 0)
    if rotation:
        roll = Quaternion((0, 0, -1), math.radians(rotation))
        emitter.rotation_euler = (emitter.rotation_euler.to_quaternion() @ roll).to_euler()
    return True


def add_rectangular_area_light(fixture, output):
    if fixture.get('on') is False or output <= 0:
        return
    aperture = fixture['rectangularEmitter']
    center = blender_point((fixture['x'] / 1000, fixture['z'] / 1000, fixture['y'] / 1000))
    bpy.ops.object.light_add(type='AREA', location=center)
    emitter = bpy.context.object
    emitter.name = 'Rectangular area light'
    emitter.data.shape = 'RECTANGLE'
    emitter.data.size = aperture['widthMm'] / 1000
    emitter.data.size_y = aperture['heightMm'] / 1000
    if 'spreadDeg' in aperture:
        emitter.data.spread = math.radians(aperture['spreadDeg'])
    emitter.data.normalize = True
    width = Vector(blender_point(aperture['widthAxis']))
    height = Vector(blender_point(aperture['heightAxis']))
    normal = Vector(blender_point(aperture['normal']))
    emitter.rotation_euler = Matrix((width, height, -normal)).transposed().to_euler()
    set_fixture_output(emitter.data, fixture['color'], fixture['power'] * output, normalize_lumens=True,
                       kelvin=fixture.get('kelvin'))


def focus_linear_diffuser(nodes, links, face, emit, rotation, radiance):
    """Shape the emitting surface across its width at fixed hemispherical flux."""
    half_angle = math.radians(30)
    exponent = math.log(.5) / math.log(math.cos(half_angle)) - 1
    flux_scale = 2 * math.gamma((exponent + 3) / 2) / (math.sqrt(math.pi) * math.gamma((exponent + 2) / 2))
    frame = rotation.to_matrix()

    def component(axis):
        dot = nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        links.new(face.outputs['Incoming'], dot.inputs[0])
        dot.inputs[1].default_value = frame @ Vector(axis)
        return dot.outputs['Value']

    def math_node(operation, left, right=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for index, value in enumerate((left, right)):
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            elif value is not None:
                links.new(value, node.inputs[index])
        return node.outputs[0]

    normal = component((0, 0, -1))
    across = component((0, 1, 0))
    magnitude_squared = math_node('ADD', math_node('MULTIPLY', normal, normal), math_node('MULTIPLY', across, across))
    magnitude = math_node('SQRT', math_node('MAXIMUM', magnitude_squared, 1e-12))
    cosine = math_node('DIVIDE', math_node('ABSOLUTE', normal), magnitude)
    lobe = math_node('POWER', math_node('MINIMUM', cosine, 1), exponent)
    links.new(math_node('MULTIPLY', lobe, radiance * flux_scale), emit.inputs['Strength'])


def add_emitting_diffuser(location, rotation, width, breadth, rgb, power, normalize_lumens, ellipse=False,
                          profile_optic=None):
    """Use one luminous surface for the visible aperture and its light transport."""
    luminance = max(.05, .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2])
    mesh = bpy.data.meshes.new('LED diffuser')
    x, y = width / 2, breadth / 2
    # The fixture's local -Z is the outward normal, as with a Blender area light.
    if ellipse:
        vertices = [(x * math.cos(a), -y * math.sin(a), 0)
                    for a in (i * math.tau / 64 for i in range(64))]
    else:
        vertices = [(-x, -y, 0), (-x, y, 0), (x, y, 0), (x, -y, 0)]
    mesh.from_pydata(vertices, [], [tuple(range(len(vertices)))])
    mesh.update()
    area = mesh.polygons[0].area if ellipse else width * breadth
    radiance = power / ((luminance if normalize_lumens else 1) * math.pi * area)
    panel = bpy.data.objects.new('LED diffuser', mesh)
    bpy.context.collection.objects.link(panel)
    panel.location, panel.rotation_euler = location, rotation
    if normalize_lumens:
        panel['lamna_white_balance_weight'] = power
        panel['lamna_fixture_rgb'] = rgb[:3]
    material = bpy.data.materials.new('LED emitting diffuser')
    material.use_nodes = True
    material.cycles.emission_sampling = 'FRONT'
    material['lamna_fixture_emission'] = True
    nodes = material.node_tree.nodes
    nodes.clear()
    links = material.node_tree.links
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*rgb, 1)
    emit.inputs['Strength'].default_value = radiance
    face = nodes.new('ShaderNodeNewGeometry')
    if profile_optic == 'focused-60':
        focus_linear_diffuser(nodes, links, face, emit, panel.rotation_euler, radiance)
    back = nodes.new('ShaderNodeBsdfDiffuse')
    back.inputs['Color'].default_value = (0, 0, 0, 1)
    side = nodes.new('ShaderNodeMixShader')
    links.new(face.outputs['Backfacing'], side.inputs[0])
    links.new(emit.outputs[0], side.inputs[1])
    links.new(back.outputs[0], side.inputs[2])
    links.new(side.outputs[0], nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    mesh.materials.append(material)
    return panel


@lru_cache(maxsize=128)
def recessed_lens_flux_scale(aperture_x, aperture_y, center_depth, lens_x, lens_y, face_depth):
    """Match the legacy direct flux through the opening of the resized fixture."""
    def inverse_radix(index, radix):
        result, weight = 0, 1
        while index:
            index, digit = divmod(index, radix)
            weight /= radix
            result += digit * weight
        return result

    point_sum, disc_hits, samples = 0, 0, 2048
    for index in range(1, samples + 1):
        azimuth = math.tau * inverse_radix(index, 7)
        ca, sa = math.cos(azimuth), math.sin(azimuth)
        radius = 1 / math.hypot(ca / aperture_x, sa / aperture_y)
        point_sum += (1 - center_depth / math.hypot(radius, center_depth)) / 2

        lens_angle = math.tau * inverse_radix(index, 3)
        lens_r = math.sqrt(inverse_radix(index, 2))
        cosine_squared = 1 - inverse_radix(index, 5)
        travel = face_depth * math.sqrt((1 - cosine_squared) / cosine_squared)
        x = lens_x * lens_r * math.cos(lens_angle) + travel * ca
        y = lens_y * lens_r * math.sin(lens_angle) + travel * sa
        disc_hits += (x / aperture_x) ** 2 + (y / aperture_y) ** 2 < 1
    return point_sum / disc_hits if disc_hits else None


def add_recessed_catalog_lens(obj, shade, bulb, width, height, depth, rgb, output):
    aperture = bulb['recessedAperture']
    inset = aperture['centerInsetMm'] / 1000
    face = inset - height / 2
    if face <= .0001:
        return False
    flux_scale = recessed_lens_flux_scale(aperture['widthMm'] / 2000, aperture['depthMm'] / 2000,
                                          inset, width / 2, depth / 2, face)
    if flux_scale is None:
        return False
    power = bulb['lumens'] / 300 * output
    source = add_emitting_diffuser(obj.location - Vector((0, 0, height / 2 + .00005)),
                                  obj.rotation_euler, width, depth, rgb, power * flux_scale, True, ellipse=True)
    source.name = obj.name + '-emitting lens'
    source['lamna_white_balance_weight'] = power
    shade = shade.copy()
    shade.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value = 0
    shade['lamna_fixture_emission'] = False
    obj.data.materials.append(shade)
    return True


def supports_fixture_shadow_linking():
    return (
        bpy.context.scene.render.engine == 'CYCLES'
        and bpy.types.Object.bl_rna.properties.get('light_linking') is not None
        and bpy.types.Collection.bl_rna.properties.get('collection_objects') is not None
    )


def exclude_fixture_body_from_emitter(emitter, body):
    blockers = bpy.data.collections.new(emitter.name + ' fixture shadow exclusion')
    blockers['lamna_fixture_shadow_exclusion'] = True
    blockers.objects.link(body)
    blockers.collection_objects[0].light_linking.link_state = 'EXCLUDE'
    emitter.light_linking.blocker_collection = blockers


def add_architectural_light(fixture, presets, sequence, fixture_output=1, use_ies=True):
    housing = fixture['housing']
    x, y, z = (float(fixture[k]) / 1000 for k in ('x', 'z', 'y'))
    width, depth, height = (housing[k] / 1000 for k in ('width', 'depth', 'height'))
    angle = housing['angle']
    style = housing['style']
    profile_face = housing.get('profileFace')
    is_track = style == 'magnetic-track'
    is_round = style in ('cob-downlight', 'mini-spot')
    target = fixture.get('target')
    mini_mount = depth / 2
    swivel_mini = (style == 'mini-spot' and target
                   and target.get('z', 0) / 1000 < z - mini_mount
                   and math.hypot(target['x'] / 1000 - x, target['y'] / 1000 - y) > .001)
    on = fixture.get('on') is not False
    color = fixture.get('color') or '#fff8e8'
    kelvin = fixture.get('kelvin')
    rgb = fixture_rgb(color, kelvin)
    dark = '#232329'

    def cylinder(name, center, radius, length, mat):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=length, location=blender_point(center))
        body = bpy.context.object
        body.name = name
        body.data.materials.append(mat)
        for polygon in body.data.polygons:
            polygon.use_smooth = len(polygon.vertices) == 4
        return body

    def optic_bezel(aperture, axis, lens_radius, rim_radius, recess):
        segments = 40
        lip = .0007
        profile = [(lens_radius, 0), (rim_radius - lip, 0), (rim_radius, -.0008),
                   (rim_radius, -recess + .0008), (rim_radius - lip, -recess),
                   (lens_radius + lip, -recess), (lens_radius, 0)]
        rim = bpy.data.meshes.new('Spot optic bezel')
        vertices = [(radius * math.cos(2 * math.pi * i / segments), radius * math.sin(2 * math.pi * i / segments), z)
                    for radius, z in profile for i in range(segments)]
        faces = [(row * segments + i, (row + 1) * segments + i,
                  (row + 1) * segments + (i + 1) % segments, row * segments + (i + 1) % segments)
                 for row in range(len(profile) - 1) for i in range(segments)]
        rim.from_pydata(vertices, [], faces)
        rim.update()
        obj = bpy.data.objects.new(rim.name, rim)
        bpy.context.collection.objects.link(obj)
        obj.location = aperture
        obj.rotation_euler = axis.to_track_quat('-Z', 'Y').to_euler()
        rim.materials.append(make_pbr_material('Satin spot bezel', '#26272a', .38, .32))
        # The recessed ring is behind the photometric emitter, whose IES/beam
        # definition already includes the optical cutoff.
        obj.visible_shadow = False

    if is_round:
        mount_height = mini_mount if swivel_mini else height
        body = cylinder(style + ' housing', (x, y, z - mount_height / 2), depth / 2, mount_height,
                        make_pbr_material('Downlight housing', dark if style == 'mini-spot' else '#e8e8e5', .42))
    else:
        casing = housing.get('tiltedCasing')
        center_z = casing['centerZ'] / 1000 if casing else -height / 2
        # add_box bakes its yaw into the mesh. Set both angles on the unrotated
        # casing so the pitch remains around the fixture's own long axis.
        body = add_box(style + ' housing', (width, depth, height), (x, y, z + center_z),
                       0 if casing else angle, dark if is_track else '#e8e8e5', .42)
        if casing:
            body.rotation_euler = (casing['tilt'], 0, -angle)

    head_targets = (fixture.get('headTargets') or []) if is_track else []
    head_outputs = (fixture.get('headOutputPercent') or []) if is_track else []
    diffusers = {}
    lens_radius = None
    optic_spec = housing.get('optic')
    if housing['area']:
        breadth = profile_face['breadth'] / 1000 if profile_face else depth
        area = width * .96 * breadth * .82
    else:
        lens_radius = optic_spec['lensRadiusMm'] / 1000 if optic_spec else .017 if is_track else depth * .33
        area = math.pi * lens_radius * lens_radius
    head_power = fixture['power'] / len(housing['points'])
    for head_index, offset in enumerate(housing['points']):
        output = (head_outputs[head_index] / 100 if head_index < len(head_outputs) else 1) * fixture_output if on else 0
        target = (head_targets[head_index] if head_index < len(head_targets) else None) or fixture.get('target')
        aim = Vector(blender_point((target['x'] / 1000, target['y'] / 1000, target.get('z', 0) / 1000))) if target else None
        px, py = x + offset['x'] / 1000, y + offset['y'] / 1000
        face = z - height
        axis = Vector((0, 0, -1))
        if is_track:
            head = cylinder('Magnetic spot head', (px, py, face - .023), .024, .046,
                            make_pbr_material('Track spot housing', dark, .42))
            if aim is not None and (aim - head.location).length_squared > 1e-12:
                axis = (aim - head.location).normalized()
            head.rotation_euler = axis.to_track_quat('-Z', 'Y').to_euler()
            aperture = head.location + axis * .023
        elif swivel_mini:
            # Pivot the barrel beneath the fixed ceiling mount.
            pivot = Vector(blender_point((px, py, z - mini_mount)))
            axis = (aim - pivot).normalized()
            barrel = height - mini_mount
            center = pivot + axis * (barrel / 2)
            head = cylinder('Mini spot head', (center.x, -center.y, center.z), depth / 2, barrel,
                            make_pbr_material('Downlight housing', dark, .42))
            head.rotation_euler = axis.to_track_quat('-Z', 'Y').to_euler()
            aperture = pivot + axis * barrel
        else:
            aperture = Vector(blender_point((px, py, face)))
        if profile_face:
            normal, center = profile_face['normal'], profile_face['center']
            axis = Vector(blender_point((normal['x'], normal['y'], normal['z'])))
            aperture = Vector(blender_point((x + center['x'] / 1000, y + center['y'] / 1000, z + center['z'] / 1000)))
        tilt = profile_face['tilt'] if profile_face else 0
        if housing['area'] and output > 0 and bpy.context.scene.render.engine == 'CYCLES':
            add_emitting_diffuser(aperture + axis * .0021, (tilt, 0, -angle), width * .96,
                                  breadth * .82, rgb, head_power * output,
                                  fixture.get('normalizeLuminousOutput'),
                                  profile_optic=fixture.get('profileOptic'))
            continue
        if output not in diffusers:
            diffusers[output] = (ceiling_emission(style + ' diffuser', color,
                                 architectural_aperture_strength(head_power, area, output, color, rgb), rgb) if output > 0
                                 else make_pbr_material('Unlit diffuser', '#d2d0c9', .5))
        diffuser = diffusers[output]
        if housing['area']:
            panel = add_box('LED diffuser', (width * .96, breadth * .82, .002), (px, py, face))
            panel.location = aperture + axis * .001
            panel.rotation_euler = (tilt, 0, -angle)
            panel.data.materials[0] = diffuser
            optical_face = panel
        else:
            if optic_spec:
                optic_bezel(aperture, axis, lens_radius, optic_spec['rimRadiusMm'] / 1000, optic_spec['recessMm'] / 1000)
            optic = cylinder('LED optic', (px, py, face - .001), lens_radius, .002, diffuser)
            optic.location = aperture + axis * .001
            if is_track or swivel_mini:
                optic.rotation_euler = head.rotation_euler
            optical_face = optic
        if output <= 0:
            continue
        # The photometric spotlight owns the finite emitting aperture in
        # Cycles. Keep the lens for direct camera visibility without a second
        # luminous disk in reflected or refracted views.
        optical_face.visible_diffuse = False
        optical_face.visible_shadow = False
        if bpy.context.scene.render.engine == 'CYCLES':
            optical_face.visible_glossy = False
            optical_face.visible_transmission = False
        diffuser.cycles.emission_sampling = 'NONE'
        bpy.ops.object.light_add(type='AREA' if housing['area'] else 'SPOT',
                                 location=aperture + axis * .005)
        emitter = bpy.context.object
        emitter.name = style + ' emitter'
        set_fixture_output(emitter.data, color, head_power * output,
                           fixture.get('normalizeLuminousOutput'), kelvin=kelvin)
        if housing['area']:
            emitter.data.shape = 'RECTANGLE'
            emitter.data.size = width * .96
            emitter.data.size_y = breadth * .82
            emitter.rotation_euler = (tilt, 0, -angle)
        else:
            emitter.data.spot_size = math.radians(fixture.get('beamDeg') or 36)
            emitter.data.spot_blend = max(.001, fixture.get('beamEdgeSoftness', 36) / 100)
            emitter.data.shadow_soft_size = lens_radius
            if aim is not None:
                direction = aim - emitter.location
                if direction.length_squared > 1e-12:
                    emitter.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
            has_ies = attach_ies(emitter, fixture, presets, sequence, use_ies)
            if fixture.get('normalizeBeamFlux'):
                if not has_ies:
                    normalize_spotlight_power(emitter.data)
                # The rated beam already describes flux leaving the aperture.
                # Keep the housing in the path of other fixtures and daylight.
                if style == 'cob-downlight' and supports_fixture_shadow_linking():
                    exclude_fixture_body_from_emitter(emitter, body)


def dielectric_interface_reflectance(cosine, ior):
    refracted = math.sqrt(1 - (1 - cosine * cosine) / (ior * ior))
    s = (cosine - ior * refracted) / (cosine + ior * refracted)
    p = (ior * cosine - refracted) / (ior * cosine + refracted)
    return s * s, p * p


def cabinet_shadow_transmittance(cosine, ior):
    """Direct transmission at one boundary of a parallel glass pane."""
    return 1 - sum(dielectric_interface_reflectance(cosine, ior)) / 2


# Lossless Blender thin-film reference at cosine increments of 0.05.
# These equivalent single-interface RGB reflectances keep straight
# shadow crossings in line with the optical shader on a parallel slab.
CABINET_AR_FILM_IOR = math.sqrt(1.5)
CABINET_AR_FILM_NM = 550 / (4 * CABINET_AR_FILM_IOR)
CABINET_AR_INTERFACE_REFLECTANCE = (
    (1, 1, 1),
    (0.71711, 0.70400, 0.67967),
    (0.52192, 0.50358, 0.47084),
    (0.38159, 0.36184, 0.32770),
    (0.28140, 0.26204, 0.22950),
    (0.20873, 0.19060, 0.16088),
    (0.15577, 0.13929, 0.11314),
    (0.11676, 0.10205, 0.07942),
    (0.08809, 0.07502, 0.05560),
    (0.06704, 0.05547, 0.03890),
    (0.05153, 0.04135, 0.02739),
    (0.04008, 0.03106, 0.01929),
    (0.03166, 0.02364, 0.01374),
    (0.02541, 0.01824, 0.00997),
    (0.02076, 0.01425, 0.00727),
    (0.01727, 0.01141, 0.00570),
    (0.01465, 0.00926, 0.00461),
    (0.01267, 0.00768, 0.00401),
    (0.01101, 0.00644, 0.00378),
    (0.00974, 0.00562, 0.00388),
    (0.00865, 0.00495, 0.00425),
)


# Blender Cycles calibration for a quarter-wave film at index 1.38.
CABINET_LOW_REFLECTION_FILM_IOR = 1.38
CABINET_LOW_REFLECTION_INTERFACE_REFLECTANCE = (
    (1, 1, 1),
    (0.73652, 0.73251, 0.72729),
    (0.55003, 0.54391, 0.53583),
    (0.41152, 0.40441, 0.39501),
    (0.31077, 0.30337, 0.29361),
    (0.23600, 0.22869, 0.21911),
    (0.18049, 0.17348, 0.16443),
    (0.13851, 0.13193, 0.12362),
    (0.10730, 0.10120, 0.09366),
    (0.08400, 0.07840, 0.07170),
    (0.06642, 0.06129, 0.05538),
    (0.05342, 0.04870, 0.04349),
    (0.04377, 0.03939, 0.03479),
    (0.03659, 0.03257, 0.02862),
    (0.03128, 0.02756, 0.02418),
    (0.02740, 0.02392, 0.02105),
    (0.02461, 0.02136, 0.01898),
    (0.02259, 0.01956, 0.01767),
    (0.02119, 0.01836, 0.01697),
    (0.02024, 0.01762, 0.01675),
    (0.01966, 0.01724, 0.01690),
)
# Blender Cycles calibration for a quarter-wave film at index 1.68.
CABINET_REFLECTIVE_FILM_IOR = 1.68
CABINET_REFLECTIVE_INTERFACE_REFLECTANCE = (
    (1, 1, 1),
    (0.76293, 0.76396, 0.76467),
    (0.59264, 0.59508, 0.59698),
    (0.46819, 0.47188, 0.47495),
    (0.37335, 0.37811, 0.38221),
    (0.30180, 0.30736, 0.31225),
    (0.24800, 0.25410, 0.25951),
    (0.20656, 0.21302, 0.21874),
    (0.17479, 0.18143, 0.18723),
    (0.15003, 0.15673, 0.16243),
    (0.13114, 0.13781, 0.14329),
    (0.11680, 0.12338, 0.12856),
    (0.10587, 0.11232, 0.11714),
    (0.09769, 0.10398, 0.10837),
    (0.09164, 0.09775, 0.10167),
    (0.08749, 0.09338, 0.09675),
    (0.08509, 0.09077, 0.09358),
    (0.08341, 0.08888, 0.09108),
    (0.08250, 0.08769, 0.08919),
    (0.08227, 0.08717, 0.08796),
    (0.08306, 0.08769, 0.08777),
)

CABINET_GLASS_COATINGS = {
    'anti-reflective': (CABINET_AR_FILM_IOR, CABINET_AR_INTERFACE_REFLECTANCE),
    'low-reflection': (CABINET_LOW_REFLECTION_FILM_IOR, CABINET_LOW_REFLECTION_INTERFACE_REFLECTANCE),
    'reflective': (CABINET_REFLECTIVE_FILM_IOR, CABINET_REFLECTIVE_INTERFACE_REFLECTANCE),
}


# Effective interface reflectance recovered from lossless Cycles slab
# transmission under a unit rear source, at the grazing cosine stops.
# Leave the established 0.05-to-1.0 samples and window coating profiles intact.
CABINET_COATED_GRAZING_REFLECTANCE = {
    'anti-reflective': {
        0.005: (0.975818, 0.974153, 0.970815),
        0.01: (0.934888, 0.9313, 0.924359),
        0.015: (0.90396, 0.898796, 0.88887),
        0.02: (0.874702, 0.868107, 0.855495),
        0.025: (0.846008, 0.838076, 0.822988),
        0.035: (0.792226, 0.781972, 0.762665),
    },
    'low-reflection': {
        0.005: (0.978341, 0.977861, 0.977182),
        0.01: (0.940309, 0.939304, 0.938009),
        0.015: (0.91176, 0.910299, 0.908417),
        0.02: (0.884823, 0.882936, 0.880498),
        0.025: (0.858007, 0.855711, 0.852742),
        0.035: (0.807705, 0.80467, 0.800732),
    },
    'reflective': {
        0.005: (0.98095, 0.981043, 0.981121),
        0.01: (0.946042, 0.946179, 0.946255),
        0.015: (0.920322, 0.920543, 0.920669),
        0.02: (0.89584, 0.896153, 0.89634),
        0.025: (0.871674, 0.872091, 0.872346),
        0.035: (0.826492, 0.827135, 0.827552),
    },
}

def pane_transmittance(reflectance, single_pass):
    reflected = reflectance * single_pass
    denominator = (1 - reflected) * (1 + reflected)
    return (1 - reflectance)**2 * single_pass / denominator if denominator else 0


def parallel_pane_shadow_weight(cosine, ior, single_pass=1):
    """Per boundary weight for two straight visibility crossings of a pane."""
    if cosine <= 0:
        return 0
    # Internally reflected rays make extra round trips through the slab.
    # Sum each polarization first, then divide it across the shadow closures.
    transmission = sum(pane_transmittance(r, single_pass) for r in dielectric_interface_reflectance(cosine, ior)) / 2
    return math.sqrt(transmission)


def angular_glazing_response(nodes, links, cosine, evaluate, label, incidence_samples=None):
    curve = nodes.new('ShaderNodeValToRGB')
    curve.label = label
    ramp = curve.color_ramp
    samples = incidence_samples or tuple(index / 20 for index in range(21))
    for incidence in samples:
        value = evaluate(incidence)
        if incidence == 0:
            element = ramp.elements[0]
        elif incidence == 1:
            element = ramp.elements[-1]
        else:
            element = ramp.elements.new(incidence)
        element.color = (*value, 1) if isinstance(value, tuple) else (value, value, value, 1)
    links.new(cosine, curve.inputs['Fac'])
    return curve.outputs['Color']


# A ColorRamp can hold 32 stops. Keep the standard angles and add resolution
# where two grazing shadow crossings are most sensitive to interpolation.
CABINET_PANE_SHADOW_COSINES = tuple(sorted(
    [index / 20 for index in range(21)] +
    [.005, .01, .015, .02, .025, .035, .075, .125, .175, .225, .275]
))


def cabinet_shadow_color(nodes, links, ior, tint=None, thickness_mm=5, parallel=True, coating_reflectance=None):
    geometry = nodes.new('ShaderNodeNewGeometry')
    angle = nodes.new('ShaderNodeVectorMath')
    angle.operation = 'DOT_PRODUCT'
    # Reeded panes carry analytic normals on the rounded surface. Using the
    # triangle normal here creates bands in direct shadows at each mesh facet.
    links.new(geometry.outputs['True Normal' if parallel else 'Normal'], angle.inputs[0])
    links.new(geometry.outputs['Incoming'], angle.inputs[1])
    cosine = nodes.new('ShaderNodeMath')
    cosine.operation = 'ABSOLUTE'
    links.new(angle.outputs['Value'], cosine.inputs[0])
    if tint is None and coating_reflectance is None:
        evaluate = parallel_pane_shadow_weight if parallel else cabinet_shadow_transmittance
        return angular_glazing_response(nodes, links, cosine.outputs[0],
            lambda incidence: evaluate(incidence, ior), 'Clear glass direct transmission per face',
            CABINET_PANE_SHADOW_COSINES if parallel else None)
    # The visibility ray is straight, but the absorbed energy depends on how
    # far the refracted beam travels inside a parallel glass pane.
    tint = tint or (1, 1, 1)
    def bulk_transmission(incidence):
        refracted = math.sqrt(1 - (1 - incidence * incidence) / (ior * ior))
        return tuple(channel ** (thickness_mm / (5 * refracted)) for channel in tint)

    if coating_reflectance is None:
        def tinted_weight(incidence):
            return tuple(parallel_pane_shadow_weight(incidence, ior, t) for t in bulk_transmission(incidence))
        return angular_glazing_response(nodes, links, cosine.outputs[0], tinted_weight,
            'Tinted glass direct transmission per face', CABINET_PANE_SHADOW_COSINES)

    def coated_weight(incidence):
        reflected = coating_reflectance[incidence]
        return tuple(math.sqrt(pane_transmittance(r, t)) for r, t in zip(reflected, bulk_transmission(incidence)))
    return angular_glazing_response(nodes, links, cosine.outputs[0], coated_weight,
        'Coated glass direct transmission per face', sorted(coating_reflectance))


def cabinet_glazing(etched=False, tint=None, thickness_mm=5, parallel=True, roughness=None, coating=None, high_haze=False):
    name = 'Etched pendant glass' if etched else 'Clear cabinet glass'
    if high_haze:
        name = 'High-haze etched pendant glass'
    if tint:
        name = f'Tinted cabinet glass {tint} {thickness_mm:g} {parallel}'
    elif not parallel:
        name += ' shaped'
    if roughness is not None:
        name += f' roughness {roughness:g}'
    film = CABINET_GLASS_COATINGS.get(coating) if parallel and not etched else None
    if film is not None:
        name += f' {coating}'
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = nodes.get('Principled BSDF')
    coating_reflectance = None
    if film is not None and 'Thin Film Thickness' in surface.inputs:
        film_ior, standard_reflectance = film
        coating_reflectance = {index / 20: value for index, value in enumerate(standard_reflectance)}
        coating_reflectance.update(CABINET_COATED_GRAZING_REFLECTANCE[coating])
        surface.inputs['Thin Film IOR'].default_value = film_ior
        surface.inputs['Thin Film Thickness'].default_value = 550 / (4 * film_ior)
    surface.inputs['Transmission Weight'].default_value = 1
    surface.inputs['IOR'].default_value = 1.5
    default_roughness = .388 if high_haze else .24 if etched else .055
    surface.inputs['Roughness'].default_value = default_roughness if roughness is None else roughness
    if high_haze and not tint:
        # Match the broad and narrow transmission of a measured high-haze coupon.
        surface.inputs['Base Color'].default_value = (.975, .975, .975, 1)
    elif not etched and not tint:
        surface.inputs['Base Color'].default_value = (1, 1, 1, 1)
    cycles = bpy.context.scene.render.engine == 'CYCLES'
    if tint and cycles:
        # Tint specifies the bulk color transmission of a nominal 5 mm pane.
        # Model it inside the glass so a longer path absorbs more light.
        surface.inputs['Base Color'].default_value = (1, 1, 1, 1)
        nominal_thickness = .005
        coefficient = tuple(-math.log(max(.001, channel)) / nominal_thickness
                            for channel in hex_to_rgba(tint)[:3])
        density = max(coefficient)
        if density:
            absorption = nodes.new('ShaderNodeVolumeAbsorption')
            absorption.label = 'Bulk absorption at 5 mm reference thickness'
            absorption.inputs['Density'].default_value = density
            if parallel:
                shadow_ray = nodes.new('ShaderNodeLightPath')
                optical_ray = nodes.new('ShaderNodeMath')
                optical_ray.operation = 'SUBTRACT'
                optical_ray.inputs[0].default_value = 1
                links.new(shadow_ray.outputs['Is Shadow Ray'], optical_ray.inputs[1])
                optical_density = nodes.new('ShaderNodeMath')
                optical_density.operation = 'MULTIPLY'
                optical_density.inputs[0].default_value = density
                links.new(optical_ray.outputs[0], optical_density.inputs[1])
                links.new(optical_density.outputs[0], absorption.inputs['Density'])
            absorption.inputs['Color'].default_value = (*(
                1 - channel / density for channel in coefficient), 1)
            links.new(absorption.outputs[0], nodes.get('Material Output').inputs['Volume'])
    elif tint:
        surface.inputs['Base Color'].default_value = hex_to_rgba(tint)
    if cycles:
        # Cycles direct-light visibility otherwise treats a refractive sheet as
        # a blocker with refractive caustics disabled. For clear parallel
        # panes, both faces cross the straight visibility ray. Evaluate each
        # interface using the exterior angle, including internal reflections
        # in the net transmission of a flat slab.
        # Camera rays, reflections and indirect transport use the optical shader.
        transmission = nodes.new('ShaderNodeBsdfTransparent')
        pass_through = (1, 1, 1)  # Tint is accounted for by the pane volume.
        if etched:
            transmission.inputs['Color'].default_value = (*(.96 * channel for channel in pass_through), 1)
        else:
            direct_tint = hex_to_rgba(tint)[:3] if tint and parallel else None
            color = cabinet_shadow_color(nodes, links, surface.inputs['IOR'].default_value, direct_tint, thickness_mm, parallel, coating_reflectance)
            links.new(color, transmission.inputs['Color'])
        ray = nodes.new('ShaderNodeLightPath')
        mix = nodes.new('ShaderNodeMixShader')
        links.new(ray.outputs['Is Shadow Ray'], mix.inputs[0])
        links.new(surface.outputs[0], mix.inputs[1])
        links.new(transmission.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], nodes.get('Material Output').inputs['Surface'])
    return material


RATED_CLEAR_T70 = 'rated-clear-t70-v1'
# IEA SHC Task 70, Innsbruck lab 518, no blind, visible BSDF. CC BY 4.0.
# https://doi.org/10.5281/zenodo.20344638
# Incidence from normal, transmission, exterior reflectance, interior reflectance.
T70_VISIBLE_ANGLES = (
    (0, .6611636, .1992637, .1874943),
    (10, .6538423, .1964923, .1832278),
    (20, .6357836, .1926974, .1763183),
    (30, .6134568, .1970760, .1783148),
    (40, .5844873, .2161867, .1957650),
    (50, .5285949, .2544835, .2286862),
    (60, .4135308, .3272675, .2832785),
    (70, .2355809, .4673217, .3843072),
    (82.5, .0420135, .7624202, .6553869),
    # The published last ring is 82.5°. Extend to the grazing limit.
    (90, 0, 1, 1),
)


def rated_clear_glazing():
    name = 'Rated clear glazing - Task 70 v1'
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    geometry = nodes.new('ShaderNodeNewGeometry')
    cosine = nodes.new('ShaderNodeVectorMath')
    cosine.operation = 'DOT_PRODUCT'
    links.new(geometry.outputs['Normal'], cosine.inputs[0])
    links.new(geometry.outputs['Incoming'], cosine.inputs[1])

    def number(operation, first, second=None):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for socket, value in zip(node.inputs, (first, second)):
            if isinstance(value, (int, float)):
                socket.default_value = value
            elif value is not None:
                links.new(value, socket)
        return node.outputs[0]

    magnitude = number('MINIMUM', number('ABSOLUTE', cosine.outputs['Value']), 1)
    angle = number('DIVIDE', number('ARCCOSINE', magnitude), math.pi / 2)
    profile = nodes.new('ShaderNodeValToRGB')
    profile.label = 'Task 70 visible T / exterior R / interior R'
    profile.color_ramp.interpolation = 'LINEAR'
    for theta, transmission, exterior, interior in T70_VISIBLE_ANGLES:
        position = theta / 90
        ramp = profile.color_ramp.elements
        entry = ramp[0] if theta == 0 else ramp[-1] if theta == 90 else ramp.new(position)
        entry.color = (transmission, exterior, interior, 1)
    links.new(angle, profile.inputs['Fac'])
    coefficients = nodes.new('ShaderNodeSeparateColor')
    links.new(profile.outputs['Color'], coefficients.inputs['Color'])

    backface = geometry.outputs['Backfacing']
    exterior_share = number('MULTIPLY', coefficients.outputs['Green'], number('SUBTRACT', 1, backface))
    interior_share = number('MULTIPLY', coefficients.outputs['Blue'], backface)
    reflection = number('ADD', exterior_share, interior_share)
    # The reflective branch already removes R. The transparent closure absorbs
    # the remainder of 1 - T - R, including for Cycles shadow rays.
    transmission = number('DIVIDE', coefficients.outputs['Red'], number('SUBTRACT', 1, reflection))
    straight = nodes.new('ShaderNodeBsdfTransparent')
    links.new(transmission, straight.inputs['Color'])
    reflected = nodes.new('ShaderNodeBsdfGlossy')
    reflected.inputs['Color'].default_value = (1, 1, 1, 1)
    reflected.inputs['Roughness'].default_value = 0
    blend = nodes.new('ShaderNodeMixShader')
    links.new(reflection, blend.inputs[0])
    links.new(straight.outputs[0], blend.inputs[1])
    links.new(reflected.outputs[0], blend.inputs[2])
    links.new(blend.outputs[0], nodes.get('Material Output').inputs['Surface'])
    return material


def bronze_window_response(cosine):
    """Linear-RGB transport through a generic, uncoated body-tinted glass pane."""
    ior = 1.5
    refracted_cosine = math.sqrt(1 - (1 - cosine**2) / ior**2)
    # Single-pass bulk transmission at normal incidence, before surface reflection.
    bulk = tuple(channel ** (1 / refracted_cosine) for channel in (.83, .73, .56))
    interfaces = dielectric_interface_reflectance(cosine, ior)
    transmission = tuple(sum(pane_transmittance(r, channel) for r in interfaces) / 2 for channel in bulk)
    reflection = tuple(sum(r * (1 + channel * pane_transmittance(r, channel)) for r in interfaces) / 2
                       for channel in bulk)
    return transmission, reflection


FROSTED_WINDOW_DIFFUSE_T = .92
FROSTED_WINDOW_DIRECT_T = .42


def frosted_window_transmittance(cosine, normal_transmittance):
    """Approximate etched-pane transmission using a dielectric incidence envelope."""
    normal_weight = parallel_pane_shadow_weight(1, 1.5)
    incidence_weight = parallel_pane_shadow_weight(cosine, 1.5)
    return normal_transmittance * (incidence_weight / normal_weight) ** 2


def glazing_incidence_cosine(nodes, links):
    geometry = nodes.new('ShaderNodeNewGeometry')
    dot = nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    links.new(geometry.outputs['Normal'], dot.inputs[0])
    links.new(geometry.outputs['Incoming'], dot.inputs[1])
    magnitude = nodes.new('ShaderNodeMath')
    magnitude.operation = 'ABSOLUTE'
    links.new(dot.outputs['Value'], magnitude.inputs[0])
    return magnitude.outputs[0]


def apply_parallel_glass_transport(material):
    """Carry diffuse and direct-light visibility rays through a flat panel."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    output = next(node for node in nodes if node.type == 'OUTPUT_MATERIAL' and node.is_active_output)
    surface = output.inputs['Surface'].links[0].from_socket
    glass = surface.node
    ior = glass.inputs['IOR'].default_value
    tint = tuple(glass.inputs['Base Color'].default_value[:3])

    def response(cosine, reflected):
        interface = dielectric_interface_reflectance(cosine, ior)
        interior_cosine = math.sqrt(1 - (1 - cosine**2) / ior**2)
        channels = []
        for color in tint:
            single_pass = color ** (1 / interior_cosine)
            transmission = [pane_transmittance(r, single_pass) for r in interface]
            if reflected:
                power = [r + t * r * single_pass for r, t in zip(interface, transmission)]
            else:
                power = transmission
            channels.append(sum(power) / 2)
        return tuple(channels)

    through = nodes.new('ShaderNodeBsdfTransparent')
    reflection = nodes.new('ShaderNodeBsdfGlossy')
    reflection.inputs['Roughness'].default_value = glass.inputs['Roughness'].default_value
    cosine = glazing_incidence_cosine(nodes, links)
    for shader, reflected in ((through, False), (reflection, True)):
        label = 'Parallel pane reflectance' if reflected else 'Parallel pane transmission'
        weight = angular_glazing_response(nodes, links, cosine, lambda c: response(c, reflected), label)
        links.new(weight, shader.inputs['Color'])
    entry = nodes.new('ShaderNodeAddShader')
    links.new(through.outputs[0], entry.inputs[0])
    links.new(reflection.outputs[0], entry.inputs[1])

    # The entry face accounts for both interfaces and absorption in the pane.
    # A straight pass through the exit face retains the diffuse path flag.
    slab = nodes.new('ShaderNodeMixShader')
    links.new(nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], slab.inputs[0])
    links.new(entry.outputs[0], slab.inputs[1])
    links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0], slab.inputs[2])
    ray = nodes.new('ShaderNodeLightPath')
    visibility = nodes.new('ShaderNodeMath')
    visibility.operation = 'MAXIMUM'
    links.new(ray.outputs['Is Diffuse Ray'], visibility.inputs[0])
    # Direct lighting needs the same pane transmission. The stock refractive
    # closure otherwise blocks the light visibility ray with caustics off.
    links.new(ray.outputs['Is Shadow Ray'], visibility.inputs[1])
    select = nodes.new('ShaderNodeMixShader')
    links.new(visibility.outputs[0], select.inputs[0])
    links.new(surface, select.inputs[1])
    links.new(slab.outputs[0], select.inputs[2])
    links.new(select.outputs[0], output.inputs['Surface'])


def window_glazing(finish):
    if finish == RATED_CLEAR_T70:
        return rated_clear_glazing()
    cycles = bpy.context.scene.render.engine == 'CYCLES'
    frosted = finish == 'frosted'
    coating = {
        'anti-reflective': CABINET_AR_INTERFACE_REFLECTANCE,
        'low-reflection': CABINET_LOW_REFLECTION_INTERFACE_REFLECTANCE,
    }.get(finish)
    bronze = finish == 'bronze-tinted'
    name = {
        'frosted': 'Frosted window glazing',
        'anti-reflective': 'Anti-reflective window glazing',
        'low-reflection': 'Low-reflection window glazing',
        'bronze-tinted': 'Bronze tinted window glazing',
    }.get(finish, 'Clear window glazing')
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    glass = nodes.get('Principled BSDF')
    glass.inputs['Transmission Weight'].default_value = 1
    glass.inputs['IOR'].default_value = 1.5
    glass.inputs['Roughness'].default_value = .46 if frosted else .035
    pass_through = nodes.new('ShaderNodeBsdfTransparent')
    ray = nodes.new('ShaderNodeLightPath')
    mix = nodes.new('ShaderNodeMixShader')
    links.new(glass.outputs[0], mix.inputs[1])
    links.new(pass_through.outputs[0], mix.inputs[2])
    if frosted:
        # The optical path obscures the exterior. Diffuse illumination still
        # passes broadly, and the sharply projected direct shadow is reduced.
        # Cycles crosses both faces of the six-mm slab. These are nominal
        # pane-wide transmissions, not two independent coats of tint.
        links.new(ray.outputs['Is Diffuse Ray'], mix.inputs[0])
        direct = nodes.new('ShaderNodeBsdfTransparent')
        direct.name = 'Frosted shadow transmission'
        if cycles:
            cosine = glazing_incidence_cosine(nodes, links)
            for closure, normal_t, label in (
                (pass_through, FROSTED_WINDOW_DIFFUSE_T, 'Frosted diffuse transmission'),
                (direct, FROSTED_WINDOW_DIRECT_T, 'Frosted direct transmission'),
            ):
                weight = angular_glazing_response(nodes, links, cosine,
                    lambda incidence: math.sqrt(frosted_window_transmittance(incidence, normal_t)), label)
                links.new(weight, closure.inputs['Color'])
        else:
            pass_through.inputs['Color'].default_value = (.94, .94, .94, 1)
            direct.inputs['Color'].default_value = (FROSTED_WINDOW_DIRECT_T,) * 3 + (1,)
        shadow_mix = nodes.new('ShaderNodeMixShader')
        links.new(ray.outputs['Is Shadow Ray'], shadow_mix.inputs[0])
        links.new(mix.outputs[0], shadow_mix.inputs[1])
        links.new(direct.outputs[0], shadow_mix.inputs[2])
        mix = shadow_mix
    else:
        # Architectural sheet glass: keep the angle-dependent reflection while
        # the two parallel faces leave transmitted rays nearly undeviated.
        mat.surface_render_method = 'BLENDED'
        mat.use_transparency_overlap = False
        reflection = nodes.new('ShaderNodeBsdfGlossy')
        reflection.inputs['Roughness'].default_value = glass.inputs['Roughness'].default_value
        if cycles:
            reflection.inputs['Color'].default_value = (1, 1, 1, 1)
        # The pane can be viewed from either side. Use the absolute cosine
        # instead of treating a view of the back face as a ray inside glass.
        geometry = nodes.new('ShaderNodeNewGeometry')
        cosine = nodes.new('ShaderNodeVectorMath')
        cosine.operation = 'DOT_PRODUCT'
        links.new(geometry.outputs['Normal'], cosine.inputs[0])
        links.new(geometry.outputs['Incoming'], cosine.inputs[1])
        magnitude = nodes.new('ShaderNodeMath')
        magnitude.operation = 'ABSOLUTE'
        links.new(cosine.outputs['Value'], magnitude.inputs[0])
        if bronze or (cycles and coating is not None):
            if bronze:
                transmission = angular_glazing_response(nodes, links, magnitude.outputs[0],
                    lambda incidence: bronze_window_response(incidence)[0], 'Bronze window sheet transmission')
                reflected_color = angular_glazing_response(nodes, links, magnitude.outputs[0],
                    lambda incidence: bronze_window_response(incidence)[1], 'Bronze window sheet reflectance')
            else:
                response = nodes.new('ShaderNodeValToRGB')
                response.label = 'Coated window sheet transmission'
                for index, interface in enumerate(coating):
                    elements = response.color_ramp.elements
                    entry = elements[-1 if index else 0] if index in (0, 20) else elements.new(index / 20)
                    entry.color = (*(pane_transmittance(channel, 1) for channel in interface), 1)
                links.new(magnitude.outputs[0], response.inputs['Fac'])
                transmission = response.outputs['Color']
                reflectance = nodes.new('ShaderNodeVectorMath')
                reflectance.operation = 'SUBTRACT'
                reflectance.inputs[0].default_value = (1, 1, 1)
                links.new(transmission, reflectance.inputs[1])
                reflected_color = reflectance.outputs['Vector']
            links.new(transmission, pass_through.inputs['Color'])
            links.new(reflected_color, reflection.inputs['Color'])
            transport = nodes.new('ShaderNodeAddShader')
            links.new(pass_through.outputs[0], transport.inputs[0])
            links.new(reflection.outputs[0], transport.inputs[1])
            links.new(transport.outputs[0], mix.inputs[1])
            links.new(ray.outputs['Is Shadow Ray'], mix.inputs[0])
            links.new(mix.outputs[0], nodes.get('Material Output').inputs['Surface'])
            return mat
        if cycles:
            def sheet_reflection(incidence):
                # Use the same lossless slab as cabinet glass. The cabinet
                # visibility ray crosses two faces while the window is a sheet.
                return 1 - parallel_pane_shadow_weight(incidence, 1.5)**2

            reflected = angular_glazing_response(nodes, links, magnitude.outputs[0],
                sheet_reflection, 'Clear window sheet reflectance')
            # The ramp holds a neutral scalar. Separate a channel instead of
            # applying a color-to-luminance conversion in the mix factor.
            channel = nodes.new('ShaderNodeSeparateColor')
            links.new(reflected, channel.inputs['Color'])
            reflected = channel.outputs['Red']
        else:
            grazing = nodes.new('ShaderNodeMath')
            grazing.operation = 'SUBTRACT'
            grazing.use_clamp = True
            grazing.inputs[0].default_value = 1
            links.new(magnitude.outputs[0], grazing.inputs[1])
            curve = nodes.new('ShaderNodeMath')
            curve.operation = 'POWER'
            curve.inputs[1].default_value = 5
            links.new(grazing.outputs[0], curve.inputs[0])
            fresnel = nodes.new('ShaderNodeMath')
            fresnel.operation = 'MULTIPLY_ADD'
            normal_reflection = {'anti-reflective': .009, 'low-reflection': .034}.get(finish, .077)
            fresnel.inputs[1].default_value = 1 - normal_reflection
            fresnel.inputs[2].default_value = normal_reflection
            links.new(curve.outputs[0], fresnel.inputs[0])
            reflected = fresnel.outputs[0]
        thin_glass = nodes.new('ShaderNodeMixShader')
        links.new(reflected, thin_glass.inputs[0])
        links.new(pass_through.outputs[0], thin_glass.inputs[1])
        links.new(reflection.outputs[0], thin_glass.inputs[2])
        links.new(thin_glass.outputs[0], mix.inputs[1])
        if cycles:
            # Shadow visibility can use only transparent closures. Apply the
            # same sheet transmission while diffuse bounces use both closures.
            transmission = nodes.new('ShaderNodeMath')
            transmission.operation = 'SUBTRACT'
            transmission.inputs[0].default_value = 1
            links.new(reflected, transmission.inputs[1])
            shadow = nodes.new('ShaderNodeBsdfTransparent')
            shadow.name = 'Window shadow transmission'
            links.new(transmission.outputs[0], shadow.inputs['Color'])
            links.new(shadow.outputs[0], mix.inputs[2])
            links.new(ray.outputs['Is Shadow Ray'], mix.inputs[0])
        else:
            skylight = nodes.new('ShaderNodeMath')
            skylight.operation = 'MAXIMUM'
            links.new(ray.outputs['Is Shadow Ray'], skylight.inputs[0])
            links.new(ray.outputs['Is Diffuse Ray'], skylight.inputs[1])
            links.new(skylight.outputs[0], mix.inputs[0])
    links.new(mix.outputs[0], nodes.get('Material Output').inputs['Surface'])
    return mat


def add_clear_window(name, width, height, center, rotation, finish='clear'):
    mesh = bpy.data.meshes.new(name)
    w, h = width / 2, height / 2
    mesh.from_pydata([(-w, 0, -h), (w, 0, -h), (w, 0, h), (-w, 0, h)], [], [(0, 1, 2, 3)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(center)
    obj.rotation_euler.z = -rotation
    obj['lamna_window_glazing'] = True
    mesh.materials.append(window_glazing(finish))
    return obj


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


def map_round_veneer(mesh, width, depth, height, *, baked=False):
    uv = mesh.uv_layers.active or mesh.uv_layers.new(name='Round tabletop veneer')
    # Approximate the ellipse perimeter. Unwrap the edge at the back of the
    # tabletop and keep both vertices of each seam face on the same UV island.
    a, b = width / 2, depth / 2
    circumference = math.pi * (3 * (a + b) - math.sqrt((3*a + b) * (a + 3*b)))
    for face in mesh.polygons:
        cap = abs(face.normal.z) > (.2 if baked else .5)
        center = math.atan2(face.center.x, face.center.y)
        for index in face.loop_indices:
            point = mesh.vertices[mesh.loops[index].vertex_index].co
            x, y, z = point if baked else (point.x * width, point.y * depth, point.z * height)
            if cap:
                sign = (1 if face.normal.z >= 0 else -1) if baked else face.normal.z
                u, v = x, y * sign
            else:
                angle = math.atan2(point.x, point.y)
                angle = center + math.remainder(angle - center, math.tau)
                u, v = angle / math.tau * circumference, z
            uv.data[index].uv = (u + .5, v + .5)


def build_scene(scene, use_ies=True):
    rooms = scene.get("rooms") or []
    if not rooms:
        return (4.0, 3.0, 2.7)
    room = rooms[0]
    lighting = scene.get('lighting') or {}
    fixture_output = float(lighting.get('fixtureOutputPercent', 100)) / 100
    fixture_overrides = lighting.get('fixtureOutputOverrides') or {}
    rw = float(room.get("width", 4000)) / 1000.0
    rd = float(room.get("depth", 3500)) / 1000.0
    rh = float(room.get("height", 2700)) / 1000.0

    outline = room.get('floorOutline')
    if outline:
        deck = horizontal_surface('Floor', outline, 0, facing_up=True)
        deck.materials.append(make_pbr_material('Default floor', '#cbb18a', roughness=0.7))
        eye = (scene.get('camera') or {}).get('pos')
        if eye and eye[2] < rh:
            # Eye-level cameras can look in through doors and windows. Keep
            # the room closed to skylight regardless of their plan position.
            # Above-ceiling views retain the open-top cutaway.
            physical_ceiling = rh + (.001 if room.get('ceiling') else 0)
            lid = horizontal_surface('Room ceiling', outline, physical_ceiling, facing_up=False)
            lid.materials.append(make_pbr_material('Ceiling paint', room.get('ceilingPaintColor', '#f8f6f2'),
                                                   roughness=0.85, finish='interior-paint'))
    else:
        add_box('Floor', (rw, rd, 0.02), (room.get('minX', 0)/1000 + rw/2, room.get('minZ', 0)/1000 + rd/2, -0.01),
                color='#cbb18a', roughness=0.7)
    floor = room.get('floorFinish')
    if floor:
        surface = horizontal_surface('Room floor finish', floor['polygon'], 0.0005, facing_up=True)
        floor_roughness = floor.get('roughnessMap')
        floor_normal = floor.get('normalMap')
        repeat = floor.get('repeat') or {}
        span = (repeat.get('widthMm', 1000), repeat.get('heightMm', 1000))
        photo_bounds = linked_floor_photo_bounds(floor)
        mapped = photo_bounds is not None or any(file and os.path.isfile(file) for file in (floor_roughness, floor_normal))
        if mapped:
            uv = surface.uv_layers.new(name='Floor sample coordinates')
            for loop in surface.loops:
                x, y, _ = surface.vertices[loop.vertex_index].co
                uv.data[loop.index].uv = (x * 1000 / span[0], -y * 1000 / span[1])
        surface.materials.append(make_pbr_material('Floor finish', floor['color'], roughness=floor.get('roughness', .7),
            finish=floor['materialName'], albedo_path=floor.get('albedo'), plan_mapping=True, panel_uv=mapped,
            clearcoat=floor.get('clearcoat', 0),
            plan_repeat=span, mirror_photo=bool(floor.get('mirrored') and floor.get('albedo')),
            cabinet_roughness=floor_roughness, cabinet_normal=floor_normal, repeat_bounds=photo_bounds,
            cabinet_roughness_range=floor.get('roughnessRange'), center_mapped_roughness='roughnessRange' in floor))
    for tile in room.get('floorTilings', []):
        add_floor_tiling(resolve_floor_tiling(tile, floor))
    handled_coves = set()
    if room.get('ceiling'):
        ceiling = room['ceiling']
        handled_coves = add_false_ceiling(ceiling, fixture_output, rh if ceiling['polygon'] != outline else None,
                                         room.get('lights') or [], fixture_overrides, physical_coves=use_ies)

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
            roughness=w.get('paintRoughness', .85),
            finish=wall_paint_finish(w),
            plaster_variation_percent=w.get('plasterVariationPercent', 100),
        )
        for index, face in enumerate(w.get('finishes', [])):
            add_wall_finish(f'Wall{i}-finish-{index}', face, wx, wz, wl, wt, ang)

    modules = room.get('modules', [])
    laminate_mappings = catalogue_laminate_mappings(modules, room.get('cataloguePhotoSpansMm'))
    for i, m in enumerate(modules + room.get("trim", [])):
        mx = float(m.get("x", 0)) / 1000.0
        mz = float(m.get("z", 0)) / 1000.0
        mw = float(m.get("width", 600)) / 1000.0
        md = float(m.get("depth", 580)) / 1000.0
        mh = float(m.get("height", 720)) / 1000.0
        rot = math.radians(float(m.get("rotation", 0)))
        cy = float(m["y"]) / 1000.0 if m.get("y") is not None else mh / 2
        if m.get('wardrobeRail'):
            bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=mh / 2, depth=mw,
                location=blender_point((mx + mw / 2, mz + md / 2, cy)),
                rotation=(0, math.pi / 2, -rot))
            rail = bpy.context.object
            rail.name = 'Wardrobe hanging rail'
            finish = m.get('materialName', '')
            rail.data.materials.append(make_pbr_material(rail.name, m['color'], m['roughness'],
                                                        m['metallic'], finish=finish if finish == 'satin-brass' else ''))
            for face in rail.data.polygons:
                face.use_smooth = len(face.vertices) == 4
            continue
        if m.get('geometry'):
            position = (mx + mw / 2, mz + md / 2, cy)
            if m.get('kind') == 'window':
                finish = m.get('glazing', 'clear')
                if finish == RATED_CLEAR_T70 and rated_pane_needs_flip(m, outline, rh):
                    # The arch is symmetric about the pane centre.
                    rot += math.pi
                pane = add_custom_body(f'Window-{i}', m, position, material=window_glazing(finish))
                pane.rotation_euler.z = -rot
                pane['lamna_window_glazing'] = True
                if finish == 'frosted':
                    pane['lamna_window_diffuser'] = True
            elif m.get('cabinetGlass'):
                pane = add_custom_body(f"Mod{i}", m, position, material=cabinet_glazing(
                    tint=m.get('cabinetGlassTint'), thickness_mm=m['depth'], parallel=False,
                    roughness=m.get('cabinetGlassRoughness')))
                pane.rotation_euler.z = -rot
            else:
                if m.get('archWallPaintSheen'):
                    m = {**m, 'materialName': wall_paint_finish({'paintSheen': m['archWallPaintSheen']})}
                body = add_custom_body(f"Mod{i}", m, position, laminate_mappings)
                if m.get('openingProfile'):
                    body.rotation_euler.z = -rot
            continue
        if m.get('kind') == 'window' and m.get('glazing') != 'frosted':
            if m.get('glazing') == RATED_CLEAR_T70:
                if rated_pane_needs_flip(m, outline, rh):
                    rot += math.pi
            add_clear_window(f'Window-{i}', mw, mh, (mx + mw / 2, mz + md / 2, cy), rot, m.get('glazing', 'clear'))
            continue
        if m.get('key', '').endswith(('-head', '-sill')):
            # The frame and masonry share the opening's horizontal plane.
            # Give the render mesh a 0.5 mm lap so the painted reveal wins.
            mh += .001
        finish = m.get('materialName') or ''
        if m.get('automaticCountertop') and is_quartz_finish(finish):
            finish = 'engineered-quartz'
        box = add_box(
            f"Mod{i}",
            (mw, md, mh),
            (mx + mw / 2, mz + md / 2, cy),
            rotation_z=rot,
            color=m.get("color") or "#a47551",
            roughness=float(m.get("roughness", 0.45)),
            metallic=float(m.get("metallic", 0.0)),
            albedo=m.get("albedo"),
            finish=finish,
            corner_radius=float(m.get('cornerRadiusMm', 0)) / 1000,
            inner_face=m.get('innerFace'),
            back_panel_filter=m.get('backPanelFilter'),
            clearcoat=m.get('clearcoat', 0),
            coat_roughness=m.get('coatRoughness'),
            coat_follows_base_normal=bool(m.get('coatFollowsBaseNormal')),
            laminate_mappings=laminate_mappings,
            laminate_master_id=m.get('laminateMasterId'),
            photo_anchor=m.get('photoAnchor'),
            cabinet_roughness=None if m.get('overrideMappedRoughness') else m.get('cabinetRoughness'),
            cabinet_roughness_range=m.get('cabinetRoughnessRange'),
            cabinet_normal=m.get('cabinetNormal'),
            cabinet_metalness=m.get('cabinetMetalness'),
            edge_band=m.get('edgeBand'),
            cabinet_front=m.get('cabinetFront', False),
            panel_samples=m.get('sample'),
            shutter_routes=m.get('shutterRoutes'),
            routed_core=m.get('routedCore'),
            surface_relief=m.get('surfaceRelief'),
            horizontal_brush=m.get('horizontalBrush', False),
            vertical_oak_grain=m.get('verticalOakGrain', False),
        )
        if m.get('cabinetGlass'):
            box.data.materials.clear()
            box.data.materials.append(cabinet_glazing(
                tint=m.get('cabinetGlassTint'), thickness_mm=m.get('cabinetGlassThicknessMm', m['depth']),
                roughness=m.get('cabinetGlassRoughness'),
                coating=m.get('cabinetGlassCoating')))

        if m.get('kind') == 'window':
            box['lamna_window_glazing'] = True
            finish = m.get('glazing', 'clear')
            if finish == 'frosted':
                box['lamna_window_diffuser'] = True
            box.data.materials[0] = window_glazing(finish)

    for fitting in room.get('fittings', []):
        add_catalogue_hinge(fitting)

    can_link_globe_shadows = supports_fixture_shadow_linking()
    for item in room.get('furniture', []):
        lamp_output = fixture_output * float(fixture_overrides.get(item['id'], 100)) / 100
        if item.get('supplier'):
            if not import_supplier(item, lamp_output):
                raise RuntimeError('Could not render the supplier model for ' + item['id'])
            continue
        kelvin = item.get('lampKelvin')
        eevee_globe_light = not use_ies and lamp_output > 0 and any(
            part.get('lightBulb') and part.get('finish') in ('pendant-clear-globe', 'pendant-etched-globe')
            for part in item['parts'])
        for index, part in enumerate(item['parts']):
            name = f"Furniture-{item['id']}-{index}"
            x, height, depth = [v / 1000 for v in part['center']]
            w, h, d = [v / 1000 for v in part['size']]
            location = (x, depth, height)
            finish = part.get('finish', '')
            stone_args = {}
            if part.get('shape') == 'cylinder' and finish in ('White Marble', 'Beige Travertine'):
                repeat = 1000 if finish == 'White Marble' else 1200
                stone_args = dict(slab_top=height + h / 2, plan_repeat=(repeat, repeat),
                                  smooth_slab_return=True, preserve_box_cap=True)
            etched_globe = part.get('finish') == 'pendant-etched-globe'
            glass_globe = etched_globe or part.get('finish') == 'pendant-clear-globe'
            globe_shadow_linking = bool(glass_globe and part.get('lightBulb') and can_link_globe_shadows)
            if part.get('finish') == 'rug-binding':
                add_rug_stitches(name, part, w, d, h, location)
            if part.get('mesh'):
                geometry = part['mesh']
                pos, idx = geometry['positions'], geometry['indices']
                vertices = [(pos[j]*w, -pos[j+2]*d, pos[j+1]*h) for j in range(0, len(pos), 3)]
                faces = [idx[j:j+3] for j in range(0, len(idx), 3)]
                cols, rows = geometry.get('columns'), geometry.get('rows')
                kind = part.get('linen')
                single_skin = kind == 'curtain' and cols and rows and len(vertices) == 2*cols*rows
                if single_skin:
                    # Both sides use the same cloth surface so light scatters once per fold crossing.
                    skin_size = cols*rows
                    vertices = vertices[:skin_size]
                    faces = [face for face in faces if max(face) < skin_size]
                mesh = bpy.data.meshes.new(name)
                mesh.from_pydata(vertices, [], faces)
                mesh.update()
                fabric_width = w * 1000
                fabric_length = (h if kind in ('curtain', 'cushion') else d) * 1000
                if cols and rows:
                    fabric_width = map_linen_uvs(mesh, vertices, cols, rows, fabric_width, single_skin, fabric_length)
                for face in mesh.polygons:
                    face.use_smooth = not part.get('backSilveredMirror', False)
                obj = bpy.data.objects.new(name, mesh)
                bpy.context.collection.objects.link(obj)
                obj.location = blender_point(location)
                obj.rotation_euler.z = part['yaw']
                if not kind:
                    if part['shape'] == 'cylinder' and part.get('cornerRadiusMm') and part.get('finish') == 'stained-teak-veneer':
                        map_round_veneer(mesh, w, d, h, baked=True)
                    # The shared mesh is defined on the unit box; transform its
                    # normals by the inverse transpose of the baked dimensions.
                    ns = geometry.get('normals', [])
                    if len(ns) == len(pos):
                        mesh.normals_split_custom_set_from_vertices([
                            Vector((ns[j]/w, -ns[j+2]/d, ns[j+1]/h)).normalized()
                            for j in range(0, len(ns), 3)])
                    mesh.materials.append(make_pbr_material(name, part['color'], part['roughness'],
                        metallic=part.get('metalness', 0), finish=part.get('finish', ''),
                        clearcoat=part.get('clearcoat', 0), coat_roughness=part.get('coatRoughness'),
                        veneer_roughness_override=part.get('veneerRoughnessOverride', False), **stone_args))
                    if part.get('backSilveredMirror') and bpy.context.scene.render.engine == 'CYCLES':
                        assign_back_silvered_faces(obj, obj)
                    if part.get('planarMirror') and eevee_screen_reflection_scene() is not None:
                        add_planar_mirror_probe(obj, obj, name + '-reflection')
                    continue
                finish = {'curtain': 'curtain-linen', 'throw': 'throw-weave', 'cushion': 'cushion-weave',
                          'duvet': 'duvet-weave', 'quilt': 'duvet-weave', 'pillow': 'pillow-weave'}.get(kind, 'woven')
                if single_skin:
                    finish = 'curtain-sheet'
                elif finish.endswith('-weave') and not (cols and rows):
                    finish = 'woven'
                mesh.materials.append(make_pbr_material(name, part['color'], part['roughness'], finish=finish,
                    plan_repeat=(fabric_width,fabric_length), sheen=.28,
                    curtain_fabric=part.get('curtainFabric', 'linen'),
                    curtain_yarn_width_percent=part.get('curtainYarnWidthPercent', 100)))
                add_linen_edges(obj, geometry, part.get('linen'), part['color'])
                continue
            downward_area = (part.get('lightBulb') or {}).get('downwardArea', False)
            if part['shape'] == 'box' and not downward_area:
                finish = part.get('upholstery') or part.get('finish', '')
                if finish == 'wood':
                    finish = 'teak-veneer'
                furniture_box = add_box(name, (w, d, h), location, -part['yaw'], part['color'], part['roughness'], part.get('metalness', 0),
                                        finish=finish, corner_radius=part.get('cornerRadiusMm', 0) / 1000, sheen=part.get('sheen', 0),
                                        clearcoat=part.get('clearcoat', 0), coat_roughness=part.get('coatRoughness'),
                                        rug_texture_scale_percent=part.get('rugTextureScalePercent', 100),
                                        veneer_roughness_override=part.get('veneerRoughnessOverride', False))
                if finish == 'oven-door-glass':
                    furniture_box.data.materials[0] = cabinet_glazing(
                        tint=part['color'], thickness_mm=d * 1000, roughness=part['roughness'])
                if part.get('welting'):
                    add_furniture_welting(name, part, location)
                continue
            if part.get('profile'):
                profile = part['profile']
                if part.get('finish') == 'lamp-shade' and bpy.context.scene.render.engine == 'CYCLES':
                    # The catalogue section draws both boundaries of one fabric.
                    # Use its exterior run once for thin-surface light transport.
                    profile = profile[1:3]
                segments = 48
                verts = [(r * math.cos(2 * math.pi * i / segments),
                          r * math.sin(2 * math.pi * i / segments), height)
                         for r, height in profile for i in range(segments)]
                faces = [(row * segments + i, row * segments + (i + 1) % segments,
                          (row + 1) * segments + (i + 1) % segments, (row + 1) * segments + i)
                         for row in range(len(profile) - 1) for i in range(segments)]
                mesh = bpy.data.meshes.new(name)
                mesh.from_pydata(verts, [], faces)
                mesh.update()
                for face in mesh.polygons:
                    face.use_smooth = True
                obj = bpy.data.objects.new(name, mesh)
                bpy.context.collection.objects.link(obj)
                obj.location = blender_point(location)
                bpy.context.view_layer.objects.active = obj
            elif downward_area:
                bpy.ops.mesh.primitive_cube_add(size=1, location=blender_point(location))
            elif part['shape'] == 'sphere':
                # A coarse shell facets the refracted edge of transparent pendants.
                segments = 96 if glass_globe and use_ies else 32
                bpy.ops.mesh.primitive_uv_sphere_add(
                    segments=segments, ring_count=segments // 2, radius=0.5, location=blender_point(location))
            else:
                # Bound silhouette error to about 0.2 mm; preserve the denser rug binding.
                radius = max(w, d) * .5
                angle = math.acos(max(0, 1 - .0002 / max(radius, .0002)))
                segments = 128 if part.get('finish', '').startswith('rug-') else min(128, max(32, math.ceil(math.pi / max(angle, .001))))
                bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=0.5, depth=1, location=blender_point(location))
                # Interpolate the curved wall only. The two planar caps must stay flat.
                for face in bpy.context.active_object.data.polygons:
                    face.use_smooth = len(face.vertices) == 4
                if part.get('finish') == 'stained-teak-veneer':
                    map_round_veneer(bpy.context.active_object.data, w, d, h)
            obj = bpy.context.active_object
            obj.name = name
            obj.scale = (w, d, h)
            obj.rotation_euler.z = part['yaw']
            if part.get('finish') == 'lamp-shade':
                # Profile objects are not selected. Bake their scale directly
                # so the Object-space weave coordinates are in metres.
                obj.data.transform(Matrix.Diagonal((w, d, h, 1)))
                obj.scale = (1, 1, 1)
            if part.get('finish') in RUG_MAPPED_SURFACES:
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            if (part['shape'] == 'cylinder' and part.get('finish') == 'wood'
                    and not (part.get('profile') or downward_area or part.get('upholstery'))):
                # The procedural wood uses Object coordinates. Bake the primitive
                # dimensions so its grain is measured in metres at every size.
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            if part['shape'] == 'sphere':
                for face in obj.data.polygons:
                    face.use_smooth = True
            inner_lamp = part.get('finish') == 'pendant-inner-lamp'
            surface_color = '#f6f2e9' if part.get('lightBulb') and lamp_output == 0 else part['color']
            if inner_lamp and lamp_output == 0:
                surface_color = '#f6f2e9'
            if glass_globe:
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                shell = obj.modifiers.new('Glass globe shell', 'SOLIDIFY')
                shell.thickness = min(.002, min(w, d, h) * .1)
                shell.offset = -1
                # Clear globes in EEVEE use the thin-glass reflection and
                # transparency split instead of a nested refraction trace.
                shade = (window_glazing('clear') if not use_ies and not etched_globe
                         else cabinet_glazing(etched=etched_globe, high_haze=bool(part.get('highHazeGlobe'))))
                # Keep external shadows when the globe can be excluded from
                # its own bulb separately. That bulb's output is measured
                # after light leaves the fixture.
                obj.visible_shadow = bool(globe_shadow_linking)
                obj.visible_diffuse = False
            else:
                shade = make_pbr_material(name, surface_color, part['roughness'], part.get('metalness', 0),
                    finish=part.get('upholstery') or part.get('finish', ''), sheen=part.get('sheen', 0),
                    emission=part.get('emission', 0) * lamp_output,
                    clearcoat=part.get('clearcoat', 0), coat_roughness=part.get('coatRoughness'),
                    rug_texture_scale_percent=part.get('rugTextureScalePercent', 100),
                    veneer_roughness_override=part.get('veneerRoughnessOverride', False), **stone_args)
            bulb = part.get('lightBulb')
            emissive = (bulb or inner_lamp) and lamp_output > 0
            rgb = fixture_rgb(surface_color, kelvin) if emissive else None
            cycles_aperture = bulb and lamp_output > 0 and bpy.context.scene.render.engine == 'CYCLES'
            if cycles_aperture and bulb.get('recessedAperture') and add_recessed_catalog_lens(
                    obj, shade, bulb, w, h, d, rgb, lamp_output):
                continue
            if bulb and bulb.get('opalDiffuser') and lamp_output > 0 and bpy.context.scene.render.engine == 'CYCLES':
                area = emitting_mesh_area(obj.data, Matrix.Diagonal(obj.scale))
                if area > 1e-6:
                    power = bulb['lumens'] / 300 * lamp_output
                    diffuser = shade.copy()
                    diffuser.cycles.emission_sampling = 'FRONT'
                    shader = diffuser.node_tree.nodes.get('Principled BSDF')
                    if kelvin is not None:
                        shader.inputs['Emission Color'].default_value = (*rgb, 1)
                    shader.inputs['Emission Strength'].default_value = normalized_aperture_radiance(power, area, rgb)
                    obj['lamna_white_balance_weight'] = power
                    obj['lamna_fixture_rgb'] = rgb
                    obj.data.materials.append(diffuser)
                    continue
            if not glass_globe and emissive and (use_ies or kelvin is not None):
                shade = shade.copy()
                shader = shade.node_tree.nodes.get('Principled BSDF')
                emission = shader.inputs['Emission Strength']
                if kelvin is not None and emission.default_value > 0:
                    emission.default_value *= fixture_luminance(fixture_rgb(surface_color)) / max(.05, fixture_luminance(rgb))
                    shader.inputs['Emission Color'].default_value = (*rgb, 1)
                if use_ies:
                    # The analytic source supplies direct light. The capsule
                    # is visible along camera and reflection paths.
                    shade.cycles.emission_sampling = 'NONE'
                    if inner_lamp:
                        obj.visible_shadow = False
                        obj.visible_diffuse = False
                        restrict_visual_emission(shade, emission, emission.default_value)
            if inner_lamp and eevee_globe_light:
                # The globe owns the analytic source, but its inner capsule encloses it.
                shade = shade.copy()
                shade.use_transparent_shadow = True
                allow_light_through_bulb_shadow(shade)
            obj.data.materials.append(shade)
            if bulb and lamp_output > 0:
                obj.visible_shadow = bool(globe_shadow_linking)
                obj.visible_diffuse = False
                if use_ies and not glass_globe and not inner_lamp:
                    # The finite analytic emitter owns reflected and transmitted
                    # light. Keep the bulb mesh for its directly viewed shape.
                    obj.visible_glossy = False
                    obj.visible_transmission = False
                location = obj.location - Vector((0, 0, h / 2 + .001)) if downward_area else obj.location
                bpy.ops.object.light_add(type='AREA' if downward_area else 'POINT', location=location)
                light = bpy.context.active_object
                light.name = name + '-bulb'
                set_fixture_output(light.data, part['color'], bulb['lumens'] / 300 * lamp_output, True, kelvin)
                if downward_area:
                    light.data.shape = 'RECTANGLE'
                    light.data.size = w
                    light.data.size_y = d
                    light.rotation_euler.z = obj.rotation_euler.z
                else:
                    light.data.shadow_soft_size = bulb['radiusMm'] / 1000
                if glass_globe:
                    # The real capsule is visible through the glass. The larger
                    # analytic area supplies soft light and should not appear as a disk.
                    light.visible_transmission = False
                    if globe_shadow_linking:
                        exclude_fixture_body_from_emitter(light, obj)
                if item.get('iesText') and use_ies and not downward_area:
                    light.rotation_euler.z = obj.rotation_euler.z
                    attach_ies(light, {'iesText': item['iesText'], 'normalizeBeamFlux': True},
                               {}, item['id'])

    for worktop in room.get('worktops', []):
        add_worktop(worktop)
    for stair in room.get('stairs', []):
        add_staircase(stair)
    for sweep in room.get('sweeps', []):
        add_sweep(sweep)
    for structure in room.get('structures', []):
        paint = structure.get('paintColor')
        add_box('Structure-' + structure['kind'] + '-' + structure['id'],
                (structure['width']/1000, structure['depth']/1000, structure['height']/1000),
                (structure['x']/1000, structure['z']/1000, structure['y']/1000),
                rotation_z=math.radians(structure['rotation']), color=paint or '#94a3b8', roughness=.85,
                finish='interior-paint' if paint else '')

    # Per-room point/area lights described in JSON. Each light may declare an
    # `ies` preset key (q6); when set, we look up scripts/ies/<file> and load
    # it via a SPOT light's profile distribution, falling back to a plain SPOT
    # with the preset's beam angle if the .ies file is missing.
    ies_presets = {
        "recessed-narrow": ("recessed-narrow.ies", 24),
        "recessed-wide":   ("recessed-wide.ies",   60),
        "wall-wash":       ("wall-wash.ies",       90),
        "spot-track":      ("spot-track.ies",      18),
        "cove-strip":      ("cove-strip.ies",     140),
        "pendant":         ("pendant.ies",         70),
    }
    camera_height = ((scene.get('camera') or {}).get('pos') or [0, 0, rh])[2]
    show_recessed_grid = (outline and not room.get('ceiling')
                          and bpy.context.scene.render.engine == 'CYCLES' and camera_height < rh)
    recessed_materials = {}
    for i, lt in enumerate(room.get("lights") or []):
        if lt.get('id') in handled_coves:
            continue
        output = fixture_output * float(fixture_overrides.get(lt.get('id'), 100)) / 100
        if lt.get('rectangularEmitter'):
            add_rectangular_area_light(lt, output)
            continue
        if lt.get('housing'):
            add_architectural_light(lt, ies_presets, i, output, use_ies)
            continue
        lx = float(lt.get("x", rw * 500)) / 1000.0
        lz = float(lt.get("z", rd * 500)) / 1000.0
        ly = float(lt.get("y", rh * 1000 - 100)) / 1000.0
        if lt.get('on') is False:
            output = 0
        if lt.get('kind') == 'recessed':
            if show_recessed_grid and abs(ly - rh) <= .002:
                add_recessed_grid_optic(lt, output, (lx, lz, ly), recessed_materials)
            # The design datum is the finished ceiling face. Emit just below it.
            ly -= 0.02
        if output <= 0:
            continue
        ies_key = (lt.get("ies") or "").strip().lower()
        # A sized recessed optic stays directional when the designer clears the IES preset.
        manual_downlight = lt.get('kind') == 'recessed' and lt.get('beamDeg') is not None
        uses_spot = lt.get('iesText') or ies_key in ies_presets or manual_downlight or lt.get('kind') in ('spot', 'track', 'wall-wash')
        point = lt.get('kind') in ('pendant', 'recessed')
        bpy.ops.object.light_add(type='SPOT' if uses_spot else 'POINT' if point else 'AREA', location=blender_point((lx, lz, ly)))
        light = bpy.context.active_object
        if (uses_spot or point) and lt.get('emitterDiameterMm') is not None:
            light.data.shadow_soft_size = lt['emitterDiameterMm'] / 2000
        set_fixture_output(light.data, lt.get("color") or "#fff8e8",
                           float(lt.get("power", 600.0)) * output,
                           lt.get('normalizeLuminousOutput'), kelvin=lt.get('kelvin'))
        if uses_spot:
            _, beam_deg = ies_presets.get(ies_key, ('', 35))
            light.data.spot_size = math.radians(lt.get('beamDeg', beam_deg))
            light.data.spot_blend = 0.25
            aim = lt.get("aim")
            if aim and isinstance(aim, dict):
                ax = float(aim.get("x", 0))
                ay = float(aim.get("y", -1))
                az = float(aim.get("z", 0))
                direction = Vector(blender_point((ax, az, ay)))
                if direction.length > 1e-6:
                    light.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
            has_ies = attach_ies(light, lt, ies_presets, i, use_ies)
            if lt.get('normalizeBeamFlux', lt.get('normalizeLuminousOutput')) and not has_ies:
                normalize_spotlight_power(light.data)
        elif not point:
            light.data.size = float(lt.get('size', 1.5))
            if lt.get('kind') in ('strip', 'cove'):
                light.data.shape = 'RECTANGLE'
                light.data.size_y = 0.04
                # Positive plan depth maps to negative Blender Y.
                light.rotation_euler.z = -math.radians(lt.get('rotationDeg', 0))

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


def uses_window_sky(lighting):
    return lighting.get('physicalWindowLight') and bpy.context.scene.render.engine == 'CYCLES'


def window_sky_profile(image):
    """Integrate latitude once per panorama; only azimuth varies between upright windows."""
    import numpy as np
    w, h = image.size
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(h, w, -1)[:, :, :3]
    # Solid angle contributes one cosine and projection onto a vertical pane another.
    latitude = ((np.arange(h) + .5) / h - .5) * math.pi
    weights = np.cos(latitude) ** 2
    profile = np.einsum('h,hwc->wc', (weights / weights.sum()).astype(np.float32), rgb)
    longitude = (.5 - (np.arange(w) + .5) / w) * math.tau
    return longitude, profile


def window_sky_rgb(profile, inward, rotation_deg):
    import numpy as np
    longitude, rgb = profile
    outward = math.atan2(-inward.y, -inward.x) - math.radians(rotation_deg)
    weights = np.maximum(0, np.cos(longitude - outward))
    return np.maximum(0, (weights @ rgb) / weights.sum())


class RatedGlazingError(ValueError):
    pass


def rated_pane_needs_flip(pane, outline, rh):
    """Only orient a coated pane when its chord separates inside and outside."""
    error = RatedGlazingError('Rated clear glazing needs a window on the exterior boundary of a closed room. '
                             'Choose Clear for interior windows or windows without an identifiable exterior side.')
    if not outline or len(outline) < 3:
        raise error
    angle = math.radians(pane.get('rotation', 0))
    tangent = Vector((math.cos(angle), -math.sin(angle), 0))
    inward = Vector((math.sin(angle), math.cos(angle), 0))
    center = Vector(blender_point(((pane['x'] + pane['width'] / 2) / 1000,
                                   (pane['z'] + pane['depth'] / 2) / 1000, rh / 2)))
    orientations = set()
    # Sample across the chord as well as across the wall. A pane near a corner
    # should not inherit the coating orientation of a perpendicular boundary.
    quarter_width = pane['width'] / 4000
    for shift in (-quarter_width, 0, quarter_width):
        midpoint = center + shift * tangent
        forward = midpoint + .01 * inward
        back = midpoint - .01 * inward
        forward_inside = inside_room((forward.x, -forward.y, forward.z), outline, rh)
        back_inside = inside_room((back.x, -back.y, back.z), outline, rh)
        if forward_inside == back_inside:
            raise error
        orientations.add(back_inside)
    if len(orientations) != 1:
        raise error
    return orientations.pop()


def window_aperture(pane, eye, outline, rh):
    center = Vector(blender_point(((pane['x'] + pane['width'] / 2) / 1000,
                                   (pane['z'] + pane['depth'] / 2) / 1000, pane['y'] / 1000)))
    angle = math.radians(pane.get('rotation', 0))
    inward = Vector((math.sin(angle), math.cos(angle), 0))
    # On arcs the straight pane can sit off the sampled wall centreline.
    reverse = inward.dot(eye - center) < 0
    if outline:
        for offset in (.025, .075, .15):
            forward, back = center + offset * inward, center - offset * inward
            forward_inside = inside_room((forward.x, -forward.y, forward.z), outline, rh)
            back_inside = inside_room((back.x, -back.y, back.z), outline, rh)
            if forward_inside != back_inside:
                reverse = back_inside
                break
    return center, -inward if reverse else inward


def exposed_rectangles(mask):
    """Merge identical horizontal exposed runs in consecutive rows."""
    active = {}
    rectangles = []
    for row, cells in enumerate(mask):
        runs = []
        start = None
        for col, exposed in enumerate([*cells, False]):
            if exposed and start is None:
                start = col
            elif not exposed and start is not None:
                runs.append((start, col))
                start = None
        remaining = {}
        for run in runs:
            first_row, _ = active.pop(run, (row, row))
            remaining[run] = (first_row, row + 1)
        rectangles.extend((left, bottom, right, top) for (left, right), (bottom, top) in active.items())
        active = remaining
    rectangles.extend((left, bottom, right, top) for (left, right), (bottom, top) in active.items())
    return rectangles


def exposed_window_rectangles(scene, depsgraph, center, inward, width, height, offset, direction):
    """Keep the transmitting footprint of the beam across the outside face."""
    across = inward.cross(Vector((0, 0, 1)))
    exterior = center - offset * inward
    interior = center + offset * inward
    samples = 16
    mask = []
    for row in range(samples):
        height_offset = ((row + .5) / samples - .5) * height
        row_center = exterior + Vector((0, 0, height_offset))
        cells = []
        for col in range(samples):
            width_offset = ((col + .5) / samples - .5) * width
            origin = row_center + across * width_offset
            cells.append(not scene.ray_cast(depsgraph, origin, direction)[0])
        mask.append(cells)
    for left, bottom, right, top in exposed_rectangles(mask):
        x = ((left + right) / (2 * samples) - .5) * width
        z = ((bottom + top) / (2 * samples) - .5) * height
        position = interior + across * x + Vector((0, 0, z))
        yield position, width * (right - left) / samples, height * (top - bottom) / samples


def add_frosted_sun_transfer(room, camera, rh):
    scene = bpy.context.scene
    if scene.render.engine != 'CYCLES':
        return
    mat = bpy.data.materials.get('Frosted window glazing')
    sun = next((obj for obj in scene.objects if obj.type == 'LIGHT' and obj.data.type == 'SUN'), None)
    if mat is None or sun is None or sun.data.energy <= 0:
        return
    toward_sun = sun.rotation_euler.to_quaternion() @ Vector((0, 0, 1))
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    transmission = nodes['Frosted shadow transmission'].inputs['Color']
    dot = nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    links.new(nodes.new('ShaderNodeNewGeometry').outputs['Incoming'], dot.inputs[0])
    dot.inputs[1].default_value = toward_sun
    magnitude = nodes.new('ShaderNodeMath')
    magnitude.operation = 'ABSOLUTE'
    links.new(dot.outputs['Value'], magnitude.inputs[0])
    pass_other_rays = nodes.new('ShaderNodeMath')
    pass_other_rays.operation = 'LESS_THAN'
    links.new(magnitude.outputs[0], pass_other_rays.inputs[0])
    pass_other_rays.inputs[1].default_value = math.cos(sun.data.angle / 2 + math.radians(.15))
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    links.new(pass_other_rays.outputs[0], scale.inputs[0])
    links.new(transmission.links[0].from_socket, scale.inputs[1])
    links.new(scale.outputs[0], transmission)

    # Convert incident solar irradiance to diffuse radiant power on each pane.
    # Keep the lamp, sky and camera branches of the original material intact.
    eye = Vector(blender_point(camera.get('pos') or (0, 0, 1.6)))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for pane in room.get('trim', ()):
        if pane.get('kind') != 'window' or pane.get('glazing') != 'frosted':
            continue
        center, inward = window_aperture(pane, eye, room.get('floorOutline'), rh)
        width, height = pane['width'] / 1000, pane['height'] / 1000
        incidence = -inward.dot(toward_sun)
        if incidence <= 0 or min(width, height) <= 0:
            continue
        offset = max(.012, pane.get('depth', 6) / 2000 + .003)
        rectangles = exposed_window_rectangles(scene, depsgraph, center, inward, width, height, offset, toward_sun)
        transmitted = frosted_window_transmittance(incidence, FROSTED_WINDOW_DIRECT_T)
        irradiance = sun.data.energy * incidence * transmitted
        for position, patch_width, patch_height in rectangles:
            bpy.ops.object.light_add(type='AREA', location=position)
            light = bpy.context.active_object
            light.name = 'Frosted window transmitted sun'
            light.rotation_euler = inward.to_track_quat('-Z', 'Y').to_euler()
            light.data.shape = 'RECTANGLE'
            light.data.size, light.data.size_y = patch_width, patch_height
            light.data.color = sun.data.color
            light.data.energy = irradiance * patch_width * patch_height


def compact_sky_beam(image, rotation_deg):
    """Resolve a narrow, dominant source from an equirectangular lighting image."""
    import numpy as np
    width, height = image.size
    if not image.is_float or height < 256 or width != 2 * height or image.channels < 3:
        return None
    pixels = np.empty(width * height * image.channels, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(height, width, image.channels)[..., :3]
    luma_weights = np.array([.2126, .7152, .0722], dtype=np.float32)
    luma = np.maximum(rgb @ luma_weights, 0)
    row, col = np.unravel_index(luma.argmax(), luma.shape)
    lat = ((row + .5) / height - .5) * math.pi
    lon = (.5 - (col + .5) / width) * math.tau
    if lat <= 0 or not np.isfinite(luma[row, col]):
        return None

    # Integrate a small region around the pronounced source in solid-angle
    # units. A broad sky with no compact beam stays on the existing sky path.
    half_angle = math.radians(1.25)
    row_radius = math.ceil(half_angle * height / math.pi) + 2
    col_radius = math.ceil(half_angle * width / (math.tau * max(.08, math.cos(lat)))) + 2
    rows = np.arange(max(0, row - row_radius), min(height, row + row_radius + 1))
    cols = np.arange(col - col_radius, col + col_radius + 1) % width
    latitudes = ((rows + .5) / height - .5) * math.pi
    longitudes = (.5 - (cols + .5) / width) * math.tau
    similarity = (math.sin(lat) * np.sin(latitudes[:, None]) +
                  math.cos(lat) * np.cos(latitudes[:, None]) * np.cos(longitudes[None, :] - lon))
    pixel_angle = math.pi * math.tau / (height * width)
    weights = pixel_angle * np.cos(latitudes[:, None]) * (similarity > math.cos(half_angle))
    power = (np.maximum(rgb[np.ix_(rows, cols)], 0) * weights[..., None]).sum(axis=(0, 1))
    all_latitudes = ((np.arange(height) + .5) / height - .5) * math.pi
    total = pixel_angle * (luma.sum(axis=1) @ np.cos(all_latitudes))
    if not math.isfinite(total) or total <= 0 or power @ luma_weights < total * .1:
        return None
    rotated = lon + math.radians(rotation_deg)
    direction = Vector((math.cos(lat) * math.cos(rotated), math.cos(lat) * math.sin(rotated), math.sin(lat)))
    return direction, half_angle, power, luma_weights


def add_frosted_sky_transfer(rooms, camera, lighting):
    scene = bpy.context.scene
    if (not uses_window_sky(lighting) or lighting.get('timeOfDay') == 'night'
            or lighting.get('removeSkySun') or not lighting.get('hdri')):
        return
    mat = bpy.data.materials.get('Frosted window glazing')
    if mat is None:
        return
    strength = lighting.get('hdriStrength', TIME_OF_DAY_PRESETS.get(lighting.get('timeOfDay'), {}).get('hdriStrength', 1))
    if strength <= 0:
        return
    image = load_environment_image(lighting['hdri'])
    beam = compact_sky_beam(image, lighting.get('environmentRotationDeg', 0)) if image else None
    if beam is None:
        return
    direction, half_angle, power, weights = beam
    sky_colour = lighting.get('skyColorPercent', 100) / 100 if lighting.get('backdropHdri') else 1
    power = strength * (power * sky_colour + (power @ weights) * (1 - sky_colour))

    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    dot = nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    links.new(nodes.new('ShaderNodeNewGeometry').outputs['Incoming'], dot.inputs[0])
    dot.inputs[1].default_value = direction
    magnitude = nodes.new('ShaderNodeMath')
    magnitude.operation = 'ABSOLUTE'
    links.new(dot.outputs['Value'], magnitude.inputs[0])
    retain = nodes.new('ShaderNodeMath')
    retain.operation = 'LESS_THAN'
    links.new(magnitude.outputs[0], retain.inputs[0])
    retain.inputs[1].default_value = math.cos(half_angle)
    for glass in [node for node in nodes if node.type == 'BSDF_TRANSPARENT']:
        colour = glass.inputs['Color']
        scale = nodes.new('ShaderNodeMath')
        scale.operation = 'MULTIPLY'
        links.new(retain.outputs[0], scale.inputs[0])
        if colour.is_linked:
            links.new(colour.links[0].from_socket, scale.inputs[1])
        else:
            scale.inputs[1].default_value = colour.default_value[0]
        links.new(scale.outputs[0], colour)

    eye = Vector(blender_point(camera.get('pos') or (0, 0, 1.6)))
    graph = bpy.context.evaluated_depsgraph_get()
    for room in rooms:
        rh = room.get('height', 2700) / 1000
        for pane in room.get('trim', ()):
            if pane.get('kind') != 'window' or pane.get('glazing') != 'frosted':
                continue
            center, inward = window_aperture(pane, eye, room.get('floorOutline'), rh)
            width, height = pane['width'] / 1000, pane['height'] / 1000
            incidence = -inward.dot(direction)
            if incidence <= 0 or min(width, height) <= 0:
                continue
            offset = max(.012, pane.get('depth', 6) / 2000 + .003)
            rectangles = exposed_window_rectangles(scene, graph, center, inward, width, height, offset, direction)
            transmission = frosted_window_transmittance(incidence, FROSTED_WINDOW_DIRECT_T)
            irradiance = power * (incidence * transmission)
            for position, patch_width, patch_height in rectangles:
                flux = irradiance * (patch_width * patch_height)
                area = bpy.data.lights.new('Window sky frosted beam', 'AREA')
                area.shape, area.size, area.size_y = 'RECTANGLE', patch_width, patch_height
                area.energy = float(flux.max())
                area.color = tuple(flux / area.energy)
                emitter = bpy.data.objects.new(area.name, area)
                bpy.context.collection.objects.link(emitter)
                emitter.location = position
                emitter.rotation_euler = inward.to_track_quat('-Z', 'Y').to_euler()
                emitter.visible_camera = False
                emitter.visible_transmission = False


def add_presentation_fill(scene_data, rw, rd, rh, fill_ratio, interior_eevee_daylight=False, connected_room=False):
    """Diffuse sky at window apertures and optional presentation fill."""
    camera = scene_data.get('camera') or {}
    if not camera.get('pos') or not camera.get('target'):
        return False
    eye = Vector(blender_point(camera['pos']))
    target = Vector(blender_point(camera['target']))
    room = (scene_data.get('rooms') or [{}])[0]
    lighting = scene_data.get('lighting') or {}
    time = lighting.get('timeOfDay') or 'noon'
    sky = float(lighting.get('hdriStrength', TIME_OF_DAY_PRESETS.get(time, {}).get('hdriStrength', 1)) or 0)
    has_skylight = False
    profile = None
    sample_sky = interior_eevee_daylight and lighting.get('physicalWindowLight') and lighting.get('hdri')
    outline = room.get('floorOutline')
    interior = connected_room or not outline or inside_room(camera['pos'], outline, rh)
    if time != 'night' and sky > 0 and interior:
        for pane in room.get('trim', []):
            if pane.get('kind') != 'window':
                continue
            width, height = pane['width'] / 1000, pane['height'] / 1000
            if min(width, height) <= 0:
                continue
            use_portal = uses_window_sky(lighting)
            if use_portal and bpy.context.scene.world.cycles.sampling_method == 'NONE':
                has_skylight = True
                continue
            center, inward = window_aperture(pane, eye, outline, rh)
            # EEVEE's aperture light models transmitted skylight, so place it
            # inside the pane. The outdoor sun still uses the glazing shadow pass.
            offset = .018 if interior_eevee_daylight else -.018
            bpy.ops.object.light_add(type='AREA', location=center + offset * inward)
            source = bpy.context.active_object
            source.name = 'Window sky bounce'
            source.rotation_euler = inward.to_track_quat('-Z', 'Y').to_euler()
            source.data.shape = 'RECTANGLE'
            source.data.size, source.data.size_y = width * .94, height * .94
            if use_portal:
                source.name = 'Window sky portal'
                source.data.energy = 0
                if hasattr(source.data.cycles, 'is_portal'):
                    source.data.cycles.is_portal = True
                else:
                    bpy.data.objects.remove(source, do_unlink=True)
                    has_skylight = True
                    continue
            else:
                # A studio light and a window are independent sources.
                source.data.energy = 20 * width * height * sky
                source.data.color = (.84, .92, 1)
                if sample_sky:
                    if profile is None:
                        image = load_environment_image(lighting['hdri'])
                        if image is not None:
                            profile = window_sky_profile(image)
                        else:
                            sample_sky = False
                    if profile is not None:
                        rgb = window_sky_rgb(profile, inward, lighting.get('environmentRotationDeg', 0))
                        peak = float(max(rgb))
                        # The studio gain over-lights a physical aperture. One stop less
                        # improves both direct and bounce-only holdouts without altering fixtures.
                        source.data.energy *= .5 * peak / .64
                        source.data.color = tuple(rgb / peak) if peak else (0, 0, 0)
            source.visible_camera = False
            source.visible_glossy = False
            source.visible_transmission = False
            source.data.specular_factor = 0
            has_skylight = True
    if fill_ratio <= 0:
        return has_skylight
    # Keep the emitter inside the room even when the camera is near a wall.
    location = eye.lerp(target, 0.3)
    location.z = min(rh - 0.18, max(1.8, eye.z + 0.45))
    energy = fill_ratio * min(70, max(8, 4 * (target - location).length_squared))
    softbox = lighting.get('softbox') or {}
    if softbox:
        forward = Vector((target.x - eye.x, target.y - eye.y, 0))
        if forward.length < 1e-6:
            forward = Vector((0, 1, 0))
        forward.normalize()
        right = Vector((forward.y, -forward.x, 0))
        location += (forward * softbox['forwardMm'] + right * softbox['sideMm']) / 1000
        location.z += softbox['riseMm'] / 1000
        if softbox.get('roomPosition') is not None:
            point = softbox['roomPosition']
            location = Vector(blender_point(tuple(point[k]/1000 for k in ('x', 'y', 'z'))))
    direction = target - location
    if softbox.get('roomTarget') is not None:
        point = softbox['roomTarget']
        direction = Vector(blender_point(tuple(point[k]/1000 for k in ('x', 'y', 'z')))) - location
    elif softbox:
        direction += (right * softbox.get('aimSideMm', 0) + forward * softbox.get('aimForwardMm', 0)) / 1000
        direction.z += softbox.get('aimRiseMm', 0) / 1000
    if direction.length < 0.01:
        return has_skylight
    if softbox.get('roomPosition') is not None:
        energy = fill_ratio * min(70, max(8, 4 * direction.length_squared))
    bpy.ops.object.light_add(type='AREA', location=location)
    light = bpy.context.active_object
    light.name = 'Presentation softbox'
    if softbox.get('meterAtAim'):
        light['meter_target'] = tuple(location + direction)
    orientation = direction.to_track_quat('-Z', 'Y')
    if softbox.get('rollDeg'):
        orientation = orientation @ Quaternion((0, 0, 1), math.radians(softbox['rollDeg']))
    light.rotation_euler = orientation.to_euler()
    light.data.shape = 'DISK'
    light.data.size = min(2.4, max(0.6, min(rw, rd) * 0.45))
    if softbox:
        light.data.shape = 'RECTANGLE'
        light.data.size = softbox['widthMm'] / 1000
        light.data.size_y = softbox['heightMm'] / 1000
        light.data.spread = math.radians(softbox.get('spreadDeg', 180))
        if softbox.get('kelvin') is not None:
            light.data.use_temperature = True
            light.data.temperature = softbox['kelvin']
    light.data.energy = softbox.get('fixedPowerW', energy)
    if 'fixedPowerW' in softbox:
        print(f'[lamna-softbox-result] fixed {light.data.energy:.8g}', file=sys.stderr, flush=True)
    light.visible_camera = False
    light.visible_glossy = bool(softbox.get('reflections'))
    light.data.specular_factor = float(light.visible_glossy)
    return has_skylight


def add_default_lighting_if_empty(scene_data, rw, rd, rh):
    room = (scene_data.get('rooms') or [{}])[0]
    lighting = scene_data.get('lighting') or {}
    # With physical daylight, a missing aperture is not a request for a studio lamp.
    decor_lamp = any(part.get('lightBulb') for item in room.get('furniture', ()) if not item.get('supplier')
                     for part in item.get('parts', ()))
    if (room.get('lights') or room.get('hasAuthoredFixtures') or decor_lamp or lighting.get('timeOfDay') == 'night' or
            lighting.get('fixtureOutputPercent', 100) < 100 or lighting.get('physicalWindowLight')):
        return
    cx = room.get('minX', 0) / 1000 + rw / 2
    cy = room.get('minZ', 0) / 1000 + rd / 2
    bpy.ops.object.light_add(type="AREA", location=blender_point((cx, cy, max(rh - 0.1, 1.0))))
    light = bpy.context.active_object
    light.data.energy = max(120.0, min(650.0, rw * rd * 17.0))
    light.data.size = max(1.0, min(rw, rd) * 0.72)


def apply_softbox_reflection_strength(light, settings, split_for_cycles):
    if light is None or not settings.get('reflections') or 'reflectionPercent' not in settings:
        return
    strength = max(0, min(1, settings['reflectionPercent'] / 100))
    if strength == 1:
        return
    if not split_for_cycles:
        light.data.specular_factor = strength
        return
    if strength == 0:
        light.visible_glossy = False
        light.data.specular_factor = 0
        return
    # Cycles uses ray visibility. Split the metered or fixed power between
    # co-located emitters so their combined diffuse output is unchanged.
    diffuse = light.copy()
    diffuse.data = light.data.copy()
    diffuse.name = 'Presentation softbox diffuse portion'
    light.users_collection[0].objects.link(diffuse)
    diffuse.visible_glossy = False
    diffuse.data.specular_factor = 0
    power = light.data.energy
    light.data.energy = power * strength
    diffuse.data.energy = power * (1 - strength)


def add_sun(sun_cfg, diameter_deg=0.53):
    az = math.radians(float(sun_cfg.get("azimuthDeg", 135)))
    el = math.radians(float(sun_cfg.get("elevationDeg", 45)))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 10))
    sun = bpy.context.active_object
    sun.data.energy = float(sun_cfg.get("strength", 5.0))
    sun.data.angle = math.radians(diameter_deg)
    if diameter_deg > 0.53 and hasattr(sun.data, 'use_shadow_jitter'):
        sun.data.use_shadow_jitter = True
        sun.data.shadow_jitter_overblur = 0
        eevee = getattr(bpy.context.scene, 'eevee', None)
        if bpy.context.scene.render.engine != 'CYCLES' and eevee and hasattr(eevee, 'taa_render_samples'):
            eevee.taa_render_samples = max(128, eevee.taa_render_samples)
    sun.data.color = hex_to_rgba(sun_cfg.get("color") or "#ffffff")[:3]
    # Match the editor's sunDirection: azimuth starts along positive plan depth.
    toward_sun = Vector(blender_point((math.sin(az) * math.cos(el),
                                       math.cos(az) * math.cos(el), math.sin(el))))
    sun.rotation_euler = (-toward_sun).to_track_quat('-Z', 'Y').to_euler()


HIGH_DETAIL_BACKDROPS = {
    'city-night.hdr': 'city-night-8k.exr',
    'courtyard.hdr': 'residential-garden-8k.exr',
    'suburban-garden.hdr': 'suburban-garden-8k.hdr',
}


def load_environment_image(hdri_name, *, backdrop=False):
    hdri_dir = os.environ.get("HDRI_DIR", "")
    if hdri_name and os.path.basename(hdri_name) == hdri_name and hdri_name.lower().endswith(('.hdr', '.exr')):
        script_dir = os.path.dirname(os.path.abspath(__file__))
        candidates = [os.path.join(hdri_dir, hdri_name)] if hdri_dir else []
        # Keep the live editor on its lightweight HDR, and use the same panorama
        # at photographic resolution for the background and material reflections.
        if backdrop and hdri_name in HIGH_DETAIL_BACKDROPS.values():
            candidates.append(os.path.join(script_dir, 'lighting-hq', hdri_name))
        elif hdri_name in ('park.hdr', 'courtyard.hdr', 'city-night.hdr') or (backdrop and hdri_name == 'night.hdr'):
            candidates.append(os.path.join(script_dir, 'lighting-hq', hdri_name[:-4] + '.exr'))
        elif backdrop and hdri_name == 'suburban-garden.hdr':
            candidates.append(os.path.join(script_dir, 'lighting-hq', hdri_name))
        candidates.extend(os.path.join(folder, hdri_name) for folder in (
            os.path.join(script_dir, 'lighting'), os.path.join(script_dir, '..', '..', 'web', 'public', 'lighting')))
        for hdri_path in candidates:
            if not os.path.isfile(hdri_path):
                continue
            try:
                image = bpy.data.images.load(hdri_path, check_existing=True)
                width, height = image.size
                if not (width and height and image.has_data):
                    # Blender can return a datablock for an unreadable file.
                    # Linking it into the world makes the exterior magenta.
                    print(f"[blender-render] HDRI unreadable: {hdri_path}", file=sys.stderr)
                    if not image.users:
                        bpy.data.images.remove(image)
                    continue
                print(f"[blender-render] HDRI loaded: {os.path.basename(hdri_path)} ({width} px)", file=sys.stderr)
                return image
            except Exception as exc:
                print(f"[blender-render] HDRI load failed: {exc}", file=sys.stderr)


def orient_environment(nodes, links, texture, degrees):
    rotation = float(degrees) % 360
    if rotation:
        rotate = nodes.new('ShaderNodeVectorRotate')
        rotate.rotation_type = 'Z_AXIS'
        rotate.inputs['Angle'].default_value = -math.radians(rotation)
        links.new(nodes.new('ShaderNodeTexCoord').outputs['Generated'], rotate.inputs['Vector'])
        links.new(rotate.outputs['Vector'], texture.inputs['Vector'])


def shift_environment_latitude(nodes, links, texture, degrees):
    if not degrees:
        return
    vector_input = texture.inputs['Vector']
    coord = vector_input.links[0].from_socket if vector_input.is_linked else nodes.new('ShaderNodeTexCoord').outputs['Generated']
    normalize = nodes.new('ShaderNodeVectorMath')
    normalize.operation = 'NORMALIZE'
    links.new(coord, normalize.inputs[0])
    xyz = nodes.new('ShaderNodeSeparateXYZ')
    links.new(normalize.outputs[0], xyz.inputs['Vector'])

    def math_node(operation, left, right=0):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for index, value in enumerate((left, right)):
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            else:
                links.new(value, node.inputs[index])
        return node.outputs[0]

    before = math_node('ARCSINE', xyz.outputs['Z'])
    after = math_node('ADD', before, math.radians(degrees))
    after = math_node('MINIMUM', math_node('MAXIMUM', after, -math.pi / 2), math.pi / 2)
    scale = math_node('DIVIDE', math_node('COSINE', after), math_node('MAXIMUM', math_node('COSINE', before), 1e-6))
    shifted = nodes.new('ShaderNodeCombineXYZ')
    for axis in ('X', 'Y'):
        links.new(math_node('MULTIPLY', xyz.outputs[axis], scale), shifted.inputs[axis])
    links.new(math_node('SINE', after), shifted.inputs['Z'])
    links.new(shifted.outputs[0], vector_input)


def backdrop_shoulder(nodes, links, color):
    """Scale scene-linear RGB equally so highlight compression preserves hue."""
    def operation(kind, a, b):
        node = nodes.new('ShaderNodeMath')
        node.operation = kind
        for index, value in enumerate((a, b)):
            if isinstance(value, (float, int)):
                node.inputs[index].default_value = value
            else:
                links.new(value, node.inputs[index])
        return node

    luminance = nodes.new('ShaderNodeRGBToBW')
    links.new(color, luminance.inputs[0])
    y = luminance.outputs[0]
    excess = operation('SUBTRACT', y, .65)
    shoulder = operation('MAXIMUM', excess.outputs[0], 0).outputs[0]
    bend = operation('MULTIPLY', shoulder, 0)
    denominator = operation('ADD', bend.outputs[0], 1).outputs[0]
    remaining = operation('DIVIDE', shoulder, denominator).outputs[0]
    reduction = operation('SUBTRACT', shoulder, remaining).outputs[0]
    safe_y = operation('MAXIMUM', y, 1e-6).outputs[0]
    relative_reduction = operation('DIVIDE', reduction, safe_y).outputs[0]
    gain = operation('SUBTRACT', 1, relative_reduction).outputs[0]
    result = nodes.new('ShaderNodeVectorMath')
    result.operation = 'SCALE'
    links.new(color, result.inputs[0])
    links.new(gain, result.inputs['Scale'])
    return result.outputs[0], (excess.inputs[1], bend.inputs[1])


def calibrate_backdrop_shoulder(sockets, scale, compensation):
    # The meter reports the EV that brings the exterior's 90th percentile to 1.4.
    knee, target = .65, 1.4
    highlight = target * 2 ** -compensation
    sockets[0].default_value = knee / scale
    sockets[1].default_value = scale * (1 / (target - knee) - 1 / (highlight - knee))


def diffuse_sky_image(image):
    """Replace a detected solar disk with the surrounding diffuse sky."""
    import numpy as np
    beam = compact_sky_beam(image, 0)
    if beam is None:
        return image
    direction, radius, _, _ = beam
    name = image.name + ' | diffuse sky'
    cached = bpy.data.images.get(name)
    if cached is not None:
        return cached
    width, height = image.size
    buffer = np.empty(width * height * image.channels, dtype=np.float32)
    image.pixels.foreach_get(buffer)
    samples = buffer.reshape(height, width, image.channels)
    latitude = ((np.arange(height) + .5) / height - .5) * math.pi
    longitude = (.5 - (np.arange(width) + .5) / width) * math.tau
    x, y, z = direction
    cosine = (np.cos(latitude[:, None]) * (x * np.cos(longitude) + y * np.sin(longitude))
              + z * np.sin(latitude[:, None]))
    core = math.cos(radius)
    edge = math.cos(radius * 1.65)
    surround = (cosine <= edge) & (cosine > math.cos(radius * 2.75))
    fill = np.median(samples[surround, :3], axis=0)
    affected = cosine > edge
    taper = np.clip((cosine[affected] - edge) / (core - edge), 0, 1)
    taper = (taper * taper * (3 - 2 * taper))[:, None]
    samples[affected, :3] = samples[affected, :3] * (1 - taper) + fill * taper
    if image.channels != 4:
        rgba = np.ones((height, width, 4), dtype=np.float32)
        rgba[:, :, :3] = samples[:, :, :3]
        samples = rgba
    filtered = bpy.data.images.new(name, width, height, alpha=True, float_buffer=True)
    filtered.colorspace_settings.name = 'Linear Rec.709'
    filtered.pixels.foreach_set(samples.ravel())
    filtered.update()
    print('[blender-render] Compact sun removed from sky light: ' + image.name, file=sys.stderr)
    return filtered


def environment_chroma(nodes, links, color, saturation):
    if saturation >= 1:
        return color
    luminance = nodes.new('ShaderNodeRGBToBW')
    links.new(color, luminance.inputs[0])
    blend = nodes.new('ShaderNodeMixRGB')
    blend.inputs[0].default_value = saturation
    links.new(luminance.outputs[0], blend.inputs[1])
    links.new(color, blend.inputs[2])
    return blend.outputs[0]


def configure_world(scene, interior_eevee_daylight=False, *, allow_high_detail_backdrop=True):
    lighting = scene.get("lighting") or {}
    preset_name = (lighting.get("timeOfDay") or "noon").lower()
    preset = TIME_OF_DAY_PRESETS.get(preset_name, TIME_OF_DAY_PRESETS["noon"])
    merged = {**preset, **{k: v for k, v in lighting.items() if v is not None}}

    world = bpy.context.scene.world
    if bpy.context.scene.render.engine == 'CYCLES':
        world.cycles.sampling_method = 'AUTOMATIC'
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputWorld')
    bg = nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = float(merged.get('hdriStrength', 1.0))
    bg.inputs['Color'].default_value = (0.55, 0.65, 0.78, 1.0)
    sky_name = merged.get('hdri')
    # A shared panorama should have the same detail through the window and in reflections.
    sky_image = load_environment_image(sky_name, backdrop=sky_name == merged.get('backdropHdri'))
    original_sky = sky_image
    if sky_image is not None and merged.get('removeSkySun') and bpy.context.scene.render.engine == 'CYCLES':
        sky_image = diffuse_sky_image(sky_image)
    if sky_image is not None:
        env_tex = nodes.new('ShaderNodeTexEnvironment')
        env_tex.image = sky_image
        orient_environment(nodes, links, env_tex, merged.get('environmentRotationDeg', 0))
        links.new(env_tex.outputs['Color'], bg.inputs['Color'])

    result = bg.outputs[0]
    # An unconfigured noon interior has a diffuse sky but no exterior radiance
    # detail for sight lines or reflections. Keep its GI and authored sun intact.
    room = (scene.get('rooms') or [{}])[0]
    daylight_plate = (preset_name == 'noon' and 'hdri' not in lighting and
                      'backdropHdri' not in lighting and float(merged.get('hdriStrength', 1)) > 0 and
                      inside_room((scene.get('camera') or {}).get('pos'), room.get('floorOutline') or [],
                                  room.get('height', 2700) / 1000) and
                      any(t.get('kind') == 'window' and t.get('glazing') != 'frosted'
                          for t in room.get('trim', ())))
    if daylight_plate:
        merged.setdefault('backdropHdri', 'courtyard.hdr')
        # Bundled courtyard horizon median is .079 linear, versus .64 for
        # the neutral world. Match their approximate luminance, not a shot EV.
        merged.setdefault('backdropExposure', math.log2(8 * float(merged.get('hdriStrength', 1))))
        merged.setdefault('backdropReflections', True)
    backdrop_name = merged.get('backdropHdri')
    standard_backdrop = load_environment_image(backdrop_name, backdrop=True)
    backdrop_image = standard_backdrop
    high_detail_name = HIGH_DETAIL_BACKDROPS.get(backdrop_name)
    if (allow_high_detail_backdrop and merged.get('highDetailBackdrop') and high_detail_name
            and bpy.context.scene.render.engine == 'CYCLES'):
        backdrop_image = load_environment_image(high_detail_name, backdrop=True) or standard_backdrop
    if backdrop_image is None and sky_image != original_sky and original_sky is not None:
        backdrop_image = original_sky
        merged['backdropExposure'] = math.log2(max(float(merged.get('hdriStrength', 1)), 1e-10))
        merged['backdropRotationDeg'] = merged.get('environmentRotationDeg', 0)
    sky_colour = merged.get('skyColorPercent', 100) / 100
    if sky_image is not None and sky_colour < 1 and bpy.context.scene.render.engine == 'CYCLES':
        # Blend sky chroma without changing its luminance or the camera plate.
        source = env_tex.outputs['Color']
        luminance = nodes.new('ShaderNodeRGBToBW')
        links.new(source, luminance.inputs[0])
        blend = nodes.new('ShaderNodeMixRGB')
        blend.inputs[0].default_value = sky_colour
        links.new(luminance.outputs[0], blend.inputs[1])
        links.new(source, blend.inputs[2])
        links.new(blend.outputs[0], bg.inputs['Color'])
    backdrop_strength = None
    shoulder = None
    if interior_eevee_daylight or backdrop_image is not None:
        sky_visibility = nodes.new('ShaderNodeLightPath')
        camera_path = sky_visibility.outputs['Is Camera Ray']
        camera_sky = bg
        if backdrop_image is not None:
            backdrop_tex = nodes.new('ShaderNodeTexEnvironment')
            backdrop_tex.image = backdrop_image
            orient_environment(nodes, links, backdrop_tex, merged.get('backdropRotationDeg', 0))
            shift_environment_latitude(nodes, links, backdrop_tex, merged.get('backdropElevationDeg', 0))
            camera_sky = nodes.new('ShaderNodeBackground')
            backdrop_ev = float(merged.get('backdropExposure', 0))
            reflected_backdrop_strength = 2 ** float(merged.get('backdropReflectionExposure', backdrop_ev))
            if merged.get('independentBackdropExposure') and not merged.get('autoExposure', False):
                # Keep the plate at its own EV after the camera exposes the room.
                backdrop_ev -= float(merged.get('exposure', 0))
            backdrop_strength = camera_sky.inputs['Strength']
            backdrop_strength.default_value = 2 ** backdrop_ev
            backdrop_chroma = merged.get('backdropColorPercent', 100) / 100
            backdrop_color = environment_chroma(nodes, links, backdrop_tex.outputs['Color'], backdrop_chroma)
            reflection_color = backdrop_color
            if (merged.get('protectBackdropHighlights') and merged.get('backdropHighlightMode') == 'rolloff'
                    and preset_name != 'night'
                    and bpy.context.scene.render.engine == 'CYCLES'):
                backdrop_color, shoulder = backdrop_shoulder(nodes, links, backdrop_color)
            links.new(backdrop_color, camera_sky.inputs['Color'])
            if bpy.context.scene.render.engine == 'CYCLES':
                # Show the backdrop through glass. By default the lighting
                # environment provides all reflections and indirect light.
                expected_depth = nodes.new('ShaderNodeMath')
                expected_depth.operation = 'ADD'
                # Cycles counts the initial camera segment in world ray depth.
                expected_depth.inputs[1].default_value = 1
                links.new(sky_visibility.outputs['Transmission Depth'], expected_depth.inputs[0])
                transmission_only = nodes.new('ShaderNodeMath')
                transmission_only.operation = 'COMPARE'
                transmission_only.inputs[2].default_value = .1
                links.new(sky_visibility.outputs['Ray Depth'], transmission_only.inputs[0])
                links.new(expected_depth.outputs[0], transmission_only.inputs[1])
                # Cycles can label translucent fabric as both transmission
                # and diffuse. Only optical transmission sees the photo plate.
                optical_transmission = nodes.new('ShaderNodeMath')
                optical_transmission.operation = 'SUBTRACT'
                optical_transmission.use_clamp = True
                links.new(sky_visibility.outputs['Is Transmission Ray'], optical_transmission.inputs[0])
                links.new(sky_visibility.outputs['Is Diffuse Ray'], optical_transmission.inputs[1])
                glass_path = nodes.new('ShaderNodeMath')
                glass_path.operation = 'MULTIPLY'
                links.new(transmission_only.outputs[0], glass_path.inputs[0])
                links.new(optical_transmission.outputs[0], glass_path.inputs[1])
                visible_path = nodes.new('ShaderNodeMath')
                visible_path.operation = 'MAXIMUM'
                links.new(camera_path, visible_path.inputs[0])
                links.new(glass_path.outputs[0], visible_path.inputs[1])
                camera_path = visible_path.outputs[0]
                if merged.get('backdropReflections'):
                    reflection_image = backdrop_image
                    if sky_image != original_sky and (backdrop_image == original_sky or standard_backdrop == original_sky):
                        # Keep the photographic sun visible through the window.
                        # Its removed radiance must not return in reflected paths.
                        reflection_image = sky_image
                    elif (high_detail_name and backdrop_name != 'city-night.hdr' and standard_backdrop is not None
                          and backdrop_image != standard_backdrop):
                        # Daylight backdrop resolution does not alter lighting or reflected radiance.
                        reflection_image = standard_backdrop
                    if reflection_image != backdrop_image:
                        reflection_tex = nodes.new('ShaderNodeTexEnvironment')
                        reflection_tex.image = reflection_image
                        vector = backdrop_tex.inputs['Vector']
                        if vector.is_linked:
                            links.new(vector.links[0].from_socket, reflection_tex.inputs['Vector'])
                        reflection_color = environment_chroma(nodes, links, reflection_tex.outputs['Color'], backdrop_chroma)
                    shares_sky_radiance = (
                        reflection_image == sky_image
                        and math.isclose(reflected_backdrop_strength, bg.inputs['Strength'].default_value, rel_tol=1e-6)
                        and merged.get('backdropRotationDeg', 0) % 360 == merged.get('environmentRotationDeg', 0) % 360
                        and not merged.get('backdropElevationDeg')
                        and backdrop_chroma == sky_colour
                    )
                    if not shares_sky_radiance:
                        # Direct environment samples combine closures before evaluating
                        # the world shader. Sample through the BSDF instead so the
                        # independently exposed glossy paths get the authored radiance.
                        world.cycles.sampling_method = 'NONE'
                    # A visible specular chain can include glazing between the
                    # reflector and the sky. Keep diffuse bounces on the light sky.
                    glossy = nodes.new('ShaderNodeMath')
                    glossy.operation = 'GREATER_THAN'
                    glossy.inputs[1].default_value = 0
                    links.new(sky_visibility.outputs['Glossy Depth'], glossy.inputs[0])
                    specular_only = nodes.new('ShaderNodeMath')
                    specular_only.operation = 'LESS_THAN'
                    specular_only.inputs[1].default_value = .5
                    links.new(sky_visibility.outputs['Diffuse Depth'], specular_only.inputs[0])
                    reflected = nodes.new('ShaderNodeMath')
                    reflected.operation = 'MULTIPLY'
                    links.new(glossy.outputs[0], reflected.inputs[0])
                    links.new(specular_only.outputs[0], reflected.inputs[1])
                    reflection_sky = nodes.new('ShaderNodeBackground')
                    reflection_sky.label = 'Exterior backdrop in reflections'
                    reflection_sky.inputs['Strength'].default_value = reflected_backdrop_strength
                    links.new(reflection_color, reflection_sky.inputs['Color'])
                    # A camera-only exposure correction must not change scene radiance
                    # seen through a mirror or reflected in a glossy worktop.
                    reflection_mix = nodes.new('ShaderNodeMixShader')
                    links.new(reflected.outputs[0], reflection_mix.inputs[0])
                    links.new(result, reflection_mix.inputs[1])
                    links.new(reflection_sky.outputs[0], reflection_mix.inputs[2])
                    result = reflection_mix.outputs[0]
        if interior_eevee_daylight:
            # Restrict EEVEE's global environment probe so rooms receive
            # daylight via their openings and sun.
            unlit = nodes.new('ShaderNodeBackground')
            unlit.inputs['Strength'].default_value = 0
            result = unlit.outputs[0]
        visible_sky = nodes.new('ShaderNodeMixShader')
        links.new(camera_path, visible_sky.inputs[0])
        links.new(result, visible_sky.inputs[1])
        links.new(camera_sky.outputs[0], visible_sky.inputs[2])
        result = visible_sky.outputs[0]
    links.new(result, output.inputs['Surface'])

    view = bpy.context.scene.view_settings
    view.exposure = float(merged.get("exposure", 0.0))
    tone = merged.get('tone')
    if tone == 'pbr-neutral':
        try:
            view.view_transform = 'Khronos PBR Neutral'
            view.look = 'None'
        except TypeError as error:
            raise ValueError('Khronos PBR Neutral is unavailable in this Blender build.') from error
    else:
        try:
            view.view_transform = 'AgX'
            view.look = {
                'soft': 'AgX - Medium Low Contrast',
                'balanced': 'None',
                'crisp': 'AgX - Medium High Contrast',
                'high-contrast': 'AgX - High Contrast',
            }.get(tone, 'AgX - Medium High Contrast')
        except TypeError as error:
            if tone == 'high-contrast':
                raise ValueError('AgX High Contrast is unavailable in this Blender build.') from error
            view.view_transform = 'Filmic'
    apply_render_white_balance(view, merged, preset_name == 'night')

    sun_cfg = merged.get("sun") or {
        "azimuthDeg":   merged.get("azimuthDeg", 135),
        "elevationDeg": merged.get("elevationDeg", 45),
        "strength":     merged.get("strength", 4.0),
        "color":        merged.get("color", "#ffffff"),
    }
    sun_output = merged.get('projectSunOutputPercent', 100) / 100
    if sun_output != 1:
        sun_cfg = {**sun_cfg, "strength": sun_cfg.get("strength", 0) * sun_output}
    if sun_cfg.get("strength", 0) > 0:
        add_sun(sun_cfg, float(merged.get('sunDiameterDeg', .53)))
    return backdrop_strength, shoulder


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


def add_camera(kind, rw, rd, rh, camera=None, origin=(0, 0), focus=None):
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
            if camera.get('keepVerticals'):
                run = math.hypot(target[0] - loc[0], target[1] - loc[1])
                if run > 0.01:
                    shift = (target[2] - loc[2]) / (2 * run * math.tan(vertical_fov / 2))
                    if abs(shift) <= .75:
                        aim_camera(cam, blender_point((target[0], target[1], loc[2])))
                        cam.data.shift_y = shift
        except Exception:
            pass
        if camera.get('nearClipM') is not None:
            cam.data.clip_start = max(.05, min(15.0, float(camera['nearClipM'])))
        if focus:
            forward = cam.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
            target_depth = (Vector(blender_point(target)) - cam.location).dot(forward)
            cam.data.dof.use_dof = True
            cam.data.dof.focus_distance = focus.get('distanceM', max(.25, target_depth))
            cam.data.dof.aperture_fstop = focus['apertureFStop']
            cam.data.dof.aperture_blades = 9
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


def configure_sheer_denoising(scene):
    if bpy.app.version < (5, 1, 0):
        return
    layer = bpy.context.view_layer
    layer.use_pass_normal = True
    layer.use_pass_diffuse_color = True
    mask = layer.aovs.add()
    mask.name = SHEER_FABRIC_PASS
    mask.type = 'VALUE'
    layer.update_render_passes()

    # Filter only pixels covered by the sheer textile. Preserve fine furniture
    # detail and the exterior view, including the edges of the window opening.
    tree = bpy.data.node_groups.new('Sheer fabric denoising', 'CompositorNodeTree')
    scene.compositing_node_group = tree
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    source = tree.nodes.new('CompositorNodeRLayers')
    denoise = tree.nodes.new('CompositorNodeDenoise')
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    output = tree.nodes.new('NodeGroupOutput')
    tree.links.new(source.outputs['Image'], denoise.inputs['Image'])
    tree.links.new(source.outputs['Normal'], denoise.inputs['Normal'])
    tree.links.new(source.outputs['Diffuse Color'], denoise.inputs['Albedo'])
    tree.links.new(source.outputs[SHEER_FABRIC_PASS], mix.inputs[0])  # Factor
    tree.links.new(source.outputs['Image'], mix.inputs[6])  # Color A
    tree.links.new(denoise.outputs['Image'], mix.inputs[7])  # Color B
    tree.links.new(mix.outputs[2], output.inputs['Image'])  # Color result


def configure_highlight_glow(scene, percent):
    if not percent:
        return
    if hasattr(scene, 'compositing_node_group'):
        tree = scene.compositing_node_group
        if tree is None:
            tree = bpy.data.node_groups.new('Still image compositor', 'CompositorNodeTree')
            scene.compositing_node_group = tree
            tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        output = next((n for n in tree.nodes if n.type == 'GROUP_OUTPUT'), None)
        if output is None:
            output = tree.nodes.new('NodeGroupOutput')
    else:
        scene.use_nodes = True
        tree = scene.node_tree
        output = next((n for n in tree.nodes if n.type == 'COMPOSITE'), None)
        if output is None:
            output = tree.nodes.new('CompositorNodeComposite')
    image = output.inputs['Image']
    source = image.links[0].from_socket if image.is_linked else tree.nodes.new('CompositorNodeRLayers').outputs['Image']
    glare = tree.nodes.new('CompositorNodeGlare')
    tree.links.new(source, glare.inputs['Image'])
    strength = .65 * percent / 100
    if 'Type' in glare.inputs:
        glare.inputs['Type'].default_value = 'Fog Glow'
        glare.inputs['Quality'].default_value = 'High'
        glare.inputs['Threshold'].default_value = 1.5
        glare.inputs['Clamp'].default_value = True
        glare.inputs['Maximum'].default_value = 12
        glare.inputs['Size'].default_value = .30
        glare.inputs['Strength'].default_value = strength
        result = glare.outputs['Image']
    else:
        glare.glare_type = 'FOG_GLOW'
        glare.quality = 'HIGH'
        glare.threshold = 1.5
        glare.size = 7
        blend = tree.nodes.new('CompositorNodeMixRGB')
        blend.inputs[0].default_value = strength
        tree.links.new(source, blend.inputs[1])
        tree.links.new(glare.outputs['Image'], blend.inputs[2])
        result = blend.outputs['Image']
    tree.links.new(result, image)


def softbox_power_scale(ambient, illuminated, target_percent, aim_uv=None, interior=None):
    """Meter scene-linear middle tones in the frame or around the projected aim point."""
    import numpy as np
    height, width = ambient.shape[:2]
    if aim_uv is None:
        area = np.s_[height//8:height-height//8, width//8:width-width//8]
    else:
        u, v = aim_uv
        if not (0 <= u <= 1 and 0 <= v <= 1):
            return None
        # Blender image rows start at the bottom, as do camera frame coordinates.
        radius = max(2, round(.08 * min(width, height)))
        x, y = min(width-1, int(u*width)), min(height-1, int(v*height))
        area = np.s_[max(0,y-radius):min(height,y+radius+1), max(0,x-radius):min(width,x+radius+1)]
    def luminance(rgb):
        return rgb[area][..., :3] @ np.array([.2126, .7152, .0722], dtype=np.float32)
    base, lit = luminance(ambient), luminance(illuminated)
    valid = np.isfinite(base) & np.isfinite(lit) & (base > 1e-6)
    if interior is not None:
        valid &= interior[area]
    if not valid.any():
        return None
    low, high = np.percentile(base[valid], [20, 75])
    mid = valid & (base >= low) & (base <= high)
    contribution = float(np.median((lit[mid] - base[mid]) / base[mid]))
    # A blocked or aimed-away source cannot be metered reliably.
    if contribution < .01:
        return None
    return target_percent / (100 * contribution)


def softbox_shadow_power_scale(ambient, illuminated, floor_percent, aim_uv, interior=None):
    """Lift a visible shadow toward the room median with a bounded power increase."""
    import numpy as np
    if aim_uv is None or floor_percent is None:
        return None
    u, v = aim_uv
    if not (0 <= u <= 1 and 0 <= v <= 1):
        return None
    weights = np.array([.2126, .7152, .0722], dtype=np.float32)
    base, lit = ambient[..., :3] @ weights, illuminated[..., :3] @ weights
    height, width = base.shape
    radius = max(2, round(.04 * min(width, height)))
    x, y = min(width-1, int(u*width)), min(height-1, int(v*height))
    area = np.s_[max(0,y-radius):min(height,y+radius+1), max(0,x-radius):min(width,x+radius+1)]
    room_area = np.s_[height//8:7*height//8, width//8:7*width//8]
    room = base[room_area]
    room_valid = np.isfinite(room) & (room > 1e-6)
    shadow, filled = base[area], lit[area]
    valid = np.isfinite(shadow) & np.isfinite(filled)
    if interior is not None:
        room_valid &= interior[room_area]
        valid &= interior[area]
    room = room[room_valid]
    if not room.size or not valid.any():
        return None
    response = float(np.median(filled[valid] - shadow[valid]))
    if response <= 1e-5:
        return None
    needed = floor_percent / 100 * float(np.median(room)) - float(np.median(shadow[valid]))
    # Avoid a hot room-wide fill when the target is poorly reached.
    return min(4, needed / response) if needed > 0 else None


def meter_softbox(scene, light, target_percent, output, shadow_floor_percent=None, interior_mask=None):
    import numpy as np
    import tempfile
    render = scene.render
    settings = render.image_settings
    cycles = scene.cycles
    energy = light.data.energy
    mode = 'manual'
    original = (render.resolution_percentage, render.use_compositing,
                settings.file_format, settings.color_mode, settings.color_depth, scene.view_settings.exposure)
    # Keep the metered light output independent of the still's quality tier.
    meter_quality = {'samples': 16, 'use_adaptive_sampling': True, 'filter_width': 1.5}
    for name in ('max_bounces', 'diffuse_bounces', 'glossy_bounces', 'transparent_max_bounces',
                 'sample_clamp_indirect'):
        meter_quality[name] = cycles.bl_rna.properties[name].default
    previous_quality = {name: getattr(cycles, name) for name in meter_quality}
    def sample(path):
        bpy.ops.render.render()
        bpy.data.images['Render Result'].save_render(filepath=path, scene=scene)
        image = bpy.data.images.load(path, check_existing=False)
        try:
            pixels = np.empty(len(image.pixels), dtype=np.float32)
            image.pixels.foreach_get(pixels)
            return pixels.reshape(image.size[1], image.size[0], image.channels)
        finally:
            bpy.data.images.remove(image)
    try:
        aim_uv = None
        if 'meter_target' in light:
            from bpy_extras.object_utils import world_to_camera_view
            bpy.context.view_layer.update()
            point = world_to_camera_view(scene, scene.camera, Vector(light['meter_target']))
            if point.z <= 0 or not (0 <= point.x <= 1 and 0 <= point.y <= 1):
                print('[lamna-softbox] Beam target outside the frame; using manual output', flush=True)
                return
            aim_uv = (point.x, point.y)
        render.resolution_percentage = max(1, min(original[0], round(19200 / max(render.resolution_x, render.resolution_y))))
        for name, value in meter_quality.items():
            setattr(cycles, name, value)
        render.use_compositing = False
        settings.file_format, settings.color_mode, settings.color_depth = 'OPEN_EXR', 'RGB', '16'
        scene.view_settings.exposure = 0
        with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(output))) as folder:
            path = os.path.join(folder, 'meter.exr')
            light.data.energy = 0
            ambient = sample(path)
            light.data.energy = energy
            illuminated = sample(path)
            interior = None
            if interior_mask is not None:
                # The camera plate can be much brighter than the sky that lights the room.
                height, width = ambient.shape[:2]
                interior = np.fromiter(
                    (interior_mask((x + .5) / width, (y + .5) / height)
                     for y in range(height) for x in range(width)),
                    dtype=bool, count=width * height).reshape(height, width)
            factor = softbox_power_scale(ambient, illuminated, target_percent, aim_uv, interior)
            floor_factor = softbox_shadow_power_scale(ambient, illuminated, shadow_floor_percent, aim_uv, interior)
            if floor_factor is not None:
                factor = max(factor or 0, floor_factor)
        if factor is not None and math.isfinite(factor):
            energy *= factor
            mode = 'metered'
            print(f'[lamna-softbox] {target_percent:g}% requested, {energy:.4g} W', flush=True)
        else:
            print('[lamna-softbox] No measurable fill-to-ambient ratio; using manual output', flush=True)
    except (RuntimeError, OSError, ValueError) as exc:
        print(f'[lamna-softbox] Measurement unavailable; using manual output ({exc})', flush=True)
    finally:
        light.data.energy = energy
        (render.resolution_percentage, render.use_compositing,
         settings.file_format, settings.color_mode, settings.color_depth, scene.view_settings.exposure) = original
        for name, value in previous_quality.items():
            setattr(cycles, name, value)
        print(f'[lamna-softbox-result] {mode} {energy:.8g}', file=sys.stderr, flush=True)


def daylight_meter_mask(scene, cutaway_room=None, *, backdrop=False):
    """Classify the first room surface, or an unobstructed path to the photo plate."""
    camera = scene.camera
    if not camera or camera.data.type != 'PERSP' or scene.render.use_border:
        return None
    depsgraph = bpy.context.evaluated_depsgraph_get()
    frame = camera.data.view_frame(scene=scene)
    left, right = min(p.x for p in frame), max(p.x for p in frame)
    bottom, top = min(p.y for p in frame), max(p.y for p in frame)
    z = frame[0].z
    eye, rotation = camera.matrix_world.translation, camera.matrix_world.to_quaternion()
    near, far = camera.data.clip_start, camera.data.clip_end

    def sample(u, v):
        ray = Vector((left+(right-left)*u, bottom+(top-bottom)*v, z)).normalized()
        start, remaining = near / -ray.z, (far - near) / -ray.z
        inset = .02 / -ray.z
        ray = rotation @ ray
        origin = eye + ray * start
        if cutaway_room is not None and not backdrop:
            point = origin + ray * inset
            if not inside_room((point.x, -point.y, point.z), *cutaway_room):
                return False
        for _ in range(8):
            hit, at, _, _, obj, _ = scene.ray_cast(depsgraph, origin, ray, distance=remaining)
            if not hit:
                return backdrop
            if obj.visible_camera and not obj.hide_render:
                window = obj.get('lamna_window_glazing', False)
                if backdrop:
                    # Continue through clear panes. Diffusing panes and scene
                    # geometry are illuminated by the scene, not the photo plate.
                    if not window or obj.get('lamna_window_diffuser', False):
                        return False
                elif window:
                    return False
                elif cutaway_room is not None:
                    outline, height = cutaway_room
                    # Include the floor and ceiling surfaces on the room boundary.
                    if not -.02 <= at.z <= height + .02:
                        return False
                    return inside_room((at.x, -at.y, min(max(at.z, .001), height - .001)), outline, height)
                else:
                    return True
            remaining -= (at - origin).length + .0001
            if remaining <= 0:
                break
            origin = at + ray * .0001
        return False

    return sample


def cutaway_meter_room(scene, camera, room, height):
    """Only classify an outside-eye still when most of its clipped frame shows the room."""
    outline = room.get('floorOutline')
    if (not outline or (camera.get('nearClipM') or .05) <= .05 or inside_room(camera.get('pos'), outline, height)
            or not any(t.get('kind') == 'window' for t in room.get('trim', ()))):
        return None
    volume = outline, height
    include = daylight_meter_mask(scene, volume)
    if include is None:
        return None
    grid = 12
    interior_samples = sum(include((x + .5) / grid, (y + .5) / grid)
                           for y in range(grid) for x in range(grid))
    return volume if interior_samples > grid**2 / 2 else None


METERED_MIDTONE = .34
METER_EXPOSURE_LIMIT_EV = 8


def daylight_balance_levels(daylight, electric, fixed, sky, fixtures, exposure_compensation=None,
                            fixture_share=.45, preserve_sky=False):
    """Limit fixture share while preserving brightness or allowing the exposure meter to recover it."""
    total = daylight + electric + fixed
    if daylight <= 1e-6 or total <= 1e-6 or electric <= fixture_share * total:
        return sky, fixtures
    if preserve_sky:
        ambient = daylight + fixed
        required_electric = fixture_share / (1 - fixture_share) * ambient
        if exposure_compensation is not None:
            exposure_floor = METERED_MIDTONE * 2 ** (exposure_compensation - METER_EXPOSURE_LIMIT_EV)
            required_electric = max(required_electric, exposure_floor - ambient)
        return sky, min(fixtures, max(1, math.ceil(fixtures * required_electric / electric)))
    # If the sky slider would run out of headroom, dim less.
    shift = min(electric - fixture_share * total, daylight * max(0, 20 / sky - 1))
    new_fixtures = max(1, math.ceil(fixtures * (1 - shift / electric)))
    new_sky = min(20, sky * (1 + electric * (1 - new_fixtures / fixtures) / daylight))
    if exposure_compensation is not None:
        # A metered camera can recover brightness after the sky reaches its limit.
        # Keep enough incident light for that meter to reach its target.
        ambient = daylight * new_sky / sky + fixed
        target_electric = fixture_share / (1 - fixture_share) * ambient
        exposure_floor = METERED_MIDTONE * 2 ** (exposure_compensation - METER_EXPOSURE_LIMIT_EV)
        required_electric = max(target_electric, exposure_floor - ambient)
        new_fixtures = min(new_fixtures, max(1, math.ceil(fixtures * required_electric / electric)))
    return new_sky, new_fixtures


def has_fixture_emission(obj):
    return any(slot.material and slot.material.get('lamna_fixture_emission') for slot in obj.material_slots)


def meter_daylight_balance(scene, lighting, output, cutaway_room=None):
    """Read the existing rig's daylight, fixtures and fixed lights in one linear proof."""
    import numpy as np
    import tempfile
    if not hasattr(scene, 'compositing_node_group'):
        return None
    groups = ('LamnaSky', 'LamnaFixtures', 'LamnaFixed')
    layer = bpy.context.view_layer
    scene_objects = [(obj, obj.lightgroup) for obj in scene.objects]
    metered_fill = (lighting.get('softbox') or {}).get('ambientPercent') is not None
    provisional_fill = [
        (obj.data, obj.data.energy) for obj, _ in scene_objects
        if metered_fill and obj.type == 'LIGHT' and obj.name.startswith('Presentation softbox')
    ]
    original_world = scene.world.lightgroup
    render, cycles = scene.render, scene.cycles
    original = (scene.compositing_node_group, render.resolution_percentage, render.use_compositing,
                cycles.samples, cycles.use_adaptive_sampling, cycles.seed, cycles.use_animated_seed)
    tree = None
    added_groups = []
    try:
        # Balance the ambient rig first. A metered softbox measures that rig
        # afterwards, so its provisional energy cannot stand in for daylight.
        for light, _ in provisional_fill:
            light.energy = 0
        for name in groups:
            layer.lightgroups.add(name=name)
            added_groups.append(name)
        scene.world.lightgroup = groups[0]
        for obj, _ in scene_objects:
            group = groups[2]
            if obj.type == 'LIGHT':
                if obj.name.startswith('Window sky '):
                    group = groups[0]
                elif (not obj.get('lamna_connected_fixture') and obj.data.type != 'SUN'
                      and not obj.name.startswith(('Presentation softbox', 'Frosted window transmitted sun'))):
                    group = groups[1]
            elif not obj.get('lamna_connected_fixture') and has_fixture_emission(obj):
                group = groups[1]
            obj.lightgroup = group
        tree = bpy.data.node_groups.new('Daylight balance meter', 'CompositorNodeTree')
        scene.compositing_node_group = tree
        tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        source = tree.nodes.new('CompositorNodeRLayers')
        sink = tree.nodes.new('NodeGroupOutput')
        tree.links.new(source.outputs['Image'], sink.inputs['Image'])
        render.resolution_percentage = max(1, min(100, round(32000 / max(render.resolution_x, render.resolution_y))))
        render.use_compositing = True
        cycles.samples, cycles.use_adaptive_sampling = 32, False
        cycles.seed, cycles.use_animated_seed = 17, False
        with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(output))) as folder:
            for name in groups:
                writer = tree.nodes.new('CompositorNodeOutputFile')
                writer.directory, writer.file_name = folder, name
                writer.save_as_render = False
                writer.format.media_type = 'IMAGE'
                writer.format.file_format = 'OPEN_EXR'
                writer.format.color_depth = '16'
                for item in list(writer.file_output_items):
                    writer.file_output_items.remove(item)
                writer.file_output_items.new('RGBA', name)
                tree.links.new(source.outputs['Combined_' + name], writer.inputs[name])
            bpy.ops.render.render()
            arrays = []
            for name in groups:
                image = bpy.data.images.load(os.path.join(folder, name + name + '.exr'), check_existing=False)
                try:
                    width, height = image.size
                    pixels = np.empty(len(image.pixels), dtype=np.float32)
                    image.pixels.foreach_get(pixels)
                    arrays.append(pixels.reshape(height, width, image.channels)[..., :3] @ np.array([.2126, .7152, .0722]))
                finally:
                    bpy.data.images.remove(image)
        # Sample interior surfaces in the central image and exclude very bright
        # emitter highlights. Keep the same pixels for all three light groups.
        include = daylight_meter_mask(scene, cutaway_room)
        samples = np.array([[a[y, x] for a in arrays]
                            for y in range(height // 8, height - height // 8, 3)
                            for x in range(width // 8, width - width // 8, 3)
                            if include and include((x + .5) / width, (y + .5) / height)])
        if len(samples) < 32 or not np.isfinite(samples).all():
            return None
        total = samples.sum(axis=1)
        low, high = np.percentile(total, [20, 75])
        middle = samples[(total >= low) & (total <= high)]
        # Give fixture-dominated surfaces a say even when the window-side
        # surfaces are brighter and would dominate a full-frame average.
        share = middle[:, 1] / np.maximum(1e-6, middle.sum(axis=1))
        daylight, electric, fixed = np.maximum(0, middle[share >= np.median(share)].mean(axis=0))
        compensation = (lighting.get('exposure') or 0) if lighting.get('autoExposure') else None
        fixture_share = lighting.get('daylightFixtureSharePercent', 45) / 100
        return daylight_balance_levels(daylight, electric, fixed, lighting.get('hdriStrength', 1),
                                       lighting.get('fixtureOutputPercent', 100), compensation, fixture_share,
                                       preserve_sky=lighting.get('balanceDaylightPreserveSky', False))
    except (RuntimeError, TypeError, KeyError, OSError, ValueError) as exc:
        print(f'[lamna-render] Daylight balance measurement unavailable: {exc}', file=sys.stderr)
        return None
    finally:
        (scene.compositing_node_group, render.resolution_percentage, render.use_compositing,
         cycles.samples, cycles.use_adaptive_sampling, cycles.seed, cycles.use_animated_seed) = original
        for light, energy in provisional_fill:
            light.energy = energy
        scene.world.lightgroup = original_world
        for obj, group in scene_objects:
            obj.lightgroup = group
        for name in reversed(added_groups):
            layer.lightgroups.remove(layer.lightgroups[name])
        if tree is not None:
            bpy.data.node_groups.remove(tree)


def incident_whitepoint(light, albedo, correction=.75):
    """Estimate the illuminant from the centre of neutral diffuse surfaces."""
    import numpy as np
    height, width = light.shape[:2]
    crop = np.s_[height // 6:5 * height // 6, width // 6:5 * width // 6]
    light, albedo = light[crop], albedo[crop]
    weights = np.array([.2126, .7152, .0722])
    luma = light @ weights
    peak = albedo.max(axis=-1)
    chroma = np.ptp(albedo, axis=-1) / np.maximum(peak, .001)
    mask = np.isfinite(light).all(axis=-1) & (luma > 0) & (peak > .12) & (chroma < .35)
    if np.count_nonzero(mask) < 300:
        return None
    low, high = np.percentile(luma[mask], [30, 90])
    mask &= (luma >= low) & (luma <= high)
    white = np.median(light[mask] / luma[mask, None], axis=0)
    scale = white @ weights
    return correction * white / scale + (1 - correction) if np.isfinite(scale) and scale > 0 else None


def meter_render_white_balance(scene, output, correction=.75):
    """Read a small scene-linear proof without changing the render setup."""
    import numpy as np
    import tempfile
    if not hasattr(scene, 'compositing_node_group'):
        return None
    render, cycles = scene.render, scene.cycles
    layer = bpy.context.view_layer
    passes = ('use_pass_diffuse_direct', 'use_pass_diffuse_indirect', 'use_pass_diffuse_color')
    original_passes = [getattr(layer, opt) for opt in passes]
    original = (scene.compositing_node_group, render.resolution_percentage, render.use_compositing,
                cycles.samples, cycles.use_adaptive_sampling, cycles.seed, cycles.use_animated_seed)
    tree = None
    try:
        for opt in passes:
            setattr(layer, opt, True)
        tree = bpy.data.node_groups.new('Incident white balance meter', 'CompositorNodeTree')
        scene.compositing_node_group = tree
        tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        source = tree.nodes.new('CompositorNodeRLayers')
        sink = tree.nodes.new('NodeGroupOutput')
        tree.links.new(source.outputs['Image'], sink.inputs['Image'])
        render.resolution_percentage = max(1, min(100, round(32000 / max(render.resolution_x, render.resolution_y))))
        render.use_compositing = True
        cycles.samples, cycles.use_adaptive_sampling = 32, False
        cycles.seed, cycles.use_animated_seed = 17, False
        with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(output))) as folder:
            names = {'Direct': 'Diffuse Direct', 'Indirect': 'Diffuse Indirect', 'Albedo': 'Diffuse Color'}
            for tag, name in names.items():
                writer = tree.nodes.new('CompositorNodeOutputFile')
                writer.directory, writer.file_name = folder, tag
                writer.save_as_render = False
                writer.format.media_type = 'IMAGE'
                writer.format.file_format = 'OPEN_EXR'
                writer.format.color_depth = '16'
                for item in list(writer.file_output_items):
                    writer.file_output_items.remove(item)
                writer.file_output_items.new('RGBA', tag)
                tree.links.new(source.outputs[name], writer.inputs[tag])
            bpy.ops.render.render()
            arrays = {}
            for tag in names:
                image = bpy.data.images.load(os.path.join(folder, tag + tag + '.exr'), check_existing=False)
                try:
                    width, height = image.size
                    pixels = np.empty(len(image.pixels), dtype=np.float32)
                    image.pixels.foreach_get(pixels)
                    arrays[tag] = pixels.reshape(height, width, image.channels)[..., :3]
                finally:
                    bpy.data.images.remove(image)
        return incident_whitepoint(arrays['Direct'] + arrays['Indirect'], arrays['Albedo'], correction)
    except (RuntimeError, TypeError, KeyError, OSError, ValueError) as exc:
        print(f'[lamna-render] White balance measurement unavailable: {exc}', file=sys.stderr)
        return None
    finally:
        (scene.compositing_node_group, render.resolution_percentage, render.use_compositing,
         cycles.samples, cycles.use_adaptive_sampling, cycles.seed, cycles.use_animated_seed) = original
        for opt, value in zip(passes, original_passes):
            setattr(layer, opt, value)
        if tree is not None:
            bpy.data.node_groups.remove(tree)


def meter_exposure(pixels, width, height, channels, offset=0, include=None):
    # Meter the centre of the finished frame. A percentile is less sensitive
    # to windows, polished highlights and small black objects than the mean.
    luminance = []
    interior = []
    margin_x, margin_y = width // 8, height // 8
    for y in range(margin_y, height - margin_y, max(1, height // 80)):
        for x in range(margin_x, width - margin_x, max(1, width // 80)):
            i = (y * width + x) * channels
            value = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]
            if math.isfinite(value):
                luminance.append(max(0, value))
                if include is not None and include((x+.5)/width, (y+.5)/height):
                    interior.append(luminance[-1])
    if not luminance:
        return None
    if include is not None:
        # Do not expose for a narrow sliver when the exterior is the subject.
        enough = len(interior) >= max(32, len(luminance) / 8)
        print(f'[lamna-render] Daylight meter: {len(interior)}/{len(luminance)} interior samples'
              + ('' if enough else '; using frame meter'), file=sys.stderr)
        if enough:
            luminance = interior
    luminance.sort()
    level = luminance[int((len(luminance) - 1) * .65)]
    if level < .0001:
        return None
    limit = METER_EXPOSURE_LIMIT_EV
    return round(min(limit, max(-limit, math.log2(METERED_MIDTONE / level) + offset)), 2)


def backdrop_highlight_compensation(pixels, width, height, channels, is_backdrop, exposure):
    """Reduce only the brightest visible backdrop when the room exposure would wash it out."""
    visible = []
    for y in range(0, height, max(1, height // 64)):
        for x in range(0, width, max(1, width // 64)):
            if not is_backdrop((x + .5) / width, (y + .5) / height):
                continue
            i = (y * width + x) * channels
            value = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]
            if math.isfinite(value) and value > 0:
                visible.append(value)
    if len(visible) < 64:
        return 0
    visible.sort()
    highlight = visible[int((len(visible) - 1) * .90)]
    # Scene-linear luminance before the view transform. Preserve a bright
    # exterior while leaving additional display headroom above the 90th percentile.
    return max(-4, min(0, math.log2(1.4 / highlight) - exposure))


def pre_meter_backdrop_exposure(scene, output, exclude_window, cutaway_room=None, *,
                                meter_interior=True, protect_highlights=False, fixed_backdrop=False):
    """Resolve room exposure and optional backdrop compensation before the final render."""
    import tempfile
    render = scene.render
    settings = render.image_settings
    cycles = scene.cycles
    view = scene.view_settings
    offset = view.exposure
    original = (render.resolution_percentage, render.use_compositing,
                settings.file_format, settings.color_mode, settings.color_depth,
                cycles.samples, cycles.use_adaptive_sampling)
    image = None
    try:
        render.resolution_percentage = max(1, min(original[0], round(32000 / max(render.resolution_x, render.resolution_y))))
        cycles.samples, cycles.use_adaptive_sampling = 24, False
        render.use_compositing = False
        settings.file_format, settings.color_mode, settings.color_depth = 'OPEN_EXR', 'RGB', '16'
        view.exposure = 0
        with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(output))) as folder:
            filename = os.path.join(folder, 'exposure.exr')
            bpy.ops.render.render()
            bpy.data.images['Render Result'].save_render(filepath=filename, scene=scene)
            image = bpy.data.images.load(filename, check_existing=False)
            pixels = array('f', [0]) * len(image.pixels)
            image.pixels.foreach_get(pixels)
            include = daylight_meter_mask(scene, cutaway_room) if exclude_window else None
            exposure = meter_exposure(pixels, *image.size, image.channels, offset, include) if meter_interior else None
            # With auto exposure and a fixed plate, the meter sees the plate
            # at its final linear brightness before the room EV is applied.
            backdrop_ev = offset if exposure is None else exposure
            if fixed_backdrop and meter_interior:
                backdrop_ev = 0
            backdrop = daylight_meter_mask(scene, backdrop=True) if protect_highlights and exclude_window else None
            compensation = (backdrop_highlight_compensation(
                pixels, *image.size, image.channels, backdrop, backdrop_ev) if backdrop is not None else 0)
            return exposure, compensation
    except (RuntimeError, OSError, ValueError) as exc:
        print(f'[lamna-render] Backdrop exposure measurement unavailable: {exc}', file=sys.stderr)
        return None, 0
    finally:
        if image is not None:
            bpy.data.images.remove(image)
        view.exposure = offset
        (render.resolution_percentage, render.use_compositing,
         settings.file_format, settings.color_mode, settings.color_depth,
         cycles.samples, cycles.use_adaptive_sampling) = original


def compress_still_highlights(pixels, channels, exposure, *, daylight=False, daylight_strength=50,
                              daylight_wide_shoulder=False):
    """Apply a scene-linear shoulder while retaining RGB ratios."""
    if daylight and daylight_strength == 0:
        return False
    import numpy as np

    rgb = np.frombuffer(pixels, dtype=np.float32).reshape(-1, channels)[:, :3]
    exposure_scale = 2 ** exposure
    # Relative to the metered midtone of 0.34. Preserve RGB ratios so the
    # shoulder does not independently clip the channels of warm fixtures.
    knee, headroom = (.72, .48) if daylight else (.8, 1.6)
    if daylight:
        extra = max(0, (daylight_strength - 50) / 50)
        if daylight_wide_shoulder:
            # Start earlier and retain a larger slope through the highlights.
            knee, headroom = .57 - .12 * extra, .65 - .08 * extra
        else:
            knee, headroom = .72 - .09 * extra, .48 - .17 * extra
    adjusted = False
    for start in range(0, len(rgb), 1_000_000):
        block = rgb[start:start + 1_000_000]
        level = exposure_scale * (block.max(axis=1) if daylight else
                                  .2126 * block[:, 0] + .7152 * block[:, 1] + .0722 * block[:, 2])
        highlights = np.isfinite(level) & (level > knee)
        if highlights.any():
            levels = level[highlights]
            excess = levels - knee
            rolled = knee + excess / (1 + excess / headroom)
            scale = rolled / levels
            if daylight:
                if daylight_strength < 50:
                    scale = 1 - (1 - scale) * daylight_strength / 50
                # Fade out the shoulder on strongly coloured highlights so
                # warm practicals retain the tone mapper's emissive falloff.
                bright = block[highlights]
                chroma = (bright.max(axis=1) - bright.min(axis=1)) / (levels / exposure_scale)
                fade = np.clip((chroma - .55) / .30, 0, 1)
                scale += (1 - scale) * fade**2 * (3 - 2 * fade)
            block[highlights] *= scale[:, np.newaxis]
            adjusted = True
    return adjusted


def render_native_frame(scene, write_still=False, raw_output=None):
    if not raw_output:
        bpy.ops.render.render(write_still=write_still)
        return
    if bpy.app.version < (5, 1, 0):
        message = 'Raw EXR capture requires Blender 5.1 or newer.'
        print(f'[lamna-shot-exr] {message}', file=sys.stderr)
        raise RuntimeError(message)
    import tempfile

    original_tree = scene.compositing_node_group
    original_compositing = scene.render.use_compositing
    layer = bpy.context.view_layer
    original_denoising_passes = layer.cycles.denoising_store_passes
    denoises = scene.cycles.use_denoising and layer.cycles.use_denoising
    # Read the same sample buffer before denoising and compositor effects.
    # The display path keeps its existing denoiser and compositor.
    tree = original_tree if original_compositing else None
    temporary_tree = tree is None
    if temporary_tree:
        tree = bpy.data.node_groups.new('Lamna raw beauty capture', 'CompositorNodeTree')
        scene.compositing_node_group = tree
    added_nodes = []
    try:
        if denoises:
            layer.cycles.denoising_store_passes = True
            layer.update_render_passes()
        source = tree.nodes.new('CompositorNodeRLayers')
        added_nodes.append(source)
        source.layer = layer.name
        if temporary_tree:
            tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
            sink = tree.nodes.new('NodeGroupOutput')
            tree.links.new(source.outputs['Image'], sink.inputs['Image'])
        scene.render.use_compositing = True
        with tempfile.TemporaryDirectory(dir=os.path.dirname(raw_output)) as folder:
            writer = tree.nodes.new('CompositorNodeOutputFile')
            added_nodes.append(writer)
            writer.directory, writer.file_name = folder, 'beauty'
            writer.save_as_render = False
            writer.format.media_type = 'IMAGE'
            writer.format.file_format = 'OPEN_EXR'
            writer.format.color_mode = 'RGB'
            writer.format.color_depth = '32'
            writer.format.exr_codec = 'ZIP'
            for item in list(writer.file_output_items):
                writer.file_output_items.remove(item)
            writer.file_output_items.new('RGBA', 'combined')
            tree.links.new(source.outputs['Noisy Image' if denoises else 'Image'], writer.inputs['combined'])
            bpy.ops.render.render(write_still=write_still)
            outputs = [entry.path for entry in os.scandir(folder) if entry.name.endswith('.exr')]
            if len(outputs) != 1:
                raise RuntimeError('The compositor did not produce one raw beauty EXR.')
            os.replace(outputs[0], raw_output)
    except (RuntimeError, KeyError, TypeError, OSError) as error:
        print(f'[lamna-shot-exr] Raw EXR capture failed: {error}', file=sys.stderr)
        raise
    finally:
        if denoises:
            layer.cycles.denoising_store_passes = original_denoising_passes
            layer.update_render_passes()
        scene.render.use_compositing = original_compositing
        if temporary_tree:
            scene.compositing_node_group = original_tree
            bpy.data.node_groups.remove(tree)
        else:
            for node in reversed(added_nodes):
                tree.nodes.remove(node)


def render_exposed_still(scene, output, night=False, meter=True, exclude_window=False, raw_output=None, cutaway_room=None,
                         *, daylight=False, daylight_strength=50, daylight_wide_shoulder=False):
    settings = scene.render.image_settings
    original = settings.file_format, settings.color_mode, settings.color_depth
    offset = scene.view_settings.exposure
    linear_file = os.path.join(os.path.dirname(output), '.' + os.path.basename(output) + '.linear.exr')
    image = None
    result = None
    highlight_image = None
    # Render once including lighting, denoising and composition. Use a
    # scene-linear copy for metering or highlight roll-off before encoding.
    render_native_frame(scene, raw_output=raw_output)
    render_result = bpy.data.images['Render Result']
    try:
        scene.view_settings.exposure = 0
        settings.file_format, settings.color_mode, settings.color_depth = 'OPEN_EXR', 'RGB', '16'
        render_result.save_render(filepath=linear_file, scene=scene)
        image = bpy.data.images.load(linear_file, check_existing=False)
        pixels = array('f', [0]) * len(image.pixels)
        image.pixels.foreach_get(pixels)
        if meter:
            include = daylight_meter_mask(scene, cutaway_room) if exclude_window else None
            result = meter_exposure(pixels, *image.size, image.channels, offset, include)
        grade_exposure = offset if result is None else result
        if (night or daylight) and compress_still_highlights(
                pixels, image.channels, grade_exposure, daylight=daylight, daylight_strength=daylight_strength,
                daylight_wide_shoulder=daylight_wide_shoulder):
            image.pixels.foreach_set(pixels)
            highlight_image = image
    except (OSError, RuntimeError, ValueError) as exc:
        print(f'[lamna-render] Exposure or highlight processing unavailable: {exc}', file=sys.stderr)
    finally:
        scene.view_settings.exposure = offset if result is None else result
        settings.file_format, settings.color_mode, settings.color_depth = original
    try:
        if highlight_image is not None:
            try:
                highlight_image.save_render(filepath=output, scene=scene)
            except (OSError, RuntimeError) as exc:
                print(f'[lamna-render] Highlight export fell back to the original exposure: {exc}', file=sys.stderr)
                render_result.save_render(filepath=output, scene=scene)
        else:
            render_result.save_render(filepath=output, scene=scene)
    finally:
        if image is not None:
            bpy.data.images.remove(image)
        try:
            os.remove(linear_file)
        except FileNotFoundError:
            pass
        except OSError as exc:
            print(f'[lamna-render] Could not remove temporary exposure image: {exc}', file=sys.stderr)
    if result is not None:
        print(f'[lamna-render-exposure] {result:.2f}', file=sys.stderr)


def cycles_gpu_backend():
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        devices = prefs.get_devices_for_type(backend)
        for device in devices:
            device.use = device.type == backend
        if any(device.use for device in devices):
            return backend
    return None


def configure_render(kind, output_path, pano_res: str = "4k", eevee_indirect=True, sheer_curtains=False,
                     still_format='landscape', cycles_detail=False, cycles_proof=False, interior_profile=None,
                     gpu_memory_retry=False):
    scene = bpy.context.scene
    use_cycles = (kind == "panorama_360") or os.environ.get("BLENDER_USE_CYCLES") == "1"
    if use_cycles:
        scene.render.engine = "CYCLES"
        scene.cycles.device = 'CPU'
        try:
            scene.cycles.samples = 96 if kind == "panorama_360" else 128
            scene.cycles.use_denoising = True
        except Exception:
            pass
        detail_still = cycles_detail and kind != 'panorama_360'
        proof_still = cycles_proof and not detail_still and kind != 'panorama_360'
        if proof_still:
            scene.cycles.samples = 12
        scene.cycles.filter_width = 1.0 if detail_still else 1.5
        # Exposure is applied after path tracing. Early convergence in a dark
        # interior can leave visible patches. Sample every high-detail pixel.
        scene.cycles.use_adaptive_sampling = not detail_still
        if detail_still:
            scene.cycles.samples = 256
        if detail_still or proof_still or (interior_profile == 'photographic-v1' and kind != 'panorama_360'):
            # Keep the light paths consistent when promoting the proof to a final.
            scene.cycles.max_bounces = 16
            scene.cycles.diffuse_bounces = 8
            scene.cycles.glossy_bounces = 8
            scene.cycles.transparent_max_bounces = 16
            # Keep bright reflections seen through glazing while limiting rare fireflies.
            scene.cycles.sample_clamp_indirect = 32
        if os.environ.get("BLENDER_CYCLES_DEVICE", "").upper() == "GPU":
            try:
                backend = cycles_gpu_backend()
                if backend:
                    scene.cycles.device = 'GPU'
                    print(f'[lamna] Cycles GPU enabled via {backend}')
                else:
                    print("[lamna] no Cycles GPU device available — falling back to CPU")
            except Exception as e:  # pragma: no cover - depends on host
                print(f"[lamna] Cycles GPU init failed: {e}")
        if detail_still and (scene.cycles.device == 'CPU' or gpu_memory_retry):
            # Preserve sampling and denoising while reducing per-tile buffers.
            scene.cycles.use_auto_tile = True
            scene.cycles.tile_size = 512
    else:
        engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
        # The stock influence cutoff fades lumen-rated recessed panels before
        # their light reaches the working plane in a typical interior.
        eevee = getattr(scene, 'eevee', None)
        if (eevee_indirect or sheer_curtains) and eevee is not None and hasattr(eevee, 'taa_render_samples'):
            # Accumulate extra lighting samples rather than filtering furniture detail.
            eevee.taa_render_samples = max(128, eevee.taa_render_samples)
        if sheer_curtains and eevee is not None:
            configure_sheer_denoising(scene)
        if eevee is not None and hasattr(eevee, 'light_threshold'):
            eevee.light_threshold = .0001
        if eevee is not None and hasattr(eevee, 'use_raytracing'):
            eevee.use_raytracing = bool(eevee_indirect)
            eevee.use_overscan = eevee.use_raytracing
            if eevee.use_raytracing:
                # Keep the trace buffers smaller when producing a 4K still.
                scale = '4' if kind == 'still_4k' else '2'
                eevee.ray_tracing_method = 'SCREEN'
                eevee.fast_gi_method = 'GLOBAL_ILLUMINATION'
                eevee.ray_tracing_options.resolution_scale = scale
                eevee.fast_gi_resolution = scale
                eevee.fast_gi_ray_count = 4
                eevee.fast_gi_step_count = 20
                eevee.fast_gi_thickness_near = .08
                eevee.overscan_size = 8
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output_path
    if kind == "panorama_360":
        pw, ph = _pano_dims(pano_res)
        scene.render.resolution_x = pw
        scene.render.resolution_y = ph
    else:
        width, height = {'still_hd': (1280, 720), 'still_fhd': (1920, 1080)}.get(kind, (3840, 2160))
        if still_format == 'portrait':
            width, height = height, width
        elif still_format == 'square':
            # Keep the same number of output pixels as the landscape tier.
            width = height = 4 * height // 3
        scene.render.resolution_x = width
        scene.render.resolution_y = height
    scene.render.resolution_percentage = 100


def share_supplier_render_images(scene):
    """Share immutable packed catalog images with identical sampling settings."""
    materials = set()
    for assembly in scene.objects:
        if assembly.type != 'EMPTY' or not assembly.name.startswith('Supplier-'):
            continue
        for obj in assembly.children_recursive:
            if obj.type == 'MESH':
                materials.update(slot.material for slot in obj.material_slots
                                 if slot.material is not None and slot.material.use_nodes)

    nodes = [node for material in materials for node in material.node_tree.nodes
             if node.type == 'TEX_IMAGE' and node.image is not None]
    canonical_images = {}
    replacements = {}
    for image in sorted({node.image for node in nodes}, key=lambda image: image.name):
        if (image.source != 'FILE' or image.is_dirty or image.is_multiview or image.is_stereo_3d
                or len(image.packed_files) != 1 or image.packed_file is None):
            continue
        raw = image.packed_file.data
        key = (len(raw), hashlib.sha256(raw).digest(), image.colorspace_settings.name, image.alpha_mode,
               image.use_half_precision, image.use_view_as_render)
        canonical = canonical_images.setdefault(key, image)
        if canonical != image:
            replacements[image] = canonical

    for node in nodes:
        replacement = replacements.get(node.image)
        if replacement is not None:
            node.image = replacement

    released = 0
    for image in replacements:
        if image.users == 0:
            bpy.data.images.remove(image)
            released += 1
    if released:
        print(f'[lamna-render] Released {released} duplicate packed supplier images', flush=True)


def prepare_native_scene(scene_data, args):
    reset_scene()
    room = (scene_data.get('rooms') or [{}])[0]
    lighting = scene_data.get('lighting') or {}
    if not args.save_blend:
        sheer_curtains = any(part.get('linen') == 'curtain' and part.get('curtainFabric') == 'sheer'
                             for item in room.get('furniture', ()) for part in item.get('parts', ()))
        configure_render(args.kind, args.output, args.pano_resolution,
                         eevee_indirect=lighting.get('eeveeIndirect', True), sheer_curtains=sheer_curtains,
                         still_format=args.still_format, cycles_detail=lighting.get('cyclesDetail', False),
                         cycles_proof=lighting.get('cyclesProof', False),
                         interior_profile=lighting.get('interiorProfile'),
                         gpu_memory_retry=getattr(args, 'gpu_memory_retry', False))
        if bpy.context.scene.render.engine != 'CYCLES' and any(
                part.get('glazing') == RATED_CLEAR_T70
                for candidate in scene_data.get('rooms', ()) for part in candidate.get('trim', ())):
            raise RatedGlazingError('Rated clear glazing requires the native Cycles renderer.')
        if args.kind != 'panorama_360':
            configure_highlight_glow(bpy.context.scene, lighting.get('highlightGlow'))
    scene = bpy.context.scene
    if args.save_blend and any(
            light.get('profileOptic') == 'focused-60' and light.get('on', True)
            for candidate in scene_data.get('rooms', ()) for light in candidate.get('lights', ())):
        scene.render.engine = 'CYCLES'
    refracted_shadows = (lighting.get('refractedShadows') and args.kind != 'panorama_360'
                         and scene.render.engine == 'CYCLES')
    if refracted_shadows:
        scene['lamna_refracted_shadows'] = True
    use_ies = args.save_blend or scene.render.engine == 'CYCLES'
    rw, rd, rh = build_scene(scene_data, use_ies=use_ies)
    camera = scene_data.get('camera') or {}
    interior_eevee_daylight = (
        not args.save_blend
        and bpy.context.scene.render.engine != 'CYCLES'
        and lighting.get('timeOfDay', 'noon') != 'night'
        and bool(room.get('floorOutline'))
        and inside_room(camera.get('pos'), room['floorOutline'], rh)
    )
    backdrop_strength, shoulder = configure_world(
        scene_data, interior_eevee_daylight, allow_high_detail_backdrop=args.kind != 'panorama_360')
    add_frosted_sun_transfer(room, camera, rh)
    fill = (lighting.get('presentationFillPercent', 100) / 100) if lighting.get('presentationFill') else 0
    has_skylight = add_presentation_fill(scene_data, rw, rd, rh, fill, interior_eevee_daylight)
    connected_rooms = (scene_data.get('rooms') or [])[1:] if scene_data.get('connectedPassage') is True else []
    for adjacent in connected_rooms:
        adjacent_lighting = {**lighting, 'fixtureOutputPercent': 100, 'fixtureOutputOverrides': {},
                             **adjacent.get('connectedFixtureLighting', {})}
        authored_outputs = adjacent_lighting['fixtureOutputOverrides']
        shot_outputs = lighting.get('connectedFixtureOutputOverrides', {})
        adjacent_lighting['fixtureOutputOverrides'] = {
            **authored_outputs,
            **{fixture: authored_outputs.get(fixture, 100) * output / 100
               for fixture, output in shot_outputs.items()},
        }
        adjacent_scene = {**scene_data, 'rooms': [adjacent], 'lighting': adjacent_lighting}
        existing_objects = set(bpy.context.scene.objects)
        aw, ad, ah = build_scene(adjacent_scene, use_ies=use_ies)
        # The metered fixture percentage applies only to the primary room.
        # Connected fixtures keep their independent authored and shot outputs.
        for obj in bpy.context.scene.objects:
            if obj not in existing_objects and (obj.type == 'LIGHT' or has_fixture_emission(obj)):
                obj['lamna_connected_fixture'] = True
        add_frosted_sun_transfer(adjacent, camera, ah)
        adjacent_sky = add_presentation_fill(adjacent_scene, aw, ad, ah, 0, connected_room=True)
        has_skylight = has_skylight or adjacent_sky or bool(adjacent.get('lights'))
    if scene_data.get('frostedSkyVersion') == 1:
        add_frosted_sky_transfer([room, *connected_rooms], camera, lighting)
    if not fill and not has_skylight:
        add_default_lighting_if_empty(scene_data, rw, rd, rh)
    if refracted_shadows:
        enable_refracted_shadows(scene)
    add_camera(args.kind, rw, rd, rh, camera, (room.get('minX', 0)/1000, room.get('minZ', 0)/1000), scene_data.get('stillFocus'))
    if scene.render.engine == 'CYCLES' and args.kind != 'panorama_360' and not args.save_blend:
        share_supplier_render_images(scene)
    return backdrop_strength, shoulder, rh


def main():
    args = parse_args()
    if args.probe_cycles_device:
        print(f"[lamna-cycles-device] {'gpu' if cycles_gpu_backend() else 'cpu'}", file=sys.stderr)
        return
    with open(args.scene, "r", encoding="utf-8") as f:
        scene_data = json.load(f)
    room = (scene_data.get('rooms') or [{}])[0]
    if args.kind == 'panorama_360' and (not scene_data.get('camera') or scene_data.get('renderTrace', {}).get('camera') == 'automatic'):
        cx = (room.get('minX', 0) + room.get('width', 4000) / 2) / 1000
        cy = (room.get('minZ', 0) + room.get('depth', 3500) / 2) / 1000
        scene_data['camera'] = {'pos': (cx, cy, 1.6), 'target': (cx, cy-1, 1.6)}
    lighting = scene_data.get('lighting') or {}
    os.makedirs(os.path.dirname(args.output) or ".", exist_ok=True)
    backdrop_strength, shoulder, rh = prepare_native_scene(scene_data, args)
    camera = scene_data.get('camera') or {}
    cutaway_room = None
    auto_cutaway = lighting.get('autoCutawayDaylight') and lighting.get('cyclesDetail') and not lighting.get('cyclesProof')
    if (not args.save_blend and args.kind != 'panorama_360' and bpy.context.scene.render.engine == 'CYCLES'
            and (auto_cutaway or lighting.get('balanceDaylight') or lighting.get('autoExposure'))):
        cutaway_room = cutaway_meter_room(bpy.context.scene, camera, room, rh)
    if cutaway_room is not None and auto_cutaway and lighting.get('timeOfDay') != 'night':
        environment = lighting.get('backdropHdri') or 'park.hdr'
        lighting.update(hdri=environment, backdropHdri=environment, physicalWindowLight=True, balanceDaylight=True,
                        meterWhiteBalance=True, autoExposure=True, independentBackdropExposure=True)
        backdrop_strength, shoulder, rh = prepare_native_scene(scene_data, args)
    interior_meter = cutaway_room is not None or inside_room(camera.get('pos'), room.get('floorOutline') or [], rh)
    if cutaway_room is not None:
        print('[lamna-render] Interior cutaway metering enabled', file=sys.stderr, flush=True)
    if (lighting.get('balanceDaylight') and lighting.get('physicalWindowLight') and lighting.get('hdri')
            and lighting.get('backdropHdri') and lighting.get('timeOfDay', 'noon') != 'night'
            and not args.save_blend and args.kind != 'panorama_360'
            and lighting.get('fixtureOutputPercent', 100) > 0 and lighting.get('hdriStrength', 1) > 0
            and bpy.context.scene.render.engine == 'CYCLES'
            and interior_meter
            and any(t.get('kind') == 'window' for t in room.get('trim', ()))):
        balanced = meter_daylight_balance(bpy.context.scene, lighting, args.output, cutaway_room)
        if balanced is not None:
            sky, fixtures = balanced
            if fixtures != lighting.get('fixtureOutputPercent', 100):
                lighting.update(hdriStrength=sky, fixtureOutputPercent=fixtures)
                scene = bpy.context.scene
                old_tree = scene.compositing_node_group
                scene.compositing_node_group = None
                if old_tree is not None and old_tree.users == 0:
                    bpy.data.node_groups.remove(old_tree)
                backdrop_strength, shoulder, rh = prepare_native_scene(scene_data, args)
            print(f'[lamna-daylight-balance] {sky:.6f} {fixtures}', file=sys.stderr, flush=True)
    ratio = (lighting.get('softbox') or {}).get('ambientPercent')
    softbox = bpy.context.scene.objects.get('Presentation softbox')
    if ratio is not None and 'fixedPowerW' not in lighting['softbox'] and softbox is not None and args.kind != 'panorama_360':
        interior_mask = daylight_meter_mask(bpy.context.scene, cutaway_room) if interior_meter else None
        meter_softbox(bpy.context.scene, softbox, ratio, args.output,
                      lighting['softbox'].get('shadowFloorPercent'), interior_mask)
    scene = bpy.context.scene
    apply_softbox_reflection_strength(softbox, lighting.get('softbox') or {},
                                     scene.render.engine == 'CYCLES' or args.save_blend)
    metered_white_balance = False
    if (args.kind != 'panorama_360' and scene.render.engine == 'CYCLES'
            and lighting.get('meterWhiteBalance') and lighting.get('whiteBalanceKelvin') is None
            and hasattr(scene.view_settings, 'white_balance_whitepoint')):
        correction = max(0, min(100, lighting.get('whiteBalanceCorrectionPercent', 75))) / 100
        whitepoint = meter_render_white_balance(scene, args.output, correction)
        if whitepoint is not None:
            view = scene.view_settings
            view.use_white_balance = True
            view.white_balance_whitepoint = whitepoint.tolist()
            # Store the same controls the approved proof can use in the final.
            view.white_balance_temperature = max(2500, min(10000, round(view.white_balance_temperature)))
            view.white_balance_tint = max(-50, min(50, round(view.white_balance_tint)))
            metered_white_balance = True
    if args.save_blend:
        # Render workers and designers opening the download may use different asset directories.
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=args.output, compress=True)
        print(f"[blender-render] saved blend {args.output}", file=sys.stderr)
        return
    print('[lamna-render-phase] rendering', flush=True)
    scene = bpy.context.scene
    meter = lighting.get('autoExposure', False)
    rolloff = lighting.get('timeOfDay') == 'night' and lighting.get('nightHighlightRolloff', meter)
    daylight_rolloff = lighting.get('timeOfDay') != 'night' and lighting.get('daylightHighlightRolloff', False)
    daylight_strength = lighting.get('daylightHighlightRolloffPercent', 50)
    daylight_wide_shoulder = lighting.get('daylightWideShoulder', False)
    if args.kind != 'panorama_360':
        fixed_backdrop = backdrop_strength is not None and lighting.get('independentBackdropExposure')
        protect_backdrop = (backdrop_strength is not None and (not fixed_backdrop or shoulder is not None) and
                            lighting.get('timeOfDay') != 'night' and lighting.get('protectBackdropHighlights') and
                            lighting.get('backdropHdri'))
        # A fixed exterior plate is a separate exposure choice. It must not
        # drive the interior meter through the glazing, including at night.
        exclude_window = (scene.render.engine == 'CYCLES'
                          and (lighting.get('timeOfDay') != 'night' or fixed_backdrop)
                          and any(t.get('kind') == 'window' for t in room.get('trim', ()))
                          and interior_meter)
        if scene.render.engine == 'CYCLES' and ((fixed_backdrop and meter) or (protect_backdrop and exclude_window)):
            ev, compensation = pre_meter_backdrop_exposure(
                scene, args.output, exclude_window, cutaway_room,
                meter_interior=meter, protect_highlights=bool(protect_backdrop), fixed_backdrop=fixed_backdrop)
            if ev is not None:
                scene.view_settings.exposure = ev
                print(f'[lamna-render-exposure] {ev:.2f}', file=sys.stderr)
            if fixed_backdrop and meter:
                backdrop_strength.default_value *= 2 ** -scene.view_settings.exposure
            if protect_backdrop and shoulder is None:
                backdrop_strength.default_value *= 2 ** compensation
            elif compensation < 0:
                # Calibrate the scene-linear shoulder to the measured exterior
                # 90th percentile. The knee is in exposed linear units.
                scale = backdrop_strength.default_value * 2 ** scene.view_settings.exposure
                calibrate_backdrop_shoulder(shoulder, scale, compensation)
                print(f'[lamna-render] Backdrop highlight rolloff: {compensation:.2f} EV at the measured percentile', file=sys.stderr)
            if protect_backdrop and shoulder is None:
                print(f'[lamna-render] Backdrop highlight compensation: {compensation:.2f} EV', file=sys.stderr)
            meter = False
    else:
        exclude_window = False
    if (meter or rolloff or daylight_rolloff) and args.kind != 'panorama_360':
        render_exposed_still(scene, args.output, night=rolloff, meter=meter, exclude_window=exclude_window,
                             raw_output=args.capture_shot_exr, cutaway_room=cutaway_room, daylight=daylight_rolloff,
                             daylight_strength=daylight_strength, daylight_wide_shoulder=daylight_wide_shoulder)
    else:
        render_native_frame(scene, write_still=True, raw_output=args.capture_shot_exr)
    if args.capture_shot_blend:
        scene.render.filepath = '//still.png'
        scene['lamna_design_version'] = scene_data.get('renderTrace', {}).get('designVersionId', '')
        scene['lamna_worker_build'] = scene_data.get('renderTrace', {}).get('workerBuildId', '')
        scene['lamna_png_night_rolloff_requested'] = bool(rolloff)
        scene['lamna_png_daylight_rolloff_requested'] = bool(daylight_rolloff)
        if daylight_rolloff:
            scene['lamna_png_daylight_rolloff_percent'] = daylight_strength
            if daylight_wide_shoulder:
                scene['lamna_png_daylight_wide_shoulder'] = True
        bpy.ops.file.pack_all()
        missing = [image.name for image in bpy.data.images
                   if image.users and image.source == 'FILE' and image.filepath and not image.packed_file]
        if missing:
            message = 'Could not pack Blender shot images: ' + ', '.join(missing)
            print(f'[lamna-shot-blend] {message}', file=sys.stderr)
            raise RuntimeError(message)
        if 'FINISHED' not in bpy.ops.wm.save_as_mainfile(filepath=args.capture_shot_blend, compress=True, copy=True):
            raise RuntimeError('Could not save the packed Blender shot.')
    view = scene.view_settings
    if (args.kind != 'panorama_360' and (metered_white_balance or lighting.get('timeOfDay') == 'night')
            and lighting.get('whiteBalanceKelvin') is None and getattr(view, 'use_white_balance', False)):
        kelvin, tint = round(view.white_balance_temperature), round(view.white_balance_tint)
        if 2500 <= kelvin <= 10000 and -50 <= tint <= 50:
            print(f'[lamna-render-white-balance] {kelvin} {tint}', file=sys.stderr)
    compute = 'cycles-' + scene.cycles.device.lower() if scene.render.engine == 'CYCLES' else 'eevee'
    print(f'[lamna-render-compute] {compute}', file=sys.stderr)
    print(f"[blender-render] wrote {args.output}", file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except RatedGlazingError as error:
        print(f'[lamna-rated-glazing] {error}', file=sys.stderr)
        raise

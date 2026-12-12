"""Build Lamna's pressed-glass vase as a closed glass shell with an open mouth."""

from math import cos, sin, tau
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector


def make_vase():
    # Radius, height and flute depth in millimetres, from the underside
    # around the rounded lip and down to the cavity floor.
    profile = [
        (49, 0, 0), (52, 1, 0), (54, 4, .5), (58, 10, 1.5),
        (64, 21, 2.2), (68, 37, 2.8), (70, 57, 3.2), (70.8, 81, 3.4),
        (70, 107, 3.4), (67, 131, 3.1), (62, 152, 2.7),
        (56, 169, 2.2), (50, 185, 1.7), (46.5, 198, 1.1),
        (46, 212, .7), (48, 226, .35), (49.7, 232, .1),
        (49.5, 234, 0), (48.2, 235, 0), (46.9, 234.7, 0),
        (45.7, 233.8, 0), (45.1, 227, 0), (42.2, 212, 0),
        (42.8, 198, 0), (46.1, 185, .2), (51.1, 172, .3), (57.1, 153, .4),
        (61.3, 131, .55), (63.8, 107, .6), (64.1, 81, .6),
        (63.1, 57, .55), (60.1, 37, .35), (55.7, 23, .2), (47, 15, 0), (42, 13, 0),
    ]
    flutes = 18
    sides = flutes * 8
    vertices = []
    for radius, height, depth in profile:
        for index in range(sides):
            angle = tau * index / sides
            distance = (radius + depth * cos(flutes * angle)) / 1000
            vertices.append((distance * cos(angle), distance * sin(angle), height / 1000))
    faces = [tuple(reversed(range(sides)))]
    for start in range(0, len(vertices) - sides, sides):
        for index in range(sides):
            following = (index + 1) % sides
            faces.append((start + index, start + following, start + sides + following, start + sides + index))
    faces.append(tuple(range(len(vertices) - sides, len(vertices))))
    mesh = bpy.data.meshes.new('Fluted vase glass shell')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()

    # Both faces of the physical wall participate in transmission.
    solid = bmesh.new()
    try:
        solid.from_mesh(mesh)
        assert all(edge.is_manifold for edge in solid.edges)
        assert solid.calc_volume(signed=True) > 0
    finally:
        solid.free()

    glass = bpy.data.materials.new('Polished fluted glass')
    glass.use_nodes = True
    shader = glass.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (1, 1, 1, 1)
    shader.inputs['Roughness'].default_value = .045
    shader.inputs['IOR'].default_value = 1.5
    shader.inputs['Transmission Weight'].default_value = 1
    mesh.materials.append(glass)
    for polygon in mesh.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    vase = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(vase)


def make_preview(path):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.transmission_bounces = 12
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new('Catalogue studio')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.32, .34, .37, 1)

    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.0005))
    floor = bpy.data.materials.new('Muted stone backdrop')
    floor.diffuse_color = (.22, .21, .20, 1)
    bpy.context.object.data.materials.append(floor)

    target = Vector((0, 0, .115))
    bpy.ops.object.camera_add(location=(.47, -.78, .44))
    camera = bpy.context.object
    camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = .35
    scene.camera = camera
    for location, size, power in [((-.30, -.29, .55), .32, 12), ((.22, .37, .37), .24, 22)]:
        bpy.ops.object.light_add(type='AREA', location=location)
        light = bpy.context.object
        light.rotation_euler = (target - light.location).to_track_quat('-Z', 'Y').to_euler()
        light.data.size = size
        light.data.energy = power

    scene.render.resolution_x = 360
    scene.render.resolution_y = 360
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 82
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_vase()
    bpy.ops.export_scene.gltf(filepath=str(Path(args[0])), export_format='GLB', export_animations=False)
    if len(args) == 2:
        make_preview(Path(args[1]))

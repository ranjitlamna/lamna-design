"""Check EEVEE plane placement and Cycles transport through catalogue mirrors."""
import math
import os
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
pane = dict(shape='box', center=[4000, 1500, 900], size=[600, 1500, 30], yaw=math.pi / 2,
    color='#f2f2f2', roughness=.008, metalness=1, planarMirror=True, mesh={
        'positions': [-.5, -.5, .4, .5, -.5, .4, .5, .5, .4, -.5, .5, .4],
        'indices': [0, 1, 2, 0, 2, 3],
    })
ordinary = dict(pane, center=[700, 1500, 500], planarMirror=False)
scene_data = {'rooms': [{'furniture': [{'id': 'room-mirror', 'parts': [ordinary, pane]}]}]}


def trace_options(scene):
    options = scene.eevee.ray_tracing_options
    return (options.resolution_scale, options.denoise_temporal, options.denoise_bilateral,
            options.denoise_spatial, options.screen_trace_quality, options.screen_trace_thickness)


for use_cycles, indirect in ((False, True), (False, False), (True, True)):
    worker['reset_scene']()
    if use_cycles:
        os.environ['BLENDER_USE_CYCLES'] = '1'
    else:
        os.environ.pop('BLENDER_USE_CYCLES', None)
    worker['configure_render']('still_hd', '//unused.png', eevee_indirect=indirect)
    scene = bpy.context.scene
    settings = trace_options(scene)
    worker['build_scene'](scene_data)
    assert trace_options(scene) == settings
    probes = [obj for obj in scene.objects if obj.type == 'LIGHT_PROBE']
    assert len(probes) == int(indirect and not use_cycles)
    surface = scene.objects['Furniture-room-mirror-1']
    shader = surface.data.materials[0].node_tree.nodes['Principled BSDF']
    assert math.isclose(shader.inputs['Roughness'].default_value, .008, abs_tol=1e-6)
    if probes:
        probe = probes[0]
        assert probe.name == surface.name + '-reflection' and probe.data.type == 'PLANE'
        assert (probe.location - Vector((4.018, -.9, 1.5))).length < 1e-5
        normal = probe.rotation_euler.to_quaternion() @ Vector((0, 0, 1))
        assert (normal - Vector((1, 0, 0))).length < 1e-5
        assert (probe.scale - Vector((.30, .75, 1))).length < 1e-5

print('Passed: procedural plane follows the pane without overriding scene settings or affecting Cycles.')


def refract(ray, normal, relative_ior):
    if ray.dot(normal) > 0:
        normal = -normal
    cosine = -ray.dot(normal)
    discriminant = 1 - relative_ior**2 * (1 - cosine**2)
    assert discriminant > 0
    return (relative_ior * ray + (relative_ior * cosine - math.sqrt(discriminant)) * normal).normalized()


asset = Path(__file__).resolve().parents[3] / 'web' / 'public' / 'furniture' / 'oval-vanity-mirror.glb'
for yaw, anchor in ((0, [1200, 600, 940]), (-math.pi / 2, [4675, 1725, 1360])):
    worker['reset_scene']()
    os.environ['BLENDER_USE_CYCLES'] = '1'
    worker['configure_render']('still_hd', '//unused.png')
    scene = bpy.context.scene
    supplier = dict(catalogId='built-in:decor:art-vanity-mirror', file=str(asset),
        center=anchor, size=[650, 40, 900], yaw=yaw)
    assert worker['import_supplier']({'id': 'mirror', 'supplier': {**supplier, 'mirrorConstruction': 'back-silvered'}})
    bpy.context.view_layer.update()
    glass = scene.objects['Silvered glass face']
    rim = scene.objects['Rolled brass perimeter']
    front_shader = glass.data.materials[0].node_tree.nodes['Principled BSDF']
    silver_shader = glass.data.materials[1].node_tree.nodes['Principled BSDF']
    ior = front_shader.inputs['IOR'].default_value
    assert math.isclose(ior, 1.5, abs_tol=1e-6)
    assert front_shader.inputs['Transmission Weight'].default_value == 1
    assert silver_shader.inputs['Metallic'].default_value == 1

    normal = Vector((math.sin(yaw), -math.cos(yaw), 0))
    tangent = Vector((math.cos(yaw), math.sin(yaw), 0))
    bounds = [glass.matrix_world @ Vector(vertex) for vertex in glass.bound_box]
    center = sum(bounds, Vector()) / len(bounds)
    front_center = center + normal * (max(vertex.dot(normal) for vertex in bounds) - center.dot(normal))
    rim_front = max((rim.matrix_world @ Vector(vertex)).dot(normal) for vertex in rim.bound_box)
    assert math.isclose(rim_front - front_center.dot(normal), .0012, abs_tol=.00001)
    graph = bpy.context.evaluated_depsgraph_get()
    seat_start = front_center - normal * .0031
    found, seat, _, _, obj, _ = scene.ray_cast(graph, seat_start, -normal)
    assert found and obj == rim
    assert math.isclose((front_center - seat).dot(normal), .00317, abs_tol=.0001)
    eye = front_center + normal * 1.5 - tangent * .55
    incident = (front_center - eye).normalized()
    target = front_center + 1.3 * incident.reflect(normal)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.06, location=target)
    receiver = bpy.context.object
    graph = bpy.context.evaluated_depsgraph_get()

    found, entry, entry_normal, index, obj, _ = scene.ray_cast(graph, eye, incident)
    assert found and obj == glass and glass.data.polygons[index].material_index == 0
    into_slab = refract(incident, entry_normal, 1 / ior)
    found, coating, coating_normal, index, obj, _ = scene.ray_cast(graph, entry + .00001 * into_slab, into_slab)
    assert found and obj == glass and glass.data.polygons[index].material_index == 1
    assert (entry - coating).dot(normal) > .001
    return_ray = into_slab.reflect(coating_normal)
    found, exit_point, exit_normal, index, obj, _ = scene.ray_cast(graph, coating + .00001 * return_ray, return_ray)
    assert found and obj == glass and glass.data.polygons[index].material_index == 0
    outgoing = refract(return_ray, exit_normal, ior)
    found, _, _, _, obj, _ = scene.ray_cast(graph, exit_point + .00001 * outgoing, outgoing)
    assert found and obj == receiver

print('Passed: installed oval mirrors refract through the front to the rear silver and reflect to the target.')

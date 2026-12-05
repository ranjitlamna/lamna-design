"""A photo registration changes the default crop only, without replacing authored UVs."""
from pathlib import Path
import math
import runpy
import tempfile

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
with tempfile.TemporaryDirectory() as folder:
    photos = [str(Path(folder) / (name + '.png')) for name in ('registered', 'unknown')]
    for path in photos:
        image = bpy.data.images.new(path, 16, 32)
        image.filepath_raw = path
        image.file_format = 'PNG'
        image.save()
    modules = [{'albedo': photos[0], 'laminateMasterId': 1, 'innerFace': {'id': 2, 'albedo': photos[1]}}]
    mappings = worker['catalogue_laminate_mappings'](modules, {photos[0]: [1225, 2443]})
    def check(path, w, h, sample=None):
        obj = worker['add_box']('Panel', (.6, .018, .8), (0, 0, 1), albedo=path, laminate_master_id=1,
                                laminate_mappings=mappings, photo_anchor=(.2, .7), panel_samples=sample)
        face = next(f for f in obj.data.polygons if f.normal.y < -.99)
        uv = [obj.data.uv_layers.active.data[i].uv.copy() for i in face.loop_indices]
        for axis, size, expect in [(0, .6, w), (1, .8, h)]:
            extent = max(p[axis] for p in uv) - min(p[axis] for p in uv)
            assert math.isclose(size/extent, expect, rel_tol=1e-6), (path, axis, extent, expect)
    check(photos[0], 1.225, 2.443)
    check(photos[1], 1.155, 2.31)
    check(photos[0], .42, .72, {'outer': {'widthMm':420, 'heightMm':720, 'rotationDeg':0, 'offsetXmm':0, 'offsetYmm':0}})

    photo = photos[0]
    mapped = worker['make_pbr_material']('Registered maps', '#ffffff',
        albedo_path=photo, repeat_bounds=(.1, .05, .9, .95), mirror_photo=True,
        cabinet_roughness=photo, cabinet_normal=photos[1])
    nodes = mapped.node_tree.nodes
    textures = [node for node in nodes if node.type == 'TEX_IMAGE']
    assert len(textures) == 3 and all(node.extension == 'MIRROR' for node in textures)
    vectors = [node.inputs['Vector'].links[0].from_socket for node in textures]
    assert vectors[0] == vectors[1] == vectors[2], 'Maps must use the exact same cropped, mirrored coordinates'
    assert textures[0].image.colorspace_settings.name == 'sRGB'
    assert all(node.image.colorspace_settings.name == 'Non-Color' for node in textures[1:])
    assert len([node for node in nodes if node.type == 'MATH' and node.operation == 'FLOORED_MODULO']) == 2
    normal = next(node for node in nodes if node.type == 'NORMAL_MAP')
    assert normal.inputs['Color'].links[0].from_node.type == 'COMBINE_COLOR'

    tape = {'code': 'C1', 'faces': [0, 1, 2, 3], 'finish': {'color': '#907352', 'albedo': photos[0]}}
    tape_maps = worker['catalogue_laminate_mappings']([{'edgeBand': tape}], {photos[0]: [1225, 2443]})
    assert tape_maps[photos[0]][0] == (1.225, 2.443)
    for rotation in (0., math.pi / 2):
        obj = worker['add_box']('Banded shutter', (.6, .018, .8), (0, 0, 1), rotation_z=rotation,
                                edge_band=tape, laminate_mappings=tape_maps, cabinet_front=True,
                                surface_relief='hpl-suede')
        for axis, length in [(0, .8), (2, .6)]:
            face = max((f for f in obj.data.polygons if f.normal[axis] > .9999), key=lambda f: f.area)
            assert face.material_index == 1
            uv = [obj.data.uv_layers.active.data[i].uv.copy() for i in face.loop_indices]
            assert math.isclose(max(p[0] for p in uv) - min(p[0] for p in uv), .014 / 1.225, abs_tol=.00005)
            assert math.isclose(max(p[1] for p in uv) - min(p[1] for p in uv), (length - .004) / 2.443, abs_tol=.00005)
        assert any(f.material_index == 1 and .05 < abs(f.normal.y) < .99 for f in obj.data.polygons)
    pressed_tape = {**tape, 'surfaceRelief': 'hpl-suede', 'roughness': .57}
    obj = worker['add_box']('Suede tape', (.6, .018, .8), (0, 0, 1), rotation_z=math.pi/2,
                            edge_band=pressed_tape, laminate_mappings=tape_maps)
    outer_nodes, tape_nodes = [m.node_tree.nodes for m in obj.data.materials]
    assert not any(n.type == 'BUMP' for n in outer_nodes)
    assert math.isclose(next(n for n in tape_nodes if n.type == 'BUMP').inputs['Distance'].default_value, .00005, rel_tol=1e-6)
    assert math.isclose(next(n for n in tape_nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value, .57, rel_tol=1e-6)
    assert math.isclose(obj.rotation_euler.z, -math.pi/2, rel_tol=1e-6)
print('Passed registered, unregistered and authored native face spans, plus banded edge orientation.')

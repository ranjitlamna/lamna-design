"""An unavailable band photograph must not turn an assigned tape into the face stock."""
import math
import runpy
import tempfile
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))


def slots(finish):
    edge = {'code': 'B1', 'faces': [0], 'roughness': .36}
    if finish is not None:
        edge['finish'] = finish
    obj = worker['add_box']('Stock', (.6, .018, .7), (0, 0, 0), color='#aa7744',
                            inner_face={'index': 5, 'color': '#eeffff', 'name': 'inner'}, edge_band=edge)
    return {tuple(round(v) for v in face.normal): obj.data.materials[face.material_index] for face in obj.data.polygons}


plain = slots(None)
missing = slots({'color': '#767676'})
side = (1, 0, 0)
for normal in plain:
    if normal != side:
        assert missing[normal] == plain[normal], (normal, missing[normal].name, plain[normal].name)
assert missing[side] != plain[side]
shader = missing[side].node_tree.nodes.get('Principled BSDF')
assert math.isclose(shader.inputs['Roughness'].default_value, .36, abs_tol=1e-5)
assert not shader.inputs['Base Color'].is_linked
assert all(math.isclose(a, b, abs_tol=1e-5) for a, b in
           zip(shader.inputs['Base Color'].default_value, worker['hex_to_rgba']('#767676')))
with tempfile.TemporaryDirectory() as folder:
    image = bpy.data.images.new('band sample', 2, 2)
    image.filepath_raw = str(Path(folder) / 'band.png')
    image.file_format = 'PNG'
    image.save()
    connected = slots({'color': '#767676', 'albedo': image.filepath_raw})
    assert connected[side].node_tree.nodes.get('Principled BSDF').inputs['Base Color'].is_linked
    for normal in plain:
        if normal != side:
            assert connected[normal] == plain[normal]
print('Passed: assigned solid and photographed tape, untaped stock and independent reverse face.')


def bevelled_front(taped, angle):
    return worker['add_box']('Shutter', (.6, .018, .7), (0, 0, 1), rotation_z=angle,
                             color='#aa7744', cabinet_front=True,
                             inner_face={'index': 5, 'color': '#eeffff', 'name': 'inner'},
                             edge_band={'code': 'B1', 'faces': taped, 'finish': {'color': '#767676'}})


for angle in (0, math.pi / 2, math.radians(37)):
    front = bevelled_front([0, 1, 2, 3], angle)
    bpy.context.view_layer.update()
    mesh = front.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    inverse = Matrix.Rotation(angle, 3, 'Z')
    planar_slots, curved_slots = {}, set()
    for p in mesh.polygons:
        normal = inverse @ p.normal
        key = tuple(round(v) for v in normal)
        if (normal - Vector(key)).length < 1e-5:
            assert key not in planar_slots
            planar_slots[key] = p.material_index
        else:
            curved_slots.add(p.material_index)
    assert planar_slots == {(1, 0, 0): 2, (-1, 0, 0): 2, (0, 0, 1): 2, (0, 0, -1): 2,
                            (0, -1, 0): 0, (0, 1, 0): 1}, planar_slots
    assert curved_slots == {2}, curved_slots

print('Passed: rounded full-band fronts retain their tape and distinct front/reverse finishes, including rotated runs.')

directions = ((1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0))
for angle in (0, math.radians(37)):
    for side in (0, 1, 2, 3):
        for pressed in (None, 'hpl-suede'):
            front = worker['add_box']('Partial Shutter', (.6,.018,.7), (0,0,1), rotation_z=angle, cabinet_front=True,
                color='#aa7744', inner_face={'index':5,'color':'#eeffff','name':'inner'},
                surface_relief=pressed, edge_band={'code':'B1','faces':[side],'finish':{'color':'#767676'}})
            bpy.context.view_layer.update()
            mesh = front.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            inverse = Matrix.Rotation(angle, 3, 'Z') @ front.matrix_world.to_3x3()
            checked = 0
            for p in mesh.polygons:
                normal = inverse @ p.normal
                projected = [normal.dot(Vector(axis)) for axis in directions]
                support = tuple(i for i,w in enumerate(projected) if w > .04)
                if len(support) == 1:
                    key = support[0]
                    assert p.material_index == {side:2,5:1}.get(key,0)
                if len(support) == 2 and any(i in (4,5) for i in support):
                    assert (p.material_index == 2) == (side in support), (angle,side,pressed,support,p.material_index)
                    if side in support:
                        checked += 1
            assert checked == 10, checked
print('Passed: partial tape follows all ten long round facets, without spilling onto untaped edges.')

with tempfile.TemporaryDirectory() as folder:
    image = bpy.data.images.new('Partial tape sample', 2, 2)
    image.filepath_raw = str(Path(folder) / 'partial.png')
    image.file_format = 'PNG'
    image.save()
    front = worker['add_box']('Textured Shutter', (.6,.018,.7), (0,0,1), rotation_z=math.radians(37),
        cabinet_front=True, surface_relief='hpl-suede',
        edge_band={'code':'B1','faces':[2],'finish':{'color':'#767676','albedo':image.filepath_raw}})
    bpy.context.view_layer.update()
    mesh = front.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    covered = 0
    for p in mesh.polygons:
        if p.material_index == 0 or p.normal.z < .04 or abs(p.normal.y) < .04 or abs(p.normal.x) > 1e-4:
            continue
        covered += 1
        for i in p.loop_indices:
            point = mesh.vertices[mesh.loops[i].vertex_index].co
            actual = mesh.uv_layers.active.data[i].uv
            assert (actual - Vector((.5 + point.x/1.22, .5 + point.y/2.44))).length < 1e-5
    assert covered == 10
print('Passed: photographed tape keeps its side-local UVs on every facet around the round.')

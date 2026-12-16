"""Native regression for routed depth, laminate UVs and exposed board core."""
from pathlib import Path
import runpy
import math
import bpy
from mathutils import Vector

renderer = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))


def slot(x0, x1, y0, y1, floor):
    return {
        'vertices': [(x, y, z) for z in (.6, floor) for x, y in ((x0,y0),(x1,y0),(x1,y1),(x0,y1))],
        'faces': [[0,1,2,3],[7,6,5,4],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]],
    }


obj = renderer['add_box']('Spec', (.6,.018,.7), (1,2,1),
    panel_samples={'outer': {'widthMm':600,'heightMm':700,'rotationDeg':90,'offsetXmm':20,'offsetYmm':0}},
    inner_face={'name':'Inner ivory','index':5,'color':'#eeeecc'},
    shutter_routes=[slot(-.5,.5,.1,.13,.5-2/18),slot(-.1,-.07,-.3,.3,0),slot(.2,.25,-.2,.2,-.6)],
    routed_core={'name':'HDHMR','color':'#b89e73'})

for x, y, depth in ((0,0,0),(.05,.115,2),(-.085,.115,9),(-.085,-.15,9)):
    hit, point, _, face_id = obj.ray_cast(Vector((.6*x,-1,.7*y)),Vector((0,1,0)))
    assert hit and math.isclose((point.y+.009)*1000, depth, abs_tol=.001)
    face = obj.data.polygons[face_id]
    material = obj.data.materials[face.material_index]
    assert material and material.name == ('Spec-cut-core' if depth else 'Spec-mat')
    if not depth:
        uv = obj.data.uv_layers.active.data[face.loop_start].uv
        p = obj.data.vertices[obj.data.loops[face.loop_start].vertex_index].co
        assert math.isclose(uv.x, .5 + p.z/.6, abs_tol=.0001)
        assert math.isclose(uv.y, .5 - (p.x-.02)/.7, abs_tol=.0001)
assert not obj.ray_cast(Vector((.225*.6,-1,0)),Vector((0,1,0)))[0]
hit, _, _, face_id = obj.ray_cast(Vector((0,1,0)),Vector((0,-1,0)))
assert hit and obj.data.materials[obj.data.polygons[face_id].material_index].name == 'Spec-inner'
banded = renderer['add_box']('Banded spec', (.6, .018, .7), (1, 2, 1), corner_radius=.001,
    shutter_routes=[slot(-.1, -.07, -.3, .3, 0)], routed_core={'name': 'HDHMR', 'color': '#b89e73'},
    edge_band={'code': 'B1', 'faces': [0, 1, 2, 3], 'finish': {'color': '#767676'}})
assert banded.modifiers['Rounded edge'].material == -1, 'Tape must not cover bevels inside routed cuts'

raised = {'cabinetFront': True, 'materialName': 'Natural Oak', 'width': 600, 'height': 700,
          'oakStockUvOrigin': [2.4, 1.1], 'geometry': {'positions': [-180, -140, 10, 180, -140, 10, -180, 140, 10],
          'index': [0, 1, 2], 'uv': [.2, .3, .8, .3, .2, .7]}}
uploaded = str(Path(__file__).resolve().parents[2] / 'scripts/surfaces/oak-front-color.jpg')
for albedo in (None, uploaded):
    result = renderer['add_custom_body']('Raised oak', {**raised, 'albedo': albedo}, (0, 0, 1))
    for loop, coord in zip(result.data.uv_layers.active.data, ((.2, .3), (.8, .3), (.2, .7))):
        u, v = coord if albedo else (2.4 + (coord[0] - .5) * .6, 1.1 + (coord[1] - .5) * .7)
        assert math.isclose(loop.uv.x, u, abs_tol=1e-6) and math.isclose(loop.uv.y, v, abs_tol=1e-6)
print('Passed. Verified blind depths, overlapping and through routes, stock sides and panel UVs.')

for stock in ('Natural Oak', 'Walnut Veneer'):
    finish = renderer['add_box']('Routed veneer', (.6, .018, .7), (1, 2, 1),
                                finish=stock, cabinet_front=True, vertical_oak_grain=True,
                                shutter_routes=[slot(-.10, -.07, -.30, .30, .5-3/18)])
    mesh = finish.data
    projection = mesh.uv_layers['Routed veneer projection']
    assert mesh.uv_layers.active.name != projection.name
    assert mesh.uv_layers.active.active_render and not projection.active_render
    tangent_uv = mesh.uv_layers.active.data
    per_vertex = {}
    saw_remapped_loop = False
    for face in mesh.polygons:
        if face.center.y > -.005:
            continue
        for loop_index in face.loop_indices:
            vertex = mesh.loops[loop_index].vertex_index
            if abs(mesh.vertices[vertex].co.x) >= .299 or abs(mesh.vertices[vertex].co.z) >= .349:
                continue
            mapped = projection.data[loop_index].uv
            if vertex in per_vertex:
                assert (mapped - per_vertex[vertex]).length < 1e-6
            per_vertex[vertex] = mapped.copy()
            saw_remapped_loop |= (mapped - tangent_uv[loop_index].uv).length > .02
    assert saw_remapped_loop and len(per_vertex) > 4
    nodes = finish.data.materials[0].node_tree.nodes
    texture = [node for node in nodes if node.type == 'TEX_IMAGE']
    assert len(texture) == 3
    assert all(node.inputs['Vector'].links[0].from_node.uv_map == projection.name for node in texture)
    normal = next(node for node in nodes if node.type == 'NORMAL_MAP')
    assert not normal.uv_map
    plain = renderer['add_box']('Unrouted veneer', (.6, .018, .7), (1, 2, 1), finish=stock, cabinet_front=True)
    assert 'Routed veneer projection' not in plain.data.uv_layers
    raw = renderer['add_box']('Exposed veneer core', (.6, .018, .7), (1, 2, 1), finish=stock, cabinet_front=True,
                              shutter_routes=[slot(-.10, -.07, -.30, .30, .5-3/18)],
                              routed_core={'name': 'HDHMR', 'color': '#b89e73'})
    assert 'Routed veneer projection' not in raw.data.uv_layers
print('Passed. Verified continuous stock veneer across routed front faces with stable normal tangents.')

rounded = renderer['add_box']('Round routed stock', (.6,.018,.7), (0,0,1), cabinet_front=True, corner_radius=.006,
    shutter_routes=[slot(-.1,-.07,-.3,.3,0),slot(.2,.25,-.2,.2,-.6)],
    routed_core={'name':'HDHMR','color':'#b89e73'})
bpy.context.view_layer.update()
eval_round = rounded.evaluated_get(bpy.context.evaluated_depsgraph_get())


def front_hit(x):
    hit, point, _, index = eval_round.ray_cast(Vector((x,-1,0)), Vector((0,1,0)))
    return ((point.y+.009)*1000, eval_round.data.polygons[index].material_index) if hit else None


assert front_hit(.299)[0] > 2.5, 'The requested radius must reach the outside edge.'
assert front_hit(.299)[1] == 0
assert abs(front_hit(.29)[0]) < .001
assert front_hit(-.051)[1] == 1
assert math.isclose(front_hit(-.051)[0], 9, abs_tol=.001)
assert front_hit(.135) is None
print('Passed. Verified outside roundover, retained groove and through-cut, and material ownership.')

taped_round = renderer['add_box']('Taped roundover', (.6,.018,.7), (0,0,1), cabinet_front=True, corner_radius=.006,
    shutter_routes=[slot(-.1,-.07,-.3,.3,0)], routed_core={'name':'HDHMR','color':'#b89e73'},
    edge_band={'code':'B1','faces':[0,1,2,3],'finish':{'color':'#767676'}})
bpy.context.view_layer.update()
eval_round = taped_round.evaluated_get(bpy.context.evaluated_depsgraph_get())
assert front_hit(.299)[1] == 1
assert front_hit(.29)[1] == 0
assert front_hit(-.051)[1] == 2
print('Passed. Edge tape wraps the stock radius and does not cover a routed recess.')

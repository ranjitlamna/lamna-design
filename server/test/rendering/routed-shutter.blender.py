"""Native regression for routed depth, laminate UVs and exposed board core."""
from pathlib import Path
import runpy
import math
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

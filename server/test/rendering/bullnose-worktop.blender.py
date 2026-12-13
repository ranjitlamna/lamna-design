"""Measure a finished outer section and through-cut on rectangular and rotated L slabs."""
from pathlib import Path
import math
import runpy

import bpy
import bmesh
from mathutils import Vector

w = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
assets = Path(__file__).resolve().parents[2] / 'scripts' / 'surfaces'
for thickness, angle, l_shape in [(40, 0, False), (55, .41, True), (16, -.83, True)]:
    w['reset_scene']()
    def plan(x, y):
        return {'x': 12045.12345 + x*math.cos(angle)-y*math.sin(angle),
                'y': 5312.78254 + x*math.sin(angle)+y*math.cos(angle)}
    outline = [(0,0),(1000,0),(1000,600)]
    if l_shape:
        outline += [(530,600),(530,900),(0,900)]
    else:
        outline += [(0,600)]
    hole = [(200,190),(780,190),(780,380),(200,380)]
    ring = [plan(*p) for p in outline]
    slab = w['add_worktop']({'id':'section', 'edgeProfile':'bullnose', 'thickness':thickness,
        'topZ':920, 'polygon':ring, 'cutouts':[[plan(*p) for p in hole]], 'material':'Quartz', 'color':'#eeeeee',
        'albedo':str(assets / 'marble-grey-color.jpg'), 'roughnessMap':str(assets / 'marble-grey-roughness.jpg'),
        'finishRotationDeg':31, 'finishRepeat':{'widthMm':630,'heightMm':890}, 'renderRoughness':.14})
    bpy.context.view_layer.update()
    ev = slab.evaluated_get(bpy.context.evaluated_depsgraph_get())
    def cast(x, y, from_below=False):
        p = plan(x,y)
        start = slab.matrix_world.inverted() @ Vector((p['x']/1000,-p['y']/1000,0 if from_below else 1.1))
        hit, co, *_ = ev.ray_cast(start, Vector((0,0,1 if from_below else -1)))
        return (slab.matrix_world @ co).z * 1000 if hit else None
    bm=bmesh.new()
    bm.from_mesh(slab.data)
    assert all(e.is_manifold for e in bm.edges)
    bm.free()
    assert len(slab.data.materials) == 1
    shader = slab.data.materials[0].node_tree.nodes
    colour, roughness = [node for node in shader if node.type == 'TEX_IMAGE']
    assert colour.inputs['Vector'].links[0].from_socket == roughness.inputs['Vector'].links[0].from_socket
    assert roughness.image.colorspace_settings.name == 'Non-Color'
    assert colour.image.colorspace_settings.name == 'sRGB'
    surface = next(node for node in shader if node.type == 'BSDF_PRINCIPLED')
    mapping = surface.inputs['Roughness'].links[0].from_node
    assert abs(mapping.inputs['To Min'].default_value) < 1e-6
    assert abs(mapping.inputs['To Max'].default_value - .28) < 1e-6
    r = thickness/2
    for t in [.02,.1,.4,.8]:
        offset = t*r
        upper, lower = cast(470,offset),cast(470,offset,True)
        assert upper is not None and lower is not None
        for z in [upper,lower]:
            radius = math.hypot(r-offset, z-(920-r))
            assert abs(radius-r) < .003*r+.015, (thickness,offset,radius)
    assert abs(cast(470,100)-920)<.01
    assert abs(cast(470,100,True)-(920-thickness))<.01
    assert cast(470,-.2) is None
    assert cast(470,.12) is not None
    assert cast(470,190.15) is None
    assert abs(cast(470,189.85)-920)<.01
    if l_shape:
        assert cast(700,750) is None
print('Passed: full round section, original slab envelope, square through-cut, concave plan and material.')

photo = Path(__file__).resolve().parents[3] / 'web/public/tile-surfaces/marble-grey-color.jpg'
assert photo.is_file()
for profile in ('bullnose', 'eased', 'square'):
    for albedo in (None, str(photo)):
        top = w['add_worktop']({'id': 'mapped', 'edgeProfile': profile, 'thickness': 40,
            'topZ': 920, 'polygon': ring, 'material': 'White Marble', 'color': '#eeeeee',
            'albedo': albedo, 'finishRotationDeg': 31, 'finishRepeat': {'widthMm': 520, 'heightMm': 750}})
        nodes = top.data.materials[0].node_tree.nodes
        offset = next(n for n in nodes if n.bl_idname == 'ShaderNodeVectorMath' and n.operation == 'SCALE')
        normal = offset.inputs[0].links[0].from_socket.name
        assert normal == ('Normal' if profile == 'bullnose' else 'True Normal'), (profile, albedo, normal)
print('Passed: stone scans and uploaded photos follow the smooth round, without changing other profiles.')

for profile in ('bullnose', 'eased', 'square'):
    definition = {'id': 'normal-mapped', 'edgeProfile': profile, 'thickness': 40,
        'topZ': 920, 'polygon': ring, 'cutouts': [[plan(*p) for p in hole]], 'material': 'White Marble',
        'color': '#eeeeee', 'albedo': str(photo),
        'finishRotationDeg': 31, 'finishRepeat': {'widthMm': 520, 'heightMm': 750}}
    unmapped = w['add_worktop'](definition)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    control = bpy.data.meshes.new_from_object(unmapped.evaluated_get(depsgraph))
    top = w['add_worktop']({**definition, 'id': 'normal-mapped-texture', 'normalMap': str(assets / 'marble-grey-height.jpg')})
    assert top.location == unmapped.location
    assert [tuple(v.co) for v in top.data.vertices] == [tuple(v.co) for v in control.vertices]
    assert [tuple(f.vertices) for f in top.data.polygons] == [tuple(f.vertices) for f in control.polygons]
    bpy.data.meshes.remove(control)
    uv = top.data.uv_layers.active
    assert uv.name == 'Worktop photo tangents' and uv.active_render
    tree = top.data.materials[0].node_tree
    normal = next(n for n in tree.nodes if n.type == 'NORMAL_MAP')
    assert normal.space == 'TANGENT'
    assert normal.inputs['Strength'].default_value == 1
    for relief in (0, 40, 250):
        adjusted = w['add_worktop']({**definition, 'id': f'relief-{relief}',
            'normalMap': str(assets / 'marble-grey-height.jpg'), 'stoneReliefPercent': relief})
        adjusted_normal = next(n for n in adjusted.data.materials[0].node_tree.nodes if n.type == 'NORMAL_MAP')
        assert math.isclose(adjusted_normal.inputs['Strength'].default_value, relief / 100, abs_tol=1e-6)
    data_map = normal.inputs['Color'].links[0].from_node
    colour = next(n for n in tree.nodes if n.type == 'TEX_IMAGE' and n != data_map)
    assert data_map.image.colorspace_settings.name == 'Non-Color'
    assert data_map.inputs['Vector'].links[0].from_socket == colour.inputs['Vector'].links[0].from_socket
    assert len(top.data.polygons) > 0
    surface = max((face for face in top.data.polygons if face.normal.z > .99), key=lambda face: face.area)
    angle = math.radians(31)
    for i in surface.loop_indices:
        co = top.data.vertices[top.data.loops[i].vertex_index].co
        expected = Vector(((math.cos(angle)*co.x-math.sin(angle)*co.y)/.52,
                           (-math.cos(angle)*co.y-math.sin(angle)*co.x)/.75))
        assert (uv.data[i].uv - expected).length < 1e-5, (profile, co, uv.data[i].uv, expected)
    stock = w['add_worktop']({**definition, 'id': 'stock-normal-mapped', 'albedo': None,
        'normalMap': str(assets / 'marble-grey-height.jpg')})
    stock_uv = stock.data.uv_layers.active
    stock_surface = stock.data.polygons[surface.index]
    for photo_index, stock_index in zip(surface.loop_indices, stock_surface.loop_indices):
        u, v = uv.data[photo_index].uv
        assert (stock_uv.data[stock_index].uv - Vector((u, -v))).length < 1e-5

    top.data.calc_tangents(uvmap=uv.name)
    assert all(top.data.loops[i].tangent.length > .99 for i in surface.loop_indices)
print('Passed: normal-map input is linear and square, eased and bullnose slabs use the stone photo tangent frame.')

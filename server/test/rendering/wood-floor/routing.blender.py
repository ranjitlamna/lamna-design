"""Native regression for legacy wood routing and long-axis UVs on clipped parquet."""
import os
from pathlib import Path
import runpy
import bpy

live=Path(__file__).resolve().parents[3]/'scripts/blender-render.py'
ns={'__name__':'renderer','__file__':str(live)}
src=Path(os.environ.get('LAMNA_TEST_RENDERER') or live)
exec(compile(src.read_bytes(),str(src),'exec'),ns)
resolve=ns['resolve_floor_tiling']
ring=[{'x':0,'y':0},{'x':3000,'y':0},{'x':0,'y':3000}]
floor={'polygon':ring,'materialName':'Natural Oak'}
base=dict(polygon=ring,pattern='running-bond',tileWidth=165,tileHeight=1250)
assert resolve(base,floor)['surfaceMaterial']=='natural-oak' and 'surfaceMaterial' not in base
for edits in [dict(surfaceMaterial='ceramic'),dict(polygon=ring[:2]),dict(pattern='grid'),
              dict(tileHeight=200),dict(materialName='Slate'),dict(albedo='custom.png')]:
    tile={**base,**edits}
    assert resolve(tile,floor) is tile
tile={**base,'materialName':'Natural Oak','polygon':ring[:2]}
assert resolve(tile,None)['surfaceMaterial']=='natural-oak'
assert resolve(base,{**floor,'albedo':'custom.jpg'}) is base
reordered = {**base, 'polygon': list(reversed(ring)), 'legacyFullRoomBoardLayout': True}
assert resolve(reordered, floor)['surfaceMaterial']=='natural-oak'
assert resolve(reordered, {**floor, 'albedo':'custom.jpg'}) is reordered
override = {**reordered, 'surfaceMaterial':'ceramic'}
assert resolve(override, floor) is override

for swapped in [False,True]:
    # Edge U would be only 70 mm on legacy turned boards; a correct UV remains untouched.
    uvs=[.1,.2,.9,.2,.1,.7]
    if swapped:
        uvs=[v for i in range(0,6,2) for v in [uvs[i+1],uvs[i]]]
    key='probe'+str(swapped)
    tile=dict(id=key,color='#998877',tileWidth=280,tileHeight=70,grout=1,
              surfaceMaterial='natural-oak',faces=dict(positions=[0,0,224,0,0,35],indices=[0,1,2],uv=uvs))
    ns['add_patterned_floor_faces'](tile)
    mesh=bpy.data.objects['Patterned floor faces-'+key].data
    uv=mesh.uv_layers.active.data
    assert abs(uv[1].uv.x-uv[0].uv.x-.8)<1e-5 and abs(uv[1].uv.y-uv[0].uv.y)<1e-5
    maps={n.image.name for n in mesh.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'}
    assert {'oak-color.jpg','oak-roughness.jpg','oak-normal.jpg'} <= maps

board = {**base, 'color': '#998877', 'grout': 0, 'surfaceMaterial': 'natural-oak'}
surface = ns['tile_surface_material']
for finish, expected in [('matte', 0), ('satin', .24), ('polished', .55)]:
    bsdf = surface({**board, 'finish': finish}).node_tree.nodes['Principled BSDF']
    assert abs(bsdf.inputs['Coat Weight'].default_value - expected) < 1e-6
preset = surface({**board, 'finish': 'satin'})
assert abs(preset.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value - .27) < 1e-6
for value in (0, .48):
    adjustable = surface({**board, 'finish': 'satin', 'woodCoatRoughness': value})
    adjustable_bsdf = adjustable.node_tree.nodes['Principled BSDF']
    assert adjustable != preset
    assert abs(adjustable_bsdf.inputs['Coat Roughness'].default_value - value) < 1e-6
    assert abs(adjustable_bsdf.inputs['Coat Weight'].default_value - .24) < 1e-6
    assert adjustable_bsdf.inputs['Roughness'].is_linked
assert surface({**board, 'finish': 'matte', 'woodCoatRoughness': 0}) == surface({**board, 'finish': 'matte'})
joint = surface({**board, 'grout': 1, 'finish': 'satin'}).node_tree.nodes['Principled BSDF']
assert joint.inputs['Coat Weight'].is_linked
for overrides in [{'surfaceMaterial': 'ceramic'}, {'roomFinish': {'color': '#cccccc'}}]:
    bsdf = surface({**board, **overrides, 'finish': 'satin'}).node_tree.nodes['Principled BSDF']
    assert bsdf.inputs['Coat Weight'].default_value == 0
print('PASS: legacy oak, explicit material priority, ambiguous tiles, custom maps and both parquet UV conventions')

"""Verify existing and tinted glTF fabric sheen are scaled only in the selected slot."""
from copy import deepcopy
from math import isclose
from pathlib import Path
import runpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
source = {
    'name': 'Washed linen',
    'pbrMetallicRoughness': {'roughnessFactor': .92, 'baseColorTexture': {'index': 0}},
    'extensions': {'KHR_materials_sheen': {'sheenColorFactor': [.4, .6, .8], 'sheenRoughnessFactor': .68}},
}
other = {**deepcopy(source), 'name': 'Cotton pillowcase'}
for scale, tint in ((0, None), (.35, None), (.35, '#ffffff')):
    fabric = deepcopy(source)
    doc = {'materials': [fabric, deepcopy(other)]}
    worker['apply_supplier_upholstery'](doc, {
        'materialPrefix': 'Washed linen', 'sheenScale': scale, 'color': tint,
        'keepBaseColorTexture': True, 'sheenTintWhiteShare': .45,
    })
    sheen = fabric['extensions']['KHR_materials_sheen']
    expected = [scale] * 3 if tint else [channel * scale for channel in (.4, .6, .8)]
    assert all(isclose(channel, value, abs_tol=1e-7) for channel, value in zip(sheen['sheenColorFactor'], expected))
    assert sheen['sheenRoughnessFactor'] == .68
    assert fabric['pbrMetallicRoughness']['roughnessFactor'] == .92
    assert fabric['pbrMetallicRoughness']['baseColorTexture'] == {'index': 0}
    assert doc['materials'][1] == other

# The maps on the bouclé throw share a measured footprint. Resizing the weave
# must keep the packed roughness map registered with color and normal detail.
transform = 'KHR_texture_transform'
def texture(index):
    return {'index': index, 'extensions': {transform: {'scale': [8, 6], 'offset': [.1, .2]}}}

throw = {
    'name': 'Woven accent throw',
    'pbrMetallicRoughness': {'baseColorTexture': texture(0), 'metallicRoughnessTexture': texture(1)},
    'normalTexture': texture(2),
}
doc = {'materials': [throw, deepcopy(other)]}
worker['apply_supplier_upholstery'](doc, {'materialPrefix': 'Woven accent throw', 'textureRepeatScale': .625})
pbr = throw['pbrMetallicRoughness']
for sampler in (pbr['baseColorTexture'], pbr['metallicRoughnessTexture'], throw['normalTexture']):
    assert sampler['extensions'][transform] == {'scale': [5, 3.75], 'offset': [.1, .2]}
assert doc['extensionsUsed'] == [transform]
assert doc['materials'][1] == other

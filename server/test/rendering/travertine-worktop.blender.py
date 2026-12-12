"""Check stock travertine maps and the editable sample repeat."""
from math import isclose
from pathlib import Path
import runpy


worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
spec = {
    'id': 'test', 'polygon': [{'x': x, 'y': y} for x, y in ((0, 0), (1800, 0), (1800, 600), (0, 600))],
    'topZ': 900, 'thickness': 36, 'color': '#ffffff', 'material': 'Beige Travertine', 'renderRoughness': .55,
}
for fields, expected in (({}, (1 / 1.2, 1 / 1.2, 1)), (
    {'finishRepeat': {'widthMm': 1800, 'heightMm': 600}, 'stoneReliefPercent': 0}, (1 / 1.8, 1 / .6, 1),
)):
    slab = worker['add_worktop']({**spec, **fields})
    nodes = slab.data.materials[0].node_tree.nodes
    images = {node.image.name: node for node in nodes if node.type == 'TEX_IMAGE'}
    assert set(images) == {'travertine-beige-color.jpg', 'travertine-beige-roughness.jpg',
                           'travertine-recovered-height.png'}
    assert images['travertine-beige-color.jpg'].image.colorspace_settings.name == 'sRGB'
    assert images['travertine-recovered-height.png'].image.colorspace_settings.name == 'Non-Color'
    for node in images.values():
        vector = node.inputs['Vector'].links[0].from_node
        assert vector.operation == 'MULTIPLY'
        assert all(isclose(value, target, rel_tol=1e-6)
                   for value, target in zip(vector.inputs[1].default_value, expected))
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    roughness = shader.inputs['Roughness'].links[0].from_node
    low, high = (roughness.inputs[key].default_value for key in ('To Min', 'To Max'))
    assert isclose(low + (high - low) * .026, .55, abs_tol=1e-7)
    bump = shader.inputs['Normal'].links[0].from_node
    assert bump.type == 'BUMP'
    assert bump.inputs['Height'].links[0].from_node == images['travertine-recovered-height.png']
    assert isclose(bump.inputs['Distance'].default_value,
                   .000133 * fields.get('stoneReliefPercent', 100) / 100, abs_tol=1e-9)


panel = worker['add_box']('Stone panel', (.9, .02, .9), (1.4, .3, .45), finish='Beige Travertine')
nodes = panel.data.materials[0].node_tree.nodes
images = {node.image.name: node for node in nodes if node.type == 'TEX_IMAGE'}
assert set(images) == {'travertine-beige-color.jpg', 'travertine-beige-roughness.jpg',
                       'travertine-recovered-height.png'}
for node in images.values():
    assert node.projection == 'BOX'
    scale = node.inputs['Vector'].links[0].from_node
    assert scale.operation == 'SCALE'
    assert isclose(scale.inputs['Scale'].default_value, 1 / 1.2, rel_tol=1e-6)

laminate = worker['add_box']('Catalogue board', (.9, .02, .9), (1.4, .3, .45),
                             finish='Beige Travertine', laminate_master_id=123)
assert not any(node.type == 'TEX_IMAGE' for node in laminate.data.materials[0].node_tree.nodes)

for profile in ('square', 'eased', 'bullnose'):
    slab = worker['add_worktop']({**spec, 'edgeProfile': profile, 'renderEdgeRoughness': .8})
    assert len(slab.data.materials) == 2
    for index, target in ((0, .55), (1, .8)):
        nodes = slab.data.materials[index].node_tree.nodes
        images = {node.image.name for node in nodes if node.type == 'TEX_IMAGE'}
        assert images == {'travertine-beige-color.jpg', 'travertine-beige-roughness.jpg',
                          'travertine-recovered-height.png'}
        shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
        mapped = shader.inputs['Roughness'].links[0].from_node
        low, high = (mapped.inputs[key].default_value for key in ('To Min', 'To Max'))
        assert isclose(low + (high - low) * .026, target, abs_tol=1e-6)
    assert any(face.normal.z > .99 and face.material_index == 0 for face in slab.data.polygons)
    assert any(abs(face.normal.z) < .01 and face.material_index == 1 for face in slab.data.polygons)

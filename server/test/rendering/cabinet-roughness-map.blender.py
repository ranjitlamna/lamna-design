"""Cabinet scans preserve their default roughness and honor an explicit sheen."""
from pathlib import Path
import runpy
import tempfile

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
with tempfile.TemporaryDirectory() as folder:
    path = str(Path(folder) / 'roughness.png')
    image = bpy.data.images.new('QA roughness', 4, 2)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels = [channel for green in (.35, .55, .65, .78, .7, .81, .83, .91)
                    for channel in (.15, green, .4, 1)]
    image.filepath_raw = path
    image.file_format = 'PNG'
    image.save()
    add_box = worker['add_box']
    regular = add_box('Ordinary shutter', (.6, .018, .7), (0, 0, 1), cabinet_front=True, roughness=.43)
    mapped = add_box('Mapped shutter', (.6, .018, .7), (0, 0, 1), cabinet_front=True, roughness=.43,
        cabinet_roughness=path, inner_face={'index': 5, 'name': 'White', 'color': '#eeeeee'})
    selected = add_box('Explicit cabinet sheen', (.6, .018, .7), (0, 0, 1), cabinet_front=True, roughness=.36,
        cabinet_roughness=path, cabinet_roughness_range=(0, .72),
        inner_face={'index': 5, 'name': 'White', 'color': '#eeeeee', 'roughness': .64,
                    'cabinetRoughness': path, 'cabinetRoughnessRange': (.28, 1)})
    overlay = worker['add_custom_body']('Mapped face overlay', {
        'geometry': {'positions': [0, 0, 0, .6, 0, 0, 0, .7, 0], 'uv': [0, 0, 1, 0, 0, 1]},
        'cabinetFront': True, 'cabinetRoughness': path, 'cabinetRoughnessRange': (0, .28), 'roughness': .14,
    }, (0, 0, 1))
    def shader(obj, slot=0):
        return obj.data.materials[slot].node_tree.nodes.get('Principled BSDF')
    base = shader(regular)
    outer = shader(mapped)
    inner = shader(mapped, 1)
    assert not base.inputs['Roughness'].is_linked
    assert not inner.inputs['Roughness'].is_linked
    assert not outer.inputs['Base Color'].is_linked and not outer.inputs['Normal'].is_linked
    inlet, = outer.inputs['Roughness'].links
    assert inlet.from_socket.name == 'Green'
    sample, = inlet.from_node.inputs['Color'].links
    assert sample.from_node.image.colorspace_settings.name == 'Non-Color'
    data = sample.from_node.image
    green = tuple(data.pixels)[1::data.channels]
    mean_green = sum(green) / len(green)
    assert mean_green > .6 and max(green) - min(green) > .3
    for surface, target, original_span in (
        (shader(selected), .36, .72), (shader(selected, 1), .64, .72), (shader(overlay), .14, .28),
    ):
        node, = (link.from_node for link in surface.inputs['Roughness'].links)
        assert node.type == 'MAP_RANGE' and node.inputs['Value'].links[0].from_socket.name == 'Green'
        low = node.inputs['To Min'].default_value
        high = node.inputs['To Max'].default_value
        assert 0 <= low < high <= 1 and high - low <= original_span + 1e-6
        assert abs(low + (high - low) * mean_green - target) < 1e-6
    front = next(p for p in mapped.data.polygons if p.normal.y < -.99)
    uv = mapped.data.uv_layers.active
    assert {tuple(uv.data[i].uv) for i in front.loop_indices} == {(0, 0), (1, 0), (0, 1), (1, 1)}
print('Verified linear cabinet roughness defaults, centered outer, inner and overlay sheen, and independent UVs and colors.')

"""An uploaded cabinet front map drives absolute linear green-channel roughness."""
from pathlib import Path
import runpy
import tempfile

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
with tempfile.TemporaryDirectory() as folder:
    path = str(Path(folder) / 'roughness.png')
    image = bpy.data.images.new('QA roughness', 4, 2)
    image.filepath_raw = path
    image.file_format = 'PNG'
    image.save()
    add_box = worker['add_box']
    regular = add_box('Ordinary shutter', (.6, .018, .7), (0, 0, 1), cabinet_front=True, roughness=.43)
    mapped = add_box('Mapped shutter', (.6, .018, .7), (0, 0, 1), cabinet_front=True, roughness=.43,
        cabinet_roughness=path, inner_face={'index': 5, 'name': 'White', 'color': '#eeeeee'})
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
    front = next(p for p in mapped.data.polygons if p.normal.y < -.99)
    uv = mapped.data.uv_layers.active
    assert {tuple(uv.data[i].uv) for i in front.loop_indices} == {(0, 0), (1, 0), (0, 1), (1, 1)}
print('Verified absolute linear roughness, panel-space UVs, and independent base color and reverse face.')

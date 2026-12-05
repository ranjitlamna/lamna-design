"""Check that cabinet normal maps use tangent-space data without changing other channels."""
from pathlib import Path
import runpy
import tempfile

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
with tempfile.TemporaryDirectory() as directory:
    def image(kind):
        path = str(Path(directory) / (kind + '.png'))
        data = bpy.data.images.new(kind, 4, 4)
        data.filepath_raw = path
        data.file_format = 'PNG'
        data.save()
        return path

    normal_path, roughness_path = image('normal'), image('roughness')
    obj = worker['add_box']('Mapped cabinet', (.6, .018, .72), (1, 2, .9), cabinet_front=True,
        cabinet_normal=normal_path, cabinet_roughness=roughness_path, color='#eeeedc',
        inner_face={'index': 5, 'name': 'White', 'color': '#ffffff'})
    raised = worker['add_custom_body']('Raised face', {'cabinetFront': True,
        'cabinetNormal': normal_path, 'cabinetRoughness': roughness_path,
        'geometry': {'positions': [0, 0, 0, 10, 0, 0, 10, 10, 0], 'index': [0, 1, 2], 'uv': [0, 0, 1, 0, 1, 1]}}, (0, 0, 1))
    for part in (obj, raised):
        pbr = part.data.materials[0].node_tree.nodes.get('Principled BSDF')
        normal, = pbr.inputs['Normal'].links
        assert normal.from_node.type == 'NORMAL_MAP' and normal.from_node.space == 'TANGENT'
        sample, = normal.from_node.inputs['Color'].links
        assert sample.from_node.image.filepath == normal_path
        assert sample.from_node.image.colorspace_settings.name == 'Non-Color'
        assert pbr.inputs['Roughness'].links[0].from_socket.name == 'Green'
        assert not pbr.inputs['Base Color'].is_linked
    assert not obj.data.materials[1].node_tree.nodes.get('Principled BSDF').inputs['Normal'].is_linked
print('Verified normal direction convention, linear data, simultaneous roughness, and reverse-face isolation.')

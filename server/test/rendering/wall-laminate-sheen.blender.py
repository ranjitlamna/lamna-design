"""Explicit wall sheen centers the map while earlier render receipts retain their response."""
from math import isclose
from pathlib import Path
from runpy import run_path

import bpy
import numpy as np

worker = Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'
native = run_path(str(worker))
surfaces = worker.parent / 'surfaces'
bpy.context.scene.render.engine = 'CYCLES'
roughness_file = surfaces / 'walnut-veneer-roughness.jpg'
wall = {
    'side': 1, 'layer': 0, 'from': 0, 'to': 1, 'bottom': 0, 'top': 2400,
    'width': 2400, 'u': 0, 'v': 0,
    'laminate': {'name': 'Walnut', 'sampleWidthMm': 1800, 'sampleHeightMm': 1800},
    'laminateAlbedo': str(surfaces / 'walnut-veneer-color.jpg'),
    'laminateRoughnessMap': str(roughness_file),
    'laminateRoughness': .36, 'laminateRoughnessRange': [0, .72],
}


def response(inputs):
    obj = native['add_wall_finish']('Test wall', inputs, 0, 0, 2.4, .12, 0)
    nodes = obj.data.materials[0].node_tree.nodes
    shader = nodes.get('Principled BSDF')
    roughness = shader.inputs['Roughness'].links[0].from_node
    texture = next(node for node in nodes if node.type == 'TEX_IMAGE'
                   and Path(bpy.path.abspath(node.image.filepath)) == roughness_file)
    pixels = np.empty(len(texture.image.pixels), dtype=np.float32)
    texture.image.pixels.foreach_get(pixels)
    mean = float(pixels[1::texture.image.channels].mean(dtype=np.float64))
    if roughness.type != 'MAP_RANGE':
        return mean, 1, roughness.type
    low, high = [roughness.inputs[name].default_value for name in ('To Min', 'To Max')]
    return low + (high - low) * mean, high - low, roughness.type


legacy_mean, _, _ = response(wall)
default_mean, _, direct = response({key: value for key, value in wall.items()
                                    if key != 'laminateRoughnessRange'})
assert direct != 'MAP_RANGE'
assert isclose(legacy_mean, .72 * default_mean, abs_tol=1e-6)
assert not isclose(legacy_mean, .36, abs_tol=.005)
selected_mean, width, kind = response({**wall, 'centerMappedLaminateRoughness': True})
assert kind == 'MAP_RANGE'
assert 0 < width <= .72 + 1e-6
assert isclose(selected_mean, .36, abs_tol=1e-6), f'Saved wall Satin resolved to {selected_mean:.6f}, expected 0.360000'
print('Wall Satin centers the measured roughness map. Legacy Satin and catalogue default retain their outputs.')

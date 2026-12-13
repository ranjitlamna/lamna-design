"""Regenerate bedding contact samples with Blender's native GLB importer."""
import base64
from pathlib import Path
import runpy
from struct import pack

import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
slugs = (
    'studio-channel-lumbar', 'studio-quilted-euro', 'studio-linen-bolster',
    'studio-round-tufted-cushion', 'studio-layered-bed-pillows', 'studio-quilt-stack', 'studio-leaning-linen-pillow',
    'studio-leaning-linen-pillow-full-loft', 'studio-quilt-stack-layered',
)
side = 29
rows = []
for slug in slugs:
    worker['reset_scene']()
    url = f'/furniture/{slug}.glb'
    asset = root / 'web/public' / url.lstrip('/')
    assert worker['import_supplier']({'id': slug, 'supplier': {
        'file': str(asset), 'url': url, 'size': [1000, 1000, 1000],
        'center': [0, 0, 0], 'yaw': 0,
    }}), asset
    bpy.context.view_layer.update()
    meshes = [(obj, obj.matrix_world.inverted()) for obj in bpy.context.scene.objects if obj.type == 'MESH']
    samples = bytearray()
    for row in range(side):
        for col in range(side):
            start = Vector((col / (side - 1) - .5, .5 - row / (side - 1), -1))
            heights = []
            for obj, inverse in meshes:
                direction = (inverse.to_3x3() @ Vector((0, 0, 1))).normalized()
                hit, point, _, _ = obj.ray_cast(inverse @ start, direction)
                if hit:
                    heights.append((obj.matrix_world @ point).z)
            value = 1 + min(65534, max(0, round(min(heights) * 65534))) if heights else 0
            samples.extend(pack('<H', value))
    assert any(samples), asset
    rows.append(f"  ['{slug}', '{base64.b64encode(samples).decode()}'],")

output = root / 'packages/parametric/src/beddingAccessoryFeet.ts'
output.write_text(
    '// Underside heights sampled upward from the bundled GLBs using the native importer.\n'
    '// Little-endian values 1 through 65535 encode 0 through 1 of model height. Zero denotes a missed ray.\n'
    f'export const beddingFootprintSize = {side};\n'
    'export const beddingAccessoryFeet = new Map<string, string>([\n'
    + '\n'.join(rows) + '\n]);\n',
    encoding='utf-8',
)

"""Build the optional clear glass finish for Lamna's calla arrangement."""

import json
import runpy
import struct
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector


SOURCE = runpy.run_path(str(Path(__file__).with_name('generate-flower-arrangements.py')))
VARIANT = 'Clear glass'
GLASS = 'Clear glass vase'
WALL_MM = 3.2
FLOOR_MM = 9


class ClearVaseArrangement(SOURCE['Arrangement']):
    def vessel(self, style, height):
        assert style == 'trumpet'
        material = self.material(GLASS, 'ffffff', .045)
        shader = self.materials[GLASS][1].node_tree.nodes.get('Principled BSDF')
        shader.inputs['Transmission Weight'].default_value = 1
        shader.inputs['IOR'].default_value = 1.5

        # The descending inner surface shares the rounded rim with the outer wall.
        # Close the base and the interior floor separately, leaving the mouth open.
        outer = [(59, 0), (60, 1.5), (59.6, FLOOR_MM), (57.5, 15),
                 (47, 75), (42.5, 140), (44.6, 174), (53, 215),
                 (66.7, height - 1.2), (67.5, height - .3)]
        rim = [(66.8, height), (65.2, height), (64.3, height - .9)]
        inner = [(radius - WALL_MM, z) for radius, z in reversed(outer[2:-1])]
        start = len(self.verts)
        self.revolve(outer + rim + inner, material)
        sides = 80
        for ring, z, down in [(start, 0, True), (len(self.verts) - sides, FLOOR_MM, False)]:
            center = len(self.verts)
            self.verts.append(Vector((0, 0, z)))
            self.uv.append((.5, .5))
            for i in range(sides):
                left, right = ring + i, ring + (i + 1) % sides
                self.faces.append((center, right, left) if down else (center, left, right))
                self.material_indices.append(material)

    def tube(self, path, radii, material, sides=7):
        if material == self.materials.get('Stems', (-1,))[0] and path[0].z == 0:
            # Exposed stems end at the inside base, above the solid glass.
            path = [Vector((point.x, point.y, max(point.z, FLOOR_MM + 1))) for point in path]
        super().tube(path, radii, material, sides)


def add_variant(path, variant_name, material_name):
    raw = path.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    model = json.loads(raw[20:20 + size])
    binary = raw[20 + size:]
    material = next(i for i, item in enumerate(model['materials']) if item['name'] == material_name)
    extension = 'KHR_materials_variants'
    model.setdefault('extensionsUsed', []).append(extension)
    model.setdefault('extensions', {})[extension] = {'variants': [{'name': variant_name}]}
    for mesh in model['meshes']:
        for primitive in mesh['primitives']:
            if primitive.get('material') == material:
                primitive.setdefault('extensions', {})[extension] = {
                    'mappings': [{'material': material, 'variants': [0]}],
                }
    data = json.dumps(model, separators=(',', ':')).encode()
    data += b' ' * (-len(data) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 20 + len(data) + len(binary), len(data), b'JSON')
    path.write_bytes(header + data + binary)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    index, recipe = next((i, r) for i, r in enumerate(SOURCE['RECIPES']) if r[0] == 'calla')
    output = SOURCE['PUBLIC'] / 'studio-flowers-calla-clear-glass.glb'
    with TemporaryDirectory() as textures:
        arrangement = ClearVaseArrangement(1029 + index, Path(textures))
        arrangement.grow(recipe)
        arrangement.build()
        bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_animations=False)
    add_variant(output, VARIANT, GLASS)

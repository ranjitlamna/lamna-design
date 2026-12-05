"""Grout masks tile relief without changing the joint shoulder or timber."""
from pathlib import Path
import runpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
base = {'color': '#ece7df', 'tileWidth': 600, 'tileHeight': 300, 'grout': 3}
for surface in ('ceramic', 'white-marble', 'grey-marble'):
    build = lambda grout: worker['tile_surface_material']({**base, 'surfaceMaterial': surface, 'grout': grout})
    for gap in (0, 3):
        nodes = build(gap).node_tree.nodes
        bumps = sorted((n for n in nodes if n.bl_idname == 'ShaderNodeBump'),
                       key=lambda n: n.inputs['Distance'].default_value)
        assert len(bumps) == (2 if gap else 1)
        strength = bumps[0].inputs['Strength']
        assert strength.is_linked == bool(gap)
        if gap:
            mask = strength.links[0].from_node
            assert mask.operation == 'MULTIPLY'
            assert abs(mask.inputs[1].default_value - .35) < 1e-6
            shoulder = mask.inputs[0].links[0].from_node
            assert shoulder.bl_idname == 'ShaderNodeMapRange'
            assert bumps[1].inputs['Height'].links[0].from_node == shoulder
            assert bumps[1].inputs['Normal'].links[0].from_node == bumps[0]

wood = worker['tile_surface_material']({**base, 'surfaceMaterial': 'natural-oak', 'pattern': 'running-bond'})
assert sum(n.bl_idname == 'ShaderNodeBump' for n in wood.node_tree.nodes) == 1
assert sum(n.bl_idname == 'ShaderNodeNormalMap' for n in wood.node_tree.nodes) == 1
print('Ceramic/stone grout isolation, butted tile and timber verified')

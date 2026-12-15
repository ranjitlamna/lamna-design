"""Grout masks tile relief without changing the joint shoulder or timber."""
from pathlib import Path
import runpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
base = {'color': '#ece7df', 'tileWidth': 600, 'tileHeight': 300, 'grout': 3}
for surface in ('ceramic', 'white-marble', 'grey-marble', 'beige-travertine', 'concrete-paver'):
    build = lambda grout: worker['tile_surface_material']({**base, 'surfaceMaterial': surface, 'grout': grout})
    for gap in (0, 3):
        nodes = build(gap).node_tree.nodes
        bumps = sorted((n for n in nodes if n.bl_idname == 'ShaderNodeBump'),
                       key=lambda n: n.inputs['Distance'].default_value)
        assert len(bumps) == (2 if gap else 1)
        finish_bump = bumps[-1] if surface == 'concrete-paver' else bumps[0]
        if surface == 'beige-travertine':
            scan = finish_bump.inputs['Height'].links[0].from_node
            assert scan.image.name.startswith('travertine-recovered-height.png')
            assert scan.image.colorspace_settings.name == 'Non-Color'
            assert abs(finish_bump.inputs['Distance'].default_value - .000133) < 1e-9
            physical_uv = scan.inputs['Vector'].links[0].from_node
            horizontal_scale = physical_uv.inputs['X'].links[0].from_node.inputs[1].default_value
            assert abs(horizontal_scale - (base['tileWidth'] + gap) / 1200) < 1e-6
        if surface == 'concrete-paver':
            scan = finish_bump.inputs['Height'].links[0].from_node
            assert scan.image.name.startswith('ceiling-cast-concrete.png')
            assert scan.image.colorspace_settings.name == 'sRGB'
            plan = scan.inputs['Vector'].links[0].from_node
            assert tuple(plan.inputs[1].default_value) == (.25, -.25, 0)
            assert plan.inputs[0].links[0].from_socket.name == 'Position'
        strength = finish_bump.inputs['Strength']
        assert strength.is_linked == bool(gap)
        if gap:
            mask = strength.links[0].from_node
            assert mask.operation == 'MULTIPLY'
            expected_strength = 1 if surface == 'beige-travertine' else .35
            assert abs(mask.inputs[1].default_value - expected_strength) < 1e-6
            shoulder = mask.inputs[0].links[0].from_node
            assert shoulder.bl_idname == 'ShaderNodeMapRange'
            joint_bump = next(node for node in bumps if node != finish_bump)
            assert joint_bump.inputs['Height'].links[0].from_node == shoulder
            assert joint_bump.inputs['Normal'].links[0].from_node == finish_bump

polished = worker['tile_surface_material']({
    **base, 'surfaceMaterial': 'beige-travertine', 'finish': 'polished', 'grout': 0,
})
polished_relief = next(node for node in polished.node_tree.nodes if node.type == 'BUMP')
assert abs(polished_relief.inputs['Strength'].default_value - .4) < 1e-6


wood = worker['tile_surface_material']({**base, 'surfaceMaterial': 'natural-oak', 'pattern': 'running-bond'})
assert sum(n.bl_idname == 'ShaderNodeBump' for n in wood.node_tree.nodes) == 1
assert sum(n.bl_idname == 'ShaderNodeNormalMap' for n in wood.node_tree.nodes) == 1
finish = wood.node_tree.nodes.get('Principled BSDF')
bounded = finish.inputs['Base Color'].links[0].from_node
assert bounded.operation == 'SCALE'
grout = bounded.inputs[0].links[0].from_node
assert grout.type == 'MIX_RGB'
stain = grout.inputs[2].links[0].from_node
board = stain.inputs[2].links[0].from_node
normalized = board.inputs[0].links[0].from_node
scan = normalized.inputs[0].links[0].from_node
assert board.operation == 'SCALE' and normalized.operation == 'DIVIDE'
assert scan.type == 'TEX_IMAGE' and scan.image.name == 'oak-color.jpg'
assert scan.image.colorspace_settings.name == 'sRGB'
assert max(abs(a - b) for a, b in zip(stain.inputs[1].default_value,
                                      worker['hex_to_rgba'](base['color']))) < 1e-6
print('Ceramic/stone grout isolation, butted tile and timber verified')

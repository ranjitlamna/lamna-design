"""Verify that Cycles applies sky colour without a separate backdrop."""
from pathlib import Path
import runpy

import bpy


worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
bpy.context.scene.render.engine = 'CYCLES'

for colour in (0, 25, 100):
    worker['configure_world']({'lighting': {
        'hdri': 'park.hdr', 'skyColorPercent': colour, 'hdriStrength': 2,
    }})
    tree = bpy.context.scene.world.node_tree
    sky = tree.nodes.get('World Output').inputs['Surface'].links[0].from_node
    assert sky.type == 'BACKGROUND'
    assert sky.inputs['Strength'].default_value == 2
    source = sky.inputs['Color'].links[0].from_node
    if colour == 100:
        assert source.type == 'TEX_ENVIRONMENT'
        continue
    assert source.type == 'MIX_RGB'
    assert source.inputs[0].default_value == colour / 100
    luminance = source.inputs[1].links[0].from_node
    panorama = source.inputs[2].links[0].from_node
    assert luminance.type == 'RGBTOBW'
    assert panorama.type == 'TEX_ENVIRONMENT'
    assert luminance.inputs[0].links[0].from_node == panorama

"""A six-mm frosted pane applies the nominal loss once over both interfaces."""
import math
from pathlib import Path
import runpy

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
for engine, power in (('CYCLES', .5), ('BLENDER_EEVEE', 1)):
    worker['reset_scene']()
    bpy.context.scene.render.engine = engine
    mat = worker['window_glazing']('frosted')
    nodes = mat.node_tree.nodes
    optical = nodes.get('Principled BSDF')
    assert math.isclose(optical.inputs['Roughness'].default_value, .46, abs_tol=1e-6)
    assert optical.inputs['Transmission Weight'].default_value == 1
    passes = sorted(n.inputs['Color'].default_value[0] for n in nodes if n.type == 'BSDF_TRANSPARENT')
    assert len(passes) == 2
    assert all(math.isclose(a, b**power, abs_tol=1e-6) for a, b in zip(passes, (.42, .94)))
    glass = worker['window_glazing']('clear')
    transparent = next(n for n in glass.node_tree.nodes if n.type == 'BSDF_TRANSPARENT')
    assert tuple(transparent.inputs['Color'].default_value) == (1., 1., 1., 1.)
print('Frosted pane optical path, Cycles transmission and preview policy verified.')

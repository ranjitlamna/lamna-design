"""Lighting Proof uses the final's light transport without its sample budget."""
import os
from pathlib import Path
import runpy

import bpy

configure = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))['configure_render']
os.environ['BLENDER_USE_CYCLES'] = '1'
os.environ['BLENDER_CYCLES_DEVICE'] = 'CPU'
s = bpy.context.scene
transport = {'max_bounces': 16, 'diffuse_bounces': 8, 'glossy_bounces': 8, 'transparent_max_bounces': 16,
             'sample_clamp_indirect': 32}
for kind, detail, proof, expected in (
    ('still_fhd', False, True, 12), ('still_fhd', False, False, 128),
    ('still_fhd', True, True, 256), ('panorama_360', False, True, 96),
):
    defaults = {name: s.cycles.bl_rna.properties[name].default for name in transport}
    for name, value in defaults.items():
        setattr(s.cycles, name, value)
    s.cycles.tile_size = s.cycles.bl_rna.properties['tile_size'].default
    configure(kind, '//unused.png', cycles_detail=detail, cycles_proof=proof)
    assert s.render.engine == 'CYCLES' and s.cycles.samples == expected
    assert s.cycles.use_denoising
    expected_transport = transport if kind != 'panorama_360' and (detail or proof) else defaults
    assert {name: getattr(s.cycles, name) for name in transport} == expected_transport
    assert s.cycles.use_adaptive_sampling != detail
    if detail:
        assert s.cycles.use_auto_tile and s.cycles.tile_size == 512
    else:
        assert s.cycles.tile_size == s.cycles.bl_rna.properties['tile_size'].default
    if kind == 'still_fhd':
        assert (s.render.resolution_x, s.render.resolution_y) == (1920, 1080)
os.environ['BLENDER_USE_CYCLES'] = '0'
configure('still_hd', '//unused.png', cycles_proof=True)
assert s.render.engine != 'CYCLES'
print('PASS: proof, standard, high-detail precedence, panorama and EEVEE isolation')

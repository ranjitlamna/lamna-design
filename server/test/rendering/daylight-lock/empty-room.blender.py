"""A physical daylight preview must not install an unrequested room light."""
from pathlib import Path
import runpy
import bpy

native = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))
preview = 'BLENDER_EEVEE' if bpy.app.version >= (5, 0, 0) else 'BLENDER_EEVEE_NEXT'


def fallback_count(engine, lighting, room=None):
    native['reset_scene']()
    bpy.context.scene.render.engine = engine
    native['add_default_lighting_if_empty']({'rooms': [room or {}], 'lighting': lighting}, 4, 3, 2.7)
    return sum(obj.type == 'LIGHT' for obj in bpy.context.scene.objects)


for engine in ('CYCLES', preview):
    assert fallback_count(engine, {}) == 1, 'ordinary empty-room preview lost its default light'
    for output in (0, 100):
        assert fallback_count(engine, {'physicalWindowLight': True, 'fixtureOutputPercent': output}) == 0, (engine, output)
    assert fallback_count(engine, {}, {'hasAuthoredFixtures': True}) == 0, 'switched-off fixture layout is not empty'
    assert fallback_count(engine, {}, {'furniture': [{'parts': [{'lightBulb': {'lumens': 450}}]}]}) == 0
print('PASS: physical daylight does not invent a fixture; ordinary empty-room default preserved')

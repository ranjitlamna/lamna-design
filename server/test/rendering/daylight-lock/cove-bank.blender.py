"""Per-edge cove photometry must reach the visible, light-emitting surface."""
from pathlib import Path
import math
import runpy
import bpy

r = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))
r['reset_scene']()
points = [(0, 0), (3200, 0), (3200, 2500), (2000, 3100), (0, 2700)]
edges = []
for i, (x, y) in enumerate(points):
    x1, y1 = points[(i + 1) % len(points)]
    edges.append(dict(x=(x+x1)/2, y=(y+y1)/2, length=math.hypot(x1-x, y1-y),
                      angle=math.atan2(y1-y, x1-x), fixtureId=str(i)))
del edges[-1]['fixtureId']
ceiling = dict(height=2250, color='#ffffff', polygon=[dict(x=x, y=y) for x, y in points],
               fixtures=[], cove=edges, coveColor='#fff8e7', coveHeight=80)
lights = [dict(id='0', power=1.4), dict(id='1', power=2), dict(id='2', power=1.4, on=False)]
r['add_false_ceiling'](ceiling, .5, lights=lights, overrides={'1': 25})
for i, expected in enumerate([.7, .25, 0, 0, .7]):
    obj = bpy.data.objects['Cove strip' if not i else f'Cove strip.{i:03}']
    value = obj.data.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value
    assert math.isclose(value, expected, abs_tol=1e-6), (i, value, expected)
print('PASS: nominal output, rated power, bank and individual dimmer, missing/off and unlinked legacy strip')

# A generated stock beam is distributed over the strip, not emitted inside its housing.
edge = edges[2]
lamp = dict(kind='cove', ies='cove-strip', id=edge['fixtureId'], x=edge['x'], z=edge['y'],
            y=ceiling['height'], size=edge['length']/1000, power=1.4, color='#ffa757',
            normalizeLuminousOutput=True, beamDeg=95)
for change in [dict(iesText='user supplied'), dict(housing={'style':'linear'}),
               dict(aim={'x':1}), dict(x=lamp['x']+10), dict(ies='wall-wash')]:
    assert not r['default_cove_aperture'](edge, {**lamp, **change}, ceiling['height'])
handled = r['add_false_ceiling'](ceiling, .5, lights=[lamp], overrides={lamp['id']:25}, physical_coves=True)
assert handled == {lamp['id']}
sources = [bpy.data.objects['Cove aperture '+lamp['id']+' '+k] for k in ('base', 'left', 'right')]
emitter = sources[0]
assert emitter.data.shape == 'RECTANGLE' and emitter.data.type == 'AREA'
material = next(o.data.materials[0] for o in bpy.data.objects if o.name.startswith('Cove strip')
                and o.data.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].is_linked)
radiance = material.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].links[0].from_node.inputs[1].default_value
emitting_area = sum(o.data.size*o.data.size_y for o in sources)
assert math.isclose(radiance * math.pi * emitting_area, sum(o.data.energy for o in sources), rel_tol=1e-5)
for actual, expected in [(emitter.data.size, lamp['size']), (emitter.data.size_y, .02),
                         (emitter.rotation_euler.z, -edge['angle']), (emitter.data.spread, math.radians(95)),
                         (emitter.location.z, 2.25-.08-.002),
                         (sum(o.data['lamna_white_balance_weight'] for o in sources), 1.4*.5*.25),
                         (sources[1].rotation_euler.x, math.pi/2), (sources[2].rotation_euler.x, -math.pi/2),
                         (sources[1].data.size_y, .08), (sources[2].data.size_y, .08)]:
    assert math.isclose(actual, expected, abs_tol=1e-6), (actual, expected)
assert r['add_false_ceiling'](ceiling, lights=[lamp], physical_coves=False) == set()
r['add_false_ceiling'](ceiling, lights=[{**lamp,'on':False}], physical_coves=True)
assert len([o for o in bpy.data.objects if o.name.startswith('Cove aperture')]) == 3
print('PASS: three exposed faces share one rated output; position, beam, yaw, custom optics, aim, off and preview guards')

r['reset_scene']()
tinted = {**ceiling, 'coveColor': '#b5935a'}
r['add_false_ceiling'](tinted, .5, lights=[lamp], overrides={lamp['id']:25}, physical_coves=True)
sources = [bpy.data.objects['Cove aperture '+lamp['id']+' '+k].data for k in ('base', 'left', 'right')]
rgb = tuple(a * b for a, b in zip(r['fixture_rgb'](lamp['color']), r['hex_to_rgba'](tinted['coveColor'])))
material = next(o.data.materials[0] for o in bpy.data.objects if o.name.startswith('Cove strip')
                and o.data.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].is_linked)
shader = material.node_tree.nodes.get('Principled BSDF')
for actual, expected in zip(shader.inputs['Emission Color'].default_value, (*rgb, 1)):
    assert math.isclose(actual, expected, abs_tol=1e-6), (actual, expected)
luminance = sum(channel * weight for channel, weight in zip(rgb, (.2126, .7152, .0722)))
radiant_watts = sum(light.energy for light in sources)
assert math.isclose(radiant_watts * luminance, lamp['power'] * .5 * .25, abs_tol=1e-6)
radiance = shader.inputs['Emission Strength'].links[0].from_node.inputs[1].default_value
assert math.isclose(radiance * math.pi * sum(light.size * light.size_y for light in sources),
                    radiant_watts, rel_tol=1e-6)
print('PASS: the exposed diffuser and its apertures agree after photometric tint compensation')

r['reset_scene']()
concealed = {**ceiling, 'concealedCove': {'trayThicknessMm': 18, 'emitterOffsetMm': 23}}
handled = r['add_false_ceiling'](concealed, .5, lights=[lamp], overrides={lamp['id']:25})
assert handled == {lamp['id']}
emitter = bpy.data.objects['Concealed cove '+lamp['id']]
assert emitter.data.type == 'AREA' and emitter.data.shape == 'RECTANGLE'
assert not any(obj.name.startswith(('Cove strip', 'Cove aperture')) for obj in bpy.data.objects)
for actual, expected in [(emitter.location.z, 2.273), (emitter.rotation_euler.x, math.pi),
                         (emitter.data.size, lamp['size']), (emitter.data.spread, math.radians(95)),
                         (emitter.data['lamna_white_balance_weight'], 1.4*.5*.25),
                         (bpy.data.objects['False ceiling'].modifiers[0].thickness, .018)]:
    assert math.isclose(actual, expected, abs_tol=1e-6), (actual, expected)
for tint in ('#ffffff', '#b5935a'):
    for calibrated in (True, False):
        r['reset_scene']()
        fixture = {**lamp, 'normalizeLuminousOutput': calibrated}
        r['add_false_ceiling']({**concealed, 'coveColor': tint}, .5, lights=[fixture],
                               overrides={lamp['id']:25})
        light = bpy.data.objects['Concealed cove '+lamp['id']].data
        color = tuple(a * b for a, b in zip(r['fixture_rgb'](fixture['color']), r['hex_to_rgba'](tint)))
        for actual, expected in zip(light.color, color):
            assert math.isclose(actual, expected, abs_tol=1e-6), (actual, expected)
        luminance = sum(channel * weight for channel, weight in zip(light.color, (.2126, .7152, .0722)))
        assert luminance > .05
        power = lamp['power'] * .5 * .25
        assert math.isclose(light.energy * luminance if calibrated else light.energy, power, abs_tol=1e-6)
r['reset_scene']()
assert r['add_false_ceiling'](concealed, lights=[{**lamp, 'on':False}]) == {lamp['id']}
assert not any(obj.type == 'LIGHT' for obj in bpy.data.objects)
print('PASS: concealed stock source points up at rated output and switches off without exposing the strip')

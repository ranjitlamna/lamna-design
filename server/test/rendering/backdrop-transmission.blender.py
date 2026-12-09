"""Changing the view outside must not relight diffuse transmissive material."""

from pathlib import Path
import runpy
import tempfile

import bpy
import numpy as np

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))


def render(path, surface, backdrop_ev, backdrop='park.hdr'):
    worker['reset_scene']()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.render.resolution_x = scene.render.resolution_y = 64
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    scene.render.filepath = str(path)
    worker['configure_world']({'lighting': {'timeOfDay': 'noon', 'hdriStrength': .6,
        'backdropHdri': backdrop, 'backdropExposure': backdrop_ev, 'backdropReflections': False,
        'sun': {'strength': 0}}})

    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location.z = 2
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 2
    bpy.ops.mesh.primitive_plane_add(size=1.3)
    material = bpy.data.materials.new(surface)
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.new(surface)
    if surface == 'ShaderNodeBsdfRefraction':
        shader.inputs['Roughness'].default_value = 0
    tree.links.new(shader.outputs[0], tree.nodes.get('Material Output').inputs['Surface'])
    bpy.context.object.data.materials.append(material)
    bpy.ops.render.render(write_still=True)
    data = np.asarray(bpy.data.images.load(str(path)).pixels[:]).reshape(64, 64, 4)
    return data[20:44, 20:44, :3].mean(), data[:6, :6, :3].mean()


with tempfile.TemporaryDirectory() as directory:
    for key, surface in [('fabric', 'ShaderNodeBsdfTranslucent'), ('glass', 'ShaderNodeBsdfRefraction')]:
        low, high = [render(Path(directory) / f'{key}-{ev}.exr', surface, ev) for ev in (-3, 4)]
        assert high[1] > low[1] * 100, (key, low, high)
        if key == 'fabric':
            assert low[0] > .2 and abs(high[0] - low[0]) < .005, (key, low, high)
        else:
            assert high[0] > low[0] * 100, (key, low, high)

    park, garden = [
        render(Path(directory) / f'{i}.exr', 'ShaderNodeBsdfTranslucent', 1, backdrop)
        for i, backdrop in enumerate(('park.hdr', 'suburban-garden.hdr'))
    ]
    assert abs(park[0] - garden[0]) < .005, (park, garden)
    assert abs(park[1] - garden[1]) > .001, (park, garden)


print('Backdrop remains visible through optical glass; diffuse transmission uses the lighting sky.')

"""An identical view of a cabinet's press texture must survive its rotation."""
import math
from pathlib import Path
import runpy
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

w = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
w['reset_scene']()
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.use_denoising = False
scene.render.resolution_x = 112
scene.render.resolution_y = 112
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'
camera = bpy.data.objects.new('Press sample camera', bpy.data.cameras.new('Press sample camera'))
bpy.context.collection.objects.link(camera)
camera.data.type = 'ORTHO'
camera.data.ortho_scale = .25
scene.camera = camera

with tempfile.TemporaryDirectory() as directory:
    def capture(angle, index, side):
        yaw = Matrix.Rotation(-angle, 3, 'Z')
        if side == 'raised':
            plane = [yaw @ Vector((x, -.009, z)) for x, z in ((-.31,-.36),(.31,-.36),(.31,.36),(-.31,.36))]
            positions = [v for point in plane for v in (point.x, point.z, -point.y)]
            obj = w['add_custom_body']('Raised press stock', dict(
                geometry=dict(positions=positions, index=[0,1,2,0,2,3]), roughness=.55,
                surfaceRelief='hpl-suede', pressFrameYaw=math.degrees(angle)), (0, 0, .36))
            mat = obj.data.materials[0]
        else:
            inner = dict(index=4, name='Suede reverse', color='#ffffff', roughness=.55,
                         surfaceRelief='hpl-suede') if side == 'inner' else None
            obj = w['add_box']('Press stock', (.62, .018, .72), (0, 0, .36), angle,
                               inner_face=inner, surface_relief=None if inner else 'hpl-suede')
            mat = obj.data.materials[1 if inner else 0]
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        if not nodes.get('Press witness emission'):
            material_output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
            bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
            source = bsdf.inputs['Roughness'].links[0].from_socket
            witness = nodes.new('ShaderNodeEmission')
            witness.name = 'Press witness emission'
            links.new(source, witness.inputs['Color'])
            links.new(witness.outputs[0], material_output.inputs['Surface'])
        centre = Vector((0, 0, .36))
        camera.location = centre + yaw @ Vector((0, -1.5, 0))
        camera.rotation_euler = (centre - camera.location).to_track_quat('-Z', 'Y').to_euler()
        render_path = Path(directory) / f'press-{side}-{index}.exr'
        scene.render.filepath = str(render_path)
        bpy.ops.render.render(write_still=True)
        result = bpy.data.images.load(str(render_path))
        pixels = np.empty(len(result.pixels), dtype=np.float32)
        result.pixels.foreach_get(pixels)
        bpy.data.images.remove(result)
        bpy.data.objects.remove(obj, do_unlink=True)
        return pixels.reshape(-1, 4)[:, 0]

    for side in ('outer', 'inner', 'raised'):
        reference = capture(0, 0, side)
        assert np.std(reference) > .005, f'The probe must see the {side} patterned surface.'
        for i, degrees in enumerate((45, 90, 180), start=1):
            other = capture(math.radians(degrees), i, side)
            mean_error = np.mean(np.abs(other - reference))
            print(f'{side} press frame at {degrees} degrees: mean error {mean_error:.7f}', flush=True)
            assert mean_error < .0005, f'Cabinet rotation changed the press texture: {mean_error:.7f}'

"""Check the material frame used by procedurally shaded quartz returns."""
from pathlib import Path
import runpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
worker['reset_scene']()


def quartz_frame(*, uv, rotation=0, repeat=(1000, 1000), top=.93):
    material = worker['make_pbr_material']('Quartz', '#eeeeee', finish='engineered-quartz',
        plan_mapping=True, panel_uv=uv, plan_rotation=rotation, plan_repeat=repeat, slab_top=top)
    noise = next(node for node in material.node_tree.nodes if node.bl_idname == 'ShaderNodeTexNoise')
    assert noise.inputs['Scale'].default_value == 510
    assert {link.to_node.bl_idname for link in noise.outputs['Fac'].links} == {
        'ShaderNodeMapRange', 'ShaderNodeBump', 'ShaderNodeValToRGB',
    }
    return noise.inputs['Vector'].links[0]


for rotation, repeat in ((28, (700, 1100)), (-33, (1350, 680)), (0, (1000, 680)), (28, (1000, 1000))):
    link = quartz_frame(uv=True, rotation=rotation, repeat=repeat)
    frame = link.from_node
    assert frame.bl_idname == 'ShaderNodeVectorMath' and frame.operation == 'MULTIPLY_ADD'
    assert tuple(frame.inputs[1].default_value) == (1, -1, 0)
    assert abs(frame.inputs[2].default_value[2] - .93) < 1e-6
    source = frame.inputs[0].links[0]
    assert source.from_node.bl_idname == 'ShaderNodeTexCoord' and source.from_socket.name == 'UV'

assert quartz_frame(uv=True).from_socket.name == 'Position'
assert quartz_frame(uv=False, rotation=28).from_node.inputs['Vector'].links[0].from_socket.name == 'Position'
print('Passed: explicit quartz finish follows the ogee UVs; stock and non-ogee keep volumetric grain.')

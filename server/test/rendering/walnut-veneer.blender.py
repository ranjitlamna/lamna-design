"""Verify walnut maps, metre-scale grain and stock sheen on panel boxes."""
from math import cos, isclose, pi, sin
from pathlib import Path
import runpy

from mathutils import Matrix

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))


def walnut_panel(width, height, yaw=0):
    panel = worker['add_box']('Walnut panel', (width, .018, height), (1, 2, 1.4),
                              rotation_z=yaw, color='#795641', roughness=.36,
                              finish='Walnut Veneer', cabinet_front=True)
    nodes = panel.data.materials[0].node_tree.nodes
    images = {node.image.name: node for node in nodes if node.type == 'TEX_IMAGE'}
    assert set(images) == {'walnut-veneer-color.jpg', 'walnut-veneer-roughness.jpg', 'walnut-veneer-normal.jpg'}
    assert images['walnut-veneer-color.jpg'].image.colorspace_settings.name == 'sRGB'
    for name in ('walnut-veneer-roughness.jpg', 'walnut-veneer-normal.jpg'):
        assert images[name].image.colorspace_settings.name == 'Non-Color'
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    assert shader.inputs['Base Color'].links[0].from_node == images['walnut-veneer-color.jpg']
    roughness = shader.inputs['Roughness'].links[0].from_node
    assert isclose(roughness.inputs[1].default_value, .36 - 147 / 255, abs_tol=1e-6)
    assert shader.inputs['Normal'].links[0].from_node.type == 'NORMAL_MAP'
    uv = panel.data.uv_layers.active
    # Locate the front using its expected normal after the applied yaw.
    front_axis = (0, -1, 0) if yaw == 0 else (-1, 0, 0)
    face = max(panel.data.polygons, key=lambda poly: sum(a * b for a, b in zip(poly.normal, front_axis)))
    values = [uv.data[index].uv.y for index in face.loop_indices]
    assert isclose(max(values) - min(values), max(width, height) / 1.8, abs_tol=1e-6)


def run_edge_uv(panel, yaw, face_sign, edge_x):
    local = Matrix.Rotation(yaw, 3, 'Z')
    mesh = panel.data
    face, = [face for face in mesh.polygons if abs((local @ face.normal).y - face_sign) < 1e-6]
    layer = mesh.uv_layers.active.data
    corners = []
    for index in face.loop_indices:
        vertex = local @ mesh.vertices[mesh.loops[index].vertex_index].co
        if abs(vertex.x - edge_x) < 1e-6:
            corners.append((vertex.z, tuple(layer[index].uv)))
    assert len(corners) == 2
    return sorted(corners)


def check_adjacent_veneer(finish, yaw):
    width, height = .6, 1.2
    left = (2.35, 1.17, .85)
    right = (left[0] + width * cos(yaw), left[1] + width * sin(yaw), left[2])
    panels = [worker['add_box'](finish, (width, .018, height), position,
        rotation_z=yaw, finish=finish, cabinet_front=True) for position in (left, right)]
    for face_sign in (-1, 1):
        front_edge = run_edge_uv(panels[0], yaw, face_sign, width / 2)
        next_edge = run_edge_uv(panels[1], yaw, face_sign, -width / 2)
        for (_, first_uv), (_, next_uv) in zip(front_edge, next_edge):
            assert all(isclose(a, b, abs_tol=1e-6) for a, b in zip(first_uv, next_uv)), (
                finish, yaw, face_sign, first_uv, next_uv)


for stock_finish in ('Natural Oak', 'Long Grain Oak Veneer', 'Walnut Veneer'):
    for angle in (0, pi / 2, pi, 3 * pi / 2):
        check_adjacent_veneer(stock_finish, angle)


walnut_panel(.45, 1.2)
walnut_panel(1.2, .45, pi / 2)
laminate = worker['add_box']('Printed walnut', (.5, .018, .8), (0, 0, 0),
                             finish='Walnut Veneer', laminate_master_id=42)
assert not any(node.type == 'TEX_IMAGE' for node in laminate.data.materials[0].node_tree.nodes)
print('Walnut veneer colour, roughness, normals and rotated metre-scale grain verified.')

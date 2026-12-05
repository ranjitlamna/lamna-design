"""Check that a missing supplier photo never substitutes procedural stock grain."""
from pathlib import Path
import runpy

root = Path(__file__).resolve().parents[2]
worker = runpy.run_path(str(root / 'scripts' / 'blender-render.py'))


def bsdf(material):
    return next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')


add_box = worker['add_box']
missing = add_box('Missing catalogue', (.6, .018, .72), (0, 0, .8), color='#c69c6d',
    finish='Celtic Oak', laminate_master_id=150, cabinet_front=True, surface_relief='hpl-suede',
    inner_face={'index': 5, 'id': 151, 'name': 'Natural Oak', 'color': '#c69c6d'})
for material in list(missing.data.materials)[:2]:
    assert not bsdf(material).inputs['Base Color'].is_linked, material.name
assert bsdf(missing.data.materials[0]).inputs['Normal'].is_linked

stock = add_box('Actual veneer', (.6, .018, .72), (1, 0, .8), finish='Natural Oak', cabinet_front=True)
assert bsdf(stock.data.materials[0]).inputs['Base Color'].is_linked

photo = str(root / 'scripts' / 'surfaces' / 'oak-front-color.jpg')
supplied = add_box('Supplier photograph present', (.6, .018, .72), (2, 0, .8),
    albedo=photo, finish='Celtic Oak', laminate_master_id=150, cabinet_front=True)
assert bsdf(supplied.data.materials[0]).inputs['Base Color'].links[0].from_node.image.filepath == photo

raised = worker['add_custom_body']('Raised catalogue face', {'laminateMasterId': 150, 'cabinetFront': True,
    'materialName': 'Natural Oak', 'geometry': {'positions': [0, 0, 0, 10, 0, 0, 10, 10, 0], 'index': [0, 1, 2]}},
    (0, 0, 1))
assert not bsdf(raised.data.materials[0]).inputs['Base Color'].is_linked
print('Verified supplier front, back, raised detail, loaded photo, and non-catalogue veneer.')

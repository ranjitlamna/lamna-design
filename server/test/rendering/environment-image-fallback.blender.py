"""An invalid HDRI override must not replace a decodable environment."""
import os
from pathlib import Path
import runpy
import tempfile

import bpy

server = Path(__file__).resolve().parents[2]
renderer = server / 'scripts/blender-render.py'
worker = runpy.run_path(str(renderer))
bundled = server.parent / 'web/public/lighting/night.hdr'
override_key = 'HDRI_DIR'
previous = os.environ.get(override_key)
try:
    with tempfile.TemporaryDirectory() as folder:
        override = Path(folder) / bundled.name
        with bundled.open('rb') as source:
            override.write_bytes(source.read(128))
        os.environ[override_key] = folder
        for backdrop in (False, True):
            loaded = worker['load_environment_image'](bundled.name, backdrop=backdrop)
            assert loaded is not None
            assert loaded.has_data and all(loaded.size)
            assert Path(loaded.filepath).resolve() != override.resolve()
        assert all(Path(image.filepath).resolve() != override.resolve()
                   for image in bpy.data.images)
        override.write_bytes(bundled.read_bytes())
        loaded = worker['load_environment_image'](bundled.name, backdrop=True)
        assert loaded.has_data and Path(loaded.filepath).resolve() == override.resolve()
finally:
    if previous is None:
        os.environ.pop(override_key, None)
    else:
        os.environ[override_key] = previous
print('Verified decodable environment fallback for room lighting and the backdrop.')

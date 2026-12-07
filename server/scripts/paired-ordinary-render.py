"""Local executor for a pinned ordinary benchmark with exclusive CPU ownership."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
from zipfile import ZipFile


NATIVE_WORKER = 'server/scripts/blender-render.py'
OUTPUT_FORMAT = {'kind': 'still_hd', 'format': 'landscape', 'width': 1280, 'height': 720,
                 'samples': 256, 'adaptiveSampling': False, 'requireGpu': True}
GPU_ENTRY = '''from pathlib import Path
import runpy

import bpy

original = Path(__file__).parent / 'server/scripts/blender-render.py'
worker = runpy.run_path(str(original))
configure = worker['configure_render']

def gpu_only(*args, **kwargs):
    configure(*args, **kwargs)
    scene = bpy.context.scene
    if scene.render.engine != 'CYCLES' or scene.cycles.device != 'GPU':
        raise RuntimeError('Ordinary GPU benchmark refuses CPU fallback before rendering')

worker['main'].__globals__['configure_render'] = gpu_only
worker['main']()
'''


def checksum(data):
    return hashlib.sha256(data).hexdigest()


def pinned_archive_bytes(archive, expected_bundle):
    data = archive.read_bytes()
    if checksum(data) != expected_bundle:
        raise ValueError('Ordinary benchmark archive checksum mismatch')
    return data


def ordinary_reference_pins(archive, expected_bundle, case):
    with ZipFile(io.BytesIO(pinned_archive_bytes(archive, expected_bundle))) as bundle:
        manifest = json.loads(bundle.read('manifest.json'))
    entry = manifest['scenes'][case]
    return {'workerSha256': manifest['workerSha256'], 'portableSceneSha256': entry['portableSha256'],
            'sourceSceneSha256': entry['sourceSha256']}


def restore_portable(value, paths):
    if isinstance(value, dict):
        return {restore_portable(key, paths): restore_portable(item, paths) for key, item in value.items()}
    if isinstance(value, list):
        return [restore_portable(item, paths) for item in value]
    if isinstance(value, str) and value.startswith('bundle:'):
        return str(paths[value.removeprefix('bundle:')])
    return value


def stage_native_inputs(archive, expected_bundle, case, directory):
    archive_bytes = pinned_archive_bytes(archive, expected_bundle)
    root = directory.resolve()
    with ZipFile(io.BytesIO(archive_bytes)) as bundle:
        manifest = json.loads(bundle.read('manifest.json'))
        files = manifest['files']
        if manifest['render'] != OUTPUT_FORMAT or case not in manifest['scenes']:
            raise ValueError('Unrecognized ordinary High Detail benchmark')
        members = bundle.namelist()
        if len(members) != len(files) + 1 or set(members) != {'manifest.json', *files}:
            raise ValueError('Unexpected archive members')
        paths = {}
        for name, expected in files.items():
            file = (root / name).resolve()
            if not file.is_relative_to(root) or file == root or file in paths.values():
                raise ValueError('Invalid ordinary archive path')
            data = bundle.read(name)
            if checksum(data) != expected:
                raise ValueError('Ordinary archive member checksum mismatch')
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
            paths[name] = file
        entry = manifest['scenes'][case]
        scene_asset = f'scenes/{case}.json'
        if files[scene_asset] != entry['portableSha256'] or files[NATIVE_WORKER] != manifest['workerSha256']:
            raise ValueError('Worker or scene does not match the benchmark lock')
        scene = restore_portable(json.loads(paths[scene_asset].read_bytes()), paths)
        if not scene['lighting'].get('cyclesDetail') or not scene.get('camera'):
            raise ValueError('Saved camera or High Detail flag missing')
        resolved = json.dumps(scene, ensure_ascii=False).encode()
        source = root / 'resolved-input.json'
        with source.open('xb') as stream:
            stream.write(resolved)
    return paths[NATIVE_WORKER], source, {
        'workerSha256': manifest['workerSha256'], 'portableSceneSha256': entry['portableSha256'],
        'sourceSceneSha256': entry['sourceSha256'], 'resolvedSceneSha256': checksum(resolved),
    }


def run_ordinary_cpu(ownership, job_id, case, archive, bundle_sha256, blender, output, verify_png,
                     run=subprocess.run):
    """Render only after acquiring the journal's one-shot ordinary CPU claim."""
    with tempfile.TemporaryDirectory() as staged:
        worker, scene, pins = stage_native_inputs(archive, bundle_sha256, case, Path(staged))
        ownership.begin_cpu(job_id, case, bundle_sha256)
        began = time.monotonic()
        receipt = {'requestId': job_id, 'case': case, 'compute': 'cycles-cpu', 'route': 'lenovo-ordinary-backup',
                   'bundleSha256': bundle_sha256, 'status': 'failed', **pins,
                   'settings': {**OUTPUT_FORMAT, 'requireGpu': False, 'threads': 6}}
        try:
            output.mkdir(parents=True, exist_ok=False)
        except OSError:
            ownership.finish(job_id, 'cpu', False)
            raise
        try:
            image, log = output / 'render.png', output / 'render.log'
            environment = {**os.environ, 'BLENDER_CYCLES_DEVICE': 'CPU', 'BLENDER_USE_CYCLES': '1', 'HDRI_DIR': ''}
            with log.open('xb') as errors:
                run([str(blender), '-b', '--disable-autoexec', '-t', '6', '--python-exit-code', '1', '-P', str(worker),
                     '--', '--scene', str(scene), '--output', str(image), '--kind', 'still_hd'],
                    cwd=staged, env=environment, stdout=errors, stderr=subprocess.STDOUT, check=True, timeout=1800)
            lines = log.read_text(encoding='utf8', errors='replace').splitlines()
            build = next((line for line in lines if line.startswith('Blender ')), None)
            if '[lamna-render-compute] cycles-cpu' not in lines or not build:
                raise ValueError('Native CPU marker or Blender build missing')
            verify_png(image, (1280, 720))
            receipt.update(status='done', blenderBuild=build, outputSha256=checksum(image.read_bytes()))
        except (OSError, ValueError, subprocess.SubprocessError) as err:
            receipt['error'] = type(err).__name__
        receipt['elapsedSeconds'] = round(time.monotonic() - began, 3)
        with (output / 'receipt.json').open('x', encoding='utf8') as stream:
            json.dump(receipt, stream, indent=2)
        ownership.finish(job_id, 'cpu', receipt['status'] == 'done')
        return receipt


def run_pinned_gpu_hd(job_id, case, archive, bundle_sha256, blender, output, verify_png, run=subprocess.run):
    """Execute a pinned HD GPU request after the paired worker owns it."""
    if not re.fullmatch(r'lamna-gpu-[a-f0-9]{32}', job_id) or case not in (
            'dishwasher', 'sparse-holdout', 'reflection-off', 'reflection-on'):
        raise ValueError('Expected a recognized HD GPU job')
    output = output.resolve()
    image = output / f'{job_id}.png'
    log = output / f'{job_id}.log'
    receipt_file = output / f'{job_id}.receipt.json'
    if any(path.exists() for path in (image, log, receipt_file)):
        raise FileExistsError('This GPU request already has output')
    with tempfile.TemporaryDirectory() as staged:
        _, scene, pins = stage_native_inputs(archive, bundle_sha256, case, Path(staged))
        gpu_entry = Path(staged) / 'ordinary-gpu-entry.py'
        with gpu_entry.open('x', encoding='utf8') as script:
            script.write(GPU_ENTRY)
        start = time.monotonic()
        env = {**os.environ, 'BLENDER_CYCLES_DEVICE': 'GPU', 'BLENDER_USE_CYCLES': '1', 'HDRI_DIR': ''}
        with log.open('xb') as stream:
            run([str(blender), '-b', '--disable-autoexec', '--python-exit-code', '1', '-P', str(gpu_entry),
                 '--', '--scene', str(scene), '--output', str(image), '--kind', 'still_hd'],
                cwd=staged, env=env, stdout=stream, stderr=subprocess.STDOUT, check=True, timeout=1800)
        lines = log.read_text(encoding='utf-8', errors='replace').splitlines()
        build = next((line for line in lines if re.match(r'^Blender \d', line)), None)
        backends = {line.removeprefix('[lamna] Cycles GPU enabled via ') for line in lines
                    if line.startswith('[lamna] Cycles GPU enabled via ')}
        if ('[lamna-render-compute] cycles-gpu' not in lines or '[lamna-render-compute] cycles-cpu' in lines
                or not build or len(backends) != 1 or not backends <= {'OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'}):
            raise ValueError('Pinned ordinary GPU render did not use a supported native GPU backend')
        verify_png(image, (1280, 720))
        receipt = {'requestId': job_id, 'case': case, 'compute': 'cycles-gpu', 'backend': next(iter(backends)),
                   'bundleSha256': bundle_sha256, 'blenderBuild': build, 'settings': dict(OUTPUT_FORMAT), **pins,
                   'outputSha256': checksum(image.read_bytes()), 'elapsedSeconds': round(time.monotonic() - start, 3)}
        with receipt_file.open('x', encoding='utf8') as stream:
            json.dump(receipt, stream, indent=2)
    return receipt

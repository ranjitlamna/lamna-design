import importlib.util
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile


def load_file(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


EXECUTOR = load_file('paired-ordinary-render')
OWNERSHIP = load_file('paired-gpu-failover')


class OrdinaryCpuBackupTest(unittest.TestCase):
    def setUp(self):
        working = tempfile.TemporaryDirectory()
        self.addCleanup(working.cleanup)
        self.root = Path(working.name)
        self.archive = self.root / 'bundle.zip'
        self.output = self.root / 'result'
        self.id = 'lamna-gpu-' + '1' * 32
        self.job = OWNERSHIP.BenchmarkOwnership(self.root / 'owner.sqlite', 10)
        scene = json.dumps({'camera': {'pos': [1, 2, 3]}, 'lighting': {'cyclesDetail': True},
                            'photoSpans': {'bundle:photo.webp': [1225, 2443]},
                            'albedo': 'bundle:photo.webp'}).encode()
        files = {EXECUTOR.NATIVE_WORKER: b'pinned worker', 'scenes/kitchen.json': scene, 'photo.webp': b'finish'}
        files['scenes/dishwasher.json'] = scene
        pin = {'portableSha256': EXECUTOR.checksum(scene), 'sourceSha256': '8' * 64}
        manifest = {'render': EXECUTOR.OUTPUT_FORMAT, 'workerSha256': EXECUTOR.checksum(files[EXECUTOR.NATIVE_WORKER]),
                    'scenes': {'kitchen': pin, 'dishwasher': pin},
                    'files': {name: EXECUTOR.checksum(data) for name, data in files.items()}}
        with ZipFile(self.archive, 'x') as bundle:
            bundle.writestr('manifest.json', json.dumps(manifest))
            for name, data in files.items():
                bundle.writestr(name, data)
        self.archive_hash = EXECUTOR.checksum(self.archive.read_bytes())
        self.job.register(self.id, 'ordinary', 'kitchen', self.archive_hash)
        self.calls = 0

    def fake_blender(self, args, *, env, stdout, **kwargs):
        self.calls += 1
        self.assertEqual(env['BLENDER_CYCLES_DEVICE'], 'CPU')
        self.assertEqual(args[args.index('-t') + 1], '6')
        input_file = Path(args[args.index('--scene') + 1])
        scene = json.loads(input_file.read_bytes())
        self.assertEqual(scene['photoSpans'], {scene['albedo']: [1225, 2443]})
        self.assertEqual(Path(scene['albedo']).read_bytes(), b'finish')
        Path(args[args.index('--output') + 1]).write_bytes(b'simulated immutable image')
        stdout.write(b'Blender simulated build\n[lamna-render-compute] cycles-cpu\n')

    def fake_decode(self, image, dimensions):
        self.assertEqual(dimensions, (1280, 720))
        self.assertEqual(image.read_bytes(), b'simulated immutable image')

    def execute(self):
        return EXECUTOR.run_ordinary_cpu(self.job, self.id, 'kitchen', self.archive, self.archive_hash,
                                         'simulated-blender', self.output, self.fake_decode, run=self.fake_blender)

    def test_cpu_route_emits_separate_receipt_and_resolves_calibrated_swatch_key(self):
        self.assertIsNone(self.job.observe_and_claim(self.id, 'offline', 0))
        self.assertEqual(self.job.observe_and_claim(self.id, 'offline', 10), 'cpu')
        receipt = self.execute()
        self.assertEqual(receipt['compute'], 'cycles-cpu')
        self.assertEqual(receipt['route'], 'lenovo-ordinary-backup')
        self.assertEqual(receipt['sourceSceneSha256'], '8' * 64)
        self.assertEqual(receipt['settings']['samples'], 256)
        self.assertEqual(receipt['status'], 'done')
        self.assertEqual(receipt, json.loads((self.output / 'receipt.json').read_bytes()))
        with self.assertRaisesRegex(ValueError, 'fresh, exclusive'):
            self.execute()
        self.assertEqual(self.calls, 1)

    def test_possible_remote_attempt_refuses_local_execution(self):
        self.assertEqual(self.job.observe_and_claim(self.id, 'online', 1), 'gpu')
        with self.assertRaisesRegex(ValueError, 'fresh, exclusive'):
            self.execute()
        self.assertFalse(self.output.exists())
        self.assertEqual(self.calls, 0)

    def test_altered_archive_never_launches_blender(self):
        self.assertIsNone(self.job.observe_and_claim(self.id, 'offline', 0))
        self.assertEqual(self.job.observe_and_claim(self.id, 'offline', 10), 'cpu')
        self.archive.write_bytes(b'untrusted archive')
        with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
            self.execute()
        self.assertEqual(self.calls, 0)

    def run_fake_gpu(self, use_gpu):
        self.output.mkdir()

        def fake(args, *, env, stdout, **kwargs):
            self.assertEqual(env['BLENDER_CYCLES_DEVICE'], 'GPU')
            entry = Path(args[args.index('-P') + 1])
            self.assertEqual(entry.read_text(encoding='utf8'), EXECUTOR.GPU_ENTRY)
            Path(args[args.index('--output') + 1]).write_bytes(b'simulated immutable image')
            stdout.write(b'Blender 5.1.2 simulated build\n')
            if use_gpu:
                stdout.write(b'[lamna] Cycles GPU enabled via OPTIX\n[lamna-render-compute] cycles-gpu\n')
            else:
                stdout.write(b'[lamna-render-compute] cycles-cpu\n')

        return EXECUTOR.run_pinned_gpu_hd(self.id, 'dishwasher', self.archive, self.archive_hash,
                                         'simulated-blender', self.output, self.fake_decode, run=fake)

    def test_ordinary_gpu_return_identifies_native_backend_and_frozen_source(self):
        receipt = self.run_fake_gpu(True)
        self.assertEqual(receipt['compute'], 'cycles-gpu')
        self.assertEqual(receipt['backend'], 'OPTIX')
        self.assertEqual(receipt['bundleSha256'], self.archive_hash)
        self.assertEqual(receipt['sourceSceneSha256'], '8' * 64)

    def test_ordinary_gpu_return_never_accepts_cpu_fallback(self):
        with self.assertRaisesRegex(ValueError, 'supported native GPU backend'):
            self.run_fake_gpu(False)
        self.assertFalse((self.output / f'{self.id}.receipt.json').exists())

    def test_gpu_entry_stops_cpu_selection_before_render(self):
        from runpy import run_path

        worker = self.root / EXECUTOR.NATIVE_WORKER
        worker.parent.mkdir(parents=True)
        worker.write_text('''
import bpy

def configure_render():
    bpy.context.scene.cycles.device = 'CPU'

def main():
    configure_render()
    bpy.rendered = True
''', encoding='utf8')
        entry = self.root / 'ordinary-gpu-entry.py'
        entry.write_text(EXECUTOR.GPU_ENTRY, encoding='utf8')
        scene = SimpleNamespace(render=SimpleNamespace(engine='CYCLES'), cycles=SimpleNamespace(device='GPU'))
        fake_bpy = SimpleNamespace(context=SimpleNamespace(scene=scene), rendered=False)
        with patch.dict(sys.modules, {'bpy': fake_bpy}), self.assertRaisesRegex(RuntimeError, 'before rendering'):
            run_path(str(entry))
        self.assertFalse(fake_bpy.rendered)


if __name__ == '__main__':
    unittest.main()

import importlib.util
import json
from pathlib import Path
import shutil
import struct
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile
import zlib

spec = importlib.util.spec_from_file_location('paired_gpu', Path(__file__).with_name('paired-gpu.py'))
pair_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pair_module)


def png(width, height):
    def chunk(kind, body):
        return struct.pack('>I4s', len(body), kind) + body + struct.pack('>I', zlib.crc32(kind + body))
    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    pixels = (b'\0' + b'\x50\x60\x70' * width) * height
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')


class PairedQueueTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.key_file = self.root / 'key'
        self.key_file.write_text('83' * 32)
        self.delivery_enabled = {'Sender': True, 'Worker': True}
        self.inbox = {name: self.root / name for name in self.delivery_enabled}
        for inbox in self.inbox.values():
            inbox.mkdir()
        self.renders = 0
        self.compute = 'cycles-gpu'
        self.log_encoding = 'utf-8'
        common = dict(sender='Sender', worker='Worker', manifests={'smoke': '34'*32, 'suite': '42'*32},
                      keyFile=str(self.key_file))
        self.sender = pair_module.Pair(dict(common, role='sender', inbox=str(self.inbox['Sender']),
                                           spool=str(self.root/'sender-spool')), self.transfer, self.render)
        self.worker = pair_module.Pair(dict(common, role='worker', inbox=str(self.inbox['Worker']),
                                           spool=str(self.root/'worker-spool')), self.transfer, self.render)

    def transfer(self, files, peer):
        if not self.delivery_enabled[peer]:
            return False
        for file in files:
            shutil.copyfile(file, self.inbox[peer]/file.name)
        return True

    def render(self, job, folder):
        self.renders += 1
        image, log, receipt = self.worker.artifacts(job, folder)
        image.write_bytes(png(1280, 720))
        log.write_text('[lamna-render-compute] ' + self.compute + '\n', encoding=self.log_encoding)
        receipt.write_text(json.dumps(dict(requestId=job['id'], renderer=self.compute, seed=17, samples=12,
                                           backend='simulated', manifestSha256=job['manifestSha256'],
                                           imageSha256=pair_module.digest(image))))

    def test_retries_delivery_and_return_without_duplicate_render(self):
        self.log_encoding = 'utf-16'
        with self.assertRaises(ValueError):
            self.sender.enqueue('kitchen-1')
        jid = self.sender.enqueue('smoke')
        self.delivery_enabled['Worker'] = False
        self.sender.sender_tick()
        self.assertFalse((self.sender.spool/jid/'sent').exists())
        self.delivery_enabled['Worker'] = True
        self.sender.sender_tick()
        self.delivery_enabled['Sender'] = False
        self.worker.worker_tick()
        self.worker.worker_tick()
        self.assertEqual(self.renders, 1)
        self.assertFalse((self.sender.spool/jid/'verified').exists())
        self.delivery_enabled['Sender'] = True
        self.worker.worker_tick()
        self.worker.worker_tick()
        self.sender.sender_tick()
        self.assertEqual(pair_module.read(self.sender.spool/jid/'verified')['status'], 'done')
        self.assertEqual(self.renders, 1)
        self.assertTrue(self.sender.enqueue('kitchen-1').startswith('lamna-gpu-'))

    def test_forged_jobs_and_cpu_results_are_rejected(self):
        jid = self.sender.enqueue('smoke')
        self.sender.sender_tick()
        req = self.inbox['Worker']/(jid+'.job.json')
        actual = pair_module.read(req)
        fake = json.loads(json.dumps(actual))
        fake['payload']['case'] = 'kitchen-1'
        req.write_text(json.dumps(fake))
        self.worker.worker_tick()
        self.assertEqual(self.renders, 0)
        req.write_text(json.dumps(actual))
        self.compute = 'cycles-cpu'
        self.worker.worker_tick()
        self.sender.sender_tick()
        self.assertEqual(pair_module.read(self.sender.spool/jid/'verified')['status'], 'render_failed')
        self.assertFalse((self.inbox['Sender']/(jid+'.png')).exists())
        diagnosis = self.inbox['Sender'] / (jid + '.diagnosis.txt')
        self.assertIn('Receipt does not verify the requested GPU job', diagnosis.read_text(encoding='utf8'))

    def test_tampered_image_waits_until_files_match(self):
        jid = self.sender.enqueue('smoke')
        self.sender.sender_tick()
        self.worker.worker_tick()
        image = self.inbox['Sender']/(jid+'.png')
        original = image.read_bytes()
        image.write_bytes(original[:-8])
        self.sender.sender_tick()
        self.assertFalse((self.sender.spool/jid/'verified').exists())
        image.write_bytes(original)
        self.sender.sender_tick()
        self.assertTrue((self.sender.spool/jid/'verified').exists())

    def test_png_decoder_reports_truncated_headers_as_validation_errors(self):
        image = self.root / 'truncated.png'
        image.write_bytes(b'\x89PNG\r\n\x1a\n')
        with self.assertRaisesRegex(ValueError, 'Missing PNG header'):
            pair_module.verify_png(image, (1280, 720))

    def configure_ordinary(self, backup=False):
        jid = self.sender.enqueue('smoke')
        self.sender.sender_tick()
        self.worker.worker_tick()
        self.sender.sender_tick()
        self.assertTrue((self.sender.spool / jid / 'verified').exists())
        with self.assertRaisesRegex(ValueError, 'not configured'):
            self.sender.enqueue('dishwasher')

        archive = self.root / 'ordinary.zip'
        pin = {'sourceSha256': '31' * 32, 'portableSha256': '52' * 32}
        worker_pin = '19' * 32
        with ZipFile(archive, 'x') as bundle:
            bundle.writestr('manifest.json', json.dumps({'workerSha256': worker_pin, 'scenes': {'dishwasher': pin}}))
        for endpoint in (self.sender, self.worker):
            endpoint.s.update(ordinaryBundle=str(archive), tailscale='simulated-tailscale', blender='simulated-blender')
            endpoint.s['manifests']['ordinary'] = pair_module.digest(archive)
        self.sender.s['ordinaryCpuBackup'] = backup
        self.sender = pair_module.Pair(self.sender.s, self.transfer, self.render)
        self.sender.ordinary_probe = lambda *_: 'online'
        return pin, worker_pin

    def test_ordinary_queue_requires_same_frozen_source_and_native_gpu(self):
        pin, worker_pin = self.configure_ordinary()

        def render(job, folder):
            image, log, receipt = self.worker.artifacts(job, folder)
            image.write_bytes(png(1280, 720))
            log.write_text('[lamna] Cycles GPU enabled via OPTIX\n[lamna-render-compute] cycles-gpu\n')
            receipt.write_text(json.dumps({
                'requestId': job['id'], 'case': job['case'], 'compute': 'cycles-gpu', 'backend': 'OPTIX',
                'bundleSha256': job['manifestSha256'], 'workerSha256': worker_pin, 'sourceSceneSha256': source,
                'resolvedSceneSha256': 'cb' * 32, 'portableSceneSha256': pin['portableSha256'],
                'settings': pair_module.ordinary_renderer().OUTPUT_FORMAT, 'outputSha256': pair_module.digest(image),
            }))

        self.worker.render = render
        for source, expected in ((pin['sourceSha256'], 'done'), ('b3' * 32, 'render_failed')):
            jid = self.sender.enqueue('dishwasher')
            self.sender.sender_tick()
            self.worker.worker_tick()
            self.sender.sender_tick()
            result = pair_module.read(self.sender.spool / jid / 'verified')
            self.assertEqual(result['status'], expected)

    def test_ordinary_queue_falls_back_only_for_a_never_dispatched_job(self):
        self.configure_ordinary(backup=True)
        delivered = self.sender.enqueue('dishwasher')
        # A failed file transfer can leave a real request on the remote laptop.
        self.delivery_enabled['Worker'] = False
        self.sender.sender_tick()
        self.assertEqual(self.sender.ordinary_ownership.state(delivered), 'gpu_dispatching')
        self.sender.ordinary_probe = lambda *_: 'offline'
        local = self.sender.enqueue('dishwasher')
        module = pair_module.ordinary_renderer()
        cpu_calls = []

        def simulated_cpu(owner, jid, case, archive, pin, blender, output, verify):
            owner.begin_cpu(jid, case, pin)
            cpu_calls.append(jid)
            owner.finish(jid, 'cpu', True)
            return {'status': 'done', 'route': 'lenovo-ordinary-backup', 'compute': 'cycles-cpu', 'requestId': jid}

        with patch.object(pair_module, 'ordinary_renderer', return_value=module), patch.object(module, 'run_ordinary_cpu', simulated_cpu):
            for seconds in range(0, 301, 10):
                with patch.object(pair_module.time, 'time', return_value=1000 + seconds):
                    self.sender.sender_tick()
                    self.assertEqual(cpu_calls, [local] if seconds == 300 else [])

        self.assertEqual(self.sender.ordinary_ownership.state(delivered), 'gpu_dispatching')
        self.assertFalse((self.sender.spool / delivered / 'verified').exists())
        self.assertEqual(pair_module.read(self.sender.spool / local / 'verified')['compute'], 'cycles-cpu')
        self.assertFalse((self.inbox['Worker'] / f'{local}.job.json').exists())

    def test_reflection_diagnostics_use_a_separate_gpu_only_pin(self):
        self.configure_ordinary(backup=True)
        with self.assertRaisesRegex(ValueError, 'not configured'):
            self.sender.enqueue('reflection-on')
        for endpoint in (self.sender, self.worker):
            endpoint.s['manifests']['diagnostic'] = '76' * 32
        job_id = self.sender.enqueue('reflection-on')
        self.sender.sender_tick()
        request = self.inbox['Worker'] / f'{job_id}.job.json'
        job = pair_module.authenticated(request, self.worker.key)
        self.worker.validate_job(job)
        self.assertEqual(job['manifestSha256'], '76' * 32)
        self.assertNotIn('ordinaryPurpose', job)
        self.assertIsNone(self.sender.ordinary_ownership.state(job_id))


if __name__ == '__main__':
    unittest.main()

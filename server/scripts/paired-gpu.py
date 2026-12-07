"""Private, signed Taildrop spool for pinned Lamna GPU jobs."""
import argparse
import contextlib
import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import time
import uuid
import zlib


ID = re.compile(r'lamna-gpu-[0-9a-f]{32}')
HEX = re.compile(r'[0-9a-f]{64}')
ORDINARY_CASES = {'dishwasher', 'sparse-holdout'}
DIAGNOSTIC_CASES = {'reflection-off', 'reflection-on'}
CASE = re.compile(r'(smoke|dishwasher|sparse-holdout|reflection-(?:off|on)|(?:kitchen|tv|puja|wardrobe|study|crockery)-[1-9])')


def bundle_scope(case):
    if case in ORDINARY_CASES:
        return 'ordinary'
    if case in DIAGNOSTIC_CASES:
        return 'diagnostic'
    return 'smoke' if case == 'smoke' else 'suite'


def load_paired_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def ordinary_renderer():
    return load_paired_module('paired_ordinary_render', 'paired-ordinary-render.py')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def atomic(path, value):
    tmp = path.with_suffix('.writing')
    tmp.write_text(json.dumps(value, indent=2), encoding='utf8')
    tmp.replace(path)


def signed(payload, key):
    canonical = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()
    return {'payload': payload, 'signature': hmac.new(key, canonical, hashlib.sha256).hexdigest()}


def authenticated(path, key):
    envelope = read(path)
    payload = envelope['payload']
    if not hmac.compare_digest(signed(payload, key)['signature'], envelope['signature']):
        raise ValueError('Job signature mismatch')
    return payload


def verify_png(path, dimensions):
    with path.open('rb') as file:
        if file.read(8) != b'\x89PNG\r\n\x1a\n':
            raise ValueError('PNG signature missing')
        chunk_header = file.read(8)
        if len(chunk_header) != 8:
            raise ValueError('Missing PNG header')
        length, kind = struct.unpack('>I4s', chunk_header)
        if length != 13 or kind != b'IHDR':
            raise ValueError('Invalid PNG header')
        header = file.read(13)
        if file.read(4) != struct.pack('>I', zlib.crc32(kind + header)):
            raise ValueError('PNG header checksum mismatch')
        width, height, depth, mode, method, filters, interlace = struct.unpack('>IIBBBBB', header)
        if ((width, height) != dimensions or depth not in (8, 16) or mode not in (2, 6) or
                method or filters or interlace):
            raise ValueError('Unexpected render PNG encoding')
        stride = 1 + width * (3 if mode == 2 else 4) * (depth // 8)
        limit = stride * height
        unpack = zlib.decompressobj()
        pixels = bytearray()
        while chunk := file.read(8):
            if len(chunk) != 8:
                raise ValueError('Truncated PNG chunk header')
            size, kind = struct.unpack('>I4s', chunk)
            if size > 32 * 1024 * 1024:
                raise ValueError('Oversize PNG chunk')
            data, crc = file.read(size), file.read(4)
            if len(data) != size or crc != struct.pack('>I', zlib.crc32(kind + data)):
                raise ValueError('PNG chunk checksum mismatch')
            if kind == b'IDAT':
                try:
                    pixels.extend(unpack.decompress(data, limit - len(pixels) + 1))
                except zlib.error as err:
                    raise ValueError('Unreadable PNG pixel data') from err
                if len(pixels) > limit:
                    raise ValueError('PNG pixel data exceeds the image size')
            if kind == b'IEND' and not size:
                if unpack.eof and len(pixels) == limit and all(value <= 4 for value in pixels[::stride]):
                    return
                break
    raise ValueError('Truncated or unreadable PNG data')


def log_text(path, tail_bytes=None):
    with path.open('rb') as source:
        bom = source.read(2)
        wide = bom in (b'\xff\xfe', b'\xfe\xff')
        if tail_bytes is None:
            source.seek(0)
            return source.read().decode('utf-16' if wide else 'utf-8-sig', errors='replace')
        offset = max(0, source.seek(0, os.SEEK_END) - tail_bytes)
        source.seek(offset - offset % 2 if wide else offset)
        encoding = ('utf-16-le' if bom == b'\xff\xfe' else 'utf-16-be') if wide else 'utf-8-sig'
        return source.read().decode(encoding, errors='replace').lstrip('\ufeff')


@contextlib.contextmanager
def single_process(path):
    """The operating system releases the lock if the process exits."""
    with path.open('a+b') as file:
        if path.stat().st_size == 0:
            file.write(b'0')
            file.flush()
        file.seek(0)
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            try:
                yield
            finally:
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
            yield


class Pair:
    def __init__(self, settings, transfer=None, render=None):
        self.s = settings
        if settings['role'] not in ('sender', 'worker') or settings['sender'] == settings['worker']:
            raise ValueError('Choose one sender and one distinct GPU worker')
        self.inbox = Path(settings['inbox'])
        self.spool = Path(settings['spool'])
        self.spool.mkdir(parents=True, exist_ok=True)
        self.key = bytes.fromhex(Path(settings['keyFile']).read_text().strip())
        if len(self.key) != 32:
            raise ValueError('Pair key must be 32 bytes')
        self.transfer = transfer or self.taildrop
        self.render = render or self.run_pinned
        self.ordinary_ownership = None
        if settings['role'] == 'sender' and 'ordinary' in settings['manifests']:
            failover = load_paired_module('paired_gpu_failover', 'paired-gpu-failover.py')
            self.ordinary_ownership = failover.BenchmarkOwnership(self.spool / 'ordinary-ownership.sqlite')
            self.ordinary_probe = failover.paired_peer_reachability

    def taildrop(self, files, peer):
        return subprocess.run([self.s['tailscale'], 'file', 'cp', *map(str, files), peer + ':'],
                              capture_output=True, timeout=60, check=False).returncode == 0

    def verify_device(self):
        data = subprocess.check_output([self.s['tailscale'], 'status', '--json'], text=True, timeout=10)
        state = json.loads(data)
        expected = self.s['worker'] if self.s['role'] == 'worker' else self.s['sender']
        if state['Self']['HostName'].casefold() != expected.casefold():
            raise ValueError('This configuration belongs to a different Tailscale device')

    def validate_job(self, job):
        fields = {'id', 'case', 'sender', 'worker', 'manifestSha256'}
        if job.get('case') in ORDINARY_CASES:
            fields.add('ordinaryPurpose')
        if set(job) != fields:
            raise ValueError('Unexpected job fields')
        if not ID.fullmatch(job['id']) or not CASE.fullmatch(job['case']):
            raise ValueError('Invalid job identity or case')
        if (job['sender'], job['worker']) != (self.s['sender'], self.s['worker']):
            raise ValueError('Job belongs to a different paired device')
        scope = bundle_scope(job['case'])
        if scope == 'ordinary' and job['ordinaryPurpose'] not in ('ordinary', 'gpu_only'):
            raise ValueError('Unknown ordinary dispatch purpose')
        if not HEX.fullmatch(job['manifestSha256']) or job['manifestSha256'] != self.s['manifests'].get(scope):
            raise ValueError('Job is not pinned to an installed bundle')

    def enqueue(self, case):
        if self.s['role'] != 'sender':
            raise ValueError('Only Lenovo submits jobs')
        if not isinstance(case, str) or not CASE.fullmatch(case):
            raise ValueError('Supply smoke or a named frozen suite case')
        if case != 'smoke' and not any(
            read(path).get('case') == 'smoke' and read(path).get('status') == 'done'
            for path in self.spool.glob('lamna-gpu-*/verified')
        ):
            raise ValueError('Complete one returned, verified GPU smoke run before sending suite cases')
        scope = bundle_scope(case)
        pin = self.s['manifests'].get(scope)
        if not pin:
            raise ValueError('The requested bundle is not configured on this sender')
        job = {'id': 'lamna-gpu-' + uuid.uuid4().hex, 'case': case, 'sender': self.s['sender'],
               'worker': self.s['worker'], 'manifestSha256': pin}
        if scope == 'ordinary':
            job['ordinaryPurpose'] = 'ordinary' if self.s.get('ordinaryCpuBackup') is True else 'gpu_only'
        self.validate_job(job)
        folder = self.spool / job['id']
        folder.mkdir()
        atomic(folder / (job['id'] + '.job.json'), signed(job, self.key))
        return job['id']

    def run_pinned(self, job, folder):
        scope = bundle_scope(job['case'])
        if scope in ('ordinary', 'diagnostic'):
            archive = self.s.get(f'{scope}Bundle')
            if not archive:
                raise ValueError('The HD benchmark archive is not installed on this worker')
            ordinary_renderer().run_pinned_gpu_hd(job['id'], job['case'], Path(archive), job['manifestSha256'],
                                                  self.s['blender'], folder, verify_png)
            return
        smoke = job['case'] == 'smoke'
        bundle = Path(self.s['smokeBundle' if smoke else 'suiteBundle']).resolve()
        if digest(bundle / 'manifest.json') != job['manifestSha256']:
            raise ValueError('Installed bundle manifest did not match the job')
        manifest = read(bundle / 'manifest.json')
        for relative, expected in manifest['files'].items():
            asset = (bundle / relative).resolve()
            if not asset.is_relative_to(bundle) or digest(asset) != expected:
                raise ValueError('Installed bundle asset did not pass verification')
        if smoke:
            command = [self.s['powershell'], '-NoProfile', '-File', str(bundle / 'run.ps1'),
                       '-BlenderPath', self.s['blender'], '-ResultDir', str(folder), '-RequestId', job['id']]
        else:
            command = [self.s['python'], str(bundle / 'runner.py'), '--blender', self.s['blender'],
                       '--output-dir', str(folder), '--case', job['case'], '--request-id', job['id']]
        with (folder / 'execution.log').open('wb') as log:
            subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=True)

    def artifacts(self, job, folder):
        prefix = folder / job['id']
        return [prefix.with_suffix(ext) for ext in ('.png', '.log', '.receipt.json')]

    def verify_gpu(self, job, files):
        image, log, receipt = files
        record = read(receipt)
        smoke = job['case'] == 'smoke'
        scope = bundle_scope(job['case'])
        if scope in ('ordinary', 'diagnostic'):
            backend = record.get('backend')
            lines = set(log_text(log).splitlines())
            archive = self.s.get(f'{scope}Bundle')
            if not archive:
                raise ValueError('HD benchmark reference archive is not pinned here')
            renderer = ordinary_renderer()
            pins = renderer.ordinary_reference_pins(Path(archive), job['manifestSha256'], job['case'])
            if (record.get('requestId') != job['id'] or record.get('case') != job['case']
                    or record.get('bundleSha256') != job['manifestSha256'] or record.get('compute') != 'cycles-gpu'
                    or backend not in {'OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'}
                    or f'[lamna] Cycles GPU enabled via {backend}' not in lines
                    or '[lamna-render-compute] cycles-gpu' not in lines or '[lamna-render-compute] cycles-cpu' in lines
                    or record.get('settings') != renderer.OUTPUT_FORMAT
                    or any(record.get(field) != expected for field, expected in pins.items())
                    or not HEX.fullmatch(record.get('resolvedSceneSha256', ''))):
                raise ValueError('HD benchmark receipt does not verify its GPU compute or build pins')
            verify_png(image, (1280, 720))
            if record.get('outputSha256') != digest(image):
                raise ValueError('The image does not match the native receipt')
            return
        device = record.get('renderer') if smoke else record.get('compute')
        runtime = record if smoke else record.get('blender', {})
        expected_case = record.get('case', 'smoke')
        if (record.get('requestId') != job['id'] or device != 'cycles-gpu' or
                expected_case != job['case'] or record.get('manifestSha256') != job['manifestSha256'] or
                not runtime.get('backend') or runtime.get('seed') != 17 or
                runtime.get('samples') != (12 if smoke else 48)):
            raise ValueError('Receipt does not verify the requested GPU job')
        if not any(line.strip() == '[lamna-render-compute] cycles-gpu'
                   for line in log_text(log).splitlines()):
            raise ValueError('Native GPU marker missing')
        verify_png(image, (1280, 720) if smoke else (832, 468))
        if digest(image) != record.get('imageSha256', record.get('outputSha256')):
            raise ValueError('The image does not match the native receipt')

    def write_failure(self, job, folder, error, verification):
        """Return bounded diagnostics for the pinned synthetic job only."""
        diagnosis = folder / (job['id'] + '.diagnosis.txt')
        sections = ['Render: ' + (str(error) if error else 'No render process error recorded.'),
                    'Validation: ' + str(verification)]
        names = () if bundle_scope(job['case']) in ('ordinary', 'diagnostic') else ('execution.log', job['id'] + '.log')
        for name in names:
            logfile = folder / name
            if logfile.is_file():
                sections.append(name + '\n' + log_text(logfile, 4096))
        contents = '\n\n'.join(sections)
        for path in (self.s.get('keyFile'), self.s.get('spool'), os.environ.get('USERPROFILE')):
            if path:
                contents = re.sub(re.escape(str(path)), '<local-path>', contents, flags=re.IGNORECASE)
        diagnosis.write_text(contents, encoding='utf8')
        return {diagnosis.name: digest(diagnosis)}

    def worker_tick(self):
        # Persist the signed outcome before attempting return. Offline return never renders again.
        for request in sorted(self.inbox.glob('lamna-gpu-*.job*.json')):
            try:
                job = authenticated(request, self.key)
                self.validate_job(job)
            except (OSError, KeyError, TypeError, ValueError):
                continue
            folder = self.spool / job['id']
            folder.mkdir(exist_ok=True)
            reply = folder / (job['id'] + '.result.json')
            if (folder / 'returned').exists():
                continue
            files = self.artifacts(job, folder)
            if not reply.exists():
                outcome = {'id': job['id'], 'case': job['case'], 'manifestSha256': job['manifestSha256']}
                render_error = None
                if (folder / 'started').exists():
                    # After a crash, validate any complete result. Never start an overlapping orphan.
                    failure = 'render_interrupted'
                else:
                    atomic(folder / 'started', {'started': time.time()})
                    failure = 'render_failed'
                    try:
                        self.render(job, folder)
                    except (OSError, ValueError, subprocess.SubprocessError) as err:
                        render_error = err
                try:
                    self.verify_gpu(job, files)
                    outcome.update(status='done', files={f.name: digest(f) for f in files})
                except (OSError, KeyError, TypeError, ValueError, struct.error, zlib.error) as err:
                    outcome.update(status=failure, files=self.write_failure(job, folder, render_error, err))
                atomic(reply, signed(outcome, self.key))
            outcome = authenticated(reply, self.key)
            diagnosis = folder / (job['id'] + '.diagnosis.txt')
            artifacts = [file for file in [*files, diagnosis] if file.name in outcome['files']]
            if self.transfer([*artifacts, reply], self.s['sender']):
                atomic(folder / 'returned', {'returned': time.time()})

    def route_ordinary(self, job, folder, request):
        """Return whether a GPU reply may be accepted for this ordinary job."""
        ownership = self.ordinary_ownership
        jid = job['id']
        ownership.register(jid, job['ordinaryPurpose'], job['case'], job['manifestSha256'])
        state = ownership.state(jid)
        if state in ('waiting', 'gpu_dispatching'):
            reachability = self.ordinary_probe(self.s['tailscale'], self.s['sender'], self.s['worker'])
            if state == 'waiting':
                ownership.observe_and_claim(jid, reachability, time.time())
                state = ownership.state(jid)
            if state == 'gpu_dispatching' and reachability == 'online':
                if self.transfer([request], self.s['worker']):
                    ownership.confirm_delivery(jid)
                    atomic(folder / 'sent', {'sent': time.time()})
        if state == 'cpu_owned':
            if self.s.get('ordinaryCpuBackup') is not True:
                return False
            receipt = ordinary_renderer().run_ordinary_cpu(
                ownership, jid, job['case'], Path(self.s['ordinaryBundle']), job['manifestSha256'],
                self.s['blender'], folder / 'cpu-backup', verify_png)
            atomic(folder / 'verified', receipt)
        elif state in ('cpu_running', 'cpu_done', 'cpu_failed'):
            receipt_file = folder / 'cpu-backup' / 'receipt.json'
            if receipt_file.is_file():
                receipt = read(receipt_file)
                if (receipt.get('requestId') != jid or receipt.get('case') != job['case']
                        or receipt.get('bundleSha256') != job['manifestSha256'] or receipt.get('compute') != 'cycles-cpu'
                        or receipt.get('route') != 'lenovo-ordinary-backup' or receipt.get('status') not in ('done', 'failed')):
                    raise ValueError('Ordinary CPU recovery does not match the owned job')
                success = receipt['status'] == 'done'
                if success:
                    image = receipt_file.with_name('render.png')
                    verify_png(image, (1280, 720))
                    if receipt.get('outputSha256') != digest(image):
                        raise ValueError('Recovered CPU image does not match the receipt')
                ownership.finish(jid, 'cpu', success)
                atomic(folder / 'verified', receipt)
        return state in ('gpu_dispatching', 'gpu_delivered', 'gpu_done', 'gpu_failed')

    def sender_tick(self):
        for folder in sorted(self.spool.iterdir()):
            if not folder.is_dir() or not ID.fullmatch(folder.name) or (folder / 'verified').exists():
                continue
            request = folder / (folder.name + '.job.json')
            if not request.exists():
                continue
            job = authenticated(request, self.key)
            self.validate_job(job)
            if job['case'] in ORDINARY_CASES:
                if not self.route_ordinary(job, folder, request):
                    continue
            elif not (folder / 'sent').exists() and self.transfer([request], self.s['worker']):
                atomic(folder / 'sent', {'sent': time.time()})
            for reply in self.inbox.glob(job['id'] + '.result*.json'):
                try:
                    outcome = authenticated(reply, self.key)
                    if any(outcome.get(key) != job[key] for key in ('id', 'case', 'manifestSha256')):
                        continue
                    if outcome['status'] == 'done':
                        files = self.artifacts(job, self.inbox)
                        if outcome['files'] != {f.name: digest(f) for f in files}:
                            continue
                        self.verify_gpu(job, files)
                    elif outcome['status'] in ('render_failed', 'render_interrupted'):
                        diagnostic = self.inbox / (job['id'] + '.diagnosis.txt')
                        if outcome['files'] and outcome['files'] != {diagnostic.name: digest(diagnostic)}:
                            continue
                    else:
                        continue
                    if job['case'] in ORDINARY_CASES:
                        self.ordinary_ownership.finish(job['id'], 'gpu', outcome['status'] == 'done')
                    atomic(folder / 'verified', outcome)
                except (OSError, KeyError, TypeError, ValueError, struct.error, zlib.error):
                    # Taildrop may receive the image after its manifest.
                    continue


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('config', type=Path)
    cli.add_argument('action', choices=['enqueue', 'once', 'watch'])
    cli.add_argument('case', nargs='?')
    args = cli.parse_args()
    pair = Pair(read(args.config))
    if args.action == 'enqueue':
        print(pair.enqueue(args.case))
        return
    tick = pair.worker_tick if pair.s['role'] == 'worker' else pair.sender_tick
    with single_process(pair.spool / 'pair.lock'):
        while True:
            try:
                pair.verify_device()
                tick()
            except (OSError, subprocess.SubprocessError, ValueError) as err:
                if args.action == 'once':
                    raise
                print(f'Paired GPU queue is waiting: {err}', flush=True)
            if args.action == 'once':
                return
            time.sleep(10)


if __name__ == '__main__':
    main()

"""Persistent ownership for GPU-first ordinary benchmarks on Lenovo."""
from contextlib import contextmanager
import json
import math
import re
import sqlite3
import subprocess


def paired_peer_reachability(tailscale, sender, worker):
    """Only a known paired peer's explicit offline status starts the grace period."""
    try:
        data = subprocess.check_output([tailscale, 'status', '--json'], text=True, timeout=10)
        state = json.loads(data)
        local = state['Self']
        if (state['BackendState'] != 'Running' or local['HostName'].casefold() != sender.casefold()
                or not local.get('UserID')):
            return 'unknown'
        matches = [peer for peer in state['Peer'].values() if peer['HostName'].casefold() == worker.casefold()]
        if len(matches) != 1 or matches[0].get('UserID') != local['UserID']:
            return 'unknown'
        online = matches[0].get('Online')
        if online is True:
            return 'online'
        if online is False:
            return 'offline'
        return 'unknown'
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError, KeyError, TypeError):
        return 'unknown'


class BenchmarkOwnership:
    """Reserve local or remote ownership before starting any external action."""

    def __init__(self, path, grace_seconds=300):
        if not math.isfinite(grace_seconds) or grace_seconds <= 0:
            raise ValueError('The offline grace period must be positive')
        self.path = path
        self.grace_seconds = grace_seconds
        with self.transaction() as db:
            db.execute('''CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                purpose TEXT NOT NULL,
                case_name TEXT NOT NULL,
                bundle_sha256 TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'waiting',
                offline_since REAL,
                last_probe REAL
            )''')
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS single_cpu_executor ON jobs((1)) "
                       "WHERE state IN ('cpu_owned', 'cpu_running')")

    @contextmanager
    def transaction(self):
        db = sqlite3.connect(self.path, isolation_level=None)
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def register(self, job_id, purpose, case, bundle_sha256):
        if not re.fullmatch(r'lamna-gpu-[a-f0-9]{32}', job_id):
            raise ValueError('Invalid benchmark identity')
        if purpose not in ('ordinary', 'gpu_only'):
            raise ValueError('Unknown benchmark purpose')
        if not re.fullmatch(r'[a-z][a-z0-9-]{0,63}', case) or not re.fullmatch(r'[a-f0-9]{64}', bundle_sha256):
            raise ValueError('Invalid benchmark case or bundle pin')
        with self.transaction() as db:
            db.execute('INSERT OR IGNORE INTO jobs(id, purpose, case_name, bundle_sha256) VALUES (?, ?, ?, ?)',
                       (job_id, purpose, case, bundle_sha256))
            existing = db.execute('SELECT purpose, case_name, bundle_sha256 FROM jobs WHERE id = ?', (job_id,)).fetchone()
            if existing != (purpose, case, bundle_sha256):
                raise ValueError('The existing job uses a different benchmark pin or purpose')

    def observe_and_claim(self, job_id, reachability, now, *, max_probe_gap=30):
        """Return an exclusive claim. Offline means an authoritative peer observation."""
        if (reachability not in ('online', 'offline', 'unknown') or not math.isfinite(now)
                or not math.isfinite(max_probe_gap) or max_probe_gap <= 0):
            raise ValueError('Invalid reachability observation')
        with self.transaction() as db:
            record = db.execute(
                'SELECT purpose, state, offline_since, last_probe FROM jobs WHERE id = ?', (job_id,)
            ).fetchone()
            if record is None:
                raise ValueError('Unknown benchmark identity')
            purpose, state, since, last = record
            if state != 'waiting' or (last is not None and now < last):
                return None
            if reachability == 'online':
                # Record the handoff before the first transmission attempt. A
                # client timeout or process crash can hide a received request.
                db.execute("UPDATE jobs SET state = 'gpu_dispatching', last_probe = ? WHERE id = ?", (now, job_id))
                return 'gpu'
            if reachability == 'unknown':
                since = None
            elif since is None or last is None or now - last > max_probe_gap:
                since = now
            db.execute('UPDATE jobs SET offline_since = ?, last_probe = ? WHERE id = ?', (since, now, job_id))
            if (purpose == 'ordinary' and since is not None and now - since >= self.grace_seconds
                    and not db.execute("SELECT 1 FROM jobs WHERE state IN ('cpu_owned', 'cpu_running')").fetchone()):
                db.execute("UPDATE jobs SET state = 'cpu_owned' WHERE id = ?", (job_id,))
                return 'cpu'
            return None

    def confirm_delivery(self, job_id):
        self._advance(job_id, ('gpu_dispatching',), 'gpu_delivered')

    def state(self, job_id):
        with self.transaction() as db:
            found = db.execute('SELECT state FROM jobs WHERE id = ?', (job_id,)).fetchone()
            return found[0] if found else None

    def begin_cpu(self, job_id, case, bundle_sha256):
        with self.transaction() as db:
            claim = db.execute("UPDATE jobs SET state = 'cpu_running' WHERE id = ? "
                               "AND purpose = 'ordinary' AND state = 'cpu_owned' AND case_name = ? AND bundle_sha256 = ?",
                               (job_id, case, bundle_sha256))
            if claim.rowcount != 1:
                raise ValueError('A fresh, exclusive ordinary CPU claim is required')

    def finish(self, job_id, owner, success):
        if owner == 'gpu':
            self._advance(job_id, ('gpu_dispatching', 'gpu_delivered'), 'gpu_done' if success else 'gpu_failed')
        elif owner == 'cpu':
            self._advance(job_id, ('cpu_owned', 'cpu_running'), 'cpu_done' if success else 'cpu_failed')
        else:
            raise ValueError('Unknown benchmark owner')

    def _advance(self, job_id, prior, state):
        with self.transaction() as db:
            current = db.execute('SELECT state FROM jobs WHERE id = ?', (job_id,)).fetchone()
            if current is None or current[0] not in (*prior, state):
                raise ValueError('The job is owned by a different executor or already closed')
            db.execute('UPDATE jobs SET state = ? WHERE id = ?', (state, job_id))

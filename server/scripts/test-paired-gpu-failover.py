import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location('benchmark_ownership', Path(__file__).with_name('paired-gpu-failover.py'))
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class BenchmarkFailoverTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.db = Path(work.name) / 'ownership.sqlite'
        self.owner = MODULE.BenchmarkOwnership(self.db)
        self.first = 'lamna-gpu-' + '1' * 32
        self.second = 'lamna-gpu-' + '2' * 32
        self.pin = 'c' * 64
        self.owner.register(self.first, 'ordinary', 'kitchen-1', self.pin)

    def offline_for_grace(self, job, start=0):
        for second in range(start, start + 300, 10):
            self.assertIsNone(self.owner.observe_and_claim(job, 'offline', second))
        return self.owner.observe_and_claim(job, 'offline', start + 300)

    def test_cpu_claim_needs_five_minutes_and_does_not_reroute_its_running_job(self):
        self.assertEqual(self.offline_for_grace(self.first), 'cpu')
        self.assertIsNone(self.owner.observe_and_claim(self.first, 'online', 310))
        self.owner.finish(self.first, 'cpu', True)
        self.owner.register(self.second, 'ordinary', 'kitchen-2', self.pin)
        self.assertEqual(self.owner.observe_and_claim(self.second, 'online', 315), 'gpu')

    def test_no_cpu_after_ambiguous_send_or_confirmed_remote_delivery(self):
        self.assertEqual(self.owner.observe_and_claim(self.first, 'online', 0), 'gpu')
        # After a crash no affirmative delivery flag exists. The pre-send
        # journal still blocks CPU even after reconnecting the scheduler.
        self.owner = MODULE.BenchmarkOwnership(self.db)
        self.assertIsNone(self.offline_for_grace(self.first))
        self.owner.confirm_delivery(self.first)
        self.assertIsNone(self.offline_for_grace(self.first, 310))
        self.owner.finish(self.first, 'gpu', False)
        self.assertIsNone(self.offline_for_grace(self.first, 620))

    def test_gpu_only_never_uses_cpu(self):
        self.owner.register(self.second, 'gpu_only', 'kitchen-2', self.pin)
        self.assertIsNone(self.offline_for_grace(self.second))
        self.assertEqual(self.owner.observe_and_claim(self.second, 'online', 310), 'gpu')

    def test_cpu_claim_cannot_be_reused_for_a_different_bundle_or_case(self):
        self.assertEqual(self.offline_for_grace(self.first), 'cpu')
        with self.assertRaisesRegex(ValueError, 'different benchmark pin'):
            self.owner.register(self.first, 'ordinary', 'kitchen-1', 'd' * 64)
        with self.assertRaisesRegex(ValueError, 'fresh, exclusive'):
            self.owner.begin_cpu(self.first, 'kitchen-2', self.pin)
        self.owner.begin_cpu(self.first, 'kitchen-1', self.pin)

    def test_unknown_or_observation_gap_restarts_grace(self):
        self.assertIsNone(self.owner.observe_and_claim(self.first, 'offline', 0))
        self.assertIsNone(self.owner.observe_and_claim(self.first, 'offline', 300))
        self.assertIsNone(self.owner.observe_and_claim(self.first, 'unknown', 310))
        self.assertEqual(self.offline_for_grace(self.first, 320), 'cpu')

    def test_two_scheduler_instances_cannot_get_two_cpu_claims(self):
        self.owner.register(self.second, 'ordinary', 'kitchen-2', self.pin)
        for second in range(0, 300, 10):
            self.assertIsNone(self.owner.observe_and_claim(self.first, 'offline', second))
            self.assertIsNone(self.owner.observe_and_claim(self.second, 'offline', second))
        self.assertEqual(self.owner.observe_and_claim(self.first, 'offline', 300), 'cpu')
        independent = MODULE.BenchmarkOwnership(self.db)
        self.owner.begin_cpu(self.first, 'kitchen-1', self.pin)
        with self.assertRaisesRegex(ValueError, 'fresh, exclusive'):
            independent.begin_cpu(self.first, 'kitchen-1', self.pin)
        self.assertIsNone(independent.observe_and_claim(self.second, 'offline', 300))
        independent.finish(self.first, 'cpu', True)
        self.assertEqual(independent.observe_and_claim(self.second, 'offline', 310), 'cpu')

    @patch.object(MODULE.subprocess, 'check_output')
    def test_probe_distinguishes_known_offline_peer_from_uncertainty(self, status):
        peer = {'HostName': 'Rupali', 'Online': False, 'UserID': 7}
        snapshot = {'BackendState': 'Running', 'Self': {'HostName': 'Lenovo', 'UserID': 7}, 'Peer': {'x': peer}}
        for state, expected in ((False, 'offline'), (True, 'online'), (None, 'unknown')):
            peer['Online'] = state
            status.return_value = json.dumps(snapshot)
            self.assertEqual(MODULE.paired_peer_reachability('tailscale', 'Lenovo', 'Rupali'), expected)
        status.side_effect = subprocess.TimeoutExpired('tailscale', 10)
        self.assertEqual(MODULE.paired_peer_reachability('tailscale', 'Lenovo', 'Rupali'), 'unknown')


if __name__ == '__main__':
    unittest.main()

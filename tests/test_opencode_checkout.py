"""Real Git fixtures: checkout mismatch fails before any model/credential access."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('audit', Path(__file__).parents[1] / 'scripts/opencode_audit.py')
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

class CheckoutTests(unittest.TestCase):
    def test_identity_dirty_tree_and_no_model_on_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'target'
            repo.mkdir()
            def git(*args):
                return subprocess.check_output(['git', *args], cwd=repo, text=True, stderr=subprocess.DEVNULL).strip()
            git('init')
            git('config', 'user.name', 'Fixture')
            git('config', 'user.email', 'fixture@example.invalid')
            git('remote', 'add', 'origin', 'https://github.com/apotet/netops-academy.git')
            (repo / 'evidence.txt').write_text('safe evidence\n')
            git('add', '.')
            git('commit', '-m', 'fixture')
            sha = git('rev-parse', 'HEAD')
            tree = git('rev-parse', 'HEAD^{tree}')
            with self.assertRaisesRegex(RuntimeError, 'detached'):
                audit.verify_checkout(repo, sha, '')
            git('checkout', '--detach', sha)
            self.assertEqual(audit.verify_checkout(repo, sha, '', 'apotet/netops-academy', tree)['tree'], tree)
            real_run = subprocess.run
            def guard(command, **kwargs):
                if command[0] != 'git':
                    raise AssertionError('model invoked')
                return real_run(command, **kwargs)
            for expected_sha, expected_repo, expected_tree in [
                ('0'*40, 'apotet/netops-academy', tree),
                (sha, 'apotet/my-gemini-mirror-site', tree),
                (sha, 'apotet/netops-academy', '0'*40),
            ]:
                out = Path(tmp) / 'report'
                argv = ['audit', '--paid', '--repo', str(repo), '--expected-sha', expected_sha,
                        '--expected-repository', expected_repo, '--expected-tree', expected_tree, '--output', str(out)]
                with patch.object(sys, 'argv', argv), patch.dict(os.environ, {}, clear=True), patch.object(audit.subprocess, 'run', side_effect=guard):
                    with self.assertRaises(RuntimeError):
                        audit.main()
                result = json.loads((out / 'result.json').read_text())
                self.assertEqual(result['status'], 'failed')
                self.assertIn('UNVERIFIED', result['summary'])
            (repo / 'evidence.txt').write_text('modified\n')
            with self.assertRaisesRegex(RuntimeError, 'dirty'):
                audit.verify_checkout(repo, sha, '')

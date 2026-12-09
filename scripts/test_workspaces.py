"""Multi-root installs must cover actual IDE roots and leave the parent untouched."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from initialize import ROOT, workspace_roots


class MultiRootTests(unittest.TestCase):
    def test_jsonc_relative_absolute_paths_and_duplicates(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            (parent / 'hmi').mkdir()
            (parent / 'realtime').mkdir()
            workspace = parent / 'system.code-workspace'
            workspace.write_text('// header\n{"folders": [\n'
                                 '{"path":"hmi"}, /* comment */\n'
                                 + json.dumps({'path': str(parent / 'realtime')})
                                 + ', {"path":"./hmi"},],'
                                 '"settings":{"example":"https://host/a/*b*/",},}')
            self.assertEqual([parent.resolve() / 'hmi', parent.resolve() / 'realtime'],
                             workspace_roots(workspace))

    def test_multi_root_install_check_plan_and_preserve_workspace(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            roots = [parent / 'hmi', parent / 'realtime']
            for root in roots:
                root.mkdir()
            workspace = parent / 'system.code-workspace'
            original = '{"folders":[{"path":"hmi"},{"path":"realtime"}]}'
            workspace.write_text(original)
            command = [sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                       '--host', 'copilot', '--workspace-file', str(workspace), '--offline']
            result = subprocess.run(command + ['--plan'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertTrue(all(not (root / '.github').exists() for root in roots))
            # Preserve unrelated existing user instructions.
            (roots[0] / '.github').mkdir()
            entry = roots[0] / '.github/copilot-instructions.md'
            entry.write_text('User project rules\n')
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            for root in roots:
                self.assertTrue((root / '.github/skills/hmi-development/SKILL.md').is_file())
                self.assertEqual(4, len(list((root / '.github/agents').glob('*.agent.md'))))
            self.assertTrue(entry.read_text().startswith('User project rules\n'))
            self.assertFalse((parent / '.github').exists())
            self.assertEqual(original, workspace.read_text())
            before = {p: p.stat().st_mtime_ns for p in parent.rglob('*') if p.is_file()}
            result = subprocess.run(command + ['--check'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertEqual(before, {p: p.stat().st_mtime_ns for p in parent.rglob('*') if p.is_file()})
            explicit = [sys.executable, '-B', str(ROOT / 'scripts/initialize.py'), '--host', 'copilot',
                        '--workspace-folder', str(roots[0]), '--workspace-folder', str(roots[1]), '--check']
            result = subprocess.run(explicit, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_invalid_root_or_uri_fails_before_any_install(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            (parent / 'hmi').mkdir()
            workspace = parent / 'system.code-workspace'
            for invalid in ({'path': 'missing'}, {'uri': 'vscode-remote://host/rt'}):
                workspace.write_text(json.dumps({'folders': [{'path': 'hmi'}, invalid]}))
                result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                         '--host', 'copilot', '--workspace-file', str(workspace)],
                                        capture_output=True, text=True)
                self.assertNotEqual(0, result.returncode)
                self.assertFalse((parent / 'hmi/.github').exists())

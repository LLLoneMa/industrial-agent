"""Multi-root installs must cover actual IDE roots and leave the parent untouched."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from initialize import ROOT, workspace_roots, add_workspace_root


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
                       '--host', 'copilot', '--independent-workspaces', '--workspace-file', str(workspace), '--offline']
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
                        '--independent-workspaces', '--workspace-folder', str(roots[0]), '--workspace-folder', str(roots[1]), '--check']
            result = subprocess.run(explicit, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_workspace_file_cannot_implicitly_install_each_project(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for name in ('hmi', 'realtime'):
                (root / name).mkdir()
            workspace = root / 'system.code-workspace'
            workspace.write_text('{"folders":[{"path":"hmi"},{"path":"realtime"}]}')
            for options in (['--workspace-file', str(workspace)],
                            ['--workspace-folder', str(root / 'hmi'), '--workspace-folder', str(root / 'realtime')]):
                result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                         '--host', 'copilot'] + options, capture_output=True, text=True)
                self.assertNotEqual(0, result.returncode)
                self.assertIn('--independent-workspaces', result.stderr)
                self.assertFalse(list(root.rglob('.github')))

    def test_append_business_root_preserves_jsonc_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'hmi').mkdir()
            workspace = root / 'system.code-workspace'
            original = b'\xef\xbb\xbf{// keep header\n"folders":[{"path":"hmi"}, // keep folder\n],"settings":{"url":"https://host/[]",},}'
            workspace.write_bytes(original)
            self.assertTrue(add_workspace_root(workspace, root, dry_run=True))
            self.assertEqual(original, workspace.read_bytes())
            self.assertFalse(workspace.with_name(workspace.name + '.industrial-agent.bak').exists())
            self.assertTrue(add_workspace_root(workspace, root))
            self.assertEqual([root.resolve() / 'hmi', root.resolve()], workspace_roots(workspace))
            self.assertIn('// keep folder', workspace.read_text())
            self.assertIn('"settings":{"url":"https://host/[]",}', workspace.read_text())
            self.assertEqual(original, workspace.with_name(workspace.name + '.industrial-agent.bak').read_bytes())
            after = workspace.read_bytes()
            self.assertFalse(add_workspace_root(workspace, root))
            self.assertEqual(after, workspace.read_bytes())

    def test_append_installs_one_copy_and_check_is_read_only(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for name in ('hmi', 'realtime'):
                (root / name).mkdir()
            workspace = root / 'system.code-workspace'
            workspace.write_text('{"folders":[{"path":"hmi"},{"path":"realtime"}]}')
            command = [sys.executable, '-B', str(ROOT / 'scripts/initialize.py'), '--host', 'copilot',
                       '--workspace', str(root), '--add-workspace-root', str(workspace), '--offline']
            before = workspace.read_bytes()
            result = subprocess.run(command + ['--check'], capture_output=True, text=True)
            self.assertNotEqual(0, result.returncode)
            self.assertEqual(before, workspace.read_bytes())
            result = subprocess.run(command + ['--plan'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertEqual(before, workspace.read_bytes())
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertTrue((root / '.github/copilot-instructions.md').is_file())
            self.assertFalse((root / 'hmi/.github').exists())
            self.assertFalse((root / 'realtime/.github').exists())
            after = {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()}
            result = subprocess.run(command + ['--check'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertEqual(after, {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()})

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

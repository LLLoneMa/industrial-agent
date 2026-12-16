import contextlib
import io
import json
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import bootstrap


class BootstrapTests(unittest.TestCase):
    def test_dedicated_configuration_root_for_unrelated_projects(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            for name in ('repo-a', 'repo-b', 'workspace'):
                (parent / name).mkdir()
            workspace = parent / 'workspace/engineering.code-workspace'
            workspace.write_text(json.dumps({'folders': [{'path': '../repo-a'}, {'path': '../repo-b'}]}))
            target = parent / 'workspace/assistant-config'
            command = [sys.executable, '-B', str(bootstrap.ROOT / 'scripts/bootstrap.py'), '--host', 'copilot',
                       '--config-root', str(target), '--attach-assistant-folder', str(workspace), '--offline']
            result = subprocess.run(command + ['--plan'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertFalse(target.exists())
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertTrue((target / '.github/copilot-instructions.md').is_file())
            for name in ('repo-a', 'repo-b'):
                self.assertFalse((parent / name / '.github').exists())
            for flags in ([], ['--check']):
                result = subprocess.run(command[:command.index('--offline')] + flags, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_reuses_ready_runtime_without_mutations(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with patch('bootstrap.candidates', return_value=['existing-python']), patch('bootstrap.probe', return_value={'version': [3, 11, 15], 'ready': True}), patch('bootstrap.run') as run:
                self.assertEqual('existing-python', bootstrap.runtime(root))
                run.assert_not_called()
                self.assertEqual([], list(root.iterdir()))

    def test_skips_old_python_and_reuses_compatible_candidate(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch('bootstrap.candidates', return_value=['system-3.10', 'existing-3.11']), patch('bootstrap.probe', side_effect=[None, {'version': [3, 11, 15], 'ready': True}]), patch('bootstrap.run') as run:
                self.assertEqual('existing-3.11', bootstrap.runtime(Path(temporary)))
                run.assert_not_called()

    def test_readonly_never_prepares_environment(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch('bootstrap.candidates', return_value=[]), patch('bootstrap.run') as run:
                with self.assertRaisesRegex(ValueError, '只读'):
                    bootstrap.runtime(Path(temporary), readonly=True)
                run.assert_not_called()
                self.assertEqual([], list(Path(temporary).iterdir()))

    def test_missing_interpreter_uses_existing_uv_in_isolation_offline(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            commands = []
            def execute(command):
                commands.append([str(arg) for arg in command])
                if command[1] == 'venv':
                    Path(command[-1]).mkdir()
            with patch('bootstrap.candidates', return_value=[]), patch('bootstrap.shutil.which', return_value='/tools/uv'), patch('bootstrap.run', side_effect=execute), patch('bootstrap.probe', return_value={'version': [3, 11, 15], 'ready': True}), contextlib.redirect_stdout(io.StringIO()):
                executable = bootstrap.runtime(root, offline=True)
            self.assertEqual(str(bootstrap.python_path(root / '.industrial-agent/python')), executable)
            self.assertIn('--offline', commands[0])
            self.assertIn('--offline', commands[1])
            self.assertEqual(['pip', 'install'], commands[1][1:3])
            self.assertTrue((root / '.industrial-agent/python/.industrial-runtime').is_file())

    def test_existing_uv_creates_environment_for_python_without_ensurepip(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            commands = []
            def execute(command):
                commands.append([str(arg) for arg in command])
                if command[1] == 'venv':
                    Path(command[-1]).mkdir()
            with patch('bootstrap.candidates', return_value=['/tools/python3.11']), patch('bootstrap.probe', side_effect=[{'version': [3, 11, 15], 'ready': False}, {'version': [3, 11, 15], 'ready': True}]), patch('bootstrap.shutil.which', return_value='/tools/uv'), patch('bootstrap.run', side_effect=execute), contextlib.redirect_stdout(io.StringIO()):
                bootstrap.runtime(root)
            self.assertEqual(['/tools/uv', 'venv', '--python', '/tools/python3.11'], commands[0][:4])
            self.assertFalse(any('-m' in command and 'venv' in command for command in commands))

    def test_preserves_unmanaged_environment(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.industrial-agent/python').mkdir(parents=True)
            with patch('bootstrap.candidates', return_value=[]), patch('bootstrap.shutil.which', return_value='/tools/uv'), patch('bootstrap.run') as run:
                with self.assertRaisesRegex(ValueError, '保留原目录'):
                    bootstrap.runtime(root)
                run.assert_not_called()

    def test_rejects_config_directory_and_missing_root(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.github').mkdir()
            for target in (root / '.github', root / 'missing'):
                with self.assertRaises(ValueError):
                    bootstrap.project_root(target)

    def test_trusted_launcher_can_be_reused_for_readonly_plan(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.industrial-agent').mkdir()
            record = root / '.industrial-agent/python-runtime.json'
            record.write_text(json.dumps({'python': sys.executable}))
            before = {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()}
            launcher = sys.executable
            result = subprocess.run([launcher, '-B', str(bootstrap.ROOT / 'scripts/bootstrap.py'),
                                     '--host', 'codex', '--workspace', str(root), '--plan'],
                                    capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertEqual(before, {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()})
            self.assertFalse((root / '.agents').exists())

    def test_project_cannot_authorize_an_interpreter_even_for_readonly_plan(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            (root / '.industrial-agent').mkdir()
            marker = root / 'probe-ran'
            fake = root / 'fake-python'
            fake.write_text('#!/bin/sh\necho test > "' + str(marker) + '"\n')
            fake.chmod(0o700)
            (root / '.industrial-agent/python-runtime.json').write_text(json.dumps({'python': str(fake)}))
            for env in (root / '.venv', root / '.industrial-agent/python'):
                path = bootstrap.python_path(env)
                path.parent.mkdir(parents=True)
                path.symlink_to(fake)
            for flag in ('--plan', '--check'):
                subprocess.run([sys.executable, '-B', str(bootstrap.ROOT / 'scripts/bootstrap.py'),
                                '--host', 'codex', '--workspace', str(root), flag], cwd=root,
                               capture_output=True, text=True, timeout=30)
                self.assertFalse(marker.exists())
            with patch('bootstrap.shutil.which', return_value=str(fake)):
                self.assertEqual(bootstrap.candidates(root), [sys.executable])
                self.assertNotIn(str(fake), bootstrap.candidates(root))

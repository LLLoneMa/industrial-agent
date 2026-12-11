import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from build import ROOT
from native_plugins import HOSTS, populate_native, validate_native, MARKER


class NativePluginsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.packages = Path(cls.temp.name).resolve()
        for host in HOSTS:
            populate_native(host, cls.packages / host)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def run_cli(self, host, root, flags=(), development=True):
        return subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/native_plugins.py'),
                               '--host', host, '--source', str(self.packages / host),
                               '--workspace', str(root), *(['--development-register'] if host == 'copilot' and development else []), *flags], capture_output=True, text=True)

    def test_host_registrations_and_explicit_copilot_development_preserve_docs(self):
        for host in HOSTS:
            with self.subTest(host=host), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp).resolve()
                doc = root / 'docs/nested/process.txt'; doc.parent.mkdir(parents=True); doc.write_text('user process')
                plan = self.run_cli(host, root, ['--plan'])
                self.assertEqual(0, plan.returncode, plan.stdout + plan.stderr)
                self.assertFalse((root / 'industrial-agent').exists())
                result = self.run_cli(host, root)
                self.assertEqual(2 if host in ('codex', 'workbuddy') else 0, result.returncode, result.stdout + result.stderr)
                target = root / 'industrial-agent'
                agent_dir = target / ('com.github.copilot/agents' if host == 'copilot' else 'agents')
                self.assertEqual(5, len(list(agent_dir.glob('*.md'))))
                self.assertTrue(any(p.name.startswith('industrial-agent.') for p in agent_dir.glob('*.md')))
                self.assertTrue((target / 'references/workflow.md').is_file())
                for flags in ([], ['--check']):
                    result = self.run_cli(host, root, flags)
                    self.assertEqual(2 if not flags and host in ('codex', 'workbuddy') else 0, result.returncode, result.stdout + result.stderr)
                if host == 'codex':
                    self.assertEqual(5, len(list((root / '.codex/agents').glob('*.toml'))))
                    self.assertIn(str(target / 'agents/industrial-agent.md'), (root / '.codex/agents/industrial-agent.toml').read_text())
                doc.write_text('updated after installation')
                result = self.run_cli(host, root, ['--check'])
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                result = self.run_cli(host, root, ['--uninstall'])
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                self.assertFalse(target.exists())
                self.assertEqual('updated after installation', doc.read_text())

    def test_copilot_default_only_hands_off_to_host_without_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            ws = root / 'project.code-workspace'
            original = '{"folders":[{"path":"hmi"},{"path":"realtime"}]}'
            ws.write_text(original)
            result = self.run_cli('copilot', root, ['--editor-workspace', str(ws)], development=False)
            self.assertEqual(2, result.returncode, result.stdout + result.stderr)
            self.assertIn('host-native-install', result.stdout)
            self.assertIn('待宿主操作', result.stdout)
            self.assertEqual(original, ws.read_text())
            self.assertEqual([ws], list(root.iterdir()))
            result = self.run_cli('copilot', root, ['--check'], development=False)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertIn('均未验证', result.stdout)
            self.assertFalse((root / 'industrial-agent').exists())

    def test_copilot_workspace_plugin_registration_keeps_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            ws = root / 'project.code-workspace'
            ws.write_text('{// keep layout\n"folders":[{"path":"hmi"},{"path":"realtime"}],"settings":{"editor.fontSize":17}}')
            flags = ['--editor-workspace', str(ws)]
            result = self.run_cli('copilot', root, flags)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            from editor_workspace import Document
            data = Document(ws.read_text()).data
            self.assertEqual([{'path': 'hmi'}, {'path': 'realtime'}], data['folders'])
            self.assertTrue(data['settings']['chat.pluginLocations'][str(root / 'industrial-agent')])
            self.assertEqual(17, data['settings']['editor.fontSize'])
            self.assertIn('// keep layout', ws.read_text())
            result = self.run_cli('copilot', root, flags + ['--check'])
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_copilot_exposes_only_main_entry_and_keeps_internal_delegation(self):
        import shutil
        import yaml
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'plugin'
            shutil.copytree(self.packages / 'copilot', source)
            agents = source / 'com.github.copilot/agents'
            visible = []
            for path in agents.glob('*.md'):
                header = yaml.safe_load(path.read_text().split('---', 2)[1])
                if header['user-invocable']:
                    visible.append(header['name'])
                self.assertIs(header['disable-model-invocation'], False)
            self.assertEqual(['industrial-agent'], visible)
            internal = agents / 'industrial-it-engineer.agent.md'
            original = internal.read_text()
            internal.write_text(original.replace('user-invocable: false', 'user-invocable: true'))
            with self.assertRaisesRegex(ValueError, '内部'):
                validate_native('copilot', source)
            internal.write_text(original)
            main = agents / 'industrial-agent.agent.md'
            main.write_text(main.read_text().replace('user-invocable: true', 'user-invocable: false'))
            with self.assertRaisesRegex(ValueError, '主入口'):
                validate_native('copilot', source)

    def test_incomplete_native_entry_is_rejected_before_registration(self):
        import shutil
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); source = root / 'source'
            shutil.copytree(self.packages / 'copilot', source)
            (source / 'com.github.copilot/agents/industrial-agent.agent.md').unlink()
            workspace = root / 'business'; workspace.mkdir()
            result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/native_plugins.py'),
                                     '--host', 'copilot', '--development-register', '--source', str(source), '--workspace', str(workspace)],
                                    capture_output=True, text=True)
            self.assertNotEqual(0, result.returncode)
            self.assertIn('原生声明不完整', result.stderr)
            self.assertEqual([], list(workspace.iterdir()))

    def test_disabled_settings_and_modified_plugin_are_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); config = root / '.vscode/settings.json'
            config.parent.mkdir(); config.write_text('{"chat.plugins.enabled":false}')
            before = config.read_bytes()
            result = self.run_cli('copilot', root)
            self.assertNotEqual(0, result.returncode)
            self.assertEqual(before, config.read_bytes())
            self.assertFalse((root / 'industrial-agent').exists())
            config.write_text('{"editor.fontSize":17}')
            result = self.run_cli('copilot', root)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            modified = root / 'industrial-agent/references/workflow.md'; modified.write_text('local changes')
            for flags in (['--update'], ['--uninstall']):
                result = self.run_cli('copilot', root, flags)
                self.assertNotEqual(0, result.returncode)
                self.assertEqual('local changes', modified.read_text())

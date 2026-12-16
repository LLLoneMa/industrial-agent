import hashlib
import contextlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from build import ROOT
import native_plugins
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

    def test_private_config_has_only_one_owner_only_rollback_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            path = root / '.vscode/settings.json'
            path.parent.mkdir()
            original = b'\xef\xbb\xbf{\r\n  "fixture": "not-a-real-credential"\r\n}\r\n'
            path.write_bytes(original)
            path.chmod(0o600)
            result = self.run_cli('copilot', root)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertNotIn('not-a-real-credential', result.stdout + result.stderr)
            self.assertEqual(0o600, (root / 'industrial-agent' / MARKER).stat().st_mode & 0o777)
            self.assertFalse(path.with_name(path.name + '.industrial-plugin.bak').exists())
            self.assertTrue(path.read_bytes().startswith(b'\xef\xbb\xbf'))
            self.assertNotIn(b'\n', path.read_bytes().replace(b'\r\n', b''))
            self.assertEqual(0, self.run_cli('copilot', root, ['--uninstall']).returncode)
            self.assertEqual(path.read_bytes(), original)
            self.assertEqual(0o600, path.stat().st_mode & 0o777)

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
                knowledge = root / '.industrial-agent'
                self.assertFalse((knowledge / 'project.json').exists())
                expected = {}
                for name in ('project.json', 'docs/guide.md', 'references/notes.md', 'python-runtime.json'):
                    path = knowledge / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    expected[path] = ('customer ' + name).encode()
                    path.write_bytes(expected[path])
                update = self.run_cli(host, root, ['--update'])
                self.assertEqual(2 if host in ('codex', 'workbuddy') else 0, update.returncode, update.stderr)
                doc.write_text('updated after installation')
                result = self.run_cli(host, root, ['--check'])
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                result = self.run_cli(host, root, ['--uninstall'])
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                self.assertFalse(target.exists())
                self.assertEqual('updated after installation', doc.read_text())
                for path, content in expected.items():
                    self.assertEqual(content, path.read_bytes())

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

    def test_update_swap_failure_restores_original_plugin_and_record(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            self.assertEqual(0, self.run_cli('claude-code', root).returncode)
            target = root / 'industrial-agent'
            before = native_plugins.hashes(target)
            receipt = (target / MARKER).read_bytes()
            incoming = root / 'next'
            shutil.copytree(self.packages / 'claude-code', incoming)
            (incoming / 'references/delivery.md').write_text('new release')
            rename = Path.rename
            def fail_swap(path, dest):
                if path.name == 'plugin' and dest == target:
                    raise OSError('test interrupted swap')
                return rename(path, dest)
            with (patch.object(Path, 'rename', fail_swap), contextlib.redirect_stdout(io.StringIO()),
                  contextlib.redirect_stderr(io.StringIO())):
                code = native_plugins.main(['--host', 'claude-code', '--source', str(incoming),
                                            '--workspace', str(root), '--update'])
            self.assertEqual(code, 1)
            self.assertEqual(before, native_plugins.hashes(target))
            self.assertEqual(receipt, (target / MARKER).read_bytes())
            self.assertEqual(0, self.run_cli('claude-code', root, ['--check']).returncode)
            def fail_both(path, dest):
                if dest == target:
                    raise OSError('test interrupted recovery')
                return rename(path, dest)
            with (patch.object(Path, 'rename', fail_both), contextlib.redirect_stdout(io.StringIO()),
                  contextlib.redirect_stderr(io.StringIO())):
                code = native_plugins.main(['--host', 'claude-code', '--source', str(incoming),
                                            '--workspace', str(root), '--update'])
            self.assertEqual(code, 1)
            backup, = root.glob('.industrial-previous-*')
            self.assertEqual(before, native_plugins.hashes(backup))
            self.assertEqual(receipt, (backup / MARKER).read_bytes())

    def test_existing_codex_bridge_and_byte_exact_settings_survive_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            source = self.packages / 'codex'
            bridge, text = native_plugins.codex_bridges(root, source)[0]
            original = text.replace(str(source), str(root / 'industrial-agent')).encode()
            bridge.parent.mkdir(parents=True)
            bridge.write_bytes(original)
            settings = root / '.codex/config.toml'
            before = b'\xef\xbb\xbf# customer\r\n'
            settings.write_bytes(before)
            for flags, expected in [([],2), (['--update'],2), (['--check'],0), (['--uninstall'],0)]:
                result = self.run_cli('codex', root, flags)
                self.assertEqual(result.returncode, expected, result.stderr)
            self.assertEqual(bridge.read_bytes(), original)
            self.assertEqual(settings.read_bytes(), before)

    def crash(self, root, source, flags, point):
        driver = root / 'crash-driver.py'
        driver.write_text('''import os, sys
from pathlib import Path
sys.path.insert(0, %r)
import native_plugins as n
write = n.write
rename = Path.rename
def changed(path, text):
    if %r == 'before-receipt' and path.name == n.MARKER: os._exit(73)
    write(path, text)
    if %r == 'after-config' and path.name == 'settings.local.json': os._exit(73)
def moved(path, dest):
    result = rename(path, dest)
    if %r == 'after-move' and path == Path(%r) / 'industrial-agent': os._exit(73)
    return result
n.write = changed
Path.rename = moved
sys.exit(n.main(%r))
''' % (str(ROOT / 'scripts'), point, point, point, str(root),
       ['--host', 'claude-code', '--source', str(source), '--workspace', str(root), *flags]))
        result = subprocess.run([sys.executable, '-B', str(driver)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 73, result.stdout + result.stderr)
        self.assertNotIn('FAKE-W13-PRIVATE', result.stdout + result.stderr)
        return result

    def test_readonly_configuration_and_old_backup_are_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); path = root / '.claude/settings.local.json'
            path.parent.mkdir(); path.write_text('{"fixture":"FAKE-W13-PRIVATE"}')
            path.chmod(0o400); original = path.read_bytes()
            result = self.run_cli('claude-code', root)
            self.assertEqual(result.returncode, 1)
            self.assertIn(str(path), result.stderr)
            self.assertEqual(path.read_bytes(), original)
            self.assertFalse((root / 'industrial-agent').exists())
            path.chmod(0o600)
            legacy = path.with_name(path.name + '.industrial-plugin.bak')
            legacy.write_bytes(original); legacy.chmod(0o644)
            result = self.run_cli('claude-code', root)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn(str(legacy), result.stderr)
            self.assertIn('宽于', result.stderr)
            self.assertNotIn('FAKE-W13-PRIVATE', result.stdout + result.stderr)
            self.assertEqual((legacy.read_bytes(), legacy.stat().st_mode & 0o777), (original, 0o644))

    def test_process_exit_install_update_uninstall_restore_exact_private_state(self):
        for operation, point in [('install', 'after-config'), ('install', 'before-receipt'),
                                 ('update', 'after-move'), ('update', 'before-receipt'),
                                 ('uninstall', 'after-move'), ('uninstall', 'after-config')]:
            with self.subTest(operation=operation, point=point), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp).resolve(); path = root / '.claude/settings.local.json'
                path.parent.mkdir(); original = b'\xef\xbb\xbf{\r\n"fixture":"FAKE-W13-PRIVATE", "custom":7\r\n}\r\n'
                path.write_bytes(original); path.chmod(0o600)
                source = self.packages / 'claude-code'
                if operation != 'install':
                    self.assertEqual(self.run_cli('claude-code', root).returncode, 0)
                config_before = path.read_bytes()
                target = root / 'industrial-agent'
                old_hash = native_plugins.hashes(target) if target.exists() else None
                receipt = (target / MARKER).read_bytes() if target.exists() else None
                if operation == 'update':
                    source = root / 'next'; shutil.copytree(self.packages / 'claude-code', source)
                    (source / 'references/delivery.md').write_text('test release')
                flags = [] if operation == 'install' else ['--' + operation]
                self.crash(root, source, flags, point)
                state = root / '.industrial-installation/state.json'
                self.assertEqual(state.stat().st_mode & 0o777, 0o600)
                self.assertEqual(state.parent.stat().st_mode & 0o777, 0o700)
                self.assertEqual(self.run_cli('claude-code', root, ['--check']).returncode, 1)
                status = self.run_cli('claude-code', root, ['--recovery-status'])
                self.assertNotIn('FAKE-W13-PRIVATE', status.stdout + status.stderr)
                result = self.run_cli('claude-code', root, ['--recover'])
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(path.read_bytes(), config_before)
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                if old_hash is None:
                    self.assertFalse(target.exists())
                else:
                    self.assertEqual(native_plugins.hashes(target), old_hash)
                    self.assertEqual((target / MARKER).read_bytes(), receipt)
                self.assertNotIn('original', state.read_text())
                self.assertEqual(json.loads(state.read_text())['status'], 'restored')
                # A recovered installation can proceed again without overwriting business data.
                self.assertEqual(self.run_cli('claude-code', root).returncode, 0)

    def test_recovery_keeps_later_customer_changes_and_never_logs_contents(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); path = root / '.claude/settings.local.json'
            path.parent.mkdir(); path.write_text('{"fixture":"FAKE-W13-PRIVATE"}'); path.chmod(0o600)
            self.crash(root, self.packages / 'claude-code', [], 'after-config')
            changed = path.read_text().replace('FAKE-W13-PRIVATE', 'FAKE-W13-PRIVATE-NEW')
            path.write_text(changed)
            result = self.run_cli('claude-code', root, ['--recover'])
            self.assertEqual(result.returncode, 1)
            self.assertIn('conflict', result.stdout)
            self.assertEqual(path.read_text(), changed)
            self.assertNotIn('FAKE-W13-PRIVATE', result.stdout + result.stderr)
            self.assertTrue((root / 'industrial-agent').exists())
            self.assertEqual(self.run_cli('claude-code', root).returncode, 1)

    def test_recovery_does_not_claim_unknown_paths_or_other_roots(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve(); path = root / '.claude/settings.local.json'
            path.parent.mkdir(); path.write_text('{"fixture":"FAKE-W13-PRIVATE"}')
            self.crash(root, self.packages / 'claude-code', [], 'after-config')
            state = root / '.industrial-installation/state.json'; original = state.read_bytes()
            data = json.loads(original); data['entries'][0]['path'] = str(root.parent / 'outside-private')
            state.write_text(json.dumps(data))
            self.assertEqual(self.run_cli('claude-code', root, ['--recovery-status']).returncode, 1)
            self.assertEqual(self.run_cli('claude-code', root, ['--recover']).returncode, 1)
            state.write_bytes(original)
            data = json.loads(original); data['binding']['inode'] += 1; state.write_text(json.dumps(data))
            self.assertEqual(self.run_cli('claude-code', root, ['--recover']).returncode, 1)

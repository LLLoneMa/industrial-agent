import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from editor_workspace import Document, attach_assistant
from initialize import ROOT


class AssistantFolderTests(unittest.TestCase):
    def test_attach_only_configuration_preserves_comments_and_user_settings(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            workspace = root / 'engineering.code-workspace'
            original = '{// keep layout\n"folders":[{"path":"hmi"},{"path":"realtime"},],"settings":{"editor.fontSize":16,"chat.agentFilesLocations":{"/other/agents":true},},}'
            workspace.write_text(original)
            self.assertTrue(attach_assistant(workspace, root, dry_run=True)['changed'])
            self.assertEqual(original, workspace.read_text())
            attach_assistant(workspace, root)
            data = Document(workspace.read_text()).data
            self.assertEqual(['hmi', 'realtime', str(root / '.github')], [f['path'] for f in data['folders']])
            self.assertEqual(16, data['settings']['editor.fontSize'])
            self.assertTrue(data['settings']['chat.agentFilesLocations']['/other/agents'])
            self.assertTrue(data['settings']['chat.agentSkillsLocations'][str(root / '.github/skills')])
            self.assertIn('// keep layout', workspace.read_text())
            before = workspace.read_bytes()
            self.assertFalse(attach_assistant(workspace, root)['changed'])
            self.assertEqual(before, workspace.read_bytes())

    def test_migrate_only_parent_proven_added_by_legacy_installer(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            workspace = root / 'engineering.code-workspace'
            original = {'folders': [{'path': 'hmi'}, {'path': 'realtime'}]}
            workspace.write_text(json.dumps({'folders': original['folders'] + [{'path': str(root)}]}))
            # Without an install backup, never remove a user-owned folder.
            self.assertFalse(attach_assistant(workspace, root, dry_run=True)['removed_legacy_root'])
            workspace.with_name(workspace.name + '.industrial-agent.bak').write_text(json.dumps(original))
            result = attach_assistant(workspace, root)
            self.assertTrue(result['removed_legacy_root'])
            paths = [f['path'] for f in Document(workspace.read_text()).data['folders']]
            self.assertNotIn(str(root), paths)
            self.assertIn('hmi', paths)
            self.assertIn('realtime', paths)
            self.assertIn(str(root / '.github'), paths)

    def test_disabled_setting_is_not_overridden(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            workspace = root / 'engineering.code-workspace'
            original = '{"folders":[],"settings":{"chat.useAgentSkills":false}}'
            workspace.write_text(original)
            with self.assertRaises(ValueError):
                attach_assistant(workspace, root)
            self.assertEqual(original, workspace.read_text())

    def test_multi_root_without_active_workspace_fails_before_writes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/bootstrap.py'),
                                     '--host', 'copilot', '--workspace', str(root), '--multi-root'],
                                    capture_output=True, text=True)
            self.assertNotEqual(0, result.returncode)
            self.assertIn('工作区接入未完成', result.stderr)
            self.assertEqual([], list(root.iterdir()))

    def test_cli_install_check_and_uninstall_keep_business_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            for name in ('hmi', 'realtime'):
                (root / name).mkdir()
            workspace = root / 'engineering.code-workspace'
            workspace.write_text('{"folders":[{"path":"hmi"},{"path":"realtime"}]}')
            docs = root / 'docs/user.md'; docs.parent.mkdir(); docs.write_text('User material')
            command = [sys.executable, '-B', str(ROOT / 'scripts/bootstrap.py'), '--host', 'copilot',
                       '--workspace', str(root), '--multi-root', '--editor-workspace', str(workspace)]
            result = subprocess.run(command + ['--plan'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertFalse((root / '.github').exists())
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            installed = root / 'industrial-agent'
            wrapper = installed / '.github/instructions/industrial-assistant.instructions.md'
            self.assertIn('applyTo: "**"', wrapper.read_text())
            self.assertFalse((root / 'hmi/.github').exists())
            data = Document(workspace.read_text()).data
            self.assertEqual(str(installed), data['folders'][-1]['path'])
            self.assertNotIn('chat.agentSkillsLocations', data['settings'])
            for role in (installed / '.github/agents').glob('*.agent.md'):
                self.assertIn('disable-model-invocation: false', role.read_text())
            self.assertEqual(5, len(list((installed / '.github/agents').glob('*.agent.md'))))
            before = {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()}
            # Workspace attachment is persisted; a plain repeat check must still validate it.
            plain = command[:command.index('--multi-root')]
            result = subprocess.run(plain + ['--check'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertEqual(before, {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()})
            role = next((installed / '.github/agents').glob('*.agent.md'))
            original_role = role.read_text()
            role.write_text(original_role.replace('disable-model-invocation: false', 'disable-model-invocation: true'))
            blocked = subprocess.run(plain + ['--check'], capture_output=True, text=True)
            self.assertNotEqual(0, blocked.returncode)
            self.assertIn('子代理调用', blocked.stdout + blocked.stderr)
            role.write_text(original_role)
            workspace.write_text('{"folders":[{"path":"hmi"},{"path":"realtime"}]}')
            missing = subprocess.run(plain + ['--check'], capture_output=True, text=True)
            self.assertNotEqual(0, missing.returncode)
            result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/uninstall.py'), '--host', 'copilot', '--workspace', str(installed)], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertFalse(wrapper.exists())
            self.assertEqual('User material', docs.read_text())

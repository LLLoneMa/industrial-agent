import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from initialize import ROOT, ensure_skills
from host_instructions import connect_workspace, connect_agents, check_workspace, native_agents, HOST_PATHS, INSTRUCTION_PATHS, START, END
from skill_registry import materialize
from test_initialize import fixture


class EnsureTests(unittest.TestCase):
    def test_reuses_existing_unmanaged_skill_without_network_or_writes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            existing = root / 'host-plugin/demo-skill'
            materialize(item, archive, existing)
            destination = root / 'project/skills'
            before = (existing / 'SKILL.md').read_bytes()
            with patch('initialize.load_registry', return_value=[item]):
                with patch('initialize.download_archive', side_effect=AssertionError('unexpected download')):
                    with contextlib.redirect_stdout(io.StringIO()):
                        results = ensure_skills(destination, ['demo-skill'], search_dirs=[existing.parent])
            self.assertEqual('available', results[0]['status'])
            self.assertEqual(str((existing / 'SKILL.md').resolve()), results[0]['path'])
            self.assertEqual(before, (existing / 'SKILL.md').read_bytes())
            self.assertFalse(destination.exists())

    def test_missing_skill_is_installed_then_reused_with_progress_and_readable_path(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            destination = root / 'skills'
            output = io.StringIO()
            with patch('initialize.load_registry', return_value=[item]):
                with patch('initialize.download_archive', return_value=archive) as download:
                    with contextlib.redirect_stdout(output):
                        results = ensure_skills(destination, ['demo-skill'])
                        again = ensure_skills(destination, ['demo-skill'])
                    self.assertEqual(1, download.call_count)
            self.assertEqual('installed', results[0]['status'])
            self.assertEqual('available', again[0]['status'])
            self.assertTrue(Path(results[0]['path']).is_file())
            self.assertIn('缺少技能', output.getvalue())
            self.assertIn('正在安装', output.getvalue())
            self.assertIn('安装成功', output.getvalue())
            self.assertIn('继续原任务', output.getvalue())

    def test_invalid_existing_skill_is_preserved_and_does_not_trigger_download(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            destination = root / 'skills'
            existing = destination / 'demo-skill'
            materialize(item, archive, existing)
            (existing / 'references/example.md').unlink()
            with patch('initialize.load_registry', return_value=[item]):
                with patch('initialize.download_archive', side_effect=AssertionError('unexpected download')):
                    with contextlib.redirect_stdout(io.StringIO()):
                        results = ensure_skills(destination, ['demo-skill'])
            self.assertEqual('failed', results[0]['status'])
            self.assertTrue((existing / 'SKILL.md').exists())
            self.assertFalse((existing / 'references/example.md').exists())

    def test_offline_missing_dependency_fails_but_owned_guidance_remains_available(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, _ = fixture(root)
            destination = root / 'skills'
            with patch('initialize.load_registry', return_value=[item]):
                with contextlib.redirect_stdout(io.StringIO()):
                    results = ensure_skills(destination, ['demo-skill', 'rt-development'],
                                            offline=True, cache=root / 'empty-cache')
            self.assertEqual(['failed', 'available'], [item['status'] for item in results])
            self.assertTrue(Path(results[1]['path']).is_file())
            self.assertFalse((destination / 'demo-skill').exists())

    def test_unknown_skill_is_rejected_without_writes(self):
        with tempfile.TemporaryDirectory() as temporary:
            destination = Path(temporary) / 'skills'
            with self.assertRaises(ValueError):
                ensure_skills(destination, ['unconfigured-skill'])
            self.assertFalse(destination.exists())

    def test_bootstrap_preserves_existing_rules_and_is_idempotent_for_each_host(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for host, filename in [('codex', 'AGENTS.md'), ('claude-code', 'CLAUDE.md'),
                                   ('copilot', '.github/copilot-instructions.md'),
                                   ('workbuddy', '.codebuddy/rules/industrial-assistant.md')]:
                workspace = root / host
                target = workspace / filename
                target.parent.mkdir(parents=True)
                target.write_text('# Existing project rules\nPreserve this.\n')
                self.assertEqual(target.resolve(), connect_workspace(workspace, host))
                before = target.read_text()
                connect_workspace(workspace, host)
                self.assertEqual(before, target.read_text())
                self.assertIn('# Existing project rules\nPreserve this.\n', before)
                self.assertEqual(1, before.count(START))
                self.assertEqual(1, before.count(END))

    def test_bootstrap_conflict_does_not_change_instruction_file(self):
        with tempfile.TemporaryDirectory() as temporary:
            workspace = Path(temporary)
            target = workspace / 'AGENTS.md'
            content = '# Existing\n' + START
            target.write_text(content)
            with self.assertRaises(ValueError):
                connect_workspace(workspace, 'codex')
            self.assertEqual(content, target.read_text())

    def test_default_cli_connects_workspace_without_downloading_optional_skills(self):
        with tempfile.TemporaryDirectory() as temporary:
            workspace = Path(temporary)
            command = [sys.executable, '-B', str(ROOT / 'scripts/initialize.py'), '--host', 'codex',
                       '--workspace', str(workspace), '--events-json']
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            events = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertTrue(any(item['event'] == 'bootstrap' for item in events))
            self.assertTrue((workspace / 'AGENTS.md').is_file())
            self.assertTrue((workspace / '.agents/skills/industrial-initialize/context/scripts/host_instructions.py').is_file())
            self.assertFalse((workspace / '.agents/skills/vue').exists())
            # A task can now use the installed resolver without another initialization prompt.
            resolver = workspace / '.agents/skills/industrial-initialize/context/scripts/initialize.py'
            result = subprocess.run([sys.executable, '-B', str(resolver), '--ensure', '--host', 'codex',
                                     '--workspace', str(workspace), '--skill', 'rt-development', '--events-json'],
                                    capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            events = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertTrue(any(item['event'] == 'available' and Path(item['path']).is_file() for item in events))
            self.assertFalse(any(item['event'] == 'start' for item in events))

    def test_each_host_installs_native_roles_and_entry_then_checks_without_writes(self):
        import tomllib
        import yaml
        with tempfile.TemporaryDirectory() as temporary:
            for host in HOST_PATHS:
                with self.subTest(host=host):
                    workspace = Path(temporary) / host / 'project with spaces'
                    result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                             '--host', host, '--workspace', str(workspace), '--events-json'],
                                            capture_output=True, text=True)
                    self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                    entry = workspace / INSTRUCTION_PATHS[host]
                    self.assertIn('industrial-development/SKILL.md', entry.read_text())
                    for relative in native_agents(host):
                        target = workspace / relative
                        if target.suffix == '.toml':
                            role = tomllib.loads(target.read_text())
                            self.assertIn('developer_instructions', role)
                        else:
                            role = yaml.safe_load(target.read_text().split('---', 2)[1])
                        self.assertTrue(role['name'].startswith('industrial-'))
                        self.assertTrue(role['description'])
                    before = {p: p.stat().st_mtime_ns for p in workspace.rglob('*') if p.is_file()}
                    result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                             '--host', host, '--workspace', str(workspace), '--check'],
                                            capture_output=True, text=True)
                    self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                    self.assertEqual(before, {p: p.stat().st_mtime_ns for p in workspace.rglob('*') if p.is_file()})
                    self.assertFalse((workspace / HOST_PATHS[host] / 'vue').exists())

    def test_native_agent_conflicts_are_preserved_before_other_agents_are_written(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            files = connect_agents(root, 'workbuddy')
            changed = files[-1]
            changed.write_text(changed.read_text() + '\nLocal changes\n')
            first = files[0]
            first.unlink()
            with self.assertRaisesRegex(ValueError, '本地修改'):
                connect_agents(root, 'workbuddy')
            self.assertFalse(first.exists())
            self.assertIn('Local changes', changed.read_text())

    def test_disabled_workbuddy_rule_is_preserved_and_plan_creates_no_entry(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            target = root / INSTRUCTION_PATHS['workbuddy']
            target.parent.mkdir(parents=True)
            content = '---\nalwaysApply: false\nenabled: false\n---\nKeep disabled\n'
            target.write_text(content)
            with self.assertRaisesRegex(ValueError, '禁用'):
                connect_workspace(root, 'workbuddy')
            self.assertEqual(content, target.read_text())
            untouched = root / 'plan-only'
            result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                     '--host', 'workbuddy', '--workspace', str(untouched), '--plan'],
                                    capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertFalse(untouched.exists())


if __name__ == '__main__':
    unittest.main()

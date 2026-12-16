import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from initialize import initialize
from build import skill_sources
from host_instructions import HOST_PATHS, INSTRUCTION_PATHS, connect_agents, connect_workspace, native_agents, START
from skill_registry import tree_digest
from uninstall import uninstall, digest_tree


class UninstallTests(unittest.TestCase):
    def install(self, root, host):
        with contextlib.redirect_stdout(io.StringIO()):
            initialize(root / HOST_PATHS[host], list(skill_sources()))
        connect_agents(root, host)
        connect_workspace(root, host)

    def test_all_hosts_preserve_docs_source_and_other_host_configuration(self):
        with tempfile.TemporaryDirectory() as temporary:
            for host in HOST_PATHS:
                with self.subTest(host=host):
                    root = Path(temporary) / host
                    for relative in ('.industrial-agent/project.json', '.industrial-agent/docs/guide.md',
                                     '.industrial-agent/references/notes.md', '.industrial-agent/python-runtime.json',
                                     'docs/references/process/notes.md', 'docs/references/hmi/screen.png',
                                     'hmi/src/main.js', 'realtime/main.c', '.github/workflows/user.yml'):
                        path = root / relative
                        path.parent.mkdir(parents=True, exist_ok=True)
                        path.write_bytes(b'User data must remain unchanged.')
                    expected = {p: p.read_bytes() for p in root.rglob('*') if p.is_file()}
                    self.install(root, host)
                    skill = root / HOST_PATHS[host] / 'hmi-development'
                    self.assertEqual(tree_digest(skill), digest_tree(skill))
                    before = {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()}
                    plan = uninstall(root, host, plan=True)
                    self.assertTrue(plan['actions'])
                    self.assertEqual(before, {p: p.stat().st_mtime_ns for p in root.rglob('*') if p.is_file()})
                    result = uninstall(root, host)
                    self.assertFalse(result['preserved'])
                    for path, content in expected.items():
                        self.assertEqual(content, path.read_bytes())
                    self.assertFalse((root / INSTRUCTION_PATHS[host]).exists())
                    self.assertFalse(skill.exists())
                    self.assertFalse(uninstall(root, host)['actions'])

    def test_modified_resources_and_user_entry_are_preserved(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            entry = root / 'AGENTS.md'
            entry.write_text('Original user rules\n')
            self.install(root, 'codex')
            skill = root / HOST_PATHS['codex'] / 'hmi-development'
            (skill / 'SKILL.md').write_text((skill / 'SKILL.md').read_text() + '\nUser changes\n')
            role = root / next(iter(native_agents('codex')))
            role.write_text(role.read_text() + '\n# User changes\n')
            result = uninstall(root, 'codex')
            self.assertEqual(2, len(result['preserved']))
            self.assertTrue(skill.exists())
            self.assertIn('User changes', role.read_text())
            self.assertIn('Original user rules', entry.read_text())
            self.assertNotIn(START, entry.read_text())

    def test_modified_managed_entry_is_not_removed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.install(root, 'copilot')
            entry = root / INSTRUCTION_PATHS['copilot']
            entry.write_text(entry.read_text().replace('## Industrial Agent', '## My customized Agent'))
            result = uninstall(root, 'copilot')
            self.assertTrue(result['preserved'])
            self.assertIn('My customized Agent', entry.read_text())

    def test_receipt_cannot_delete_project_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            docs = root / 'docs/notes.md'
            docs.parent.mkdir(); docs.write_text('User data')
            self.install(root, 'copilot')
            receipt = root / '.github/.industrial-agents.json'
            receipt.write_text(json.dumps({'docs/notes.md': 'fake'}))
            with self.assertRaises(ValueError):
                uninstall(root, 'copilot')
            self.assertEqual('User data', docs.read_text())
            self.assertTrue((root / '.github/skills/hmi-development').exists())

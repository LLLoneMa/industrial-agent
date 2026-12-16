"""Regression coverage for code-server workspace skill installation and the read-only probe."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from build import build
from cline_install import install, files


class ClineWorkspaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name).resolve()
        cls.package = cls.root / 'candidate'
        output = build(cls.root / 'export', ('cline',), archives=True)
        with zipfile.ZipFile(output / 'archives/industrial-agent-cline.zip') as archive:
            archive.extractall(cls.package)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=self.root)
        self.addCleanup(temp.cleanup)
        self.demo = Path(temp.name)
        self.entry = self.demo / '.cline/skills/industrial-agent'
        fake_home = patch.dict(os.environ, {'HOME': str(self.root / 'empty-home')})
        fake_home.start()
        self.addCleanup(fake_home.stop)
        for part in ('hmi/docs', 'rt-app', 'edge-gateway', 'documentation'):
            (self.demo / part).mkdir(parents=True)

    def probe(self, cwd, *args):
        return subprocess.run([sys.executable, '-I', '-S', '-B', str(self.entry / 'core/scripts/cline_probe.py'),
                               *map(str, args)], cwd=cwd, capture_output=True, text=True)

    def test_relocated_empty_install_plan_check_and_no_business_writes(self):
        for flags, expected in ((['--plan'], 'planned'), ([], 'installed'), ([], 'unchanged'), (['--check'], 'unchanged')):
            data = json.loads(subprocess.check_output([sys.executable, '-I', '-S', '-B',
                str(self.package / 'install.py'), '--workspace', str(self.demo), *flags], cwd=self.demo))
            self.assertFalse(data['actualHostInvocation'])
            self.assertEqual(expected, data['status'])
            self.assertEqual(expected != 'planned', self.entry.exists())
            self.assertFalse((self.demo / '.industrial-agent').exists())
        self.assertEqual([self.entry / 'SKILL.md'], list(self.entry.parent.glob('*/SKILL.md')))
        before = files(self.demo)
        result = self.probe(self.demo)
        self.assertEqual(result.returncode, 0, result.stderr)
        layout = json.loads(result.stdout)
        self.assertEqual(layout['projects'], ['hmi', 'rt-app', 'edge-gateway'])
        self.assertEqual(layout['documents'], ['documentation', 'hmi/docs'])
        self.assertEqual(layout['status'], 'layout-only')
        self.assertEqual(files(self.demo), before)

    def test_hmi_never_implicitly_inspects_parent_and_rejects_another_demo(self):
        hmi = self.demo / 'hmi'
        install(self.package, hmi, None)
        self.entry = hmi / '.cline/skills/industrial-agent'
        self.assertNotEqual(self.probe(hmi).returncode, 0)
        self.assertNotEqual(self.probe(hmi, '--business-root', self.demo).returncode, 0)
        result = self.probe(hmi, '--workspace', hmi, '--business-root', self.demo)
        self.assertEqual(json.loads(result.stdout)['businessRoot'], str(self.demo))
        self.assertNotEqual(self.probe(self.demo).returncode, 0)
        (self.demo / 'docs').symlink_to(self.root, target_is_directory=True)
        self.assertNotEqual(self.probe(hmi, '--workspace', hmi, '--business-root', self.demo).returncode, 0)

    def test_existing_customer_entry_or_configuration_link_is_never_replaced(self):
        self.entry.mkdir(parents=True)
        (self.entry / 'SKILL.md').write_text('customer')
        before = files(self.demo)
        for mode in (None, 'check', 'disable'):
            with self.assertRaises(ValueError):
                install(self.package, self.demo, mode)
        self.assertEqual(before, files(self.demo))
        (self.demo / 'hmi/.cline').symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            install(self.package, self.demo / 'hmi', None)

    def test_detect_package_drift_and_partial_copy(self):
        bad = self.demo / 'changed'
        shutil.copytree(self.package, bad)
        (bad / 'plugin/scripts/cline_probe.py').write_text('changed')
        with self.assertRaises(ValueError):
            install(bad, self.demo, None)
        with patch('cline_install.shutil.copytree', side_effect=OSError('disk full')):
            with self.assertRaises(OSError):
                install(self.package, self.demo, None)
        self.assertFalse(self.entry.exists())

    def test_disable_retains_original_and_reinstall_preserves_user_notes(self):
        note = self.demo / 'documentation/note.md'
        note.write_text('user')
        install(self.package, self.demo, None)
        before = files(self.entry)
        self.assertEqual(install(self.package, self.demo, 'disable'), 'disabled')
        self.assertFalse(self.entry.exists())
        self.assertEqual(before, files(self.demo / '.cline/industrial-agent.disabled'))
        self.assertEqual(install(self.package, self.demo, None), 'installed')
        self.assertEqual(note.read_text(), 'user')

    def test_host_ensure_reuses_bundled_fallback_offline(self):
        install(self.package, self.demo, None)
        tool = self.entry / 'core/scripts/initialize.py'
        before = files(self.demo)
        result = subprocess.run([sys.executable, '-B', str(tool), '--host', 'cline', '--workspace',
                                 str(self.demo), '--ensure', '--skill', 'frontend-design', '--offline'],
                                cwd=self.demo, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(before, files(self.demo))

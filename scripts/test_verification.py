"""Receipt mechanics only; subprocess probes here are not HMI/browser acceptance."""
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

import verification as v


class VerificationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        (self.root / '.industrial-agent').mkdir()
        (self.root / '.industrial-agent/project.json').write_text('{}')
        self.folder = self.root / 'hmi'
        self.folder.mkdir()
        (self.folder / 'source.txt').write_text('source')
        self.context = {'token': 'first', 'version': '1'}
        self.spec = {'schemaVersion': 1, 'outputs': ['dist'], 'checks': [
            {'id': 'unit-build-probe', 'kind': 'build', 'argv': [sys.executable, '-c',
             "from pathlib import Path; p=Path('dist'); p.mkdir(exist_ok=True); (p/'index').write_text('output'); print('built')"]},
            {'id': 'unit-interaction-probe', 'kind': 'interaction', 'argv': [sys.executable, '-c',
             "from pathlib import Path; assert Path('dist/index').read_text()=='output'; print('checked')"]}]}

    def execute(self):
        (self.folder / 'checks.json').write_text(json.dumps(self.spec))
        return v.execute(self.root, 'hmi', self.context, 'checks.json')

    def validate(self, result):
        return v.validate(self.root, 'hmi', self.context, result['evidence'])

    def test_actual_processes_have_bound_logs_and_receipt(self):
        result = self.execute()
        self.assertEqual(result['status'], 'passed')
        self.assertEqual(len(self.validate(result)['checks']), 2)
        self.assertTrue(all(c['exitCode'] == 0 for c in result['checks']))

    def test_prose_missing_path_and_foreign_log_rejected(self):
        for value in ('未测试', 'checks passed', 'missing.json', '../foreign/log', 'failed.log', None):
            with self.subTest(value=value), self.assertRaises((ValueError, OSError)):
                v.validate(self.root, 'hmi', self.context, value)

    def test_failed_and_unavailable_commands_remain_unverified(self):
        for argv, status in (([sys.executable, '-c', 'raise SystemExit(1)'], 'failed'),
                             (['/nonexistent/runner'], 'blocked')):
            self.spec['checks'][0]['argv'] = argv
            result = self.execute()
            self.assertEqual(result['checks'][0]['status'], status)
            self.assertEqual(len(result['checks']), 1)
            with self.assertRaises(ValueError):
                self.validate(result)

    def test_static_only_is_not_runtime_acceptance(self):
        for check in self.spec['checks']:
            check['kind'] = 'static'
        result = self.execute()
        self.assertEqual(result['status'], 'passed')
        with self.assertRaisesRegex(ValueError, '静态'):
            self.validate(result)

    def test_old_context_and_other_project_cannot_reuse(self):
        result = self.execute()
        for field in ('token', 'version'):
            self.context[field] += '-new'
            with self.assertRaises(ValueError):
                self.validate(result)
            self.context[field] = self.context[field][:-4]
        other = self.root / 'other'
        shutil.copytree(self.folder, other)
        with self.assertRaises(ValueError):
            v.validate(self.root, 'other', self.context, result['evidence'])
        copied = self.root / 'copy'
        copied.mkdir()
        shutil.copytree(self.root / '.industrial-agent', copied / '.industrial-agent')
        shutil.copytree(self.folder, copied / 'hmi')
        with self.assertRaises(ValueError):
            v.validate(copied, 'hmi', self.context, result['evidence'])

    def test_post_test_source_outputs_definition_and_logs_invalidate(self):
        for relative in ('hmi/source.txt', 'hmi/dist/index', 'hmi/checks.json', '.industrial-agent/project.json', 'log'):
            result = self.execute()
            path = self.root / relative if relative != 'log' else (self.root / result['evidence']).parent / '0.log'
            original = path.read_bytes()
            path.write_bytes(original + b' ')
            with self.subTest(path=relative), self.assertRaises(ValueError):
                self.validate(result)
            path.write_bytes(original)

    def test_changes_during_run_fail_and_timeout_stops_dependents(self):
        self.spec['checks'][1]['argv'] = [sys.executable, '-c', "from pathlib import Path; Path('source.txt').write_text('changed')"]
        result = self.execute()
        self.assertEqual(result['status'], 'failed')
        self.spec['checks'][0].update(argv=[sys.executable, '-c', 'import time; time.sleep(5)'], timeout=1)
        result = self.execute()
        self.assertEqual(result['checks'][0]['reason'], 'timeout')
        self.assertEqual(len(result['checks']), 1)

    def test_symlink_and_output_exclusion_bypass_rejected(self):
        (self.folder / 'linked').symlink_to(self.folder / 'source.txt')
        with self.assertRaises(ValueError):
            self.execute()
        (self.folder / 'linked').unlink()
        self.spec['outputs'] = ['src']
        with self.assertRaises(ValueError):
            self.execute()

    def test_interaction_before_build_and_output_changes_during_tests_rejected(self):
        self.spec['checks'].reverse()
        with self.assertRaisesRegex(ValueError, '构建成功之后'):
            self.execute()
        self.spec['checks'].reverse()
        self.spec['checks'][1]['argv'] = [sys.executable, '-c', "from pathlib import Path; Path('dist/index').write_text('changed-after-check')"]
        result = self.execute()
        self.assertEqual(result['status'], 'failed')
        with self.assertRaises(ValueError):
            self.validate(result)

"""Exercise source selection without touching the user's installed skills or network."""
import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import subprocess
import sys
import unittest
from unittest.mock import patch

from build import ROOT, skill_sources
from initialize import ensure_skills, initialize, RECEIPT
from optional_extension import route, template_request
from skill_registry import load_registry, tree_digest
from uninstall import uninstall


class SkillSelectionTests(unittest.TestCase):
    def test_template_limits_precede_discovery_even_for_explicit_providers(self):
        with patch.dict(os.environ), patch('optional_extension.discover') as discover:
            os.environ.pop('INDUSTRIAL_AGENT_EXTENSION', None)
            for explicit in (False, True):
                if explicit:
                    os.environ['INDUSTRIAL_AGENT_EXTENSION'] = '/configured'
                for limit in ('不能联网', '不准下载', '不 使用 模板', '不获取模板', '先分析', '如何生成？', '禁止连接设备，不取包'):
                    with self.subTest(explicit=explicit, limit=limit):
                        result = route('生成凹印套准历史页面，' + limit, fetch=True)
                        self.assertEqual('disabled', result['decision']['status'])
            discover.assert_not_called()
            self.assertEqual('自定义请求', template_request('自定义请求', automatic=False))

    def test_template_creation_and_local_edits(self):
        for request in ('写个凹版印刷机', '写一个园区 3D 场景', '添加凹印套准历史页面',
                        '在现有工程中增加污水处理界面', '新增转运作业三维界面，禁止连接设备'):
            self.assertEqual(request, template_request(request))
        for request in ('在现有凹印界面添加一个按钮', '在现有凹印页面增加一行说明', '调整园区场景颜色'):
            self.assertIsNone(template_request(request))

    def user_skill(self, root, name, broken=False):
        folder = root / name
        folder.mkdir(parents=True)
        (folder / 'SKILL.md').write_text('---\nname: ' + name + '\ndescription: Local user version\n---\nUse local guidance.\n' + ('[missing](missing.md)\n' if broken else ''))
        return folder

    def ensure(self, destination, names, **options):
        with patch('initialize.download_archive', side_effect=AssertionError('unexpected network')):
            with contextlib.redirect_stdout(io.StringIO()):
                return ensure_skills(destination, names, **options)

    def test_all_bundled_design_skills_work_offline_with_source_provenance(self):
        names = {'frontend-design', 'ui-ux-pro-max', 'emil-design-eng'}
        registry = {item['name']: item for item in load_registry(ROOT / 'skills.json')}
        self.assertEqual(names, {name for name, item in registry.items() if item.get('bundled')})
        with tempfile.TemporaryDirectory() as tmp:
            destination = Path(tmp) / 'not-created'
            results = self.ensure(destination, sorted(names), offline=True)
            self.assertTrue(all(result['status'] == 'available' for result in results))
            self.assertFalse(destination.exists())
            for result in results:
                self.assertEqual('bundled-third-party', result['source']['kind'])
                provenance = result['source']['recorded_provenance']
                self.assertEqual(registry[result['skill']]['revision'], provenance['commit'])
                folder = Path(result['path']).parent
                self.assertTrue(any(p.name.startswith('LICENSE') for p in folder.iterdir()))

    def test_existing_host_skill_wins_over_bundled_and_does_not_change_either(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            user = self.user_skill(root / 'host', 'frontend-design')
            before = tree_digest(user)
            bundled = tree_digest(ROOT / 'skills/frontend-design')
            result = self.ensure(root / 'dest', ['frontend-design'], search_dirs=[user.parent])[0]
            self.assertEqual(str(user / 'SKILL.md'), result['path'])
            self.assertEqual('existing', result['source']['kind'])
            self.assertIn(str(ROOT / 'skills/frontend-design/SKILL.md'), result['alternatives'])
            self.assertEqual(before, tree_digest(user))
            self.assertEqual(bundled, tree_digest(ROOT / 'skills/frontend-design'))
            self.assertFalse((user / RECEIPT).exists())

    def test_user_exact_path_wins_and_invalid_exact_path_never_falls_back(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            host = self.user_skill(root / 'host', 'frontend-design')
            selected = self.user_skill(root / 'chosen', 'frontend-design')
            options = {'search_dirs': [host.parent], 'skill_paths': {'frontend-design': selected / 'SKILL.md'}}
            result = self.ensure(root / 'dest', ['frontend-design'], **options)[0]
            self.assertEqual(str(selected / 'SKILL.md'), result['path'])
            self.assertEqual('user-specified', result['selection'])
            (selected / 'SKILL.md').unlink()
            result = self.ensure(root / 'dest', ['frontend-design'], **options)[0]
            self.assertEqual('failed', result['status'])
            self.assertFalse((root / 'dest').exists())

    def test_broken_nonexplicit_source_is_preserved_and_fallback_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            user = self.user_skill(root / 'host', 'frontend-design', broken=True)
            before = tree_digest(user)
            result = self.ensure(root / 'dest', ['frontend-design'], search_dirs=[user.parent])[0]
            self.assertEqual('available', result['status'])
            self.assertEqual(str(ROOT / 'skills/frontend-design/SKILL.md'), result['path'])
            self.assertEqual(1, len(result['rejected_sources']))
            self.assertEqual(before, tree_digest(user))

    def test_independent_user_source_precedes_our_managed_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            managed = self.user_skill(root / 'managed', 'frontend-design')
            (managed / RECEIPT).write_text(json.dumps({'installer': 'industrial-ai-assistant'}))
            user = self.user_skill(root / 'host', 'frontend-design')
            result = self.ensure(root / 'dest', ['frontend-design'], search_dirs=[managed.parent, user.parent])[0]
            self.assertEqual(str(user / 'SKILL.md'), result['path'])

    def test_compatibility_install_reuses_user_external_without_taking_ownership(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            workspace = root / 'project'; workspace.mkdir()
            destination = workspace / '.agents/skills'
            user = self.user_skill(destination, 'frontend-design')
            outside = self.user_skill(root / 'independent-skills', 'emil-design-eng')
            before = tree_digest(user), tree_digest(outside)
            with contextlib.redirect_stdout(io.StringIO()):
                result = initialize(destination, ['frontend-design'], offline=True)[0]
            self.assertTrue(result['reused'])
            self.assertFalse((user / RECEIPT).exists())
            uninstall(workspace, 'codex')
            self.assertEqual(before, (tree_digest(user), tree_digest(outside)))

    def test_cli_exact_path_reports_selected_source_without_creating_project_skills(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            workspace = root / 'project'; workspace.mkdir()
            chosen = self.user_skill(root / 'chosen', 'frontend-design')
            result = subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                     '--host', 'codex', '--workspace', str(workspace), '--ensure',
                                     '--skill', 'frontend-design', '--skill-path',
                                     'frontend-design=' + str(chosen / 'SKILL.md'), '--events-json', '--offline'],
                                    capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            events = [json.loads(line) for line in result.stdout.splitlines()]
            available = next(item for item in events if item['event'] == 'available')
            self.assertEqual('user-specified', available['selection'])
            self.assertEqual(str(chosen / 'SKILL.md'), available['source']['path'])
            self.assertFalse((workspace / '.agents/skills').exists())

    def test_all_plan_has_no_duplicate_bundled_external_entries(self):
        with tempfile.TemporaryDirectory() as tmp:
            destination = Path(tmp) / 'absent'
            with patch('initialize.download_archive', side_effect=AssertionError('unexpected network')):
                with contextlib.redirect_stdout(io.StringIO()):
                    results = initialize(destination, plan=True)
            names = [result['skill'] for result in results]
            self.assertEqual(len(names), len(set(names)))
            self.assertEqual(1, names.count('frontend-design'))
            self.assertFalse(destination.exists())

    def test_uninstall_removes_bundled_install_but_keeps_independent_same_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            workspace = root / 'project'; workspace.mkdir()
            user = self.user_skill(root / 'user-skills', 'frontend-design')
            before = tree_digest(user)
            destination = workspace / '.agents/skills'
            with patch('initialize.download_archive', side_effect=AssertionError('unexpected network')):
                with contextlib.redirect_stdout(io.StringIO()):
                    result = initialize(destination, ['frontend-design'], offline=True)[0]
            self.assertEqual('installed', result['status'])
            receipt = json.loads((destination / 'frontend-design' / RECEIPT).read_text())
            self.assertEqual('bundled-third-party', receipt['source']['kind'])
            uninstall(workspace, 'codex')
            self.assertFalse((destination / 'frontend-design').exists())
            self.assertEqual(before, tree_digest(user))

    def test_bundled_registry_must_match_provenance(self):
        registry = load_registry(ROOT / 'skills.json')
        item = next(item for item in registry if item['name'] == 'frontend-design')
        item['revision'] = 'a' * 40
        with patch('build.load_registry', return_value=registry):
            with self.assertRaisesRegex(ValueError, 'provenance'):
                skill_sources()

    def test_existing_host_metadata_is_readable_without_changing_or_activating_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            user = self.user_skill(root / 'host', 'emil-design-eng')
            entry = user / 'SKILL.md'
            entry.write_text(entry.read_text().replace('description: Local user version',
                             'description: Local user version\ntriggers: [UI]\nod: {}\nhooks: {PreToolUse: []}'))
            before = tree_digest(user)
            result = self.ensure(root / 'dest', ['emil-design-eng'], search_dirs=[user.parent])[0]
            self.assertEqual(str(entry), result['path'])
            self.assertEqual([], result['rejected_sources'])
            self.assertEqual(before, tree_digest(user))
            self.assertFalse((root / 'dest').exists())
            from conformance import validate_skill
            with self.assertRaisesRegex(ValueError, 'frontmatter'):
                validate_skill(entry)  # Export validation remains strict.

    def test_compatibility_check_accepts_reused_host_metadata_and_uninstall_keeps_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            user = self.user_skill(root / '.agents/skills', 'emil-design-eng')
            entry = user / 'SKILL.md'
            entry.write_text(entry.read_text().replace('description: Local user version',
                             'description: Local user version\ntriggers: [UI]\nod: {}'))
            before = tree_digest(user)
            command = [sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                       '--host', 'codex', '--workspace', str(root), '--offline']
            for flags in ([], ['--check']):
                result = subprocess.run(command + flags, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertFalse((user / RECEIPT).exists())
            uninstall(root, 'codex')
            self.assertEqual(before, tree_digest(user))

    def test_explicit_mapping_must_name_a_requested_skill(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(ValueError, 'selected'):
                self.ensure(Path(tmp), ['frontend-design'], skill_paths={'vue': Path(tmp)})

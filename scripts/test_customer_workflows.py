import json
import shutil
import subprocess
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from entry_merge import digest, merge_rules
from host_instructions import START, END, connect_workspace, previous_entry_base
from project_docs import area_path, check_project, prepare_area, source_inbox, workspace_roots, workspace_binding
from uninstall import uninstall


class UpgradeTests(unittest.TestCase):
    def test_keep_customer_rule_on_conflict_and_apply_other_changes(self):
        old = f'{START}\n规则一。规则二。规则三。\n{END}\n'
        new = old.replace('规则一', '新版一').replace('规则三', '新版三')
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with patch('host_instructions.instruction_block', return_value=old):
                path = connect_workspace(root, 'codex')
            path.write_text('客户说明\n' + old.replace('规则一', '客户一'))
            with patch('host_instructions.instruction_block', return_value=new):
                for attempt in range(2):
                    with self.assertRaisesRegex(ValueError, '客户一'):
                        connect_workspace(root, 'codex', accept_local=attempt == 0)
                    self.assertEqual('客户说明\n' + new.replace('新版一', '客户一'), path.read_text())
                connect_workspace(root, 'codex', accept_local=True)
                connect_workspace(root, 'codex')
            uninstall(root, 'codex')
            self.assertIn('客户说明\n', path.read_text())
            self.assertIn('客户一', path.read_text())

    def test_independent_and_common_edits(self):
        for local, incoming, expected in (
            ('甲。客户。丙。', '新版。乙。丙。', '新版。客户。丙。'),
            ('客户。甲。乙。丙。', '甲。乙。丙。新增。', '客户。甲。乙。丙。新增。'),
            ('甲。丙。', '甲。乙。新版。', '甲。新版。'),
            ('甲。乙。共同。', '甲。乙。共同。', '甲。乙。共同。'),
        ):
            self.assertEqual((expected, incoming, []), merge_rules('甲。乙。丙。', local, incoming))

    def test_legacy_receipt_uses_verified_installed_template(self):
        with tempfile.TemporaryDirectory() as path:
            root = Path(path)
            host = root / '.agents'
            scripts = host / 'skills/industrial-initialize/context/scripts'
            scripts.mkdir(parents=True)
            template = '{START}\n旧约定。客户可配置。\n{END}\n'
            old = template.format(START=START, END=END)
            record = host / '.industrial-entry.json'
            record.write_text(json.dumps({'block_sha256': digest(old.rstrip('\n'))}))
            module = scripts / 'host_instructions.py'
            module.write_text("raise RuntimeError('never import this file')\n"
                              'def instruction_block(entry, resolver):\n    return f' + repr(template))
            base = previous_entry_base(root, 'codex')
            self.assertEqual(old.rstrip('\n'), base)
            target = root / 'AGENTS.md'
            target.write_text(old.replace('客户可配置', '客户自定义'))
            new = old.replace('旧约定', '新约定')
            with patch('host_instructions.instruction_block', return_value=new):
                connect_workspace(root, 'codex', old_base=base)
            self.assertEqual(new.replace('客户可配置', '客户自定义'), target.read_text())


class ProjectDocsTests(unittest.TestCase):
    def test_inbox_and_project_guides(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve() / 'Demo'
            root.mkdir()
            inbox = source_inbox(root, create=True)
            manual = inbox / '客户点表.xlsx'
            manual.write_bytes(b'original file')
            area = area_path(root, None)
            prepare_area(root, area)
            self.assertEqual({inbox, area}, set(root.iterdir()))
            self.assertEqual(area, root / '.industrial-agent')
            self.assertEqual([root], list(root.parent.iterdir()))
            manifest = area / 'project.json'
            data = json.loads(manifest.read_text())
            self.assertTrue(check_project(root, area, [], [])['missing'])
            data['status'] = 'ready'
            data['projects'] = [{'path': 'gateway', 'guide': 'docs/网关.md'}]
            (root / 'gateway').mkdir()
            manifest.write_text(json.dumps(data))
            prepare_area(root, area)
            self.assertEqual(b'original file', manual.read_bytes())
            (area / data['overview']).write_text('[网关](网关.md)\n')
            self.assertTrue(check_project(root, area, [], [])['missing'])
            (area / 'docs/网关.md').write_text('[点表](../../documentation/客户点表.xlsx)\n')
            self.assertEqual([], check_project(root, area, [], [])['missing'])
            task = check_project(root, area, ['missing-tool-test-932'], ['missing.file'])
            self.assertEqual(('ready', 'incomplete'), (task['onboarding'], task['status']))
            self.assertEqual(2, len(task['missing']))
            (area / 'references/工艺.md').write_text('[断链](missing.md)')
            self.assertTrue(any('missing.md' in issue for issue in check_project(root, area, [], [])['missing']))

    def test_reject_shared_area_and_keep_unrelated_inbox_file(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary).resolve()
            root = parent / 'first'
            other = parent / 'second'
            root.mkdir()
            other.mkdir()
            area = area_path(root, None)
            prepare_area(root, area)
            with self.assertRaises(ValueError):
                area_path(root, root / 'docs')
            with self.assertRaisesRegex(ValueError, '其他业务根'):
                prepare_area(other, area)
            marker = root / 'documentation/手册'
            marker.write_text('客户资料')
            self.assertEqual(marker.parent, source_inbox(root, create=True))
            self.assertEqual('客户资料', marker.read_text())


class LocalKnowledgeTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.parent = Path(temporary.name).resolve()
        self.root = self.parent / '客户甲/Demo'
        self.root.mkdir(parents=True)
        self.area = area_path(self.root)
        self.manifest = self.area / 'project.json'

    def onboard(self):
        prepare_area(self.root, self.area)
        record = json.loads(self.manifest.read_text())
        self.assertEqual('pending', record['status'])
        self.assertNotIn('projectId', record)
        self.assertNotIn(str(self.root), self.manifest.read_text())
        (self.root / 'hmi').mkdir()
        (self.root / 'documentation/机型.md').write_text('五色、单放双收，首单五组参加')
        (self.area / 'docs/工程总览.md').write_text('[HMI](HMI.md)')
        (self.area / 'docs/HMI.md').write_text('[机型](../references/设备.md)')
        (self.area / 'references/设备.md').write_text('[原件](../../documentation/机型.md)')
        record.update(status='ready', projects=[dict(path='hmi', guide='docs/HMI.md')],
                      sources=[dict(path='documentation/机型.md', reference='references/设备.md')],
                      custom={'keep': True})
        self.manifest.write_text(json.dumps(record, ensure_ascii=False))
        self.assertEqual('ready', check_project(self.root, self.area, [], [])['status'])
        return record

    def test_same_name_move_copy_and_source_recheck(self):
        self.onboard()
        other = self.parent / '客户乙/Demo'
        shutil.copytree(self.root, other)
        self.assertEqual('review-required', check_project(other, area_path(other), [], [])['context']['status'])
        moved = self.root.rename(self.parent / '已改名')
        before = (moved / '.industrial-agent/project.json').read_bytes()
        prepare_area(moved, area_path(moved))
        self.assertEqual(before, (moved / '.industrial-agent/project.json').read_bytes())
        self.assertFalse(check_project(moved, area_path(moved), [], [])['missing'])
        (other / 'documentation/机型.md').rename(other / 'documentation/旧机型.md')
        self.assertEqual('incomplete', check_project(other, area_path(other), [], [])['status'])
        self.assertFalse(check_project(moved, area_path(moved), [], [])['missing'])

    def test_named_workspace_roots_are_explicit_and_session_local(self):
        data = self.onboard()
        controls = self.parent / '控制工程'
        controls.mkdir()
        data['projects'].append(dict(path='.', workspace='rt', guide='docs/RT.md'))
        self.manifest.write_text(json.dumps(data))
        (self.area / 'docs/RT.md').write_text('控制入口')
        (self.area / 'docs/工程总览.md').write_text('[HMI](HMI.md) [RT](RT.md)')
        with self.assertRaisesRegex(ValueError, 'workspace-root'):
            check_project(self.root, self.area, [], [])
        mapping = workspace_roots(['rt=' + str(controls)])
        self.assertEqual('review-required', check_project(self.root, self.area, [], [], roots=mapping)['context']['status'])
        # The host has explicitly identified these roots during onboarding.
        data['workspaceBinding'] = workspace_binding(self.root, data, mapping)
        self.manifest.write_text(json.dumps(data))
        self.assertFalse(check_project(self.root, self.area, [], [], roots=mapping)['missing'])
        self.assertNotIn(str(controls), self.manifest.read_text())
        self.assertFalse(list(controls.iterdir()))
        replacement = self.parent / '另一个控制工程'
        replacement.mkdir()
        before = self.manifest.read_bytes()
        changed = check_project(self.root, self.area, [], [], roots={'rt': replacement})
        self.assertEqual('review-required', changed['context']['status'])
        self.assertEqual(['rt'], changed['context']['affected'])
        self.assertEqual(before, self.manifest.read_bytes())
        self.assertFalse(list(replacement.iterdir()))

    def test_pending_and_empty_guides_cannot_pass_even_after_prepare(self):
        record = self.onboard()
        record['status'] = 'pending'
        self.manifest.write_text(json.dumps(record))
        self.assertTrue(check_project(self.root, self.area, [], [])['missing'])
        record['status'] = 'ready'
        self.manifest.write_text(json.dumps(record))
        (self.area / 'docs/HMI.md').write_text('  ')
        self.assertTrue(check_project(self.root, self.area, [], [])['missing'])

    def test_conflicts_and_existing_customer_files_are_preserved(self):
        self.area.mkdir()
        self.manifest.write_text('{"customer":"unrelated"}')
        with self.assertRaises(ValueError):
            prepare_area(self.root, self.area)
        self.assertEqual('{"customer":"unrelated"}', self.manifest.read_text())
        self.assertEqual([self.manifest], list(self.area.iterdir()))

    def test_unsafe_paths_and_symlinks(self):
        data = self.onboard()
        for value in ('../other', str(self.root), 'C:/Demo', '.industrial-agent/docs'):
            data['projects'][0]['path'] = value
            self.manifest.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                check_project(self.root, self.area, [], [])
        alias = self.parent / 'alias'
        alias.mkdir()
        (alias / '.industrial-agent').symlink_to(self.area, target_is_directory=True)
        with self.assertRaises(ValueError):
            prepare_area(alias, alias / '.industrial-agent')
        self.assertFalse((alias / 'documentation').exists())

    def test_interrupted_prepare_retries_without_changing_runtime_or_old_data(self):
        paths = [self.area / 'python/bin/file', self.area / 'python-runtime.json',
                 self.area / '.gitignore', self.area / 'install.json',
                 self.parent / '客户甲/Demo-agent-data/notes', self.root / '.industrial-project.json']
        for path in paths:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(b'preserve')
        original = Path.mkdir

        def fail_once(path, *args, **kwargs):
            if path == self.area / 'references':
                raise PermissionError(str(path))
            return original(path, *args, **kwargs)

        with patch.object(Path, 'mkdir', fail_once), self.assertRaises(PermissionError):
            prepare_area(self.root, self.area)
        self.assertFalse(self.manifest.exists())
        result = prepare_area(self.root, self.area)
        self.assertEqual('existing-review-required', result['gitIgnore'])
        self.assertEqual('pending', json.loads(self.manifest.read_text())['status'])
        for path in paths:
            self.assertEqual(b'preserve', path.read_bytes())

    @unittest.skipUnless(shutil.which('git'), 'Git required')
    def test_git_default_private_and_selective_team_tracking(self):
        def git(*args):
            return subprocess.check_output(['git', '-C', str(self.root), *args], text=True)

        git('init', '-q')
        self.onboard()
        self.assertEqual('local-default', prepare_area(self.root, self.area)['gitIgnore'])
        runtime = self.area / 'python-runtime.json'
        runtime.write_text('local only')
        self.assertEqual('', git('ls-files', '--others', '--exclude-standard', '--', '.industrial-agent'))
        # Only this isolated test repository opts into tracking the approved manifest.
        git('add', '-f', '--', '.industrial-agent/project.json')
        prepare_area(self.root, self.area)
        self.assertEqual('.industrial-agent/project.json', git('ls-files', '--', '.industrial-agent').strip())
        self.assertEqual('', git('ls-files', '--others', '--exclude-standard', '--', '.industrial-agent'))

    def test_invalid_manifest_and_escaping_links_leave_inputs_untouched(self):
        self.onboard()
        page = self.area / 'docs/HMI.md'
        for link in ('../../../other/README.md', 'file:///elsewhere', '/tmp/input.pdf'):
            page.write_text('[external](' + link + ')')
            with self.assertRaises(ValueError):
                check_project(self.root, self.area, [], [])
        self.manifest.write_text('{"incomplete":')
        with self.assertRaisesRegex(ValueError, 'project.json'):
            prepare_area(self.root, self.area)
        self.assertEqual('{"incomplete":', self.manifest.read_text())

    def test_copied_knowledge_without_runtime_can_be_restored_in_fresh_tree(self):
        self.onboard()
        clone = self.parent / 'new-machine'
        shutil.copytree(self.root, clone, ignore=shutil.ignore_patterns('.industrial-agent'))
        copied = clone / '.industrial-agent'
        copied.mkdir()
        for folder in ('docs', 'references'):
            shutil.copytree(self.area / folder, copied / folder)
        shutil.copy2(self.manifest, copied / 'project.json')
        prepare_area(clone, copied)
        result = check_project(clone, copied, [], [])
        self.assertEqual('review-required', result['context']['status'])
        self.assertFalse((copied / 'python').exists())
        self.assertEqual(self.manifest.read_bytes(), (copied / 'project.json').read_bytes())
        import hashlib
        note = copied / 'references/transfer.md'
        note.write_text('合成已核实同工程迁移，客户、设备、资料归属未变')
        record = json.loads((copied / 'project.json').read_text())
        record['workspaceReview'] = {**result['context']['reviewContext'], 'mode': 'same-project',
            'by': 'synthetic-reviewer', 'at': '2026-12-15T12:00:00+08:00', 'reason': '已核实同工程副本',
            'reference': {'path': note.relative_to(clone).as_posix(),
                          'sha256': hashlib.sha256(note.read_bytes()).hexdigest()}}
        (copied / 'project.json').write_text(json.dumps(record))
        self.assertEqual('ready', check_project(clone, copied, [], [])['status'])
        self.assertNotIn('workspaceReview', json.loads(self.manifest.read_text()))

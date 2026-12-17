import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from entry_merge import digest, merge_rules
from host_instructions import START, END, connect_workspace, previous_entry_base
from project_docs import area_path, check_project, prepare_area, source_inbox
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
    def test_inbox_and_external_guides(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve() / 'Demo'
            root.mkdir()
            inbox = source_inbox(root, create=True)
            manual = inbox / '客户点表.xlsx'
            manual.write_bytes(b'original file')
            area = area_path(root, None)
            prepare_area(root, area)
            self.assertEqual([inbox], list(root.iterdir()))
            self.assertEqual(area.parent, root.parent)
            manifest = area / 'project.json'
            data = json.loads(manifest.read_text())
            self.assertTrue(check_project(root, area, [], [])['missing'])
            data['projects'] = [{'path': 'gateway', 'guide': 'docs/网关.md'}]
            (root / 'gateway').mkdir()
            manifest.write_text(json.dumps(data))
            prepare_area(root, area)
            self.assertEqual(b'original file', manual.read_bytes())
            (area / data['overview']).write_text('[网关](网关.md)\n')
            self.assertTrue(check_project(root, area, [], [])['missing'])
            (area / 'docs/网关.md').write_text('[点表](../../Demo/documentation/客户点表.xlsx)\n')
            self.assertEqual([], check_project(root, area, [], [])['missing'])
            self.assertTrue(check_project(root, area, ['missing-tool-test-932'], ['missing.file'])['missing'])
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
            marker.parent.mkdir(exist_ok=True)
            marker.write_text('客户资料')
            self.assertEqual(marker.parent, source_inbox(root, create=True))
            self.assertEqual('客户资料', marker.read_text())

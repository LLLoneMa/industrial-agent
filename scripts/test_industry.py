"""Check source evidence, model decisions and generated simulation consumers."""
import hashlib
import json
import os
import shutil
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import industry
from industry_sources import EXTRACTOR_VERSION
from project_docs import area_path, prepare_area, check_project, workspace_binding


class IndustryWorkspace(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.enterContext(patch.dict(os.environ, INDUSTRIAL_AGENT_CACHE=str(self.base / 'cache')))
        self.root = self.base / 'Demo'
        self.root.mkdir()
        self.area = area_path(self.root)
        prepare_area(self.root, self.area)
        self.manifest = self.area / 'project.json'
        self.plan = self.area / industry.PLAN
        self.machine = self.root / 'documentation/机型.md'
        self.app = self.base / 'simulation'
        (self.root / 'hmi').mkdir()
        (self.area / 'docs/工程总览.md').write_text('[前端](HMI.md)')
        (self.area / 'docs/HMI.md').write_text('界面')
        self.update(status='ready', projects=[{'path': 'hmi', 'guide': 'docs/HMI.md'}])

    def update(self, **values):
        self.manifest.write_text(json.dumps({**json.loads(self.manifest.read_text()), **values}))



class IndustryTests(IndustryWorkspace):
    def register_source_directories(self, entries, roots=None):
        self.update(sourceDirectories=entries)
        self.update(workspaceBinding=workspace_binding(self.root, json.loads(self.manifest.read_text()), roots or {}))

    def test_mixed_scoped_discovery_includes_declared_directories(self):
        remote, unrelated = self.base / 'manuals', self.base / 'unrelated'
        remote.mkdir()
        unrelated.mkdir()
        originals = {
            self.root / 'documentation/nested/spec.json': '{"units":5}',
            self.root / 'docs/nested/spec.md': '单放卷',
            self.root / 'hmi/document/nested/spec.csv': '双收卷\n',
            self.root / 'requirements/rev-a/spec.json': '{"retentionDays":30}',
            remote / 'handover/nested/spec.json': '{"exportColumns":["batch","time"]}',
        }
        for path, text in originals.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        secret = remote / 'handover/.env'
        secret.write_text('synthetic-secret-never-read')
        cache = self.root / 'requirements/node_modules/spec.json'
        cache.parent.mkdir()
        cache.write_text('{"units":99}')
        outside = unrelated / 'spec.json'
        outside.write_text('{"units":99}')
        (self.root / 'requirements/outside.json').symlink_to(outside)
        self.register_source_directories([{'path': 'requirements'}, {'workspace': 'manuals', 'path': 'handover'}], {'manuals': remote})
        protected = {p: (p.read_bytes(), p.stat().st_mode) for p in [*originals, secret, cache, outside]}
        result = self.invoke(roots={'manuals': remote, 'unrelated': unrelated})
        plan = result['plan']
        self.assertEqual(len(plan['sources']), 5)
        self.assertEqual(plan['model']['retentionDays'], 30)
        self.assertEqual(plan['model']['exportColumns'], ['batch', 'time'])
        row = next(r for r in plan['requirements'] if r['field'] == 'exportColumns')
        self.assertEqual(row['source'], 'manuals:handover/nested/spec.json')
        self.assertEqual(row['at'], 'exportColumns')
        self.assertEqual(row['sha256'], hashlib.sha256((remote / 'handover/nested/spec.json').read_bytes()).hexdigest())
        self.assertFalse(check_project(self.root, self.area, [], [], roots={'manuals': remote})['missing'])
        self.assertEqual(protected, {p: (p.read_bytes(), p.stat().st_mode) for p in protected})
        self.assertNotIn('synthetic-secret-never-read', json.dumps(result))

    def test_overlapping_discovery_and_equivalent_registrations_read_once(self):
        source = self.root / 'documentation/nested/spec.json'
        source.parent.mkdir()
        source.write_text('{"units":5}')
        self.update(sources=[{'path': 'documentation/nested/spec.json', 'version': 'draft'},
                             {'path': 'documentation/./nested/spec.json', 'version': 'draft'}])
        self.register_source_directories([{'path': 'documentation'}, {'path': 'documentation/nested'}])
        with patch('industry.inspect_source', wraps=industry.inspect_source) as inspect:
            result = self.invoke()
        self.assertEqual(inspect.call_count, 1)
        self.assertEqual(len(result['plan']['sources']), 1)
        self.assertEqual(len([r for r in result['plan']['requirements'] if r['field'] == 'units']), 1)

    def test_incompatible_registrations_do_not_silently_deduplicate(self):
        self.machine.write_text('五色')
        self.invoke()
        saved = self.plan.read_bytes()
        for second in ({'version': 'new'}, {'role': 'excluded'}):
            self.update(sources=[{'path': 'documentation/机型.md', 'version': 'old'},
                                 {'path': 'documentation/./机型.md', **second}])
            with self.assertRaisesRegex(ValueError, '同一原件登记信息冲突'):
                self.invoke()
            self.assertEqual(saved, self.plan.read_bytes())

    def test_duplicate_content_keeps_provenance_and_does_not_vote_on_versions(self):
        paths = [self.root / folder / 'spec.json' for folder in ('docs/rev-a', 'document/copy-a', 'documentation/rev-b')]
        for path in paths:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('{"units":5}')
        self.update(sources=[{'path': paths[0].relative_to(self.root).as_posix(), 'version': 'v1'},
                             {'path': paths[2].relative_to(self.root).as_posix(), 'version': 'v2'}])
        plan = self.invoke()['plan']
        self.assertEqual(len(plan['sources']), 3)
        self.assertEqual(len(plan['duplicateSources'][0]['sources']), 3)
        self.assertEqual(len(plan['basis']['units']['evidence']), 3)
        saved = self.plan.read_bytes()
        paths[2].write_text('{"units":7}')
        for _ in range(2):
            result = self.invoke(ok=False)
            self.assertNotIn('units', result['plan']['model'])
            self.assertEqual(len(result['plan']['duplicateSources'][0]['sources']), 2)
            self.assertEqual(set(e['value'] for s in result['plan']['sources'] for e in s['facts']), {5, 7})
            self.assertEqual(saved, self.plan.read_bytes())

    def test_repeated_json_keys_are_visible_and_cannot_replace_valid_plan(self):
        source = self.machine.with_suffix('.json')
        source.write_text('{"units":5,"retentionDays":30}')
        self.invoke()
        saved = self.plan.read_bytes()
        for text in ('{"units":5,"retentionDays":30,"retentionDays":90}',
                     '{"machine":{"units":5,"units":7}}', '{"units":5,"units":5}'):
            source.write_text(text)
            for _ in range(2):
                result = self.invoke(ok=False)
                self.assertEqual(result['plan']['sources'][0]['status'], 'unreadable')
                self.assertIn('JSON 存在重复键', str(result['errors']))
                self.assertTrue(any(r['field'].startswith('source:') for r in result['plan']['requirements']))
                self.assertEqual(saved, self.plan.read_bytes())
            self.invoke('generate', None, self.app, ok=False)
            self.assertFalse(self.app.exists())
            self.assertEqual(source.read_text(), text)

    def test_json_locations_distinguish_literal_dots_and_escape_pointer_keys(self):
        source = self.machine.with_suffix('.json')
        source.write_text('{"machine":{"units":5},"machine.units":7,"a/b~c":30,"design":{"a.b":true}}')
        result = self.invoke()
        rows = {r['field']: r for r in result['plan']['requirements']}
        self.assertEqual(rows['units']['at'], 'machine.units')
        self.assertEqual(rows['machine.units']['at'], 'JSON Pointer /machine.units')
        self.assertEqual(rows['a/b~c']['at'], 'JSON Pointer /a~1b~0c')
        self.assertEqual(rows['a.b']['at'], 'JSON Pointer /design/a.b')
        data = json.loads(source.read_text())
        for key in ('machine.units', 'a/b~c', 'a.b'):
            value = data
            for token in rows[key]['at'].removeprefix('JSON Pointer /').split('/'):
                value = value[token.replace('~1', '/').replace('~0', '~')]
            self.assertEqual(value, rows[key]['value'])

    def test_multiline_csv_uses_physical_line_spans_and_rejects_truncation(self):
        source = self.machine.with_suffix('.csv')
        source.write_text('"五色\n首单 PU1、PU3",备注\n双收卷\n')
        result = self.invoke()
        facts = result['plan']['sources'][0]['facts']
        self.assertTrue(any(f['at'] == '行 1–2' for f in facts))
        self.assertTrue(any(f['at'] == '行 3' and f['field'] == 'rewind' for f in facts))
        saved = self.plan.read_bytes()
        source.write_text('"五色\n未关闭的引号')
        result = self.invoke(ok=False)
        self.assertEqual(result['plan']['sources'][0]['status'], 'unreadable')
        self.assertEqual(saved, self.plan.read_bytes())

    def test_incremental_review_only_reextracts_changed_original(self):
        import industry_sources
        source = self.machine.with_suffix('.json')
        source.write_text('{"units":5,"retentionDays":30}')
        notes = self.root / 'docs/notes.json'
        notes.parent.mkdir()
        notes.write_text('{"notes":"ordinary note"}')
        self.invoke()
        with patch('industry_sources.lines', side_effect=AssertionError('unchanged extraction')):
            repeat = self.invoke()
        self.assertEqual(repeat['delta']['changed'], [])
        self.assertEqual(repeat['delta']['changedFields'], [])
        source.write_text('{"units":5,"retentionDays":45}')
        with patch('industry_sources.lines', wraps=industry_sources.lines) as parse:
            changed = self.invoke()
        self.assertEqual([call.args[0] for call in parse.call_args_list], [source])
        self.assertEqual(changed['delta']['changed'], ['documentation/机型.json'])
        self.assertEqual(changed['delta']['changedFields'], ['retentionDays'])
        saved = self.plan.read_bytes()
        source.rename(self.base / 'removed-original.json')
        missing = self.invoke(ok=False)
        self.assertIn('documentation/机型.json', missing['delta']['removed'])
        self.assertEqual(saved, self.plan.read_bytes())

    def test_declared_directory_scope_missing_and_mapping_checks(self):
        remote, other = self.base / 'manuals', self.base / 'other-manuals'
        for root in (remote, other):
            root.mkdir()
            (root / 'spec.json').write_text('{"units":5}')
        self.register_source_directories([{'workspace': 'manuals', 'path': '.'}], {'manuals': remote})
        self.invoke(roots={'manuals': remote})
        saved = self.plan.read_bytes()
        with patch('industry.discover', side_effect=AssertionError('ownership first')):
            result = self.invoke(roots={'manuals': other}, ok=False)
        self.assertEqual(result['context']['affected'], ['manuals'])
        self.assertEqual(saved, self.plan.read_bytes())
        # Local directories need no new external binding, but must exist and stay in scope.
        for path in ('../outside', '.industrial-agent', 'node_modules', '.env-data'):
            self.update(sourceDirectories=[{'path': path}, {'workspace': 'manuals', 'path': '.'}])
            with self.assertRaises(ValueError):
                self.invoke(roots={'manuals': remote})
            self.assertEqual(saved, self.plan.read_bytes())
        self.update(sourceDirectories=[{'path': 'missing'}, {'workspace': 'manuals', 'path': '.'}])
        checked = check_project(self.root, self.area, [], [], roots={'manuals': remote})
        self.assertIn('资料目录不存在', str(checked['missing']))
        with self.assertRaisesRegex(ValueError, '资料目录不存在'):
            self.invoke(roots={'manuals': remote})
        self.assertEqual(saved, self.plan.read_bytes())

    def test_old_extractor_cache_cannot_hide_repeated_json_key(self):
        source = self.machine.with_suffix('.json')
        source.write_text('{"units":5}')
        plan = self.invoke()['plan']
        source.write_text('{"units":7,"units":5}')
        plan['sources'][0].update(sha256=hashlib.sha256(source.read_bytes()).hexdigest(), extractor=6)
        industry.save_plan(self.plan, industry.load_plan(self.plan), plan)
        saved = self.plan.read_bytes()
        result = self.invoke(ok=False)
        self.assertEqual(result['plan']['sources'][0]['extractor'], EXTRACTOR_VERSION)
        self.assertIn('重复键', str(result['errors']))
        self.assertEqual(saved, self.plan.read_bytes())

    def record_workspace_review(self, context):
        target = self.area / 'references/context-review.md'
        target.write_text('合成归属复核：宿主已核实为同工程副本，原客户和设备适用范围未变；不是换客户授权。')
        review = {**context['reviewContext'], 'mode': 'same-project', 'by': 'synthetic-reviewer',
                  'at': '2026-12-15T12:00:00+08:00', 'reason': '合成同工程迁移，核对宿主目标及资料归属',
                  'reference': {'path': target.relative_to(self.root).as_posix(),
                                'sha256': hashlib.sha256(target.read_bytes()).hexdigest()}}
        self.update(workspaceReview=review)
        return review

    def point_to(self, root):
        self.root = root
        self.area = area_path(root)
        self.manifest = self.area / 'project.json'
        self.plan = self.area / industry.PLAN
        self.machine = self.root / 'documentation/机型.md'

    def tree_state(self, root):
        return {p.relative_to(root).as_posix(): (hashlib.sha256(p.read_bytes()).hexdigest(), p.stat().st_mode)
                for p in root.rglob('*') if p.is_file()}

    def test_copied_context_blocks_all_consumers_before_discovery(self):
        self.machine.write_text('五色')
        self.update(confirmed={'units': 5, 'primaryColor': '#124e76'})
        self.invoke()
        original = self.tree_state(self.root)
        copy = self.base / 'other-customer/Demo'
        shutil.copytree(self.root, copy)
        copied = self.tree_state(copy)
        prepare_area(copy, area_path(copy))
        for action in ('scan', 'sync', 'check', 'generate', 'match', 'fetch'):
            options = {'request': '生成一个凹印项目'} if action in ('match', 'fetch') else {'name': '凹印'}
            with self.subTest(action=action), patch('industry.catalog', side_effect=AssertionError('no catalog access')), \
                    patch('industry.discover', side_effect=AssertionError('no source access')):
                result = industry.run(action, copy, {}, artifact=self.app if action == 'generate' else None, **options)
            self.assertTrue(result['errors'])
            self.assertEqual(result['context']['affected'], ['businessRoot'])
            self.assertNotIn('plan', result)
            self.assertEqual(result['decision']['status'], 'clarify')
        from module_upgrade import context
        with self.assertRaisesRegex(ValueError, '归属'):
            context(copy, 'hmi', {})
        checked = check_project(copy, area_path(copy), [], [])
        self.assertEqual(checked['context']['status'], 'review-required')
        fresh = subprocess.run([sys.executable, '-B', str(industry.PLUGIN / 'scripts/project_docs.py'),
                                'check', '--business-root', str(copy)], capture_output=True, text=True)
        self.assertNotEqual(fresh.returncode, 0)
        self.assertEqual(json.loads(fresh.stdout)['context']['status'], 'review-required')
        self.assertFalse(self.app.exists())
        self.assertEqual(original, self.tree_state(self.root))
        self.assertEqual(copied, self.tree_state(copy))

    def test_local_move_preserves_relative_links_and_valid_decisions(self):
        _, conflict = self.confirmed_conflict()
        self.record_decision(conflict, 'units', 5)
        self.invoke()
        before = self.tree_state(self.root)
        self.point_to(self.root.rename(self.base / 'renamed-project'))
        self.invoke('check', None)
        self.assertFalse(check_project(self.root, self.area, [], [])['missing'])
        self.assertEqual(before, self.tree_state(self.root))
        self.assertNotIn(str(self.root), self.manifest.read_text() + self.plan.read_text())
        self.assertNotIn('projectId', json.loads(self.manifest.read_text()))

    def test_same_named_fresh_roots_do_not_share_customer_values(self):
        self.update(confirmed={'units': 5, 'primaryColor': '#124e76'})
        self.invoke()
        original, before = self.root, self.tree_state(self.root)
        other = self.base / 'new-customer/Demo'
        other.mkdir(parents=True)
        self.point_to(other)
        prepare_area(self.root, self.area)
        (self.root / 'hmi').mkdir()
        (self.area / 'docs/工程总览.md').write_text('[HMI](HMI.md)')
        (self.area / 'docs/HMI.md').write_text('新客户合成工程')
        self.update(status='ready', projects=[{'path': 'hmi', 'guide': 'docs/HMI.md'}], confirmed={'units': 7})
        result = self.invoke()
        self.assertEqual(result['plan']['model']['units'], 7)
        self.assertNotIn('primaryColor', result['plan']['model'])
        self.assertEqual(before, self.tree_state(original))

    def test_external_alias_rebinding_is_reviewed_even_for_identical_bytes(self):
        first, second = self.base / 'spec-a', self.base / 'spec-b'
        for root in (first, second):
            root.mkdir()
            (root / 'spec.json').write_text('{"units":5}')
        self.update(sources=[{'workspace': 'spec', 'path': 'spec.json'}])
        self.update(workspaceBinding=workspace_binding(self.root, json.loads(self.manifest.read_text()), {'spec': first}))
        self.invoke(roots={'spec': first})
        before = self.plan.read_bytes()
        external = [self.tree_state(p) for p in (first, second)]
        with patch('industry.discover', side_effect=AssertionError('must review before reading')):
            blocked = self.invoke(roots={'spec': second}, ok=False)
        self.assertEqual(blocked['context']['affected'], ['spec'])
        self.assertEqual(before, self.plan.read_bytes())
        self.invoke('check', None, roots={'spec': first, 'unused': second})
        self.record_workspace_review(blocked['context'])
        for _ in range(2):
            self.invoke(roots={'spec': second})
        moved = second.rename(self.base / 'spec-moved')
        self.invoke('check', None, roots={'spec': moved})
        self.assertEqual(external, [self.tree_state(p) for p in (first, moved)])

    def test_same_project_transfer_review_survives_plan_refresh(self):
        self.machine.write_text('五色')
        self.invoke()
        original, before = self.root, self.tree_state(self.root)
        copy = self.base / 'transfer'
        shutil.copytree(self.root, copy)
        self.point_to(copy)
        blocked = self.invoke(ok=False)
        self.record_workspace_review(blocked['context'])
        self.invoke()
        self.invoke('check', None)
        self.assertTrue(check_project(self.root, self.area, [], [])['context']['reviewed'])
        self.assertEqual(before, self.tree_state(original))

    def test_invalid_workspace_reviews_do_not_rebind_inherited_records(self):
        self.invoke()
        copy = self.base / 'transfer'
        shutil.copytree(self.root, copy)
        self.point_to(copy)
        blocked = self.invoke(ok=False)
        review = self.record_workspace_review(blocked['context'])
        saved = self.plan.read_bytes()
        mutations = [lambda r: r.update(mode='new-customer'), lambda r: r.update(by=''),
                     lambda r: r.update(at='2026-12-15'), lambda r: r.update(reason=''),
                     lambda r: r.update(previous=[]), lambda r: r.update(current={}),
                     lambda r: r.update(reference={}),
                     lambda r: r['reference'].update(path='../outside.md'),
                     lambda r: r['reference'].update(sha256='0' * 64)]
        for mutate in mutations:
            item = json.loads(json.dumps(review))
            mutate(item)
            self.update(workspaceReview=item)
            self.invoke(ok=False)
            self.assertEqual(saved, self.plan.read_bytes())
        self.update(workspaceReview=review)
        (self.area / 'references/context-review.md').write_text('changed')
        self.invoke(ok=False)
        self.assertEqual(saved, self.plan.read_bytes())

    def test_legacy_unbound_record_requires_scoped_review(self):
        self.invoke()
        record = json.loads(self.manifest.read_text())
        record.pop('workspaceBinding')
        self.manifest.write_text(json.dumps(record))
        before = self.manifest.read_bytes()
        prepare_area(self.root, self.area)
        blocked = self.invoke(ok=False)
        self.assertEqual(before, self.manifest.read_bytes())
        self.record_workspace_review(blocked['context'])
        self.invoke()
        self.invoke('check', None)

    def test_removed_original_invalidates_confirmed_and_host_extracted_facts(self):
        for host_extracted in (False, True):
            with self.subTest(host_extracted=host_extracted):
                source = self.machine.with_suffix('.json')
                source.write_text('{"units":5}')
                entry = {'path': source.relative_to(self.root).as_posix()}
                if host_extracted:
                    entry.update(sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                                 facts=[{'field': 'units', 'value': 5, 'at': '$.units'}])
                self.update(sources=[entry], confirmed={'units': 5})
                self.invoke()
                saved = self.plan.read_bytes()
                moved = source.rename(self.base / ('removed-' + str(host_extracted) + '.json'))
                raw = moved.read_bytes()
                for _ in range(2):
                    result = self.invoke(ok=False)
                    self.assertEqual(result['plan']['sources'][0]['status'], 'missing')
                    self.assertEqual(saved, self.plan.read_bytes())
                self.invoke('generate', None, self.app, ok=False)
                self.assertFalse(self.app.exists())
                self.assertEqual(raw, moved.read_bytes())

    def record_decision(self, result, field, value):
        record = json.loads(self.manifest.read_text())
        target = self.area / 'references' / (field + '-decision.md')
        target.write_text('合成验收当前明确选择：' + field + '=' + json.dumps(value, ensure_ascii=False)
                          + '；已核对现有资料差异。此记录不代表真实客户授权。')
        decision = {**result['plan']['confirmationContexts'][field], 'value': value,
                    'by': 'synthetic-reviewer', 'at': '2026-12-15T10:00:00+08:00',
                    'reason': '合成当前选择：按当前决定保留目标，原件作为后续扩展方案',
                    'reference': {'path': target.relative_to(self.root).as_posix(),
                                  'sha256': hashlib.sha256(target.read_bytes()).hexdigest()}}
        self.update(confirmed={**record.get('confirmed', {}), field: value},
                    confirmedDecisions={**record.get('confirmedDecisions', {}), field: decision})
        return decision

    def confirmed_conflict(self, field='units', original=5, replacement=7):
        source = self.machine.with_suffix('.json')
        source.write_text(json.dumps({field: original, 'notes': '合成资料'}))
        self.update(confirmed={field: original})
        self.invoke()
        source.write_text(json.dumps({field: replacement, 'notes': '合成资料'}))
        return source, self.invoke(ok=False)

    def test_old_confirmed_conflict_persists_and_keeps_last_valid_model(self):
        source, result = self.confirmed_conflict()
        saved, raw = self.plan.read_bytes(), source.read_bytes()
        for _ in range(2):
            result = self.invoke(ok=False)
            self.assertIn('确认值与当前资料冲突', str(result['errors']))
            self.assertNotIn('units', result['plan']['model'])
            issue = next(i for i in result['workflow']['blocked'] if i.get('field') == 'units')
            self.assertEqual(issue['confirmedValue'], 5)
            self.assertEqual(issue['evidence'][0]['value'], 7)
            self.assertEqual(issue['source'], 'documentation/机型.json')
            self.assertEqual(saved, self.plan.read_bytes())
        self.invoke('generate', None, self.app, ok=False)
        self.assertFalse(self.app.exists())
        fresh = subprocess.run([sys.executable, '-B', str(industry.PLUGIN / 'scripts/industry.py'),
                                'check', '--business-root', str(self.root)], capture_output=True, text=True)
        self.assertNotEqual(fresh.returncode, 0)
        self.assertIn('确认值与当前资料冲突', fresh.stdout)
        self.assertEqual(saved, self.plan.read_bytes())
        self.assertEqual(raw, source.read_bytes())

    def test_current_decision_keeps_source_difference_and_survives_reload(self):
        source, conflict = self.confirmed_conflict()
        decision = self.record_decision(conflict, 'units', 5)
        result = self.invoke()
        plan = result['plan']
        self.assertEqual(plan['model']['units'], 5)
        self.assertEqual(plan['basis']['units']['evidence'][0]['value'], 7)
        self.assertEqual(plan['basis']['units']['decision'], decision)
        row = next(r for r in plan['requirements'] if r['field'] == 'units')
        self.assertEqual((row['value'], row['targetValue']), (7, 5))
        self.assertEqual(row['decision']['by'], 'synthetic-reviewer')
        saved = self.plan.read_bytes()
        fresh = subprocess.run([sys.executable, '-B', str(industry.PLUGIN / 'scripts/industry.py'),
                                'check', '--business-root', str(self.root)], capture_output=True, text=True)
        self.assertEqual(fresh.returncode, 0, fresh.stdout + fresh.stderr)
        self.assertEqual(saved, self.plan.read_bytes())
        self.assertEqual(json.loads(source.read_text())['units'], 7)

    def test_unrelated_document_and_same_file_note_do_not_revoke_decision(self):
        source, conflict = self.confirmed_conflict()
        decision = self.record_decision(conflict, 'units', 5)
        self.invoke()
        notes = self.root / 'documentation/notes.json'
        for n in range(2):
            notes.write_text(json.dumps({'notes': '普通备注 ' + str(n)}))
            source.write_text(json.dumps({'units': 7, 'notes': '同文件非业务说明 ' + str(n)}))
            result = self.invoke()
            self.assertEqual(result['plan']['model']['units'], 5)
            self.assertEqual(result['plan']['basis']['units']['decision'], decision)
            self.assertNotIn('units', result['delta']['changedFields'])
            self.assertEqual(result['plan']['confirmationContexts']['units']['contextSha256'], decision['contextSha256'])
            self.assertNotEqual(result['plan']['confirmationContexts']['units']['sourceVersions'], decision['sourceVersions'])

    def test_changed_related_evidence_only_blocks_its_decision(self):
        source = self.machine.with_suffix('.json')
        source.write_text('{"units":7,"primaryColor":"#abcdef"}')
        self.update(confirmed={'units': 5, 'primaryColor': '#124e76'})
        conflict = self.invoke(ok=False)
        self.record_decision(conflict, 'units', 5)
        color = self.record_decision(conflict, 'primaryColor', '#124e76')
        self.invoke()
        saved = self.plan.read_bytes()
        source.write_text('{"units":8,"primaryColor":"#abcdef"}')
        for _ in range(2):
            result = self.invoke(ok=False)
            self.assertIn('确认依据或目标值已变化', str(result['errors']))
            self.assertNotIn('units', result['plan']['model'])
            self.assertEqual(result['plan']['model']['primaryColor'], '#124e76')
            self.assertEqual(result['plan']['basis']['primaryColor']['decision'], color)
            self.assertFalse(any(i.get('field') == 'primaryColor' for i in result['plan']['issues']))
            self.assertEqual(saved, self.plan.read_bytes())

    def test_confirmation_is_generic_for_unsupported_fields(self):
        _, conflict = self.confirmed_conflict('retentionDays', 30, 45)
        self.record_decision(conflict, 'retentionDays', 30)
        plan = self.invoke()['plan']
        self.assertEqual(plan['model']['retentionDays'], 30)
        self.assertEqual(plan['basis']['retentionDays']['evidence'][0]['value'], 45)
        self.assertEqual(plan['manualFields'], ['retentionDays'])

    def test_invalid_current_decision_cannot_override_conflicting_source(self):
        _, conflict = self.confirmed_conflict()
        original = self.record_decision(conflict, 'units', 5)
        saved = self.plan.read_bytes()
        for mutate in [lambda d: d.update(by=''), lambda d: d.update(reason=''),
                       lambda d: d.update(at='2026-12-15'), lambda d: d.update(value=7),
                       lambda d: d.update(field='unwind'), lambda d: d.update(businessRoot='other'),
                       lambda d: d.update(contextSha256='0' * 64), lambda d: d.update(sourceVersions={}),
                       lambda d: d.pop('reference'), lambda d: d['reference'].update(sha256='0' * 64),
                       lambda d: d['reference'].update(path='../external.md')]:
            decision = json.loads(json.dumps(original))
            mutate(decision)
            self.update(confirmedDecisions={'units': decision})
            result = self.invoke(ok=False)
            self.assertNotIn('units', result['plan']['model'])
            self.assertEqual(saved, self.plan.read_bytes())
        self.update(confirmedDecisions={})
        self.assertIn('确认值与当前资料冲突', str(self.invoke(ok=False)['errors']))

    def test_decision_record_edit_and_confirmation_value_change_require_review(self):
        _, conflict = self.confirmed_conflict()
        decision = self.record_decision(conflict, 'units', 5)
        self.invoke()
        saved = self.plan.read_bytes()
        reference = self.root / decision['reference']['path']
        original = reference.read_bytes()
        reference.write_text('modified record')
        self.assertIn('决定记录已变化', str(self.invoke(ok=False)['errors']))
        reference.write_bytes(original)
        self.update(confirmed={'units': 7})
        self.assertIn('确认依据或目标值已变化', str(self.invoke(ok=False)['errors']))
        self.assertEqual(saved, self.plan.read_bytes())

    def test_removing_confirmation_cannot_silently_switch_to_new_source(self):
        _, conflict = self.confirmed_conflict()
        saved = self.plan.read_bytes()
        self.update(confirmed={'units': 7}, confirmedDecisions={})
        self.assertIn('确认目标已变化', str(self.invoke(ok=False)['errors']))
        self.assertEqual(saved, self.plan.read_bytes())
        self.update(confirmed={}, confirmedDecisions={})
        result = self.invoke(ok=False)
        self.assertIn('不能靠删除确认', str(result['errors']))
        self.assertNotIn('units', result['plan']['model'])
        self.assertIn('units', result['plan']['confirmationContexts'])
        self.assertEqual(saved, self.plan.read_bytes())
        self.record_decision(result, 'units', 7)
        self.assertEqual(self.invoke()['plan']['model']['units'], 7)
        saved = self.plan.read_bytes()
        self.update(confirmed={}, confirmedDecisions={})
        self.assertIn('不能靠删除确认', str(self.invoke(ok=False)['errors']))
        self.assertEqual(saved, self.plan.read_bytes())

    def test_recipe_blocker_retains_requirement_without_default_and_limits_scope(self):
        self.machine.write_text('七色，首单 PU1、PU3、PU5 参与')
        self.invoke()
        before = self.plan.read_bytes()
        for text, reason in [('首单五组参与（PU1、PU3、PU5）', '矛盾'), ('七色机首单五组参与', '身份')]:
            with self.subTest(text=text):
                self.machine.write_text(text)
                result = self.invoke(ok=False)
                self.assertIn(reason, str(result['errors']))
                self.assertNotIn('recipeUnits', result['plan']['model'])
                row = next(r for r in result['plan']['requirements'] if r['field'] == 'recipeUnits')
                self.assertEqual(row['status'], '待澄清')
                self.assertEqual(row['text'], text)
                issue = next(i for i in result['workflow']['blocked'] if i.get('field') == 'recipeUnits')
                self.assertEqual(issue['source'], 'documentation/机型.md')
                self.assertNotIn('brand', issue['affected'])
                self.assertTrue(result['workflow']['continue'])
                self.invoke('generate', None, self.app, ok=False)
                self.assertFalse(self.app.exists())
                self.assertEqual(before, self.plan.read_bytes())

    def test_unreadable_attachment_is_visible_and_never_executed(self):
        attachment = self.root / 'documentation/unknown.bin'
        payload = b'__import__("pathlib").Path("unexpected").write_text("run")'
        attachment.write_bytes(payload)
        result = self.invoke(ok=False)
        row = next(r for r in result['plan']['requirements'] if r['source'].endswith('unknown.bin'))
        self.assertEqual(row['status'], '受阻')
        self.assertEqual(row['at'], '文件')
        self.assertEqual(result['workflow']['blocked'][0]['source'], 'documentation/unknown.bin')
        self.assertEqual(attachment.read_bytes(), payload)
        self.assertFalse((self.root / 'unexpected').exists())

    def test_host_can_classify_opaque_note_but_change_requires_review(self):
        self.machine.write_text('此资料仅用于内部演示记录')
        first = self.invoke()['plan']
        fact = dict(first['sources'][0]['facts'][0], disposition='明确排除', reason='已读原件，仅为文档说明，无业务要求')
        self.update(sources=[{'path': 'documentation/机型.md', 'sha256': first['sources'][0]['sha256'],
                              'reviewedBy': 'synthetic-reviewer', 'facts': [fact]}])
        plan = self.invoke()['plan']
        self.assertFalse(plan['manualFields'])
        self.assertEqual(plan['requirements'][0]['status'], '明确排除')
        self.invoke('generate', None, self.app)
        saved = self.plan.read_bytes()
        self.machine.write_text('导出记录必须包含批次号')
        result = self.invoke(ok=False)
        self.assertEqual(result['plan']['sources'][0]['status'], 'stale')
        self.assertEqual(saved, self.plan.read_bytes())

    def host_handling(self):
        self.machine.with_suffix('.json').write_text('{"exportBatchCode":"每条导出记录保留批次号"}')
        plan = self.invoke()['plan']
        implementation = self.root / 'hmi/export.py'
        evidence = self.area / 'references/test-result.txt'
        implementation.write_text('# synthetic implementation fixture')
        evidence.write_text('Synthetic unit-test evidence fixture; not a host acceptance receipt.')
        fact = dict(plan['sources'][0]['facts'][0])
        fact['handling'] = {'status': '已实现待验', 'by': 'synthetic-host', 'reason': '按原件业务要求另行实现，待集成验收',
                            'sourceSha256': plan['sources'][0]['sha256'], 'valueSha256': industry.digest(fact['value']),
                            'implementation': [{'path': 'hmi/export.py', 'sha256': hashlib.sha256(implementation.read_bytes()).hexdigest()}],
                            'validation': [{'path': '.industrial-agent/references/test-result.txt', 'sha256': hashlib.sha256(evidence.read_bytes()).hexdigest()}]}
        entry = {'path': 'documentation/机型.json', 'sha256': plan['sources'][0]['sha256'], 'facts': [fact]}
        self.update(sources=[entry])
        return entry, implementation, evidence

    def test_manual_field_handoff_keeps_actor_basis_and_validation_without_auto_acceptance(self):
        entry, implementation, evidence = self.host_handling()
        result = self.invoke()
        row = result['workflow']['hostWork'][0]
        self.assertEqual(row['handledBy'], 'synthetic-host')
        self.assertEqual(row['status'], '已实现待验')
        self.assertIn('未执行', row['evidenceState'])
        self.assertEqual(row['implementation'][0]['path'], 'hmi/export.py')
        self.assertEqual(row['validation'][0]['path'], '.industrial-agent/references/test-result.txt')
        self.assertEqual(result['plan']['manualFields'], ['exportBatchCode'])
        before = self.plan.read_bytes()
        self.assertFalse(self.invoke()['delta']['changedFields'])
        self.assertEqual(before, self.plan.read_bytes())
        self.invoke('generate', None, self.app, ok=False)
        self.assertFalse(self.app.exists())
        implementation.write_text('# changed implementation')
        result = self.invoke(ok=False)
        self.assertIn('证据文件已变化', str(result['errors']))
        self.assertEqual(result['plan']['requirements'][0]['status'], '受阻')
        self.assertEqual(before, self.plan.read_bytes())

    def test_handoff_rejects_fabricated_success_missing_external_and_changed_evidence(self):
        entry, implementation, evidence = self.host_handling()
        original = json.loads(json.dumps(entry))
        for mutate in [lambda h: h.update(status='已实现并验'),
                       lambda h: h.update(validation=[]),
                       lambda h: h['validation'][0].update(path='../outside.txt'),
                       lambda h: h['validation'][0].update(sha256='0' * 64),
                       lambda h: h.update(valueSha256='0' * 64),
                       lambda h: h.update(sourceSha256='0' * 64),
                       lambda h: h.update(by='')]:
            item = json.loads(json.dumps(original))
            mutate(item['facts'][0]['handling'])
            self.update(sources=[item])
            result = self.invoke(ok=False)
            self.assertIn('宿主承接', str(result['errors']))
            self.assertEqual(result['plan']['requirements'][0]['status'], '受阻')

    def test_deleting_manual_fact_does_not_bypass_requirement(self):
        entry, _, _ = self.host_handling()
        self.invoke()
        before = self.plan.read_bytes()
        entry['facts'] = [{'field': 'units', 'value': 7, 'at': '虚构代替字段'}]
        self.update(sources=[entry])
        result = self.invoke(ok=False)
        self.assertIn('exportBatchCode 的客户依据失效', str(result['errors']))
        self.assertEqual(before, self.plan.read_bytes())

    def test_same_path_update_invalidates_host_facts_then_old_implementation_binding(self):
        entry, _, _ = self.host_handling()
        self.invoke()
        saved = self.plan.read_bytes()
        source = self.machine.with_suffix('.json')
        source.write_text('{"exportBatchCode":"导出记录保留批次号和时间戳"}')
        result = self.invoke(ok=False)
        self.assertEqual(result['plan']['sources'][0]['status'], 'stale')
        self.assertEqual(saved, self.plan.read_bytes())
        entry['sha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
        entry['facts'][0]['value'] = '导出记录保留批次号和时间戳'
        self.update(sources=[entry])
        result = self.invoke(ok=False)
        self.assertIn('原件或要求值已变化', str(result['errors']))
        self.assertIn('exportBatchCode', result['delta']['changedFields'])
        self.assertEqual(saved, self.plan.read_bytes())

    def test_legacy_extracted_cache_cannot_hide_new_conflict_diagnostic(self):
        self.machine.write_text('七色，首单五组参与（PU1、PU3、PU5）')
        legacy = self.invoke('scan', ok=False)['plan']
        source = legacy['sources'][0]
        source.update(status='extracted', extractor=EXTRACTOR_VERSION - 1,
                      facts=[{'field': 'units', 'value': 7, 'at': '行 1'},
                             {'field': 'recipeUnits', 'value': ['PU1', 'PU2', 'PU3', 'PU4', 'PU5'], 'at': '行 1'}])
        source.pop('reason', None)
        legacy['model']['recipeUnits'] = ['PU1', 'PU2', 'PU3', 'PU4', 'PU5']
        legacy['issues'] = []
        legacy['requirements'] = []
        industry.save_plan(self.plan, {}, legacy)
        before = self.plan.read_bytes()
        result = self.invoke(ok=False)
        self.assertIn('矛盾', str(result['errors']))
        self.assertNotIn('recipeUnits', result['plan']['model'])
        self.assertEqual(result['plan']['sources'][0]['extractor'], EXTRACTOR_VERSION)
        self.assertEqual(before, self.plan.read_bytes())

    def test_mixed_requirements_value_only_update_and_repeat(self):
        self.machine.write_text('六色，首单仅 PU2、PU5 参与，速度 60 m/min，横向偏差上限 0.1 mm。')
        first = self.invoke()['plan']
        self.assertEqual(first['model']['units'], 6)
        self.assertEqual(first['model']['recipeUnits'], ['PU2', 'PU5'])
        self.assertEqual(len(first['requirements']), 4)
        self.assertEqual(len(first['manualFields']), 2)
        for entry in first['requirements']:
            self.assertEqual(entry['source'], 'documentation/机型.md')
            self.assertEqual(entry['sha256'], hashlib.sha256(self.machine.read_bytes()).hexdigest())
            self.assertEqual(entry['at'], '行 1')
            self.assertIn(entry['status'], ('受阻', '待澄清'))
            self.assertTrue(entry['reason'])
            self.assertTrue(entry['affected'])
            self.assertFalse(entry['validation'])
        self.machine.write_text('六色，首单仅 PU2、PU5 参与，速度 50 m/min，横向偏差上限 0.08 mm。')
        raw = self.machine.read_bytes()
        result = self.invoke()
        self.assertEqual(set(result['delta']['changedFields']), set(first['manualFields']))
        self.assertEqual(result['delta']['affected'], ['待核实影响范围'])
        self.assertEqual({r['value'] for r in result['plan']['requirements'] if r['status'] == '待澄清'},
                         {'速度 50 m/min', '横向偏差上限 0.08 mm'})
        before = self.plan.read_bytes()
        repeat = self.invoke()
        self.assertFalse(repeat['delta']['changedFields'])
        self.assertFalse(repeat['delta']['affected'])
        self.assertEqual(result['plan']['requirements'], repeat['plan']['requirements'])
        self.assertEqual(before, self.plan.read_bytes())
        self.assertEqual(raw, self.machine.read_bytes())
        self.invoke('generate', None, self.app, ok=False)
        self.assertFalse(self.app.exists())

    def test_json_mixed_unknown_requirement_and_explicit_note(self):
        source = self.machine.with_suffix('.json')
        source.write_text(json.dumps({'machine': {'units': 7}, 'materialBreakAlarm': '断料时报警',
                                      'notes': '普通备注：合成测试资料'}, ensure_ascii=False))
        plan = self.invoke()['plan']
        self.assertEqual(plan['model']['units'], 7)
        self.assertEqual(plan['manualFields'], ['materialBreakAlarm'])
        rows = {r['field']: r for r in plan['requirements']}
        self.assertEqual(rows['units']['status'], '受阻')
        self.assertEqual(rows['materialBreakAlarm']['status'], '待澄清')
        self.assertEqual(rows['materialBreakAlarm']['value'], '断料时报警')
        self.assertEqual(rows['materialBreakAlarm']['at'], 'materialBreakAlarm')
        self.assertEqual(rows['notes']['status'], '明确排除')
        self.assertFalse(rows['notes']['affected'])

    def test_note_alone_does_not_block_generation(self):
        self.machine.with_suffix('.json').write_text('{"units":7,"notes":"合成备注"}')
        plan = self.invoke()['plan']
        self.assertEqual(plan['manualFields'], [])
        self.assertEqual(self.invoke('generate', None, self.app)['actual']['units'], 7)

    def test_unparsed_requirements_are_generic_and_source_scoped(self):
        self.machine.write_text('六色 温度上限 42 °C，批次完成后保存追溯记录')
        other = self.root / 'documentation/other.txt'
        other.write_text('保压时间 12 s')
        plan = self.invoke()['plan']
        self.assertEqual(plan['model']['units'], 6)
        self.assertEqual(len(plan['manualFields']), 3)
        self.assertEqual({plan['model'][k] for k in plan['manualFields']},
                         {'六色 温度上限 42 °C', '批次完成后保存追溯记录', '保压时间 12 s'})
        self.assertEqual(len({r['source'] for r in plan['requirements']}), 2)

    def test_old_extraction_cache_does_not_hide_unknown_fields(self):
        self.machine.write_text('六色，速度 50 m/min')
        plan = self.invoke()['plan']
        old = json.loads(json.dumps(plan))
        old['sources'][0]['extractor'] = 4
        old['sources'][0]['facts'] = [f for f in old['sources'][0]['facts'] if f['field'] == 'units']
        industry.save_plan(self.plan, plan, old)
        refreshed = self.invoke()['plan']
        self.assertEqual(refreshed['sources'][0]['extractor'], EXTRACTOR_VERSION)
        self.assertEqual(len(refreshed['manualFields']), 1)
        self.assertIn('速度 50 m/min', str(refreshed['requirements']))

    def test_machine_revision_uses_existing_plan_and_stops_on_evidence_changes(self):
        def revise():
            return industry.run('sync', self.root, {}, request='机型改为七色，其他保持不变')
        self.assertEqual(revise()['decision']['status'], 'clarify')
        self.assertFalse(self.plan.exists())
        self.machine.write_text('五色，首单 PU1～PU5 全参与')
        self.invoke()
        with patch('industry_resources.acquire', side_effect=AssertionError):
            updated = revise()
            self.assertEqual(updated['decision']['scope'], 'update')
            self.assertEqual(updated['plan']['machineRevision']['previousUnits'], 5)
            self.assertEqual(updated['plan']['model']['units'], 7)
            before = self.plan.read_bytes()
            self.assertFalse(revise()['errors'])
            self.assertFalse(self.invoke('check')['errors'])
            self.assertEqual(before, self.plan.read_bytes())
            self.machine.write_text('六色，首单 PU1～PU5 全参与')
            self.assertTrue(revise()['errors'])
            self.assertIn('机型依据', str(self.invoke(ok=False)['errors']))
            self.assertEqual(before,self.plan.read_bytes())

    def test_machine_revision_never_silently_changes_all_units_recipe(self):
        self.machine.write_text('五色，首单全部参与')
        self.invoke()
        before = self.plan.read_bytes()
        result = industry.run('sync',self.root,{},request='机型改成七色')
        self.assertIn('首单',str(result['errors']))
        self.assertEqual(before,self.plan.read_bytes())

    def invoke(self, action='sync', name='凹版印刷', artifact=None, roots=None, ok=True):
        result = industry.run(action, self.root, roots or {}, name, artifact)
        self.assertEqual(ok, not result['errors'], result['errors'])
        return result

    def test_demo_is_read_only_until_sync(self):
        result = self.invoke('scan')
        self.assertFalse(self.plan.exists())
        plan = result['plan']
        self.assertEqual(plan['route'], 'demo')
        self.assertEqual(plan['mode'], 'simulation')
        self.assertEqual(plan['model'], dict(units=8, unwind=2, rewind=2, recipeUnits=['PU1', 'PU2', 'PU3']))
        self.assertEqual(set(plan['simulationDefaults']), set(plan['model']))
        self.assertTrue(plan['requiresEvidence'])
        self.update(status='pending')
        self.invoke(ok=False)
        self.assertFalse(self.plan.exists())

    def test_no_demo_with_or_without_evidence(self):
        plan = self.invoke(name='污水处理')['plan']
        self.assertEqual(plan['route'], 'prototype')
        self.assertTrue(plan['assumptions'])
        self.assertEqual(plan['model'], {'tankCount': 1})
        self.invoke('generate', None, self.base / 'prototype')
        self.machine.write_text('两座沉淀池')
        entry = {'path': 'documentation/机型.md', 'sha256': hashlib.sha256(self.machine.read_bytes()).hexdigest(),
                 'facts': [{'field': 'tankCount', 'value': 2, 'at': '第 1 行'}]}
        self.update(sources=[entry])
        plan = self.invoke(name=None)['plan']
        self.assertEqual(plan['route'], 'from-requirements')
        self.assertEqual(plan['model'], {'tankCount': 2})
        self.assertNotIn('PU1', str(plan))
        self.invoke('generate', None, self.app)
        self.assertEqual(self.invoke('check', None, self.app)['actual'], {'tankCount': 2})
        self.machine.write_text('三座沉淀池')
        self.assertIn('stale', str(self.invoke(name=None, ok=False)))
        with self.assertRaises(ValueError):
            self.invoke(name='凹印')

    def test_customization_evidence_incremental_and_stale(self):
        self.machine.write_text('五色、单放双收，首单五组全部参与。\n企业主色 #124E76')
        plan = self.invoke()['plan']
        self.assertEqual(plan['route'], 'customize')
        self.assertEqual(plan['model']['recipeUnits'], ['PU1', 'PU2', 'PU3', 'PU4', 'PU5'])
        self.assertEqual(plan['demoDiff']['units'], {'demo': 8, 'target': 5})
        self.assertEqual(plan['basis']['primaryColor']['evidence'][0]['at'], '行 2')
        self.assertNotIn(str(self.root), self.plan.read_text())
        mtime = self.plan.stat().st_mtime_ns
        with patch('industry_sources.lines', side_effect=AssertionError):
            self.assertFalse(self.invoke(name=None)['delta']['changedFields'])
        self.assertEqual(mtime, self.plan.stat().st_mtime_ns)
        self.machine.write_text('七色、单放双收，首单全部参与。\n企业主色 #124E76')
        result = self.invoke('check', name=None, ok=False)
        self.assertEqual(result['delta']['changedFields'], ['recipeUnits', 'units'])
        self.assertIn('3D', result['delta']['affected'])
        check = subprocess.run([sys.executable, '-B', str(Path(industry.__file__).with_name('project_docs.py')),
                                'check', '--business-root', str(self.root)], capture_output=True)
        self.assertNotEqual(check.returncode, 0)
        self.assertEqual(json.loads(check.stdout)['industry']['status'], 'incomplete')
        self.assertEqual(industry.load_plan(self.plan), plan)
        self.assertEqual(len(self.invoke()['plan']['model']['recipeUnits']), 7)
        self.machine.rename(self.root / '归档.md')
        result = self.invoke(ok=False)
        self.assertEqual(result['delta']['removed'], ['documentation/机型.md'])
        self.assertEqual(industry.load_plan(self.plan)['model']['units'], 7)

    def test_conflicting_versions_confirmation_and_partial_defaults(self):
        self.machine.write_text('五色')
        self.assertIn('rewind', self.invoke()['plan']['simulationDefaults'])
        other = self.root / 'hmi/docs/旧版/规格.txt'
        other.parent.mkdir(parents=True)
        other.write_text('八色')
        self.assertIn('冲突', str(self.invoke(ok=False)['errors']))
        self.update(confirmed={'units': 6})
        conflict = self.invoke(ok=False)
        self.record_decision(conflict, 'units', 6)
        plan = self.invoke()['plan']
        self.assertEqual(plan['model']['units'], 6)
        self.assertEqual(len(plan['basis']['units']['evidence']), 2)
        self.assertEqual(plan['basis']['units']['origin'], 'confirmed')
        self.assertNotIn('units', plan['simulationDefaults'])

    def test_inconsistent_participation_count_requires_review(self):
        self.machine.write_text('七色，首单五组参与（PU1、PU3、PU5）')
        self.assertIn('矛盾', str(self.invoke(ok=False)['errors']))
        self.assertFalse(self.plan.exists())

    def test_types_and_unsupported_values(self):
        for item in ({'units': 15}, {'units': True}, {'unwind': 0}, {'primaryColor': 'red;}'},
                     {'recipeUnits': ['PU1', 'PU1']}, {'recipeUnits': ['PU9']}, {'recipeUnits': []}):
            with self.subTest(item=item):
                self.update(confirmed=item)
                self.invoke(ok=False)
        self.assertFalse(self.plan.exists())
        self.update(confirmed={})
        self.machine.write_text('七色，首单五组参与')
        self.assertIn('recipeUnits', str(self.invoke(ok=False)['errors']))
        self.machine.write_text('七色，首单PU1、PU3、PU5参与')
        self.assertEqual(self.invoke()['plan']['model']['recipeUnits'], ['PU1', 'PU3', 'PU5'])

    def test_formats_versions_and_explicit_cross_root(self):
        remote = self.base / 'other'
        remote.mkdir()
        (remote / '清单.json').write_text('{"machine":{"units":5},"recipe":{"recipeUnits":["PU1","PU4"]}}')
        (self.root / 'documentation/轴.csv').write_text('放卷轴数,1\n收卷轴数,2')
        self.update(sources=[{'workspace': 'spec', 'path': '清单.json', 'version': 'v2'}])
        with self.assertRaises(ValueError):
            self.invoke()
        self.assertEqual('review-required', self.invoke(roots={'spec': remote}, ok=False)['context']['status'])
        self.update(workspaceBinding=workspace_binding(self.root, json.loads(self.manifest.read_text()), {'spec': remote}))
        plan = self.invoke(roots={'spec': remote})['plan']
        self.assertEqual(plan['model']['unwind'], 1)
        self.assertEqual(plan['basis']['units']['evidence'][0]['at'], 'machine.units')
        self.assertIn('v2', str(plan['sources']))
        self.assertFalse((remote / '.industrial-agent').exists())

    def test_ranges_mixed_uncertainty_and_explicit_subset(self):
        self.machine.write_text('七色、单放卷双收卷，首单PU1～PU5参与。品牌色 #124E76')
        plan = self.invoke()['plan']
        self.assertEqual(plan['model']['units'], 7)
        self.assertEqual(plan['model']['unwind'], 1)
        self.assertEqual(plan['model']['recipeUnits'], ['PU1', 'PU2', 'PU3', 'PU4', 'PU5'])
        self.machine.write_text('七色，首单参与组待确认。')
        self.assertIn('需核实', str(self.invoke(ok=False)['errors']))
        self.assertEqual(plan, industry.load_plan(self.plan))

    def test_custom_fields_do_not_pass_simulation_acceptance(self):
        self.update(confirmed={'units': 5, 'layout': 'customer-specification'})
        plan = self.invoke()['plan']
        self.assertEqual(plan['manualFields'], ['layout'])
        self.invoke('generate', None, self.app, ok=False)
        self.assertFalse(self.app.exists())

    def test_unreadable_review_and_framework_change(self):
        image = self.root / 'documentation/说明.png'
        image.write_bytes(b'not an image')
        self.assertIn('unreadable', str(self.invoke(ok=False)))
        self.update(sources=[{'role': 'framework', 'path': 'documentation/说明.png'}])
        self.assertEqual(self.invoke()['plan']['route'], 'demo')
        image.write_bytes(b'new revision')
        self.assertIn('stale', str(self.invoke(ok=False)))

    def test_confine_sources_and_preserve_edits(self):
        outside = self.base / 'private.txt'
        outside.write_text('五色')
        self.machine.symlink_to(outside)
        self.assertEqual(self.invoke()['plan']['route'], 'demo')
        self.update(sources=[{'path': 'documentation/机型.md'}])
        with self.assertRaises(ValueError):
            self.invoke()
        self.update(sources=[])
        self.plan.write_text('{"customer":true}')
        with self.assertRaises(ValueError):
            self.invoke()
        self.assertEqual(self.plan.read_text(), '{"customer":true}')

    def test_optional_office_sources(self):
        try:
            from openpyxl import Workbook
            from docx import Document
        except ImportError:
            self.skipTest('未安装可选 Office 解析器')
        book = Workbook()
        book.active.append(['色组数', 5])
        book.save(self.machine.with_suffix('.xlsx'))
        doc = Document()
        doc.add_paragraph('单放双收，首单五组参与')
        doc.save(self.machine.with_suffix('.docx'))
        plan = self.invoke()['plan']
        self.assertEqual(plan['basis']['units']['evidence'][0]['at'], 'Sheet!A1:B1')
        self.assertEqual(plan['basis']['recipeUnits']['evidence'][0]['at'], '段落 1')

    def test_real_generated_files_and_counterexamples(self):
        self.machine.write_text('五色、单放双收，首单五组全部参与。企业主色 #124E76')
        plan = self.invoke()['plan']
        with self.assertRaises(ValueError):
            self.invoke('generate', None, self.root / 'second')
        result = self.invoke('generate', None, self.app)
        self.assertEqual(result['actual'], plan['model'])
        for file, old, wrong, key in [
                ('domain/machineDefaults.ts', '"units":5', '"units":8', 'units'),
                ('domain/machineDefaults.ts', ',"PU4","PU5"', '', 'recipeUnits'),
                ('domain/process.ts', '[...firstRecipeUnits]', "['PU1', 'PU2', 'PU3']", 'recipeUnits'),
                ('palette.css', '#124e76', '#000000', 'primaryColor')]:
            target = self.app / 'src' / file
            text = target.read_text()
            target.write_text(text.replace(old, wrong))
            errors = self.invoke('check', None, self.app, ok=False)['errors']
            self.assertIn(key, str(errors))
            target.write_text(text)
        self.machine.write_text('七色、单放双收，首单全部参与。企业主色 #124E76')
        self.invoke()
        self.invoke('check', None, self.app, ok=False)
        self.invoke('generate', None, self.base / 'seven')


if __name__ == '__main__':
    unittest.main()

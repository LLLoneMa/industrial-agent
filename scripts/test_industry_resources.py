"""Exercise the installed planning flow with an isolated, pinned data-only pack."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import industry
import industry_resources as resources
import test_industry

PACK = Path(__file__).parent / 'fixtures/wastewater/1.0.0/industry.json'


class ResourceTests(test_industry.IndustryWorkspace):
    def sync(self, **options):
        result = industry.run('sync', self.root, {}, 'Wastewater Treatment', **options)
        self.assertEqual(result['errors'], [])
        return result

    def offline(self, path=PACK, **options):
        options.setdefault('resource_version', '1.0.0')
        return self.sync(source='offline', offline_file=path, **options)

    def artifact(self):
        for action in ('generate', 'check'):
            result = industry.run(action, self.root, {}, artifact=self.app)
            self.assertEqual(result['errors'], [])
        payload = (self.app / 'simulation.js').read_text()
        for item in [*self.app.iterdir(), self.plan]:
            self.assertNotRegex(item.name + item.read_text(), r'凹印|凹版|色组|套准|放卷|收卷|PU\d|gravure|recipeUnits')
        return json.loads(payload.removeprefix('const simulation = ')[:-2])

    def test_no_pack_extraction_real_output_and_tampering(self):
        self.machine.write_text('两座沉淀池，企业主色 #156A83')
        plan = self.sync()['plan']
        self.assertEqual(plan['route'], 'from-requirements')
        self.assertEqual(plan['basis']['tankCount']['evidence'][0]['at'], '行 1')
        data = self.artifact()
        self.assertEqual(data['model'], {'tankCount': 2, 'primaryColor': '#156a83'})
        self.assertEqual(data['objects'], ['沉淀池 01', '沉淀池 02'])
        self.assertIn('客户资料', data['summary'])
        for name in ('index.html', 'simulation.js', 'README.md', 'other.js'):
            with self.subTest(name=name):
                target = self.app / name
                content = target.read_text() if target.exists() else ''
                target.write_text(content + 'PU1')
                self.assertTrue(industry.run('check', self.root, {}, artifact=self.app)['errors'])
                target.write_text(content)
        with self.assertRaises(FileExistsError):
            industry.run('generate', self.root, {}, artifact=self.app)

    def test_unresolved_data_never_uses_simulated_fallback(self):
        for requirement in ('两座沉淀池或三座沉淀池', '四座沉淀池，单位待核实', '两座沉淀池。三座沉淀池', '沉淀池数量 0'):
            self.machine.write_text(requirement)
            result = industry.run('sync', self.root, {}, '污水处理')
            self.assertTrue(result['errors'])
            self.assertFalse(self.plan.exists())

    def test_import_customize_and_check_project_offline(self):
        result = self.offline()
        self.assertEqual(result['resource']['source'], 'offline')
        self.assertEqual(result['plan']['route'], 'demo')
        self.assertEqual(result['plan']['model']['tankCount'], 3)
        self.machine.write_text('四座沉淀池，主色 #156a83')
        self.assertEqual(self.sync()['plan']['route'], 'customize')
        data = self.artifact()
        self.assertEqual(data['model'], {'tankCount': 4, 'primaryColor': '#156a83'})
        self.assertEqual(data['scenarios'], json.loads(PACK.read_text())['scenarios'])
        self.assertNotIn(str(self.root), self.plan.read_text())
        cached, = (self.base / 'cache').rglob('*.json')
        self.assertEqual(cached.read_bytes(), PACK.read_bytes())
        command = [sys.executable, '-B', str(industry.PLUGIN / 'scripts/project_docs.py'),
                   'check', '--business-root', str(self.root)]
        self.assertEqual(json.loads(subprocess.check_output(command))['industry']['status'], 'ready')
        original = self.plan.read_bytes()
        cached.write_bytes(b'corrupt')
        check = subprocess.run(command, capture_output=True)
        self.assertNotEqual(check.returncode, 0)
        self.assertIn('SHA-256', check.stderr.decode())
        cached.rename(self.base / 'invalid.json')
        with self.assertRaisesRegex(ValueError, '缓存缺失'):
            self.sync()
        self.assertEqual(self.plan.read_bytes(), original)

    def test_sources_cache_hits_and_disconnection(self):
        with patch('industry_resources.acquire', return_value=PACK.read_bytes()) as fetch:
            result = self.sync(source='online', resource_version='1.0.0')
            self.assertEqual(result['resource']['source'], 'online')
            fetch.side_effect = AssertionError
            for source in ['online', 'intranet', None]:
                self.assertEqual(self.sync(source=source)['resource']['source'], 'cache')
            self.assertEqual(fetch.call_count, 1)
            self.artifact()

    def test_scan_is_read_only_and_cache_does_not_change_prototype(self):
        self.assertEqual(self.sync()['plan']['route'], 'prototype')
        with self.assertRaisesRegex(ValueError, '仅 sync'):
            industry.run('scan', self.root, {}, source='online')
        self.assertFalse((self.base / 'cache').exists())
        resources.load(industry.select('污水处理'), industry.PLUGIN, (self.root,), {}, requested='1.0.0', source='offline',
                       offline_file=PACK)
        self.assertEqual(self.sync()['plan']['route'], 'prototype')
        self.assertEqual(self.sync(resource_version='1.0.0')['plan']['route'], 'demo')

    def test_pin_beats_new_preferred_and_bad_import_keeps_customization(self):
        self.machine.write_text('两座沉淀池')
        current = self.offline()['plan']
        before = self.plan.read_bytes()
        self.artifact()
        (self.app / 'README.md').write_text('保留我的说明')
        item = industry.select('污水处理')
        item['preferred'] = '2.0.0'
        item['releases']['2.0.0'] = {**item['releases']['1.0.0'], 'sha256': 'a'*64}
        with patch('industry.select', return_value=item):
            self.assertEqual(self.sync()['plan'], current)
            with self.assertRaisesRegex(ValueError, 'SHA-256'):
                self.offline(resource_version='2.0.0')
            item['releases']['1.0.0']['sha256'] = 'b'*64
            with self.assertRaisesRegex(ValueError, '摘要发生变化'):
                self.sync()
        self.assertEqual(self.plan.read_bytes(), before)
        self.assertEqual((self.app / 'README.md').read_text(), '保留我的说明')
        self.assertEqual(self.sync()['plan'], current)
        cached, = (self.base / 'cache').rglob('*.json')
        self.assertEqual(cached.read_bytes(), PACK.read_bytes())

    def test_reject_malformed_or_incompatible_before_caching(self):
        bad = self.base / 'bad.json'
        for change in [dict(id='gravure'), dict(mode='live'), dict(version='1.0.1'), dict(entry='run.sh'),
                       dict(plugin={'min': '5.0.0', 'before': '6.0.0'}), dict(dependencies={'unknown': 1}),
                       dict(scenarios={'套准': [2, 3]}), dict(scenarios={'进水波动': [1, 101]}),
                       dict(defaults={'tankCount': False, 'primaryColor': '#ffffff'}), dict(extra='invalid')]:
            with self.subTest(change=change):
                bad.write_text(json.dumps({**json.loads(PACK.read_text()), **change}))
                item = industry.select('污水处理')
                pin = item['releases']['1.0.0']
                pin['sha256'] = hashlib.sha256(bad.read_bytes()).hexdigest()
                for key in ('plugin', 'dependencies'):
                    if key in change:
                        pin[key] = change[key]
                with patch('industry.select', return_value=item), self.assertRaises(ValueError):
                    self.offline(bad)
                self.assertFalse(self.plan.exists())
                self.assertFalse((self.base / 'cache').exists())

    def test_unregistered_unsafe_and_missing_resources(self):
        with self.assertRaisesRegex(ValueError, '未登记'):
            self.sync(source='online')
        with self.assertRaisesRegex(ValueError, '缺失'):
            self.offline(self.base / 'absent')
        with self.assertRaisesRegex(ValueError, '版本'):
            self.sync(resource_version='../unsafe')
        with self.assertRaisesRegex(ValueError, '未登记'):
            self.sync(resource_version='2.0.0')
        with self.assertRaisesRegex(ValueError, '未登记'):
            industry.run('sync', self.root, {}, '凹印', source='intranet')
        for url in ['file:///etc/passwd', 'http://host/name', 'https://user@example.org/file']:
            with self.assertRaisesRegex(ValueError, 'HTTPS'):
                resources.acquire({'online': url}, 'online', None)
        with patch.dict(os.environ, INDUSTRIAL_AGENT_CACHE=str(self.root / 'cache')):
            with self.assertRaisesRegex(ValueError, '业务根'):
                self.offline()
        (self.base / 'cache').symlink_to(self.root)
        with self.assertRaisesRegex(ValueError, '缓存'):
            self.offline()
        self.assertFalse(self.plan.exists())


class IndustryArchiveTests(test_industry.IndustryWorkspace):
    def setUp(self):
        super().setUp()
        from package_industries import export
        self.folder = self.base / 'packs'
        export(self.folder)
        self.enterContext(patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(self.folder)))

    def fetch(self, name):
        return industry.run('fetch', None, {}, name)['resource']

    def test_one_request_does_not_load_other_industries(self):
        info = self.fetch('凹版印刷')
        self.assertEqual(info['source'], 'offline')
        self.assertEqual(self.fetch('gravure')['source'], 'cache')
        cache = self.base / 'cache/industries'
        self.assertEqual([p.name for p in cache.iterdir()], ['gravure'])
        folder = Path(info['directory'])
        self.assertEqual(len(list(folder.glob('skills/*/SKILL.md'))), 5)
        self.assertFalse((folder / 'references/industries/level.html.in').exists())
        self.assertFalse(self.plan.exists())
        adapter = folder / 'scripts/gravure_demo.py'
        adapter.write_text('unexpected')
        with self.assertRaisesRegex(ValueError, '已变化'):
            self.fetch('gravure')
        self.assertEqual(adapter.read_text(), 'unexpected')

    def test_zip_wrong_industry_and_missing_archive_do_not_advance_plan(self):
        bad = self.folder / 'campus-1.0.0.zip'
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            industry.run('sync', self.root, {}, '污水处理', source='offline', offline_file=bad)
        self.assertFalse(self.plan.exists())
        self.assertFalse((self.base / 'cache').exists())
        with patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(self.base / 'absent')):
            with self.assertRaisesRegex(ValueError, '缺失'):
                self.fetch('transfer')
        self.assertFalse((self.base / 'cache').exists())

    def test_auto_source_stays_on_enterprise_channel(self):
        item = industry.select('园区')
        pin = item['releases'][item['preferred']]
        pin['sources'].update(intranet='https://internal.invalid/template', online='https://public.invalid/template')
        with patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=''), patch('industry.select', return_value=item):
            with patch('industry_resources.acquire', side_effect=ValueError('断网')) as fetch:
                with self.assertRaisesRegex(ValueError, '断网'):
                    self.fetch('campus')
                fetch.assert_called_once_with(pin['sources'], 'intranet', None)

    def test_project_pins_water_and_cannot_switch_to_gravure(self):
        self.machine.write_text('四座沉淀池')
        result = industry.run('sync', self.root, {}, '污水处理', source='auto')
        self.assertEqual(result['plan']['model']['tankCount'], 4)
        self.assertEqual(result['resource']['version'], '1.1.0')
        self.assertNotIn(str(self.base), self.plan.read_text())
        self.assertFalse(industry.run('generate', self.root, {}, artifact=self.app)['errors'])
        self.assertIn('污水处理 · 液位回放', (self.app / 'index.html').read_text())
        with self.assertRaisesRegex(ValueError, '不匹配'):
            industry.run('fetch', self.root, {}, '凹印')
        self.assertFalse((self.base / 'cache/industries/gravure').exists())

    def test_independent_3d_presets(self):
        for key in ['campus', 'transfer']:
            directory = Path(self.fetch(key)['directory'])
            example = directory / 'skills/hmi-screen-design/examples/industrial-3d'
            self.assertEqual([p.stem for p in (example / 'assets/presets').iterdir()], [key])
            self.assertFalse((example / 'assets/gravure').exists())
            target = self.base / key
            subprocess.run(['node', str(example / 'scripts/create-project.mjs'), key, str(target)],
                           check=True, capture_output=True)
            self.assertEqual((target / 'scene.js').read_bytes(), (example / 'assets/presets' / (key + '.js')).read_bytes())

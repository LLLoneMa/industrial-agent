"""On-demand routing and public distribution tests. No external services or stored signing keys."""
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import industry
import industry_catalog as catalog
import industry_modules as modules
import industry_resources as resources
import package_industries as packages
import sign_catalog
import test_industry


class MatchingTests(test_industry.IndustryWorkspace):
    def route(self, request):
        return industry.run('match', self.root, {}, request=request)['decision']

    def test_ambiguous_or_unrelated_never_fetches(self):
        with patch('industry_resources.acquire', side_effect=AssertionError):
            for text, status in [
                ('帮我生成一个印刷机项目', 'clarify'), ('帮我做个套准监测页面', 'clarify'),
                ('帮我生成柔版印刷项目', 'unsupported'), ('帮我生成凹印或者园区项目', 'clarify'),
                ('帮我做个凹印和污水处理项目', 'clarify'), ('帮我做一个凹印报警模块', 'clarify'),
                ('凹印项目只改一下颜色', 'none'), ('怎么生成凹印项目？', 'none'),
                ('帮我做个凹印温控', 'clarify'), ('安装凹印插件', 'none'),
                ('不要凹印，生成园区项目', 'clarify'), ('新增凹印套准监控和生产准备', 'clarify'),
                ('帮我做一个未知行业项目', 'unsupported')
            ]:
                with self.subTest(text=text):
                    result = industry.run('fetch', self.root, {}, request=text)
                    self.assertEqual(result['decision']['status'], status)
                    self.assertNotIn('resource', result)
        self.assertFalse(self.plan.exists())
        self.assertFalse((self.base / 'cache').exists())

    def test_business_evidence_and_conflicts(self):
        self.machine.write_text('设备类型：凹版印刷机\n非公开客户信息')
        result = self.route('帮我做一个套准监测页面')
        self.assertEqual(result['module'], 'registration')
        self.assertEqual(result['evidence'], ['document'])
        self.assertNotIn('客户信息', str(result))
        self.assertEqual(self.route('生成污水处理项目')['status'], 'clarify')
        self.update(sources=[{'role': 'framework', 'path': 'documentation/机型.md'}])
        self.assertEqual(self.route('做个套准监测页面')['status'], 'clarify')
        marker = self.root / 'hmi/src/components/gravure/GravureLine.vue'
        marker.parent.mkdir(parents=True)
        marker.write_text('<template/>')
        self.assertEqual(self.route('做个套准监测页面')['evidence'], ['code'])
        self.assertEqual(self.route('生成园区三维示范')['status'], 'clarify')

    def test_known_project_and_whole_vs_module(self):
        self.assertEqual(self.route('生成一个带套准监测的凹印项目')['scope'], 'full')
        self.assertEqual(self.route('只做凹印套准监测页面')['scope'], 'module')
        self.assertEqual(self.route('生成一个凹印项目方案，先不写代码')['status'], 'none')
        self.assertEqual(self.route('帮我写一个凹版印刷机')['module'], 'hmi')
        self.assertEqual(self.route('帮我生成一个凹版印刷机')['module'], 'hmi')
        self.assertEqual(self.route('帮我生成六色凹印项目，颜色沿用企业主题')['scope'], 'full')
        self.assertEqual(self.route('只升级套准历史，保留我的主题')['status'], 'review')
        self.assertEqual(self.route('帮我生成一个凹版印刷项目')['scope'], 'full')
        self.assertEqual(self.route('生成凹版印刷完整项目，含生产准备')['scope'], 'full')
        self.assertEqual(self.route('帮我做一个园区三维示范')['industry'], 'campus')
        self.assertEqual(self.route('生成环形输送线示范')['industry'], 'transfer')
        self.assertEqual(self.route('生成污水处理项目')['industry'], 'wastewater')
        self.assertEqual(self.route('创建凹印3D总览')['module'], 'overview')
        industry.run('sync', self.root, {}, '凹印')
        self.assertEqual(self.route('做一个生产准备页面')['module'], 'preparation')
        self.assertEqual(self.route('生成一个光伏完整项目')['status'], 'clarify')
        self.assertEqual(self.route('创建污水处理项目')['status'], 'clarify')
        with self.assertRaisesRegex(ValueError, '局部任务'):
            industry.run('sync', self.root, {}, request='帮我做个套准监控页面')


class DistributionTests(test_industry.IndustryWorkspace):
    @classmethod
    def setUpClass(cls):
        import tempfile
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.packs = Path(temp.name).resolve() / 'packs'
        packages.export(cls.packs)

    def setUp(self):
        super().setUp()
        self.registry = json.loads((self.packs / 'registry.json').read_text())
        self.press_version = self.registry['industries'][0]['preferred']
        self.key = Ed25519PrivateKey.generate()
        self.origin = 'https://public.invalid/industries'
        self.channel = {'publicKey': self.key.public_key().public_bytes_raw().hex(), 'online': self.origin}
        self.installed = {**deepcopy(self.registry), 'distribution': self.channel}
        self.config = self.base / 'core'
        self.config.mkdir()
        (self.config / 'registry.json').write_text(json.dumps(self.installed))
        self.enterContext(patch.object(industry, 'CATALOG', self.config))
        self.enterContext(patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=''))
        self.calls = []
        self.raw = self.signed()
        self.enterContext(patch.object(catalog, 'download', side_effect=self.download))

    def signed(self, revision=1, key=None):
        signature = (key or self.key).sign(catalog.message(revision, self.registry))
        return json.dumps(dict(revision=revision, registry=self.registry, signature=signature.hex())).encode()

    def download(self, url, maximum):
        self.assertTrue(url.startswith(self.origin + '/'))
        filename = url[len(self.origin) + 1:]
        self.calls.append(filename)
        return self.raw if filename == catalog.INDEX else (self.packs / filename).read_bytes()

    def fetch(self, request):
        return industry.run('fetch', self.root, {}, request=request)

    def test_request_fields_survive_recheck_and_preserve_recipe_on_machine_change(self):
        self.update(confirmed={'industry': '凹印'})
        with patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(self.packs)):
            with patch.object(industry, 'CATALOG', industry.PLUGIN / 'references/industries'):
                for text, count, recipe in [('帮我生成六色凹印项目', 6, ['PU1','PU2','PU3']),
                                            ('生成六色凹印项目，首单只有 PU2、PU5 参与', 6, ['PU2','PU5']),
                                            ('生成八色凹印项目', 8, ['PU2','PU5'])]:
                    result = industry.run('sync', self.root, {}, request=text)
                    self.assertEqual(result['errors'], [])
                    plan = result['plan']
                    self.assertEqual(plan['model']['units'], count)
                    self.assertEqual(plan['model']['recipeUnits'], recipe)
                    self.assertEqual(plan['manualFields'], [])
                    self.assertNotIn(text, self.plan.read_text())
                    self.assertEqual(industry.run('check', self.root, {})['errors'], [])
                before = self.plan.read_bytes()
                self.machine.write_text('五色')
                self.assertTrue(industry.run('sync', self.root, {}, request='生成六色凹印项目')['errors'])
                self.assertEqual(before, self.plan.read_bytes())

    def test_automatic_limited_download_and_verified_reuse(self):
        request = '帮我做一个凹印套准监测页面'
        self.assertEqual(industry.run('match', self.root, {}, request=request)['decision']['module'], 'registration')
        self.fetch('帮我把凹印按钮的颜色改一下')
        self.assertFalse(self.calls)
        info = self.fetch(request)['resource']
        self.assertEqual(self.calls, [catalog.INDEX, f'modules/gravure-{self.press_version}-registration.zip'])
        self.assertFalse(self.plan.exists())
        folder = Path(info['directory'])
        self.assertEqual([p.name for p in (folder / 'skills').iterdir()], ['registration-monitor-ui'])
        subprocess.run(['node', str(folder / modules.PATHS['registration'][0] / 'scripts/create-project.mjs'),
                        str(self.app)], check=True, capture_output=True)
        self.assertTrue((self.app / 'src/App.vue').is_file())
        self.assertEqual(self.fetch(request)['resource']['source'], 'cache')
        self.assertEqual(self.calls[2:], [catalog.INDEX])
        with patch.object(catalog, 'download', side_effect=catalog.Unavailable):
            result = self.fetch(request)
            self.assertTrue(result['catalog']['offline'])
            self.assertEqual(result['resource']['source'], 'cache')
        self.assertNotIn(str(self.root), str(list((self.base / 'cache').rglob('*.zip'))))

    def test_hmi_requires_only_two_dependencies_and_runs(self):
        info = self.fetch('帮我做一个凹版印刷整机HMI')['resource']
        self.assertEqual(info['requires'], ['preparation', 'overview'])
        self.assertEqual(self.calls, [catalog.INDEX] + [f'modules/gravure-{self.press_version}-{key}.zip'
                         for key in ('preparation', 'overview', 'hmi')])
        script = Path(info['directory']) / modules.PATHS['hmi'][0]
        subprocess.run(['node', str(script), str(self.app), '--units', '5'], check=True, capture_output=True)
        self.assertIn('"units":5', (self.app / 'src/domain/machineDefaults.ts').read_text())
        self.assertEqual(self.fetch('生成凹版印刷生产准备页面')['resource']['source'], 'cache')
        self.assertEqual(len(self.calls), 5)

    def test_all_modules_and_full_cache(self):
        for module in modules.PATHS:
            item = industry.run('fetch', None, {}, '凹印', module=module)['resource']
            self.assertEqual(item['module'], module)
        self.assertEqual(len([name for name in self.calls if name.endswith('.zip')]), 7)
        with self.assertRaisesRegex(ValueError, '未登记模块'):
            industry.run('fetch', None, {}, '凹印', module='../bad')
        whole = self.fetch('帮我生成一个凹版印刷项目')['resource']
        self.assertNotIn('module', whole)
        self.assertEqual(self.fetch('做一个凹印套准检测页面')['resource']['reuse'], 'full')
        self.assertEqual(len([name for name in self.calls if name.endswith('.zip')]), 8)

    def test_wrong_module_and_unknown_dependencies_are_rejected(self):
        payload = (self.packs / f'modules/gravure-{self.press_version}-engineering.zip').read_bytes()
        with patch.object(resources, 'acquire', return_value=payload), self.assertRaisesRegex(ValueError, 'SHA-256'):
            self.fetch('帮我做一个凹印套准监测页面')
        self.assertFalse(list((self.base / 'cache').rglob('*.zip')))
        self.registry['industries'][0]['releases'][self.press_version]['modules']['hmi']['requires'] = ['registration']
        self.raw = self.signed(2)
        with self.assertRaisesRegex(ValueError, '依赖'):
            self.fetch('帮我做一个凹印整机HMI')

    def test_signed_changes_rejected_without_changing_project(self):
        result = industry.run('sync', self.root, {}, request='生成污水处理项目')
        self.assertEqual(result['plan']['version'], '1.1.0')
        original = self.plan.read_bytes()
        original_registry = deepcopy(self.registry)
        self.raw = self.signed(2, Ed25519PrivateKey.generate())
        with self.assertRaisesRegex(ValueError, '签名'):
            self.fetch('生成污水处理项目')
        for change in ('replace', 'remove', 'alias', 'override'):
            self.registry = deepcopy(original_registry)
            item = self.registry['industries'][1]
            if change == 'replace':
                item['releases']['1.1.0']['sha256'] = 'e' * 64
            elif change == 'remove':
                del item['releases']['1.0.0']
            elif change == 'alias':
                item['aliases'].append('凹印')
            else:
                item['releases']['1.1.0']['sources']['online'] = 'https://other.invalid'
            self.raw = self.signed(2)
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.fetch('生成污水处理项目')
        with patch.object(catalog, 'download', side_effect=AssertionError):
            self.assertFalse(industry.run('check', self.root, {})['errors'])
            self.assertFalse(industry.run('generate', self.root, {}, artifact=self.app)['errors'])
        self.assertEqual(self.plan.read_bytes(), original)
        self.assertEqual(len(list((self.base / 'cache/catalogs').rglob('*.json'))), 1)

    def test_rollback_conflict_and_new_preferred_preserves_pinned_project(self):
        industry.run('sync', self.root, {}, '污水处理', source='auto')
        with patch.object(catalog, 'download', side_effect=AssertionError):
            self.assertEqual(industry.run('sync', self.root, {}, source='auto')['resource']['source'], 'cache')
        item = self.registry['industries'][1]
        item['releases']['1.2.0'] = {**item['releases']['1.1.0'], 'sha256': 'a' * 64}
        item['preferred'] = '1.2.0'
        self.raw = self.signed(2)
        self.assertEqual(self.fetch('生成污水处理项目')['resource']['version'], '1.1.0')
        for revision in (1, 2):
            item['aliases'].append('污水处理示范' + str(revision))
            self.raw = self.signed(revision)
            with self.assertRaisesRegex(ValueError, '回退'):
                self.fetch('生成污水处理项目')
        self.assertEqual(len([x for x in self.calls if x.endswith('.zip')]), 1)

    def test_new_compatible_industry_from_signed_index_without_core_update(self):
        origin = self.base / 'templates/solar'
        origin.mkdir(parents=True)
        (origin / 'index.html').write_text('<h1>光伏模拟</h1>')
        (origin / 'README.md').write_text('独立模拟示范')
        pin = dict(format='zip', plugin={'min': '0.14.0', 'before': '1.0.0'},
                   dependencies={'template': 1}, sources={'offline': True})
        item = dict(id='solar', aliases=['光伏电站'], preferred='1.0.0', releases={'1.0.0': pin})
        with patch.object(packages, 'ROOT', self.base):
            payload = packages.archive(item)
        pin['sha256'] = hashlib.sha256(payload).hexdigest()
        self.registry['industries'].append(item)
        self.raw = self.signed(2)
        with patch.object(resources, 'acquire', return_value=payload) as get:
            result = industry.run('sync', self.root, {}, request='生成光伏电站项目')
            self.assertEqual(result['plan']['industry'], 'solar')
            self.assertEqual(get.call_args.args[0]['online'], self.origin + '/solar-1.0.0.zip')
        with patch.object(catalog, 'download', side_effect=AssertionError):
            result = industry.run('generate', self.root, {}, artifact=self.app)
            self.assertEqual(result['actual'], {'verifiedFiles': 2})
            self.assertEqual((self.app / 'index.html').read_text(), '<h1>光伏模拟</h1>')
            (self.app / 'index.html').write_text('客户修改')
            self.assertTrue(industry.run('check', self.root, {}, artifact=self.app)['errors'])
        self.assertNotIn('solar', (self.config / 'registry.json').read_text())

    def test_sign_reviewed_build_and_use_offline_mirror(self):
        folder = self.base / 'mirror'
        packages.export(folder)
        with self.assertRaisesRegex(ValueError, '公钥'):
            sign_catalog.sign(folder, 1, self.installed, Ed25519PrivateKey.generate())
        sign_catalog.sign(folder, 1, self.installed, self.key)
        with patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(folder)):
            result = self.fetch('生成园区三维示范')
            self.assertEqual(result['catalog']['source'], 'offline')
            self.assertEqual(result['resource']['source'], 'offline')
        self.assertFalse(self.calls)
        (folder / 'campus-1.0.0.zip').write_bytes(b'wrong')
        with self.assertRaisesRegex(ValueError, '摘要'):
            sign_catalog.sign(folder, 2, self.installed, self.key)

    def test_channel_rejects_credentials_or_unknown_settings_before_download(self):
        for bad in ({'online': 'https://user@example.invalid/packs'},
                    {'online': 'https://example.invalid/?token=forbidden'},
                    {'online': 'http://example.invalid/packs'}, {'privateKey': 'forbidden'}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                catalog.check_channel({**self.channel, **bad})
        self.assertFalse(self.calls)

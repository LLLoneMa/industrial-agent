"""Run selective upgrades with genuine packaged starters and a temporary, signed test release."""
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import industry
import industry_modules
import module_upgrade as upgrade
import package_industries as packages
import sign_catalog
import test_industry

CURRENT = next(item['preferred'] for item in json.loads(packages.CATALOG.read_text())['industries'] if item['id'] == 'gravure')
NEXT = '.'.join([*CURRENT.split('.')[:2], str(int(CURRENT.split('.')[-1]) + 1)])
NEW_LABEL = ' 套准有效样本'
ORIGINAL = ' 有效样本'


def next_release(folder, installed, key):
    """Change the history component and one unrelated default, only in the test ZIPs."""
    release = deepcopy(installed)
    press = next(item for item in release['industries'] if item['id'] == 'gravure')
    press['releases'][NEXT] = deepcopy(press['releases'][CURRENT])
    press['preferred'] = NEXT
    inputs = packages.inputs

    def changed(identity):
        for name, data in inputs(identity):
            if name == 'references/industries/gravure.json':
                data = json.dumps({**json.loads(data), 'version': NEXT}).encode()
            elif name.endswith('/assets/starter/' + upgrade.TARGET):
                assert ORIGINAL.encode() in data
                data = data.replace(ORIGINAL.encode(), NEW_LABEL.encode())
            elif name.endswith('/assets/starter/src/monitor-config.ts'):
                data = data.replace(b'units: 8,', b'units: 10,')
            yield name, data

    with patch.object(packages, 'inputs', changed), patch.object(packages, 'CATALOG') as source:
        source.read_text.return_value = json.dumps(release)
        packages.export(folder, review=True)
    registry = json.loads((folder / 'registry.json').read_text())
    sign_catalog.sign(folder, 2, {**registry, 'distribution': installed['distribution']}, key)


def fixture_channel(packs, address=None):
    registry = json.loads((packs / 'registry.json').read_text())
    key = Ed25519PrivateKey.generate()
    registry['distribution'] = {'publicKey': key.public_key().public_bytes_raw().hex(),
                                'online': address or 'https://fixture.invalid/industries'}
    return registry, key


class UpgradeTests(test_industry.IndustryWorkspace):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        folder = Path(temp.name).resolve()
        cls.core, cls.old, cls.new = folder / 'core', folder / 'packs', folder / 'next'
        cls.core.mkdir()
        packages.export(cls.old)
        registry, key = fixture_channel(cls.old)
        (cls.core / 'registry.json').write_text(json.dumps(registry))
        next_release(cls.new, registry, key)

    def setUp(self):
        super().setUp()
        self.enterContext(patch.object(industry, 'CATALOG', self.core))
        self.enterContext(patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(self.old)))
        self.enterContext(patch('industry_catalog.download', side_effect=AssertionError))
        self.hmi = self.root / 'hmi'
        self.file = self.hmi / upgrade.TARGET
        self.update(projects=[{'path': 'hmi', 'guide': 'docs/HMI.md', 'revision': 'base-6'}])

    def invoke(self, action, **values):
        return upgrade.run(action, self.root, 'hmi', **values)

    def install(self, pack='registration', record=True):
        old = industry.run('fetch', self.root, {}, 'gravure', module=pack, resource_version=CURRENT)['resource']
        src = Path(old['directory']) / industry_modules.PATHS[pack][0] / 'assets/starter'
        shutil.copytree(src, self.hmi, dirs_exist_ok=True)
        if record:
            self.invoke('record', pack=pack, version=CURRENT)
        with patch.dict(os.environ, INDUSTRIAL_AGENT_PACKS=str(self.new)):
            industry.run('fetch', self.root, {}, 'gravure', resource_version=NEXT, module=pack)

    def plan_apply(self):
        plan = self.invoke('plan', version=NEXT)
        self.assertEqual(plan['status'], 'ready')
        return self.invoke('apply', version=NEXT, token=plan['token'])

    def test_three_way_upgrade_accept_restore_and_preserve_customer(self):
        self.install()
        config = self.hmi / 'src/monitor-config.ts'
        config.write_text(config.read_text().replace('units: 8,', 'units: 6,'))
        palette = self.hmi / 'src/palette.css'
        palette.write_text(palette.read_text().replace('#137e9a', '#124e76'))
        self.file.write_bytes(('<!-- customer -->\r\n' + self.file.read_text().replace('\n','\r\n')).encode())
        before = {p:p.read_bytes() for p in self.hmi.rglob('*') if p.is_file()}
        result = self.plan_apply()
        self.assertEqual(result['demoRevision'], 'base-6')
        self.assertTrue(result['customerModified'])
        self.assertIn(NEW_LABEL, self.file.read_text())
        self.assertTrue(self.file.read_bytes().startswith(b'<!-- customer -->\r\n'))
        self.assertEqual([self.file], [p for p, data in before.items() if p.read_bytes() != data])
        self.assertFalse(self.plan.exists())
        self.assertEqual(self.invoke('status')['active']['version'], CURRENT)
        with self.assertRaisesRegex(ValueError, '回归'):
            self.invoke('accept', token=result['token'])
        with self.assertRaisesRegex(ValueError, '尚未验收'):
            self.invoke('plan', version=NEXT)
        with self.assertRaisesRegex(ValueError, '回归'):
            self.invoke('accept', token=result['token'], evidence='six units, theme and history verified in fixture')
        self.assertEqual(self.invoke('status')['active']['version'], CURRENT)
        reused = industry.run('fetch', self.root, {}, request='帮我做一个套准监测页面')
        self.assertEqual(reused['resource']['version'], CURRENT)
        self.assertNotIn(str(self.base), json.dumps(self.invoke('status')))
        self.invoke('restore', token=result['token'])
        self.assertEqual(self.invoke('status')['active']['version'], CURRENT)
        self.assertTrue(all(p.read_bytes() == old for p, old in before.items()))

    def test_shared_history_in_other_starters(self):
        for pack in ('engineering', 'preparation'):
            with self.subTest(pack=pack):
                folder = self.root / pack
                folder.mkdir()
                self.update(projects=[{'path': pack, 'guide': 'docs/HMI.md'}])
                self.hmi = folder
                self.install(pack, record=False)
                upgrade.run('record', self.root, pack, version=CURRENT, pack=pack)
                plan = upgrade.run('plan', self.root, pack, version=NEXT)
                self.assertEqual(plan['base']['module'], pack)
                self.assertNotEqual(plan['before'], plan['after'])

    def test_missing_baseline_and_wrong_project_block(self):
        self.install(record=False)
        with self.assertRaisesRegex(ValueError, '基线'):
            self.invoke('plan', version=NEXT)
        with self.assertRaisesRegex(ValueError, '登记'):
            upgrade.run('record', self.root, '../outside', pack='registration', version=CURRENT)
        self.file.write_text(self.file.read_text() + '<!-- changed -->')
        with self.assertRaisesRegex(ValueError, '原始版本'):
            self.invoke('record', pack='registration', version=CURRENT)

    def test_pending_can_recover_offline_without_cache(self):
        self.install()
        before = self.file.read_bytes()
        result = self.plan_apply()
        with patch.dict(os.environ, INDUSTRIAL_AGENT_CACHE=str(self.base / 'empty')):
            self.invoke('restore', token=result['token'])
        self.assertEqual(before, self.file.read_bytes())
        self.assertIsNone(self.invoke('status')['pending'])
        self.assertNotEqual(result['token'], self.invoke('plan', version=NEXT)['token'])

    def test_conflicts_or_post_preview_edits_never_overwritten(self):
        self.install()
        first = self.invoke('plan', version=NEXT)
        self.file.write_text(self.file.read_text().replace(ORIGINAL, ' 客户样本'))
        local = self.file.read_bytes()
        plan = self.invoke('plan', version=NEXT)
        self.assertTrue(plan['conflictLines'])
        self.assertEqual(plan['status'], 'conflict')
        for token in (plan['token'], first['token']):
            with self.assertRaisesRegex(ValueError, '冲突'):
                self.invoke('apply', version=NEXT, token=token)
        self.assertEqual(self.file.read_bytes(), local)
        self.assertIsNone(self.invoke('status')['pending'])

    def test_pending_or_verified_never_clobbers_later_edits(self):
        self.install()
        result = self.plan_apply()
        self.file.write_text(self.file.read_text() + '<!-- newer edit -->')
        for action in ('accept', 'restore'):
            with self.assertRaises(ValueError):
                self.invoke(action, token=result['token'], evidence='test')
        self.assertIn('newer edit', self.file.read_text())

    def test_compatibility_and_path_checks(self):
        self.install()
        options = self.hmi / 'src/components/charts/options.ts'
        options.write_text(options.read_text() + '\n// independent changes')
        with self.assertRaisesRegex(ValueError, '共享依赖'):
            self.invoke('plan', version=NEXT)
        moved = self.base / 'moved'
        self.file.rename(moved)
        self.file.symlink_to(moved)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            self.invoke('plan', version=NEXT)

    def test_explicit_version_conflict_and_changed_consumer_stop_upgrade(self):
        self.install()
        with self.assertRaisesRegex(ValueError, '跨来源'):
            self.invoke('plan', version=NEXT, pack='preparation')
        first = self.invoke('plan', version=NEXT)
        consumer = self.hmi / upgrade.CONSUMER
        consumer.write_text(consumer.read_text() + '<!-- local change -->')
        with self.assertRaisesRegex(ValueError, '变化'):
            self.invoke('apply', version=NEXT, token=first['token'])
        self.assertIn(ORIGINAL, self.file.read_text())

    def test_failed_write_and_wrong_rollback_digest(self):
        self.install()
        before = self.file.read_bytes()
        with patch.object(upgrade, 'replace', side_effect=OSError('failure')), self.assertRaises(OSError):
            self.plan_apply()
        self.assertEqual(before, self.file.read_bytes())
        self.assertIsNone(self.invoke('status')['pending'])
        result = self.plan_apply()
        blob, = self.area.rglob(result['before'] + '.blob')
        blob.write_bytes(b'wrong')
        with self.assertRaisesRegex(ValueError, '校验失败'):
            self.invoke('restore', token=result['token'])
        self.assertIn(NEW_LABEL, self.file.read_text())

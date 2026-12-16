"""Portable regression tests for integration into an existing Demo."""
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

import gravure_demo as demo
import industry
from project_docs import prepare_area


def fixture(root):
    area = root / '.industrial-agent'
    prepare_area(root, area)
    manifest = json.loads((area / 'project.json').read_text())
    manifest['status'] = 'ready'
    for name in ('rt-app', 'hmi', 'edge-gateway'):
        (root / name).mkdir()
        (area / f'docs/{name}.md').write_text('Existing notes')
        manifest['projects'].append({'path':name, 'guide':f'docs/{name}.md'})
    (area / manifest['overview']).write_text('\n'.join(f'[{p["path"]}]({p["path"]}.md)' for p in manifest['projects']))
    (area / 'project.json').write_text(json.dumps(manifest))
    (root / 'documentation/order.md').write_text('五色、单放双收，首单五组全部参与。主色 #124E76')
    files = {
        'hmi/package.json': json.dumps({'packageManager':'pnpm@10', 'dependencies':{'vue':'3','primevue':'4',
                              'vue-router':'4'}, 'devDependencies':{}}),
        'hmi/pnpm-lock.yaml': """lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      vue: {version: '3'}
    devDependencies:
      vite: {version: '6'}
packages:
  vue: {}
snapshots:
  vue: {}
""",
        'hmi/src/App.vue': 'v-if="!allConnected"\nsetupTdsConnection({\nconst connState = useConnectionStatus();\n() => connState.wsConnected &&',
        'hmi/src/main.js': 'alarmConnection.start();',
        'hmi/src/layout/AppSidebar.vue': '    items: [',
        'hmi/src/router/index.js': '  routes: [\nexport default router;',
        'hmi/src/views/Dashboard.vue': """import { useLiveData }
const ld = useLiveData([
title="Sample"
:highlight="!!ld.errorFlag?.val"
ld.errorFlag?.val ? 'True' : 'False'
ld.errorNr?.val != null ?""",
        'rt-app/application/rt_main.c': '#include "rt_main.h"\nvoid rt_main_init(void) {\n}\nvoid rt_main_cyc(void) {\n}\n',
        'rt-app/CMakeLists.txt': '  add_compile_definitions(RT_APPLICATION_USE_SIM)',
        'hmi/src/assets/all_available_objects.ts': 'const aggregate = {...available_objects, ...internal};',
    }
    entries = {key:dict(oid=40, sid=i, type=kind, is_read_only=True, is_persistent=False)
               for i,(key,kind) in enumerate([('rt_error.error_nr','INT32'),('rt_error.error_flag','BOOL')])}
    files['rt-app/generated/available_objects.json'] = json.dumps(entries)
    files[demo.EDGE+'assets/available_objects.json'] = json.dumps(entries)
    files['hmi/src/assets/available_objects.js'] = 'export default '+json.dumps(entries)+';'
    files['rt-app/object_dictionary/previous_session.json'] = json.dumps({'object_dictionary':{
        k:dict(v, is_active=True, var_type=v['type'].lower()) for k,v in entries.items()}})
    files['rt-app/generated/object_dictionary_generated.c'] = '\n'.join(
        f'ObjectDictionary_Register(40, {v["sid"]}, (object_dictionary_details_t){{&{key}, OD_VARTYPE_{v["type"]},'
        for key,v in entries.items())
    for name, content in files.items():
        path = root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(content)
    assert not industry.run('sync',root,{},'凹印')['errors']


class DemoTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        fixture(self.root)

    def install(self):
        changes, objects = demo.prepare(self.root)
        self.assertEqual(objects,2)
        demo.apply(self.root,changes)
        self.assertFalse(demo.prepare(self.root)[0])

    def test_read_only_plan_and_host_preservation(self):
        def snapshot():
            return {p:p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        before = snapshot()
        changes, _ = demo.prepare(self.root)
        self.assertEqual(before, snapshot())
        self.assertNotIn('hmi/src/scripts/connection.ts',changes)
        self.install()
        self.assertIn('RT_APPLICATION_USE_SIM',demo.text(self.root,'rt-app/application/rt_main.c'))
        self.assertTrue(all(p.read_bytes()==b for p,b in before.items() if 'object' in p.name))
        self.assertIn('Existing notes',demo.text(self.root,'.industrial-agent/docs/hmi.md'))

    def test_incremental_mask_and_registration(self):
        self.install()
        order = self.root / 'documentation/order.md'
        order.write_text('七色、单放双收，首单PU1～PU5参与。主色 #124E76')
        with self.assertRaisesRegex(ValueError,'同步'):
            demo.prepare(self.root)
        industry.run('sync',self.root,{})
        changes,_ = demo.prepare(self.root)
        self.assertIn('PRESS_RECIPE 31',changes[demo.RT+'gravure_profile.h'])
        self.assertNotIn(demo.THEME,changes)
        demo.apply(self.root,changes)
        changes,_ = demo.prepare(self.root,'report')
        self.assertEqual({n for n in changes if not n.startswith('.')},{demo.HMI+'Report.vue',demo.HMI+'pages.ts'})
        demo.apply(self.root,changes,'report')
        self.assertFalse(demo.prepare(self.root)[0])

    def test_preserve_concurrent_edit(self):
        changes,_ = demo.prepare(self.root)
        target = self.root/'hmi/src/main.js'
        target.write_text(target.read_text()+'\n// customer comment')
        with self.assertRaisesRegex(ValueError,'变化'):
            demo.apply(self.root,changes)
        self.assertIn('customer comment',target.read_text())
        self.assertFalse((self.root/demo.RECEIPT).exists())

    def test_limited_theme_and_conflicting_edit(self):
        self.install()
        (self.root / 'documentation/order.md').write_text('五色、单放双收，首单五组参与。主色 #123456')
        industry.run('sync',self.root,{})
        changes,_ = demo.prepare(self.root,'theme')
        self.assertEqual({n for n in changes if not n.startswith('.')},{demo.THEME})
        (self.root/demo.THEME).write_text('customer css')
        with self.assertRaisesRegex(ValueError,'客户修改'):
            demo.prepare(self.root,'theme')
        self.assertEqual(demo.text(self.root,demo.THEME),'customer css')

    def test_wrong_artifacts_do_not_pass(self):
        self.install()
        for file, key, value in [(demo.HMI+'profile.json','units',8),
                                 (demo.EDGE+'gravure.json','recipeUnits',['PU1','PU2','PU3'])]:
            path = self.root / file
            original = path.read_text()
            path.write_text(json.dumps({**json.loads(original),key:value}))
            with self.assertRaisesRegex(ValueError,'客户修改'):
                demo.prepare(self.root)
            path.write_text(original)

    def test_read_only_point_conflict_and_registration_mismatch(self):
        with self.assertRaisesRegex(ValueError,'点表'):
            demo.prepare(self.root,points={'rt_error.error_nr':{'sid':99}})
        file = self.root/'rt-app/generated/object_dictionary_generated.c'
        file.write_text(file.read_text().replace('INT32','FLOAT'))
        with self.assertRaisesRegex(ValueError,'注册代码'):
            demo.prepare(self.root)
        self.assertFalse((self.root/demo.RECEIPT).exists())

    def test_hmi_metadata_cannot_drift_from_rt(self):
        path = self.root/'hmi/src/assets/available_objects.js'
        entries = json.loads(path.read_text().removeprefix('export default ').rstrip(';'))
        for field, value in [('unit','bar'), ('offset',2), ('multiplier',0.1), ('is_read_only',False)]:
            with self.subTest(field=field):
                changed = {**entries, 'rt_error.error_nr': {**entries['rt_error.error_nr'], field:value}}
                raw = 'export default ' + json.dumps(changed) + ';'
                path.write_text(raw)
                with self.assertRaisesRegex(ValueError, field):
                    demo.prepare(self.root)
                self.assertEqual(path.read_text(), raw)
                self.assertFalse((self.root/demo.RECEIPT).exists())

    def test_vendor_null_optional_metadata_is_omitted_in_hmi(self):
        exports = [self.root/name for name in ('rt-app/generated/available_objects.json',
                                               'edge-gateway/src/assets/available_objects.json')]
        entries = json.loads(exports[0].read_text())
        for obj in entries.values():
            obj.update(unit=None, multiplier=None, offset=None)
        for path in exports:
            path.write_text(json.dumps(entries))
        self.assertEqual(demo.check_objects(self.root), 2)
        for field, value in [('unit', 'mm'), ('offset', 0), ('multiplier', 1)]:
            with self.subTest(field=field):
                source = self.root/'rt-app/object_dictionary/previous_session.json'
                session = json.loads(source.read_text())
                entry = 'rt_error.error_nr'
                session['object_dictionary'][entry][field] = value
                source.write_text(json.dumps(session))
                entries[entry][field] = value
                for path in exports:
                    path.write_text(json.dumps(entries))
                with self.assertRaisesRegex(ValueError, 'HMI.*' + field):
                    demo.check_objects(self.root)
                entries[entry][field] = None
                session['object_dictionary'][entry][field] = None
                source.write_text(json.dumps(session))

    def test_explicit_machine_change_preserves_nonconflicting_style(self):
        order = self.root/'documentation/order.md'
        order.write_text('五色、单放双收、首单 PU1～PU5 全参与、企业主色 #124e76')
        industry.run('sync',self.root,{})
        self.install()
        css = self.root/demo.THEME
        custom = css.read_text() + '.customer { padding: 6px }\n'
        css.write_text(custom)
        result = industry.run('sync',self.root,{},request='机型改为七色，其他保持不变')
        self.assertFalse(result['errors'])
        self.assertEqual(result['delta']['changedFields'], ['units'])
        changes,_ = demo.prepare(self.root)
        self.assertNotIn(demo.THEME, changes)
        self.assertIn('PRESS_UNITS 7',changes[demo.RT+'gravure_profile.h'])
        self.assertIn('PRESS_RECIPE 31',changes[demo.RT+'gravure_profile.h'])
        demo.apply(self.root,changes)
        self.assertFalse(demo.prepare(self.root)[0])
        self.assertEqual(css.read_text(),custom)
        css.write_text(custom+'.press { --press-primary: red }')
        with self.assertRaisesRegex(ValueError,'客户修改'):
            demo.prepare(self.root)

    def test_symlink_outside_project(self):
        (self.root/demo.HMI).symlink_to(self.root.parent)
        with self.assertRaisesRegex(ValueError,'符号链接'):
            demo.prepare(self.root)

    @unittest.skipUnless(shutil.which('cc'), 'C compiler unavailable')
    def test_compiled_cycle_rejections_and_feedback(self):
        self.install()
        library = self.root/'test.so'
        spec = importlib.util.spec_from_file_location('sim',self.root/demo.EDGE/'gravure_sim.py')
        sim = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(sim)
        sim.compile_module(self.root/demo.RT,library)
        profile = json.loads(sim.PROFILE.read_text())
        with self.assertRaises(ValueError):
            sim.Line(library,dict(profile,units=8))
        line = sim.Line(library,profile)
        def request(action,value=0):
            return line.request(dict(action=action,value=value,revision=line.read()['revision'],session=line.session))
        self.assertFalse(line.request({'action':'start'}))
        self.assertFalse(request('recipe',32))
        self.assertFalse(request('trim',1))
        self.assertFalse(request('recipe',0))
        self.assertTrue(request('start'))
        self.assertFalse(request('start'))
        self.assertEqual(line.read()['speed'],0)
        line.tick()
        self.assertGreater(line.read()['speed'],0)
        self.assertFalse(request('recipe',3))
        self.assertTrue(request('fault',2))
        line.tick()
        self.assertTrue(line.read()['units'][1]['alarm'])
        self.assertFalse(request('start'))
        self.assertTrue(request('clear'))
        line.tick()
        self.assertTrue(request('recipe',5))
        line.tick()
        self.assertEqual([u['id'] for u in line.read()['units'] if u['participating']],['PU1','PU3'])
        self.assertFalse(request('trim',2))


if __name__ == '__main__':
    unittest.main()

"""Portable checks for the generated offline ServiceCom adapter, without the vendor SDK."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import gravure_demo as demo
from test_gravure_demo import fixture


class RTLoopTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        fixture(self.root)
        self.loop = self.root / demo.RT_LOOP
        demo.apply(self.root, demo.prepare(self.root)[0])
        spec = importlib.util.spec_from_file_location('sdk', self.loop / 'sdk.py')
        self.sdk = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.sdk)

    def test_generated_and_incremental(self):
        self.assertTrue(all((self.loop / name).is_file() for name in demo.LOOP_FILES))
        self.assertFalse(demo.prepare(self.root)[0])
        self.assertIn('verify', demo.text(self.root, demo.NOTE))
        self.assertFalse(any('rt_loop' in k for k in demo.prepare(self.root, 'report')[0]))
        (self.loop / 'loop.cjs').write_text('customer')
        with self.assertRaisesRegex(ValueError, '客户修改'):
            demo.prepare(self.root)
        self.assertEqual((self.loop / 'loop.cjs').read_text(), 'customer')

    def test_require_version_beside_current_simulation_binary(self):
        folder = self.root / '.build' / self.sdk.TARGET / 'Debug'
        folder.mkdir(parents=True)
        program = folder / 'rt-app'
        program.write_bytes(b'test')
        version = folder / 'rt-app.version_info.json'
        with self.assertRaisesRegex(ValueError, '版本'):
            self.sdk.sim_version(program)
        record = dict(name='rt-app', version='0.0.1', target='linux_x64_sim', dependencies=[])
        version.write_text(json.dumps(record))
        self.assertEqual(self.sdk.sim_version(program), version)
        for delta in ({'target': 'linux_x64'}, {'version': ''}, {'dependencies': None},
                      {'name': 'other'}, {'version': 123}):
            version.write_text(json.dumps({**record, **delta}))
            with self.assertRaisesRegex(ValueError, '版本'):
                self.sdk.sim_version(program)
        version.rename(self.root / 'old.json')
        version.symlink_to(self.root / 'old.json')
        with self.assertRaisesRegex(ValueError, '版本'):
            self.sdk.sim_version(program)

    def test_copy_excludes_only_vendor_build_links_at_rt_root(self):
        source = self.root / 'rt-app'
        for name, target in self.sdk.BUILD_LINKS.items():
            path = source / target
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('build artifact')
            (source / name).symlink_to(path if name == 'compile_commands.json' else target)
        destination = self.root / 'staged'
        self.sdk.copy_sources(source, destination)
        for name in self.sdk.BUILD_LINKS:
            self.assertTrue((source / name).is_symlink())
            self.assertFalse((destination / name).is_symlink())
        self.assertFalse((destination / '.build').exists())
        self.assertTrue((destination / 'application/rt_main.c').is_file())

    def test_copy_rejects_unrecognized_targets_and_nested_links(self):
        for i, name in enumerate(('compile_commands.json', 'coverage_report',
                                  'application/compile_commands.json', 'unknown')):
            with self.subTest(name=name):
                source = self.root / f'source-{i}'
                (source / 'application').mkdir(parents=True)
                (source / name).symlink_to('../outside')
                with self.assertRaisesRegex(ValueError, '符号链接'):
                    self.sdk.copy_sources(source, self.root / f'staged-{i}')

    def test_verify_checks_before_launch_and_does_not_fallback(self):
        with patch.object(sys, 'argv', ['demo', 'verify-rt','--business-root',str(self.root)]):
            with patch('gravure_demo.subprocess.run',side_effect=FileNotFoundError('missing')) as run:
                self.assertEqual(demo.main(), 1)
                self.assertEqual(run.call_args.args[0][-2:], [str(self.loop/'run.py'), 'verify'])
                self.assertEqual(run.call_count, 1)
            (self.loop / 'run.py').write_text('customer')
            with patch('gravure_demo.subprocess.run') as run:
                self.assertEqual(demo.main(), 1)
                run.assert_not_called()

    def test_profile_and_dictionary_rejection(self):
        self.assertEqual(self.sdk.profile_for(self.root)['units'],5)
        path = self.root / demo.RT / 'gravure_profile.h'
        path.write_text(path.read_text().replace('RECIPE 31','RECIPE 7'))
        with self.assertRaisesRegex(ValueError,'首单'):
            self.sdk.profile_for(self.root)
        original=json.loads(demo.text(self.root,'rt-app/generated/available_objects.json'))
        name = 'ia_sim.command'
        command=dict(oid=11,sid=4,type='INT32',is_read_only=False,is_persistent=False)
        new={**original,name:command}
        register='ObjectDictionary_Register(11, 4, (object_dictionary_details_t){&ia_sim.command, OD_VARTYPE_INT32,'
        self.sdk.validate(original,new,['command'],register)
        for delta in ({'is_read_only':True},{'is_persistent':True},{'oid':40,'sid':1},{'type':'BOOL'}):
            with self.assertRaises(ValueError):
                self.sdk.validate(original, {**new,name:{**command,**delta}},['command'],register)
        with self.assertRaisesRegex(ValueError,'注册'):
            self.sdk.validate(original, new,['command'],register+register)

    @unittest.skipUnless(shutil.which('cc'), 'no C compiler')
    def test_generated_cycle_for_all_sizes(self):
        rt=self.root/'rt-app'
        app=rt/'application'
        (app/'rt_sdk.h').write_text('')
        (app/'rt_main.h').write_text('#include <stdint.h>\n#include <stdbool.h>\ntypedef int rt_error_t;\nextern rt_error_t rt_error;\n')
        main=app/'rt_main.c'
        # SDK include must follow the simulation declarations, as in the real Demo.
        main.write_text(main.read_text().replace(
            'void rt_main_init', '#include "rt_sdk.h"\nvoid rt_main_init'))
        for units in [3,5,7,8,14]:
            copy=self.root/str(units)
            shutil.copytree(rt,copy)
            profile={'units':units,'contract':'d'*64}
            fields=self.sdk.inject(copy,profile)
            self.assertEqual(len(fields),19+units)
            folder=copy/'application'
            (folder/'sim/gravure_profile.h').write_text(f'#define PRESS_UNITS {units}\n#define PRESS_RECIPE 1\n#define PRESS_PROFILE "test"\n')
            (folder/'check.c').write_text("""#include "rt_main.c"
#include <assert.h>
static void advance(void) { for(int j=0;j<100;j++)rt_main_cyc(); }
int main(void) {
  rt_main_init();
  int mask=(1<<(PRESS_UNITS-1))|1;
  ia_sim.command=(1<<17)|(3<<14)|mask;
  advance();
  assert(ia_sim.recipe==mask && ia_sim.accepted && ia_sim.rev==1);
  assert(ia_sim.ack==ia_sim.command && ia_sim.units==PRESS_UNITS);
  advance();
  assert(ia_sim.rev==1);
  ia_sim.command=(2<<17)|(1<<14);
  advance();
  assert(ia_sim.speed==10 && ia_sim.rev==2);
  ia_sim.command=(3<<17)|(3<<14)|1;
  advance();
  assert(!ia_sim.accepted && ia_sim.rev==2 && ia_sim.recipe==mask);
  ia_sim.command=(1<<17)|(2<<14);
  advance();
  assert(ia_sim.speed==30 && ia_sim.rev==2);
}
""")
            subprocess.run(['cc','-std=c11','-Werror','-DRT_APPLICATION_USE_SIM','check.c',
                            'sim/gravure.c','-o','check'],check=True,cwd=folder)
            subprocess.run(['./check'],check=True,cwd=folder)

    @unittest.skipUnless(shutil.which('node'), 'no Node')
    def test_command_protocol(self):
        subprocess.run(['node',str(Path(__file__).with_name('test_rt_loop.cjs'))],cwd=self.loop,check=True)

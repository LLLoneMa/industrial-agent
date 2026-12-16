import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from build import ROOT, EXPORTS, BUILD_MARKER, MARKER_TEXT, build, bundle_skill, load_roles, skill_sources
from conformance import validate_tree, validate_package
from hmi_palette import samples


class ExportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory()
        cls.output = build(Path(cls.temporary.name) / 'export', archives=True)

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def test_source_entry_matches_generated_instruction_policy(self):
        from host_instructions import instruction_block
        self.assertEqual((ROOT / 'AGENTS.md').read_text(),
                         instruction_block('skills/industrial-development/SKILL.md', 'scripts/initialize.py'))

    def test_all_platforms_are_contained_and_discover_flat_entries(self):
        owned = set(skill_sources())
        roles = load_roles()
        for platform in EXPORTS:
            output = self.output / platform
            self.assertTrue((output / 'INSTALL.md').is_file())
            validate_tree(output)
            base = output / {'copilot': '.github', 'codex': '.agents', 'workbuddy': '.codebuddy',
                             'cline': 'plugin'}.get(platform, '.')
            stylesheet = 'references/hmi/index.css'
            self.assertEqual((ROOT / stylesheet).read_bytes(), (base / stylesheet).read_bytes())
            discovered = {p.parent.name for p in (base / 'skills').glob('*/SKILL.md')}
            expected = owned
            self.assertEqual(expected, discovered)
            self.assertFalse((base / 'skills/frontend').exists())
            self.assertFalse(list(output.glob('*.zip')))  # Downloads never pollute host packages.
            self.assertFalse((base / 'skills/vue').exists())  # External installation is a separate operation.
            for role in roles:
                if platform in ('copilot', 'claude-code', 'workbuddy'):
                    suffix = '.agent.md' if platform == 'copilot' else '.md'
                    self.assertTrue((base / 'agents' / f'industrial-{role}{suffix}').exists())
                elif platform == 'agent-plugin':
                    folder = base / 'skills' / f'industrial-role-{role}'
                    self.assertFalse(folder.exists())
        self.assertEqual(set(validate_package(self.output / 'agent-plugin')),
                         owned)
        native = json.loads((self.output / 'claude-code/.claude-plugin/plugin.json').read_text())
        self.assertEqual('industrial-agent', native['name'])
        self.assertNotIn('$schema', native)

    def test_role_contract_has_four_responsibilities_and_no_obsolete_exports(self):
        expected = {'process-requirements-lead', 'it-engineer', 'ot-engineer', 'test-engineer'}
        self.assertEqual(expected, set(load_roles()))
        self.assertEqual(expected | {'industrial-agent'}, {p.stem for p in (ROOT / 'agents').glob('*.md')})
        native = self.output / 'copilot/.github/agents'
        self.assertEqual({f'industrial-{name}.agent.md' for name in expected} | {'industrial-agent.agent.md'},
                         {p.name for p in native.glob('*.agent.md')})
        for role in [*native.glob('*.agent.md'), *(ROOT / 'com.github.copilot/agents').glob('*.agent.md')]:
            visible = 'true' if role.name == 'industrial-agent.agent.md' else 'false'
            self.assertIn('user-invocable: ' + visible, role.read_text())
            self.assertIn('disable-model-invocation: false', role.read_text())

    def test_core_archives_contain_no_industry_templates(self):
        archives = self.output / 'archives'
        items = json.loads((ROOT / 'references/industries/registry.json').read_text())['industries']
        self.assertTrue({'gravure', 'wastewater', 'campus', 'transfer'} <= {item['id'] for item in items})
        self.assertEqual({f.stem for f in (archives / 'industries').glob('*.zip')},
                         {item['id'] + '-' + item['preferred'] for item in items})
        self.assertEqual({f.stem for f in (archives / 'industries/modules').glob('*.zip')},
                         {item['id'] + '-' + item['preferred'] + '-' + module for item in items
                          for module in item.get('modules', {})})
        for path in [*archives.glob('*.zip'), *(archives / 'skills/workbuddy').glob('*.zip')]:
            with zipfile.ZipFile(path) as package:
                for name in package.namelist():
                    self.assertNotRegex(name, r'gravure-|registration-monitor-ui/|industrial-3d/|level.html.in|'
                                              r'industries/(gravure|wastewater).json|industry-examples.md|[.]glb$|'
                                              r'scripts/sign_catalog[.]py|scripts/package_industries[.]py|^templates/')

    def test_zip_packages_are_independently_contained(self):
        with tempfile.TemporaryDirectory() as temporary:
            for archive_path in (self.output / 'archives/skills/workbuddy').glob('*.zip'):
                with zipfile.ZipFile(archive_path) as archive:
                    self.assertIsNone(archive.testzip())
                    archive.extractall(Path(temporary) / archive_path.stem)
                validate_tree(Path(temporary) / archive_path.stem)

    def test_standalone_initializer_installs_owned_skill(self):
        with tempfile.TemporaryDirectory() as temporary:
            with zipfile.ZipFile(self.output / 'archives/skills/workbuddy/industrial-initialize.zip') as archive:
                archive.extractall(Path(temporary) / 'standalone')
            initializer = Path(temporary) / 'standalone/industrial-initialize/context/scripts/initialize.py'
            destination = Path(temporary) / 'skills'
            command = [sys.executable, '-B', str(initializer), '--host', 'custom', '--dest', str(destination),
                       '--skill', 'industrial-requirements', '--offline', '--events-json']
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            events = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertIn('installed', [event['event'] for event in events])
            validate_tree(destination)
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertIn('skipped', [json.loads(line)['event'] for line in result.stdout.splitlines()])

    def test_control_review_is_self_contained_and_available_to_standalone_resolver(self):
        skill = self.output / 'workbuddy/.codebuddy/skills/plc-motion-review'
        self.assertTrue((skill / 'SKILL.md').is_file())
        for name in ('plc-checklist.md', 'motion-checklist.md', 'review-workflow.md', 'report-template.md'):
            self.assertTrue((skill / 'references' / name).is_file())
        validate_tree(skill)
        resolver = self.output / 'workbuddy/.codebuddy/scripts/initialize.py'
        with tempfile.TemporaryDirectory() as temporary:
            destination = Path(temporary) / 'not-installed'
            result = subprocess.run([sys.executable, '-B', str(resolver), '--ensure', '--host', 'custom',
                                     '--dest', str(destination), '--skill', 'plc-motion-review',
                                     '--offline', '--events-json'], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            events = [json.loads(line) for line in result.stdout.splitlines()]
            ready = [item for item in events if item['event'] == 'available']
            self.assertEqual(1, len(ready))
            self.assertTrue(Path(ready[0]['path']).is_file())
            self.assertTrue((Path(ready[0]['path']).parent / 'references/motion-checklist.md').exists())
            self.assertFalse(destination.exists())

    @unittest.skipUnless(shutil.which('node'), 'Node.js is required to run the HMI generator')
    def test_relocated_gravure_skill_generates_new_machine_and_preserves_existing_project(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with zipfile.ZipFile(self.output / 'archives/skills/workbuddy/hmi-development.zip') as archive:
                archive.extractall(root)
            self.assertFalse((root / 'hmi-development/scripts/create-gravure-hmi.mjs').exists())
            packs = self.output / 'archives/industries'
            registry = json.loads((packs / 'registry.json').read_text())
            version = next(i['preferred'] for i in registry['industries'] if i['id'] == 'gravure')
            with zipfile.ZipFile(packs / f'gravure-{version}.zip') as archive:
                archive.extractall(root / 'pack')
            generator = root / 'pack/skills/hmi-development/scripts/create-gravure-hmi.mjs'
            target = root / '客户工程'
            command = ['node', str(generator), str(target)]
            for invalid in (['--units', '15'], ['--rewind', '0']):
                self.assertNotEqual(subprocess.run(command + invalid, capture_output=True).returncode, 0)
                self.assertFalse(target.exists())
            subprocess.run(command + ['--units', '5', '--unwind', '1'], check=True, capture_output=True)
            profile = target / 'src/domain/machineDefaults.ts'
            self.assertIn('"units":5,"unwind":1,"rewind":2', profile.read_text())
            self.assertTrue((target / 'src/components/gravure/GravureLine.vue').is_file())
            self.assertTrue((target / 'src/components/PressOverview.vue').is_file())
            self.assertIn('PressOverview', (target / 'src/main.ts').read_text())
            before = profile.read_bytes()
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            self.assertEqual(before, profile.read_bytes())

    def test_shared_resources_and_minimal_standalone_closure(self):
        base = self.output / 'agent-plugin'
        self.assertTrue((base / 'references/hmi.md').exists())
        self.assertFalse((base / 'references/hmi-common-components').exists())
        self.assertFalse(any((base / 'skills').glob('*/context')))
        with tempfile.TemporaryDirectory() as temporary:
            task = Path(temporary) / 'hmi-screen-design'
            bundle_skill(ROOT / 'skills/hmi-screen-design', task)
            validate_tree(task)
            self.assertEqual((ROOT / 'references/hmi.md').read_bytes(),
                             (task / 'context/references/hmi.md').read_bytes())
            self.assertFalse((task / 'context/references/rt.md').exists())
            method = task / 'context/references/engineering-method.md'
            self.assertTrue(method.is_file())
            self.assertIn('Copyright (c) 2025 Jesse Vincent', method.read_text())

    def test_documented_colors_match_hmi_stylesheet(self):
        for path, expected in samples():
            with self.subTest(path=path.relative_to(ROOT)):
                self.assertEqual(expected, path.read_text(encoding='utf-8'),
                                 'Refresh color samples with python -B scripts/hmi_palette.py')

    def test_standalone_hmi_skills_include_offline_style_guide(self):
        hmi = ROOT / 'references/hmi'
        files = [hmi / 'index.css', hmi / 'preview.html']
        files.extend(path for path, _ in samples() if path.suffix == '.svg')
        for skill in ('hmi-development', 'hmi-screen-design', 'industrial-testing'):
            with zipfile.ZipFile(self.output / 'archives/skills/workbuddy' / f'{skill}.zip') as archive:
                for path in files:
                    relative = path.relative_to(ROOT).as_posix()
                    self.assertEqual(path.read_bytes(), archive.read(f'{skill}/context/{relative}'))

    def test_relocated_package_discovery_and_optional_ui(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            relocated = root / 'assistant'
            shutil.copytree(self.output / 'codex', relocated)
            result = subprocess.run([
                sys.executable, '-B', str(ROOT / 'scripts/initialize.py'),
                '--ensure', '--host', 'custom', '--dest', str(root / 'unused'),
                '--search-dir', str(relocated / '.agents/skills'),
                '--skill', 'hmi-screen-design', '--offline', '--events-json',
            ], capture_output=True, text=True)
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            ready = [json.loads(line) for line in result.stdout.splitlines()
                     if json.loads(line)['event'] == 'available']
            self.assertTrue(Path(ready[0]['path']).is_relative_to(relocated.resolve()))
            self.assertFalse((root / 'unused').exists())
            output = build(root / 'with-ui', ('codex',), include_ui=True)
            self.assertEqual({'codex', BUILD_MARKER}, {p.name for p in output.iterdir()})
            components = output / 'codex/.agents/references/hmi-common-components'
            self.assertEqual((ROOT / 'references/hmi-common-components/hmi-input/HmiInput.vue').read_bytes(),
                             (components / 'hmi-input/HmiInput.vue').read_bytes())
            self.assertTrue((components / 'hmi-input/README.md').is_file())
            self.assertTrue((components / 'hmi-keyboard/README.md').is_file())
            # Missing lazy assets can leave the numeric panel working but silently disable Chinese.
            keyboard = components / 'hmi-keyboard'
            for asset in ('KeyboardEngine.mjs', 'keyboardDictionary.mjs', 'keyboardPinyin.mjs',
                          'dicts/baseDict.json', 'dicts/phrases.json', 'dicts/NOTICE.md'):
                self.assertEqual((ROOT / 'references/hmi-common-components/hmi-keyboard' / asset).read_bytes(),
                                 (keyboard / asset).read_bytes(), asset)
            self.assertFalse(list(components.rglob('*.test.*')))
            self.assertFalse((components / 'package.json').exists())
            self.assertFalse((components / 'node_modules').exists())
            self.assertFalse((components / 'dist').exists())

    def test_release_archives_install_into_projects_after_relocation(self):
        import hashlib
        from host_instructions import HOST_PATHS
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            output = build(root / 'release', ('workbuddy', 'copilot', 'codex', 'claude-code'), archives=True)
            checksums = dict(line.split('  ', 1)[::-1] for line in (output / 'archives/SHA256SUMS').read_text().splitlines())
            for host in HOST_PATHS:
                archive = output / 'archives' / f'industrial-agent-{host}.zip'
                self.assertEqual(checksums[archive.name], hashlib.sha256(archive.read_bytes()).hexdigest())
                extracted = root / 'downloaded' / host
                with zipfile.ZipFile(archive) as package:
                    self.assertIsNone(package.testzip())
                    package.extractall(extracted)
                workspace = root / 'projects with spaces' / host
                workspace.mkdir(parents=True)  # An IDE-provided root must actually exist.
                command = [sys.executable, '-B', str(extracted / 'install.py'), '--workspace', str(workspace)]
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                checked = subprocess.run(command + ['--check'], capture_output=True, text=True)
                self.assertEqual(0, checked.returncode, checked.stdout + checked.stderr)
                # The installed resolver remains runnable without the downloaded package.
                shutil.rmtree(extracted)
                resolver = workspace / HOST_PATHS[host] / 'industrial-initialize/context/scripts/initialize.py'
                result = subprocess.run([sys.executable, '-B', str(resolver), '--ensure', '--host', host,
                                         '--workspace', str(workspace), '--skill', 'hmi-development', '--offline'],
                                        capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                self.assertIn('技能可用', result.stdout)
                # Uninstall can run from the installed resolver after deleting the download.
                docs = workspace / 'docs/references/process/user-notes.md'
                docs.parent.mkdir(parents=True)
                docs.write_text('Keep user process material.')
                user_config = workspace / Path(HOST_PATHS[host]).parent / 'user-settings.txt'
                user_config.write_text('Keep user settings.')
                bootstrap = resolver.with_name('bootstrap.py')
                result = subprocess.run([sys.executable, '-B', str(bootstrap), '--host', host,
                                         '--workspace', str(workspace), '--uninstall'],
                                        capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                self.assertEqual('Keep user process material.', docs.read_text())
                self.assertEqual('Keep user settings.', user_config.read_text())
                self.assertFalse((workspace / HOST_PATHS[host] / 'hmi-development').exists())
            # Rebuilding archived outputs must safely replace the previous managed tree.
            build(output, ('workbuddy', 'copilot', 'codex', 'claude-code'), archives=True)
            self.assertTrue((output / 'archives/SHA256SUMS').is_file())

    def test_source_skill_namespace_and_role_index_are_validated(self):
        roles = load_roles()
        self.assertTrue(all(set(config) == {'description'} for config in roles.values()))
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'skills/nested/task').mkdir(parents=True)
            (root / 'skills/nested/task/SKILL.md').write_text('invalid nested entry')
            shutil.copy2(ROOT / 'skills.json', root / 'skills.json')
            with patch('build.ROOT', root), self.assertRaisesRegex(ValueError, 'must be flat'):
                skill_sources()
        with patch('build.read_json', return_value={'it-engineer': {
                'description': 'Role', 'skills': ['vue']}}), self.assertRaises(ValueError):
            load_roles()

    def test_export_rejects_unowned_and_symlink_targets_and_preserves_previous_on_failure(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'export'
            output.mkdir()
            sentinel = output / 'keep.txt'
            sentinel.write_text('keep')
            with self.assertRaises(FileExistsError):
                build(output)
            self.assertEqual('keep', sentinel.read_text())
            (output / BUILD_MARKER).write_text(MARKER_TEXT)
            with patch('build.populate', side_effect=RuntimeError('failed')):
                with self.assertRaises(RuntimeError):
                    build(output)
            self.assertEqual('keep', sentinel.read_text())
            link = Path(temporary) / 'alias'
            link.symlink_to(output, target_is_directory=True)
            with self.assertRaises(ValueError):
                build(link)


if __name__ == '__main__':
    unittest.main()

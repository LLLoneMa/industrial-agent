import contextlib
import copy
import hashlib
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from initialize import initialize, install_one, external_identity
from skill_registry import load_registry, materialize, tree_digest
from conformance import validate_tree


SKILL = b'---\nname: demo-skill\ndescription: Demo workflow\n---\nUse [reference](references/example.md).\n'


def fixture(root, hooks=False):
    archive = root / 'archive.zip'
    entry = SKILL if not hooks else SKILL.replace(b'description: Demo workflow', b'description: Demo workflow\nhooks:\n  Stop: []')
    with zipfile.ZipFile(archive, 'w') as z:
        z.writestr('repo/skills/demo/SKILL.md', entry)
        z.writestr('repo/skills/demo/references/example.md', 'A real reference.')
        z.writestr('repo/skills/demo/scripts/check.py', 'print("not executed by installer")')
        z.writestr('repo/LICENSE', 'License text')
    item = {'name': 'demo-skill', 'repository': 'example/repo', 'revision': 'a' * 40,
            'path': 'skills/demo', 'skill_sha256': hashlib.sha256(entry).hexdigest(),
            'archive_sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
            'files': {'LICENSE': 'LICENSE'}}
    return item, archive


class InitializationTests(unittest.TestCase):
    def test_complete_resources_hooks_and_license_are_preserved_without_execution(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root, hooks=True)
            target = root / 'demo-skill'
            materialize(item, archive, target)
            self.assertTrue((target / 'references/example.md').exists())
            self.assertTrue((target / 'scripts/check.py').exists())
            self.assertEqual('License text', (target / 'LICENSE').read_text())
            record = json.loads((target / 'provenance.json').read_text())
            self.assertEqual(['hooks'], record['export_adjustments']['removed_frontmatter_fields'])
            self.assertNotIn('hooks:', (target / 'SKILL.md').read_text())
            self.assertEqual(SKILL.split(b'---', 2)[2], (target / 'SKILL.md').read_bytes().split(b'---', 2)[2])
            self.assertEqual('upstream-skill', record['kind'])
            (target / 'references/example.md').write_text('changed upstream reference')
            with self.assertRaisesRegex(ValueError, 'hash mismatch'):
                validate_tree(target)

    def test_install_skip_and_local_modification_protection(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            identity = external_identity(item)
            prepare = lambda target: materialize(item, archive, target)
            self.assertEqual('installed', install_one(item['name'], identity, root, prepare))
            self.assertEqual('skipped', install_one(item['name'], identity, root, prepare))
            entry = root / 'demo-skill/SKILL.md'
            entry.write_text(entry.read_text() + '\nLocal edit\n')
            with self.assertRaisesRegex(ValueError, '本地修改'):
                install_one(item['name'], identity, root, prepare, update=True)
            self.assertIn('Local edit', entry.read_text())

    def test_unmanaged_directory_is_not_overwritten(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            target = root / 'demo-skill'
            target.mkdir()
            (target / 'keep.txt').write_text('keep')
            with self.assertRaisesRegex(ValueError, '不由本安装器管理'):
                install_one('demo-skill', {}, root, lambda target: None, update=True)
            self.assertEqual('keep', (target / 'keep.txt').read_text())

    def test_failed_update_keeps_previous_install(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            identity = external_identity(item)
            install_one(item['name'], identity, root, lambda target: materialize(item, archive, target))
            before = tree_digest(root / 'demo-skill')
            new = dict(identity, revision='b' * 40)
            def fail(target):
                target.mkdir()
                raise ValueError('failed during preparation')
            with self.assertRaises(ValueError):
                install_one(item['name'], new, root, fail, update=True)
            self.assertEqual(before, tree_digest(root / 'demo-skill'))

    def test_registry_rejects_floating_versions_traversal_and_duplicates(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, _ = fixture(root)
            registry = root / 'skills.json'
            for mutation in ({'revision': 'main'}, {'path': '../outside'},
                             {'files': {'../escape': 'LICENSE'}}, {'name': 'Bad_Name'}):
                registry.write_text(json.dumps({'version': 1, 'skills': [dict(item, **mutation)]}))
                with self.assertRaises(ValueError):
                    load_registry(registry)
            registry.write_text(json.dumps({'version': 1, 'skills': [item, item]}))
            with self.assertRaises(ValueError):
                load_registry(registry)

    def test_archive_traversal_symlink_escape_and_skill_hash_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, archive = fixture(root)
            with zipfile.ZipFile(archive, 'a') as z:
                z.writestr('repo/../../escape.txt', 'escape')
            with self.assertRaises(ValueError):
                materialize(item, archive, root / 'traversal/demo-skill')
            item, archive = fixture(root)
            with zipfile.ZipFile(archive, 'a') as z:
                link = zipfile.ZipInfo('repo/skills/demo/link')
                link.create_system = 3
                link.external_attr = (stat.S_IFLNK | 0o777) << 16
                z.writestr(link, '../../../../escape')
            with self.assertRaises(ValueError):
                materialize(item, archive, root / 'symlink/demo-skill')
            item, archive = fixture(root)
            item['skill_sha256'] = '0' * 64
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                materialize(item, archive, root / 'checksum/demo-skill')
            self.assertFalse((root / 'escape.txt').exists())

    def test_offline_failure_is_visible_and_other_skills_continue(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, _ = fixture(root)
            output = io.StringIO()
            with patch('initialize.load_registry', return_value=[item]), contextlib.redirect_stdout(output):
                results = initialize(root / 'installed', ['demo-skill', 'industrial-requirements'],
                                     offline=True, cache=root / 'missing-cache')
            self.assertEqual(['failed', 'installed'], [result['status'] for result in results])
            self.assertIn('正在安装', output.getvalue())
            self.assertIn('安装失败', output.getvalue())
            self.assertTrue((root / 'installed/industrial-requirements/SKILL.md').exists())

    def test_default_cache_stays_outside_installed_skill_tree(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item, _ = fixture(root)
            destination = root / 'host/skills'
            seen = []
            def record_cache(item, cache):
                seen.append(cache)
                raise ValueError('stop before download')
            with patch('initialize.load_registry', return_value=[item]):
                with patch('initialize.download_archive', side_effect=record_cache):
                    with contextlib.redirect_stdout(io.StringIO()):
                        initialize(destination, ['demo-skill'])
            self.assertEqual((destination.parent / '.industrial-agent-cache/downloads').resolve(), seen[0])
            self.assertFalse(seen[0].is_relative_to(destination.resolve()))

    def test_plan_has_no_writes_or_network(self):
        with tempfile.TemporaryDirectory() as temporary:
            destination = Path(temporary) / 'not-created'
            with patch('initialize.download_archive', side_effect=AssertionError('network used')):
                with contextlib.redirect_stdout(io.StringIO()):
                    results = initialize(destination, ['vue'], plan=True)
            self.assertEqual('planned', results[0]['status'])
            self.assertFalse(destination.exists())


if __name__ == '__main__':
    unittest.main()

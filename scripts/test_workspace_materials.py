import json
from pathlib import Path
import tempfile
import unittest

from workspace_materials import search, TEXT_LIMIT
from project_docs import update_source, area_path


class MaterialTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / 'Demo'
        self.root.mkdir()
        self.area = area_path(self.root, None)

    def test_no_implicit_discovery_or_workspace_consent(self):
        (self.root / 'docs').mkdir()
        (self.root / 'docs/a.txt').write_text('原件')
        self.assertFalse(search([self.root])['matches'])
        self.assertFalse(self.area.exists())
        self.area.mkdir()
        (self.area / 'project.json').write_text(json.dumps(dict(businessRoot='../Demo', projects=[], materialReadConsent=dict(version=1, roots=[str(self.root)]))))
        self.assertFalse(search([self.root])['matches'])

    def test_temporary_scope_never_registers_and_preserves_originals(self):
        folder = self.root / '临时'
        folder.mkdir()
        doc = folder / 'a.txt'
        doc.write_text('范围\n张力 18 N')
        result = search([folder], explicit=True, text='张力')
        self.assertEqual(2, result['matches'][0]['line'])
        self.assertFalse(self.area.exists())
        self.assertEqual('范围\n张力 18 N', doc.read_text())

    def test_long_term_cross_session_cancel_and_external_access(self):
        external = self.root.with_name('共享工艺')
        external.mkdir()
        (external / 'a.txt').write_text('张力 20 N')
        update_source(self.root, self.area, external)
        manifest = self.root / '.industrial-agent/materials.json'
        before = manifest.read_bytes()
        self.assertFalse(self.area.exists())
        self.assertEqual({'materials.json'}, {x.name for x in manifest.parent.iterdir()})
        self.assertFalse(search([self.root])['matches'])
        for _ in range(2):
            self.assertEqual(1, len(search([self.root], allowed=[external])['matches']))
        self.assertEqual(before, manifest.read_bytes())
        update_source(self.root, self.area, external, remove=True)
        self.assertFalse(search([self.root], allowed=[external])['matches'])
        self.assertTrue((external / 'a.txt').exists())

    def test_filters_links_limits_and_corrupt_record(self):
        folder = self.root / '工艺'
        folder.mkdir()
        (folder / 'a.txt').write_text('张力 18 N')
        (folder / 'b.txt').write_text('张力 20 N')
        (folder / 'large.txt').write_bytes(b'x' * (TEXT_LIMIT + 1))
        (folder / '表.xlsx').touch()
        (folder / 'link').symlink_to(self.root, target_is_directory=True)
        update_source(self.root, self.area, folder)
        self.assertTrue(search([self.root], limit=1)['truncated'])
        found = search([self.root], text='张力')
        self.assertEqual(2, len(found['matches']))
        self.assertEqual(2, found['skipped_text'])
        self.assertTrue(search([self.area], explicit=True)['issues'])
        (self.root / '.industrial-agent/materials.json').write_text('{bad')
        self.assertFalse(search([self.root])['matches'])
        self.assertTrue(search([self.root])['issues'])

import copy
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from build import ROOT, build, skill_sources
from conformance import load_manifest, validate_package, validate_skill, validate_tree, frontmatter, portable_skill_text


class ConformanceTests(unittest.TestCase):
    def test_official_schema_rejects_invalid_manifests(self):
        valid = load_manifest(ROOT / 'plugin.json')
        mutations = [
            {'name': 'Invalid-Name'}, {'name': 'invalid--name'},
            {'$schema': 'https://example.com/unsupported-schema.json'},
            {'agents': ['./agents']}, {'author': {'unexpected': 'value'}},
            {'keywords': [42]}, {'extensions': []},
            {'extensions': {'not-a-namespace': {}}},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'plugin.json'
            for mutation in mutations:
                data = dict(valid, **mutation)
                target.write_text(json.dumps(data))
                with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                    load_manifest(target)
            for field in ('name', '$schema'):
                data = copy.deepcopy(valid)
                del data[field]
                target.write_text(json.dumps(data))
                with self.assertRaises(ValueError):
                    load_manifest(target)
            target.write_text('{"name":"one","name":"two"}')
            with self.assertRaises(ValueError):
                load_manifest(target)

    def test_yaml_metadata_and_duplicate_keys_are_validated(self):
        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(tmp) / 'test-skill/SKILL.md'
            entry.parent.mkdir()
            entry.write_text('---\nname: test-skill\ndescription: |\n  A multiline description.\n---\nRun the task.\n')
            self.assertEqual('test-skill', validate_skill(entry)['name'])
            for frontmatter in (
                'name: another\ndescription: task',
                'name: test-skill\ndescription: []',
                'name: test-skill\nname: test-skill\ndescription: task',
                'name: test-skill\ndescription: task\nmetadata:\n  version: 2',
                'name: test-skill\ndescription: task\nunknown: value',
                'name: test-skill\ndescription: ' + 'x' * 1025,
            ):
                entry.write_text('---\n' + frontmatter + '\n---\nInstructions\n')
                with self.subTest(frontmatter=frontmatter[:70]), self.assertRaises(ValueError):
                    validate_skill(entry)

    def test_generated_descriptions_are_yaml_safe(self):
        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(tmp) / 'test-role/SKILL.md'
            entry.parent.mkdir()
            description = 'A role: uses "quoted" text\nand multiline instructions.'
            entry.write_text(frontmatter('test-role', description) + 'Run the task.\n')
            self.assertEqual(description, validate_skill(entry)['description'])

    def test_standard_export_discovery_and_native_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = build(Path(tmp) / 'output')
            package = output / 'agent-plugin'
            skills = validate_package(package)
            expected = set(skill_sources()) | {
                'industrial-role-process-requirements-lead', 'industrial-role-it-engineer',
                'industrial-role-test-engineer', 'industrial-role-ot-engineer'
            }
            self.assertEqual(expected, set(skills))
            for group in ('product', 'frontend', 'backend', 'shared', 'ui'):
                self.assertFalse((package / 'skills' / group).exists())
            self.assertFalse((package / '.claude-plugin').exists())
            self.assertFalse((package / '.github').exists())
            self.assertFalse((package / 'mcp.json').exists())
            self.assertEqual(load_manifest(ROOT / 'plugin.json'), load_manifest(package / 'plugin.json'))
            native = json.loads((output / 'claude-code/.claude-plugin/plugin.json').read_text())
            self.assertNotIn('$schema', native)
            self.assertEqual(native['version'], load_manifest(package / 'plugin.json')['version'])

    def test_links_html_and_symlinks_cannot_escape(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'package'
            root.mkdir()
            outside = Path(tmp) / 'private.txt'
            outside.write_text('outside')
            for filename, text in (
                ('README.md', '[escape](../private.txt)'),
                ('screen.html', '<img src="../private.txt">'),
            ):
                target = root / filename
                target.write_text(text)
                with self.assertRaises(ValueError):
                    validate_tree(root)
                target.unlink()
            alias = root / 'outside.txt'
            alias.symlink_to(outside)
            with self.assertRaises(ValueError):
                validate_tree(root)
            alias.unlink()
            local = root / 'local.txt'
            local.write_text('inside')
            alias.symlink_to(local)
            validate_tree(root)

    def test_pinned_upstream_metadata_and_templates_remain_contained(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'test-skill'
            root.mkdir()
            entry = root / 'SKILL.md'
            entry.write_text('---\nname: test-skill\ndescription: Original skill\nhooks:\n  Stop: []\n---\nOriginal body.\n')
            example = root / 'fragment.html'
            example.write_text('<img src="generated/example.png">')
            record = {
                'kind': 'upstream-ui-skill',
                'upstream_files': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (entry, example)},
                'native_frontmatter_fields': ['hooks'],
                'resource_templates': ['fragment.html'],
            }
            marker = root / 'provenance.json'
            marker.write_text(json.dumps(record))
            validate_tree(root)
            with self.assertRaises(ValueError):
                validate_skill(entry)  # Native metadata is not accepted as core metadata.
            text, removed = portable_skill_text(entry.read_text())
            self.assertEqual(['hooks'], removed)
            self.assertEqual(entry.read_text().split('---', 2)[2], text.split('---', 2)[2])
            example.write_text('<img src="different.png">')
            with self.assertRaisesRegex(ValueError, 'hash mismatch'):
                validate_tree(root)
            example.write_text('<img src="../outside.png">')
            record['upstream_files']['fragment.html'] = hashlib.sha256(example.read_bytes()).hexdigest()
            marker.write_text(json.dumps(record))
            with self.assertRaisesRegex(ValueError, 'escapes package root'):
                validate_tree(root)

    def test_invalid_source_cannot_replace_previous_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            fixture = Path(tmp) / 'source'
            fixture.mkdir()
            for folder in ('agents', 'skills', 'references', 'docs', 'scripts', 'com.github.copilot'):
                shutil.copytree(ROOT / folder, fixture / folder)
            for name in ('roles.json', 'plugin.json', 'skills.json', 'THIRD-PARTY-NOTICES.md', 'README.md', 'AGENTS.md', 'requirements-dev.txt'):
                shutil.copy2(ROOT / name, fixture / name)
            with patch('build.ROOT', fixture):
                output = build(Path(tmp) / 'output')
                previous = (output / 'agent-plugin/plugin.json').read_bytes()
                outside = Path(tmp) / 'external.txt'
                outside.write_text('private')
                (fixture / 'references/external.txt').symlink_to(outside)
                with self.assertRaises(ValueError):
                    build(output)
                self.assertEqual(previous, (output / 'agent-plugin/plugin.json').read_bytes())


if __name__ == '__main__':
    unittest.main()

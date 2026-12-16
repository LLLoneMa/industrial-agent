import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import point_contract as contract
import gravure_demo as demo
from test_gravure_demo import fixture


class PointContractTests(unittest.TestCase):
    def setUp(self):
        self.points = {'process.feedRate': {'oid': 101, 'sid': 1, 'type': 'INT32', 'is_read_only': True,
                                           'unit': 'm/min', 'multiplier': 0.1, 'offset': 0}}

    def test_valid_metadata_and_numeric_representation(self):
        actual = copy.deepcopy(self.points)
        actual['process.feedRate']['offset'] = 0.0
        self.assertEqual([], contract.compare_points(self.points, actual))

    def test_each_semantic_difference_is_located(self):
        for field, value in [('oid', 102), ('sid', 2), ('type', 'FLOAT'), ('unit', 'm/s'),
                             ('is_read_only', False), ('multiplier', 1), ('offset', 10)]:
            with self.subTest(field=field):
                actual = copy.deepcopy(self.points)
                actual['process.feedRate'][field] = value
                issues = contract.compare_points(self.points, actual)
                self.assertTrue(any(i['field'] == field and i['point'] == 'process.feedRate' for i in issues))
                self.assertEqual(issues[0]['expected'], self.points['process.feedRate'][field])

    def test_matching_malformed_copies_are_not_valid(self):
        for field, values in {'oid': [True, -1, '101'], 'sid': [False], 'type': [23, '', 'UNKNOWN'],
                              'unit': [123], 'is_read_only': ['false', 0],
                              'multiplier': [0, True, float('nan'), float('inf'), 10**1000],
                              'offset': [False, '0', float('-inf')]}.items():
            for value in values:
                with self.subTest(field=field, value=value):
                    points = copy.deepcopy(self.points)
                    points['process.feedRate'][field] = value
                    self.assertTrue(contract.compare_points(points, points))

    def test_missing_semantics_are_not_inferred(self):
        for field in (*contract.REQUIRED, *contract.SEMANTICS):
            points = copy.deepcopy(self.points)
            points['process.feedRate'].pop(field)
            issues = contract.compare_points(points, points)
            self.assertTrue(any(i['field'] == field for i in issues))
            self.assertNotIn(field, points['process.feedRate'])

    def test_duplicate_identity_and_scope_changes(self):
        points = {**self.points, 'other.name': dict(self.points['process.feedRate'])}
        self.assertTrue(any(i['field'] == 'oid/sid' for i in contract.compare_points(points, points)))
        points['other.name']['sid'] = 2
        self.assertTrue(contract.compare_points(self.points, points))
        self.assertEqual([], contract.compare_points(self.points, points, exact=False))
        self.assertTrue(contract.compare_points(points, self.points))

    def test_optional_vendor_nulls_are_not_guessed(self):
        expected = copy.deepcopy(self.points)
        actual = copy.deepcopy(self.points)
        for field in contract.SEMANTICS:
            expected['process.feedRate'][field] = None
            actual['process.feedRate'].pop(field)
        self.assertEqual([], contract.compare_points(expected, actual, complete=False))
        self.assertTrue(contract.compare_points(expected, actual))

    def test_cli_read_only_and_original_hashes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            for name in ('expected.json', 'actual.json'):
                (root / name).write_text(json.dumps(self.points))
            before = {p.name: (p.read_bytes(), p.stat().st_mode) for p in root.iterdir()}
            command = [sys.executable, '-B', str(Path(contract.__file__)), '--business-root', str(root),
                       '--expected', 'expected.json', '--actual', 'actual.json']
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(json.loads(result.stdout)['status'], 'consistent')
            self.assertEqual(before, {p.name: (p.read_bytes(), p.stat().st_mode) for p in root.iterdir()})
            (root / 'actual.json').write_text('{"same":{},"same":{}}')
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            (root / 'actual.json').write_text('{"point":{"offset":NaN}}')
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)

    def test_demo_adapter_rejects_partial_table_without_writes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            fixture(root)
            before = {p: p.read_bytes() for p in root.rglob('*') if p.is_file()}
            with self.assertRaisesRegex(ValueError, '语义未给出'):
                demo.check_objects(root, {'rt_error.error_nr': {'sid': 0}})
            self.assertEqual(before, {p: p.read_bytes() for p in root.rglob('*') if p.is_file()})


if __name__ == '__main__':
    unittest.main()

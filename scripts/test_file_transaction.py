"""Interrupt real processes and compare recovery against independent file images."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import file_transaction as txn


class TransactionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        for name, data, mode in [('app/a.txt', 'old A', 0o640), ('app/b.txt', 'old B', 0o600),
                                 ('documentation/source.txt', 'requirement v1', 0o644)]:
            path = self.root / name; path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(data); path.chmod(mode)
        self.changes = {'app/a.txt': 'new A', 'app/b.txt': 'new B', 'new/page.txt': 'new page',
                        '.industrial-agent/docs/app.md': 'updated guide', 'receipt.json': 'completed'}
        self.before = self.snapshot()

    def snapshot(self):
        return {str(p.relative_to(self.root)): (p.read_bytes(), p.stat().st_mode & 0o777)
                for p in self.root.rglob('*') if p.is_file() and
                not p.is_relative_to(self.root / txn.STORE)}

    def interrupt(self, cut, kill=False):
        if kill:
            code = '''import json,os,sys
from pathlib import Path
sys.path.insert(0,sys.argv[1]);import file_transaction as t
root=Path(sys.argv[2]);changes=json.loads(sys.argv[3]);cut=int(sys.argv[4]);original=os.replace;n=0
def fail(a,b):
 global n
 if Path(b).is_relative_to(root) and str(Path(b).relative_to(root)) in changes:
  if n==cut:os._exit(73)
  n+=1
 return original(a,b)
os.replace=fail;t.apply(root,changes,receipt='receipt.json',guards=['documentation/source.txt'])
'''
            result = subprocess.run([sys.executable, '-B', '-c', code, str(Path(txn.__file__).parent),
                                     str(self.root), json.dumps(self.changes), str(cut)], capture_output=True)
            self.assertEqual(result.returncode, 73, result.stderr)
        else:
            original = os.replace; written = 0
            def fail(a, b):
                nonlocal written
                if str(Path(b).relative_to(self.root)) in self.changes:
                    if written == cut:
                        raise OSError('injected disk failure')
                    written += 1
                return original(a, b)
            with patch('file_transaction.os.replace', side_effect=fail), self.assertRaises(OSError):
                txn.apply(self.root, self.changes, receipt='receipt.json', guards=['documentation/source.txt'])
        records = txn.records(self.root); self.assertEqual(len(records), 1)
        self.assertNotIn(records[0]['status'], txn.TERMINAL)
        self.assertFalse((self.root/'receipt.json').exists())
        return records[0]['id']

    def test_exceptions_and_process_death_restore_all_cut_points(self):
        for kill in (False, True):
            for cut in (0, 1, 2, 4):
                with self.subTest(kill=kill, cut=cut):
                    self.setUp()
                    identity = self.interrupt(cut, kill)
                    with self.assertRaisesRegex(ValueError, '未完成事务'):
                        txn.assert_ready(self.root)
                    restored = txn.recover(self.root, identity, 'restore')
                    self.assertEqual(restored['status'], 'restored')
                    self.assertEqual(self.before, self.snapshot())
                    self.assertEqual(txn.recover(self.root, identity, 'restore')['status'], 'restored')

    def test_resume_matches_uninterrupted_and_receipt_is_last(self):
        for cut in (0, 1, 2, 4):
            with self.subTest(cut=cut):
                self.setUp(); identity = self.interrupt(cut, True)
                result = txn.recover(self.root, identity, 'resume')
                self.assertEqual(result['status'], 'committed')
                expected = dict(self.before)
                expected.update({p:(v.encode(), self.before.get(p, (None, 0o644))[1])
                                 for p,v in self.changes.items()})
                self.assertEqual(expected, self.snapshot())
                self.assertEqual(txn.apply(self.root,self.changes)['status'], 'unchanged')
                self.assertEqual(txn.recover(self.root,identity,'resume')['status'], 'committed')

    def test_restore_preserves_later_customer_edit_and_continues_safe_paths(self):
        identity=self.interrupt(4)
        (self.root/'app/a.txt').write_text('customer later change')
        result=txn.recover(self.root,identity,'restore')
        self.assertEqual(result['status'],'conflict');self.assertEqual(result['conflicts'],['app/a.txt'])
        self.assertEqual((self.root/'app/a.txt').read_text(),'customer later change')
        self.assertEqual((self.root/'app/b.txt').read_text(),'old B')
        self.assertFalse((self.root/'new/page.txt').exists())
        self.assertFalse((self.root/'receipt.json').exists())

    def test_resume_refuses_source_or_target_drift_without_more_writes(self):
        for path in ['documentation/source.txt','app/b.txt']:
            with self.subTest(path=path):
                self.setUp();identity=self.interrupt(1)
                (self.root/path).write_text('customer updated');before=self.snapshot()
                result=txn.recover(self.root,identity,'resume')
                self.assertEqual(result['status'],'conflict');self.assertEqual(before,self.snapshot())

    def test_preview_edit_modes_and_unwritable_target(self):
        expected={p:txn.fingerprint(self.root/p) for p in self.changes}
        (self.root/'app/a.txt').chmod(0o444)
        with self.assertRaisesRegex(ValueError,'变化'):
            txn.apply(self.root,self.changes,expected=expected)
        with self.assertRaises(PermissionError):txn.apply(self.root,self.changes,receipt='receipt.json')
        self.assertEqual((self.root/'app/a.txt').read_text(),'old A')
        self.assertFalse((self.root/'receipt.json').exists())

    def test_lock_excludes_another_process_and_does_not_write_targets(self):
        if os.name != 'posix':self.skipTest('POSIX flock')
        code="import sys;from pathlib import Path;sys.path.insert(0,sys.argv[1]);import file_transaction as t;t.apply(Path(sys.argv[2]),{'app/a.txt':'competing'})"
        with txn.locked(self.root):
            result=subprocess.run([sys.executable,'-B','-c',code,str(Path(txn.__file__).parent),str(self.root)],capture_output=True,text=True)
        self.assertNotEqual(result.returncode,0);self.assertIn('正在执行',result.stderr)
        self.assertEqual(self.snapshot(),self.before)

    def test_corrupt_backup_symlink_and_old_transaction_are_rejected(self):
        identity=self.interrupt(1)
        state=txn.load(self.root,identity);sha=state['plan']['files'][0]['before']['sha256']
        (self.root/txn.STORE/identity/(sha+'.blob')).write_text('tampered')
        before=self.snapshot()
        with self.assertRaisesRegex(ValueError,'摘要'):txn.recover(self.root,identity,'restore')
        self.assertEqual(before,self.snapshot())
        self.setUp();(self.root/'link').symlink_to(self.root/'app',target_is_directory=True)
        with self.assertRaisesRegex(ValueError,'符号链接'):txn.apply(self.root,{'link/a.txt':'overwrite'})
        self.setUp();first=txn.apply(self.root,{'app/a.txt':'one'});txn.apply(self.root,{'app/a.txt':'two'})
        with self.assertRaisesRegex(ValueError,'后续事务'):txn.recover(self.root,first['id'],'restore')
        self.assertEqual((self.root/'app/a.txt').read_text(),'two')


if __name__ == '__main__':unittest.main()

"""Private, durable rollback for local plugin/configuration changes.

No host is contacted. Status reports paths and hashes, never configuration contents.
"""
from contextlib import contextmanager
import base64
import json
import hashlib
import os
from pathlib import Path
import shutil
import uuid

from file_transaction import atomic, binding, fingerprint, sync_dir

AREA = '.industrial-installation'
TERMINAL = {'committed', 'restored'}


def ordinary(path):
    if path.resolve() != path or path.is_symlink():
        raise ValueError('安装恢复路径不能包含符号链接：' + str(path))
    return path


def location(root):
    return ordinary(root / AREA / 'state.json')


@contextmanager
def locked(root):
    if os.name != 'posix':
        raise ValueError('当前宿主尚未支持安装恢复进程锁，未修改配置')
    import fcntl
    area = ordinary(root / AREA)
    area.mkdir(mode=0o700, exist_ok=True)
    if area.stat().st_mode & 0o077:
        raise ValueError('安装恢复目录权限过宽，需限制为仅当前用户：' + str(area))
    ignore = ordinary(area / '.gitignore')
    if not ignore.exists():
        atomic(ignore, b'*\n')
    with ordinary(area / 'writer.lock').open('a+b') as stream:
        os.chmod(stream.name, 0o600)
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise ValueError('另一个安装/恢复正在执行') from error
        try:
            yield
        finally:
            fcntl.flock(stream, fcntl.LOCK_UN)


def read(root):
    path = location(root)
    if not path.exists():
        return None
    if path.stat().st_mode & 0o077:
        raise ValueError('安装恢复记录权限过宽，保留现场：' + str(path))
    record = json.loads(path.read_text())
    if record.get('binding') != binding(root) or record.get('schemaVersion') != 1:
        raise ValueError('安装恢复记录不属于当前配置根')
    return record


def save(root, record):
    atomic(location(root), (json.dumps(record, ensure_ascii=False, indent=2) + '\n').encode())


def assert_ready(root):
    record = read(root)
    if record and record['status'] not in TERMINAL:
        raise ValueError('存在中断安装；先用 --recovery-status 核对，再按已授权任务用 --recover 恢复')


def status(root, allowed=()):
    record = read(root)
    if not record:
        return {'status': 'none'}
    report = {key: record[key] for key in ('id', 'host', 'status', 'conflicts', 'paths', 'rollback') if key in record}
    report['files'] = []
    for item in record.get('entries', []):
        path = ordinary(Path(item['path']))
        if not path.is_relative_to(root) and path not in allowed:
            raise ValueError('状态查询路径越界；外部工作区需显式指定：' + str(path))
        current = fingerprint(path)
        position = 'before' if current == item['before'] else 'after' if current == item['after'] else 'changed'
        report['files'].append({'path': item['path'], 'position': position, 'current': current,
                                'before': item['before'], 'after': item['after']})
    return report


def begin(root, host, rollback, incoming, previous, changes, marker):
    assert_ready(root)
    entries = []
    for path, content in changes.items():
        ordinary(path)
        before = fingerprint(path)
        if before and not before['mode'] & 0o222:
            raise PermissionError('配置不可写，未修改：' + str(path))
        data = path.read_bytes() if before else None
        after = ({'sha256': hashlib.sha256(content).hexdigest(),
                  'mode': before['mode'] if before and path.name != marker else 0o600}
                 if content is not None else None)
        entries.append({'path': str(path), 'before': before, 'after': after,
                        'original': base64.b64encode(data).decode() if data is not None else None})
    record = {'schemaVersion': 1, 'id': uuid.uuid4().hex, 'binding': binding(root), 'host': host,
              'status': 'prepared', 'rollback': rollback.name, 'incoming': incoming,
              'previous': previous['files'] if previous else None,
              'replaced': not previous or previous['files'] != incoming,
              'entries': entries, 'paths': [e['path'] for e in entries]}
    save(root, record)
    return record


def finish(root, state):
    record = read(root)
    if record:
        # Keep a non-sensitive outcome, not another permanent copy of every setting.
        save(root, {k: v for k, v in {**record, 'status': state}.items()
                    if k in ('schemaVersion', 'id', 'binding', 'host', 'status', 'paths', 'rollback')})


def restore(root, host, allowed, hashes, marker):
    record = read(root)
    if not record or record['host'] != host or record['status'] in TERMINAL:
        raise ValueError('没有本宿主待恢复的安装')
    target = ordinary(root / 'industrial-agent')
    rollback = ordinary(root / record['rollback'])
    if rollback.parent != root or not rollback.name.startswith('.industrial-previous-'):
        raise ValueError('恢复副本路径无效')
    conflicts = []
    entries = record['entries']
    for item in entries:
        path = ordinary(Path(item['path']))
        bridge = path.parent == root / '.codex/agents' and path.name in {
            name + '.toml' for name in ('industrial-agent', 'industrial-process-requirements-lead',
                                      'industrial-it-engineer', 'industrial-ot-engineer', 'industrial-test-engineer')}
        if path not in allowed and path != target / marker and not bridge:
            raise ValueError('恢复配置路径越界；外部工作区需显式指定：' + str(path))
        actual = fingerprint(path)
        marker_in_transit = record['replaced'] and path == target / marker and actual is None
        if actual not in (item['before'], item['after']) and not marker_in_transit:
            conflicts.append(str(path))
        if item['original'] is not None:
            data = base64.b64decode(item['original'], validate=True)
            if hashlib.sha256(data).hexdigest() != item['before']['sha256']:
                raise ValueError('安装恢复副本摘要不匹配：' + str(path))
    target_hash = hashes(target) if target.exists() else None
    if target_hash not in (record['incoming'], record['previous'], None):
        conflicts.append(str(target))
    if record['replaced'] and record['previous']:
        if rollback.exists():
            if hashes(rollback) != record['previous']:
                conflicts.append(str(rollback))
            # The old receipt also contains private rollback data; do not discard edits to it.
            receipt = next((e for e in entries if e['path'] == str(target / marker)), None)
            if receipt and fingerprint(rollback / marker) != receipt['before']:
                conflicts.append(str(rollback / marker))
        elif target_hash != record['previous']:
            conflicts.append(str(rollback))
    record['status'] = 'restoring'; save(root, record)
    for item in reversed(entries):
        path = Path(item['path'])
        if record['replaced'] and path == target / marker:
            continue  # The directory swap restores/removes its receipt with the package.
        if str(path) in conflicts or fingerprint(path) == item['before']:
            continue
        if item['before']:
            atomic(path, base64.b64decode(item['original']), item['before']['mode'], [item['after']])
        elif fingerprint(path) == item['after']:
            path.unlink(); sync_dir(path.parent)
    if not conflicts and record['replaced']:
        if target.exists() and target_hash == record['incoming']:
            shutil.rmtree(target); sync_dir(root)
        if rollback.exists():
            rollback.rename(target); sync_dir(root)
    if conflicts:
        record.update(status='conflict', conflicts=sorted(set(conflicts))); save(root, record)
    else:
        finish(root, 'restored')
    return status(root, allowed)


def check_current(root, path):
    record = read(root)
    item = next(e for e in record['entries'] if e['path'] == str(path))
    if fingerprint(ordinary(path)) != item['before']:
        raise ValueError('写入前配置发生变化，保留现场：' + str(path))

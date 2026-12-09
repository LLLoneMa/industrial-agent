"""Remove unchanged assistant-owned resources; preserve project files and user edits."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import sys

from host_instructions import HOST_PATHS, INSTRUCTION_PATHS, START, END, instruction_block


def digest_tree(folder):
    # Receipt format shared with skill_registry.tree_digest; no third-party runtime needed.
    digest = hashlib.sha256()
    for file in sorted(folder.rglob('*')):
        if file.is_symlink():
            raise ValueError('技能目录包含符号链接，保留：' + str(folder))
        if '__pycache__' in file.parts or file.name == '.DS_Store':
            continue
        if file.is_file() and not (file.name == '.industrial-skill.json' and file.parent == folder):
            digest.update(file.relative_to(folder).as_posix().encode() + b'\0')
            digest.update(hashlib.sha256(file.read_bytes()).digest())
    return digest.hexdigest()


def uninstall(workspace, host, plan=False):
    workspace = Path(workspace).resolve()
    if not workspace.is_dir():
        raise ValueError('业务根目录不存在')
    skills = workspace / HOST_PATHS[host]
    base = skills.parent
    roles = workspace / ('.codex/agents' if host == 'codex' else str(base.relative_to(workspace) / 'agents'))
    def safe(path):
        if path.is_symlink() or workspace not in path.resolve().parents:
            raise ValueError('不删除越界或符号链接资源：' + str(path))
        return path
    for path in (base, skills, roles):
        safe(path)
    actions, preserved = [], []
    def load(path):
        safe(path)
        return json.loads(path.read_text())
    if skills.is_dir():
        for folder in sorted(skills.iterdir()):
            receipt = folder / '.industrial-skill.json'
            if not receipt.is_file():
                continue
            try:
                safe(folder)
                record = load(receipt)
                if record.get('installer') != 'industrial-ai-assistant':
                    continue
                if record.get('tree_sha256') != digest_tree(folder):
                    raise ValueError('含本地修改')
                actions.append(('directory', folder, None))
            except (ValueError, OSError, AttributeError) as error:
                preserved.append((str(folder), str(error)))
    role_receipt = base / '.industrial-agents.json'
    if role_receipt.exists():
        records = load(role_receipt)
        if not isinstance(records, dict):
            raise ValueError('原生角色记录无效，保留原文件')
        pending = dict(records)
        for relative, expected in records.items():
            target = workspace / relative
            if target.parent != roles or not target.name.startswith('industrial-'):
                raise ValueError('角色记录指向未受管路径，保留原文件')
            safe(target)
            if not target.exists():
                pending.pop(relative)
            elif target.is_file() and hashlib.sha256(target.read_bytes()).hexdigest() == expected:
                actions.append(('file', target, None))
                pending.pop(relative)
            else:
                preserved.append((str(target), '角色含本地修改'))
        actions.append(('write' if pending else 'file', role_receipt,
                        json.dumps(pending, indent=2) + '\n' if pending else None))
    entry = safe(workspace / INSTRUCTION_PATHS[host])
    entry_receipt = base / '.industrial-entry.json'
    if entry_receipt.exists():
        metadata = load(entry_receipt)
        if not isinstance(metadata, dict) or not isinstance(metadata.get('extra_files', {}), dict):
            raise ValueError('入口附属文件记录无效')
        for relative, expected in metadata.get('extra_files', {}).items():
            if relative != '.github/instructions/industrial-assistant.instructions.md' or host != 'copilot':
                raise ValueError('入口附属文件记录指向未受管路径')
            wrapper = safe(workspace / relative)
            if wrapper.is_file():
                if hashlib.sha256(wrapper.read_bytes()).hexdigest() == expected:
                    actions.append(('file', wrapper, None))
                else:
                    preserved.append((str(wrapper), '共享指令含本地修改'))
    if entry.exists():
        original = entry.read_text()
        if START in original or END in original:
            if original.count(START) != 1 or original.count(END) != 1 or original.index(START) > original.index(END):
                preserved.append((str(entry), '入口标记无效'))
            else:
                first, last = original.index(START), original.index(END) + len(END)
                block = original[first:last]
                record = load(entry_receipt) if entry_receipt.exists() else {}
                if not isinstance(record, dict):
                    raise ValueError('入口记录无效')
                # Legacy installs can be removed only if their block matches this version.
                paths = {'codex': '.agents/skills', 'claude-code': '.claude/skills', 'copilot': 'skills', 'workbuddy': '../skills'}
                prefix = paths[host]
                expected = record.get('block_sha256') or hashlib.sha256(instruction_block(
                    prefix + '/industrial-development/SKILL.md',
                    prefix + '/industrial-initialize/context/scripts/initialize.py').strip().encode()).hexdigest()
                if hashlib.sha256(block.encode()).hexdigest() != expected:
                    preserved.append((str(entry), '入口段落含修改或无法确认归属'))
                else:
                    remaining = original[:first] + original[last:]
                    generated_header = '---\nalwaysApply: true\nenabled: true\n---'
                    empty = not remaining.strip() or (host == 'workbuddy' and record.get('created') and remaining.strip() == generated_header)
                    actions.append(('file' if empty and record.get('created') else 'write', entry, remaining))
                    if entry_receipt.exists():
                        actions.append(('file', entry_receipt, None))
        elif entry_receipt.exists():
            preserved.append((str(entry), '助手入口段落已被移除；保留现有文件及记录'))
    elif entry_receipt.exists():
        actions.append(('file', entry_receipt, None))
    # Build and validate the complete plan before deleting a running installed resolver.
    for operation, path, content in actions:
        safe(path)
    if not plan:
        for operation, path, content in actions:
            if operation == 'directory':
                shutil.rmtree(path)
            elif operation == 'file':
                path.unlink(missing_ok=True)
            else:
                path.write_text(content)
        for folder in (base / 'instructions', roles, roles.parent, skills, base):
            if folder.is_dir() and folder != workspace:
                try:
                    folder.rmdir()  # Only empty directories; never rmtree the host directory.
                except OSError:
                    pass
    return {'mode': 'plan' if plan else 'uninstall',
            'actions': [{'operation': operation, 'path': str(path)} for operation, path, _ in actions],
            'preserved': preserved,
            'note': 'docs、业务源码、用户资料、workspace 布局及 Python 环境／缓存均保留'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', choices=tuple(HOST_PATHS), required=True)
    parser.add_argument('--workspace', type=Path, required=True)
    parser.add_argument('--plan', action='store_true')
    args = parser.parse_args(argv)
    try:
        result = uninstall(args.workspace, args.host, args.plan)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return int(bool(result['preserved']))
    except (ValueError, OSError) as error:
        print('卸载未完成：' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())

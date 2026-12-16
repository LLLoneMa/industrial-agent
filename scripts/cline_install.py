"""Install one Cline workspace skill from a trusted, extracted distribution (stdlib only)."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile

NAME = 'industrial-agent'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def files(root):
    result = {}
    if root.is_symlink() or not root.is_dir():
        raise ValueError(f'需要普通目录 {root}')
    for path in root.rglob('*'):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError(f'不能使用链接或特殊文件 {path}')
        if path.is_file():
            result[path.relative_to(root).as_posix()] = digest(path)
    return result


def inventory(package):
    entry = package / NAME / 'SKILL.md'
    if entry.parent.is_symlink() or entry.is_symlink() or not entry.is_file():
        raise ValueError('缺少可信的 Cline 入口')
    return {'SKILL.md': digest(entry), **{'core/' + key: sha for key, sha in files(package / 'plugin').items()}}


def install(package, workspace, action):
    workspace = workspace.absolute()
    if workspace.is_symlink() or not workspace.is_dir():
        raise ValueError('请指定 Cline 实际打开的工作区目录')
    workspace = workspace.resolve()
    if workspace in (Path.home(), workspace.parent) or '.cline' in workspace.parts:
        raise ValueError('禁止安装到主目录、文件系统根或嵌套的 Cline 配置目录')
    target = workspace / '.cline/skills' / NAME
    for node in (target.parent.parent, target.parent, target):
        if node.is_symlink() or (node.exists() and not node.is_dir()):
            raise ValueError(f'保留已占用的路径 {node}')
    manifest = package / 'manifest.json'
    expected = inventory(package)
    if manifest.is_symlink() or expected != json.loads(manifest.read_text(encoding='utf-8')):
        raise ValueError('候选包与清单不一致，请重新核对交付包摘要')
    if not {'core/agents/industrial-agent.md', 'core/scripts/cline_probe.py'} <= expected.keys():
        raise ValueError('候选包缺少运行文件')
    if target.exists() and files(target) != expected:
        raise ValueError('已有同名入口、版本不同或客户修改，保留原目录')
    if action == 'disable':
        if not target.exists():
            raise ValueError('未找到此版本的工作区技能')
        backup = target.parent.parent / 'industrial-agent.disabled'
        if backup.exists() or backup.is_symlink():
            raise ValueError('停用备份位置已占用，保留原目录')
        target.rename(backup)
        return 'disabled'
    for other in (Path.home() / '.cline/skills', workspace / '.clinerules/skills', workspace / '.claude/skills'):
        if (other / NAME).exists() or (other / NAME).is_symlink():
            raise ValueError(f'存在同名技能，需先核实实际来源 {other / NAME}')
    if action == 'plan':
        return 'already-installed' if target.exists() else 'planned'
    if target.exists():
        return 'unchanged'
    if action == 'check':
        raise ValueError('当前工作区尚未安装 industrial-agent')
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent.parent) as tmp:
        staging = Path(tmp) / NAME
        staging.mkdir(mode=0o700)
        shutil.copy2(package / NAME / 'SKILL.md', staging)
        shutil.copytree(package / 'plugin', staging / 'core', symlinks=True)
        if files(staging) != expected or target.exists() or target.is_symlink():
            raise ValueError('安装期间源文件或目标发生变化，停止安装')
        staging.rename(target)
    return 'installed'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', type=Path, required=True)
    group = parser.add_mutually_exclusive_group()
    for mode in ('plan', 'check', 'disable'):
        group.add_argument('--' + mode, dest='action', action='store_const', const=mode)
    args = parser.parse_args()
    try:
        result = install(Path(__file__).resolve().parent, args.workspace, args.action)
    except (ValueError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print(json.dumps({'status': result, 'entry': '.cline/skills/industrial-agent/SKILL.md',
                      'mode': 'workspace-skill', 'actualHostInvocation': False}))
    return 0


if __name__ == '__main__':
    sys.exit(main())

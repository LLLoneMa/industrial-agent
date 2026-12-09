"""Stdlib-only preflight (Python 3.8+); run the installer using a compatible runtime."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PROBE = '''import json, sys
ready = False
try:
 import yaml, jsonschema
 from importlib.metadata import version
 def parts(name): return tuple(int(p) for p in version(name).split('.')[:2])
 ready = (6, 0) <= parts('PyYAML') < (7, 0) and (4, 23) <= parts('jsonschema') < (5, 0)
except (ImportError, ValueError): pass
print(json.dumps({'version': list(sys.version_info[:3]), 'ready': ready}))
'''


def python_path(environment):
    return Path(environment) / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def project_root(path):
    root = Path(path).resolve()
    if not root.is_dir():
        raise ValueError('宿主提供的业务根目录不存在：' + str(root))
    if any(part in {'.github', '.agents', '.codex', '.claude', '.codebuddy', 'node_modules'} for part in root.parts):
        raise ValueError('安装目标必须是业务根目录，不能是助手配置或依赖目录')
    return root


def probe(executable):
    try:
        result = subprocess.run([str(executable), '-c', PROBE], capture_output=True, text=True, timeout=10)
        data = json.loads(result.stdout) if result.returncode == 0 else None
        return data if data and tuple(data['version']) >= (3, 11) else None
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
        return None


def candidates(root):
    paths = []
    record = root / '.industrial-agent/python-runtime.json'
    if record.is_file() and not record.is_symlink():
        try:
            previous = json.loads(record.read_text()).get('python')
            if isinstance(previous, str) and Path(previous).is_absolute():
                paths.append(previous)
        except (OSError, ValueError, AttributeError):
            pass
    paths.extend([python_path(root / '.industrial-agent/python'), python_path(root / '.venv')])
    if os.environ.get('VIRTUAL_ENV'):
        paths.append(python_path(os.environ['VIRTUAL_ENV']))
    paths.append(sys.executable)
    paths.extend(shutil.which(name) for name in ('python3', 'python', 'python3.14', 'python3.13', 'python3.12', 'python3.11'))
    # Preserve venv executable paths: resolving a symlink can discard the venv.
    return list(dict.fromkeys(str(Path(p).absolute()) for p in paths if p and Path(p).is_file()))


def run(command):
    subprocess.run([str(arg) for arg in command], check=True)


def runtime(root, readonly=False, offline=False):
    compatible = []
    for executable in candidates(root):
        data = probe(executable)
        if data:
            if data['ready']:
                return executable
            compatible.append(executable)
    uv = shutil.which('uv')
    if not compatible and uv:
        try:
            found = subprocess.run([uv, 'python', 'find', '>=3.11', '--no-python-downloads'],
                                   capture_output=True, text=True, timeout=15)
            executable = found.stdout.strip()
            data = probe(executable) if found.returncode == 0 and executable else None
            if data:
                if data['ready']:
                    return executable
                compatible.append(executable)
        except (OSError, subprocess.TimeoutExpired):
            pass
    if readonly:
        raise ValueError('没有已具备依赖的 Python 3.11+ 环境；只读检查／预览不会创建环境，请先准备安装环境')
    if not compatible and not uv:
        raise ValueError('未找到 Python 3.11+ 或已有 uv；保留系统环境，请提供可用解释器或 uv')
    environment = root / '.industrial-agent/python'
    marker = environment / '.industrial-runtime'
    if environment.is_symlink() or (root / '.industrial-agent').is_symlink():
        raise ValueError('运行环境目录不能是符号链接')
    if environment.exists() and (not marker.is_file() or marker.read_text() != 'industrial-agent runtime v1\n'):
        raise ValueError('运行环境位置已存在且不由助手管理，保留原目录；请提供其他可用环境')
    print('正在准备助手 Python 隔离环境', flush=True)
    if not environment.exists():
        environment.parent.mkdir(parents=True, exist_ok=True)
        if uv:
            # uv does not require the system interpreter's venv/ensurepip modules.
            command = [uv, 'venv', '--python', compatible[0] if compatible else '3.11']
            if offline:
                command.append('--offline')
            run(command + [environment])
        else:
            run([compatible[0], '-m', 'venv', environment])
        marker.write_text('industrial-agent runtime v1\n')
    executable = python_path(environment)
    requirements = ROOT / 'requirements-dev.txt'
    print('正在安装助手运行依赖', flush=True)
    if uv:
        command = [uv, 'pip', 'install', '--python', executable, '-r', requirements]
        if offline:
            command.append('--offline')
    else:
        command = [executable, '-m', 'pip', 'install', '-r', requirements]
        if offline:
            command.append('--no-index')
    run(command)
    data = probe(executable)
    if not data or not data['ready']:
        raise ValueError('隔离环境准备后版本或依赖检查未通过')
    return str(executable)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', type=Path, required=True, help='由宿主提供的整个业务根目录；不以终端 cwd 猜测')
    parser.add_argument('--host', required=True, choices=('copilot', 'codex', 'workbuddy', 'claude-code', 'custom'))
    args, remaining = parser.parse_known_args(argv)
    try:
        root = project_root(args.workspace)
        if any(arg.split('=')[0] in ('--workspace-file', '--workspace-folder') for arg in remaining):
            raise ValueError('独立多根安装请使用已检测的解释器直接执行 initialize.py；前置脚本仅集中准备一套环境')
        if '--uninstall' in remaining:
            options = [arg for arg in remaining if arg != '--uninstall']
            return subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/uninstall.py'),
                                   '--host', args.host, '--workspace', str(root)] + options).returncode
        executable = runtime(root, readonly='--check' in remaining or '--plan' in remaining,
                             offline='--offline' in remaining)
        result = subprocess.run([executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                 '--host', args.host, '--workspace', str(root)] + remaining)
        if result.returncode == 0 and '--check' not in remaining and '--plan' not in remaining:
            # Stored outside skill trees; survives removal of the source download.
            record = root / '.industrial-agent/python-runtime.json'
            if record.parent.is_symlink() or record.is_symlink():
                raise ValueError('环境记录路径为符号链接，未写入记录')
            record.parent.mkdir(parents=True, exist_ok=True)
            record.write_text(json.dumps({'python': executable, 'version': probe(executable)['version']}, indent=2) + '\n')
        return result.returncode
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        print('安装前置检查失败：' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())

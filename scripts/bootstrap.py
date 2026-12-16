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
        result = subprocess.run([str(executable), '-I', '-B', '-c', PROBE], capture_output=True, text=True, timeout=10)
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
    return host_candidates(paths)


def host_candidates(preferred=()):
    paths = list(preferred)
    if os.environ.get('VIRTUAL_ENV'):
        paths.append(python_path(os.environ['VIRTUAL_ENV']))
    paths.append(sys.executable)
    paths.extend(shutil.which(name) for name in ('python3', 'python', 'python3.14', 'python3.13', 'python3.12', 'python3.11'))
    # Preserve venv executable paths: resolving a symlink can discard the venv.
    return list(dict.fromkeys(str(Path(p).absolute()) for p in paths if p and Path(p).is_file()))


def run(command):
    subprocess.run([str(arg) for arg in command], check=True, stdout=sys.stdout)


def runtime(root, readonly=False, offline=False, host_only=False):
    compatible = []
    # A template request does not authorize running an executable named by project files.
    for executable in host_candidates([sys.executable]) if host_only else candidates(root):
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
        if host_only:
            raise ValueError('未找到依赖齐全的 Python 3.11+。核实宿主解释器，获准后可加 --prepare-runtime 准备隔离环境')
        raise ValueError('没有已具备依赖的 Python 3.11+ 环境；只读检查／预览不会创建环境，请先准备安装环境')
    environment = root / '.industrial-agent/python'
    marker = environment / '.industrial-runtime'
    if environment.is_symlink() or (root / '.industrial-agent').is_symlink():
        raise ValueError('运行环境目录不能是符号链接')
    if environment.exists() and (marker.is_symlink() or not marker.is_file() or marker.read_text() != 'industrial-agent runtime v1\n'):
        raise ValueError('运行环境位置已存在且不由助手管理，保留原目录；请提供其他可用环境')
    if host_only and environment.exists():
        data = probe(python_path(environment))
        if data and data['ready']:
            return str(python_path(environment))
    if not compatible and not uv:
        raise ValueError('未找到 Python 3.11+ 或已有 uv；保留系统环境，请提供可用解释器或 uv')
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
    targets = parser.add_mutually_exclusive_group(required=True)
    targets.add_argument('--workspace', type=Path, help='已确定的业务根目录；不以终端 cwd 或第一个项目猜测')
    targets.add_argument('--config-root', type=Path, help='无共同业务根时明确选择的工作区专用配置目录；仅限 Copilot 多根接入')
    parser.add_argument('--host', required=True, choices=('copilot', 'codex', 'workbuddy', 'claude-code', 'custom'))
    parser.add_argument('--business-root', type=Path, help='与安装目录不同的实际 Demo 根目录')
    parser.add_argument('--native-plugin', type=Path, help='原生插件来源；优先使用构建包 install-plugin.py')
    parser.add_argument('--editor-workspace', type=Path, help='宿主提供的活动 .code-workspace；Copilot 自动接入助手目录')
    parser.add_argument('--multi-root', action='store_true', help='宿主确认当前为多根工作区；缺少活动配置时拒绝假报成功')
    args, remaining = parser.parse_known_args(argv)
    try:
        demo_root = args.business_root or args.workspace
        if args.native_plugin:
            root = project_root(args.config_root or args.workspace)
            if args.multi_root and args.host == 'copilot' and '--development-register' in remaining and not args.editor_workspace:
                raise ValueError('请提供宿主确认的活动 --editor-workspace，不猜测 IDE 窗口')
            # Copilot's native installation belongs to the host UI/command, not this script.
            # This handoff is stdlib-only and must not prepare Python or write configuration.
            if args.host == 'copilot' and '--development-register' not in remaining:
                from native_plugins import copilot_install_request
                return copilot_install_request(args.native_plugin.resolve(), root,
                                               args.editor_workspace.resolve() if args.editor_workspace else None,
                                               '--plan' in remaining, '--check' in remaining,
                                               '--uninstall' in remaining, '--update' in remaining,
                                               args.business_root or (args.workspace if not args.editor_workspace else None))
            executable = (sys.executable if '--uninstall' in remaining and sys.version_info >= (3, 9) else
                          runtime(root, readonly=any(flag in remaining for flag in ('--check', '--plan', '--uninstall')), offline='--offline' in remaining))
            options = [item for item in remaining if item != '--offline']
            if demo_root:
                options += ['--business-root', str(demo_root)]
            if args.editor_workspace:
                options += ['--editor-workspace', str(args.editor_workspace)]
            root_option = '--config-root' if args.config_root else '--workspace'
            return subprocess.run([executable, '-B', str(ROOT / 'scripts/native_plugins.py'),
                                   '--host', args.host, '--source', str(args.native_plugin),
                                   root_option, str(root)] + options).returncode
        attach_parser = argparse.ArgumentParser(add_help=False)
        attach_parser.add_argument('--attach-assistant-folder', type=Path)
        attached, _ = attach_parser.parse_known_args(remaining)
        editor = args.editor_workspace or attached.attach_assistant_folder
        if args.editor_workspace and attached.attach_assistant_folder and args.editor_workspace.resolve() != attached.attach_assistant_folder.resolve():
            raise ValueError('活动 workspace 参数冲突')
        # Reuse the saved attachment on repeat install/check; never infer it from cwd.
        location = args.config_root or args.workspace
        record_path = location / '.industrial-agent/python-runtime.json'
        if not editor and args.host == 'copilot' and '--uninstall' not in remaining and record_path.is_file() and not record_path.is_symlink():
            saved = json.loads(record_path.read_text()).get('editor_workspace')
            if saved:
                editor = Path(saved)
        if args.host == 'copilot' and args.multi_root and not editor:
            raise ValueError('多根工作区接入未完成：请由宿主提供 --editor-workspace /活动.code-workspace；不能只检查安装文件后报告安装完成')
        if editor and args.host != 'copilot':
            raise ValueError('活动工作区自动接入仅适用于 GitHub Copilot')
        if editor and '--uninstall' not in remaining and not attached.attach_assistant_folder:
            remaining += ['--attach-assistant-folder', str(editor)]
        if args.config_root:
            attach = argparse.ArgumentParser(add_help=False)
            attach.add_argument('--attach-assistant-folder', type=Path)
            options, _ = attach.parse_known_args(remaining)
            if args.host != 'copilot' or not options.attach_assistant_folder:
                raise ValueError('--config-root 仅用于 Copilot 多根接入，需要 --attach-assistant-folder 指向活动工作区')
            from editor_workspace import Document
            workspace_file = options.attach_assistant_folder
            if workspace_file.is_symlink() or not workspace_file.is_file():
                raise ValueError('需要宿主确认的已保存活动 workspace 文件')
            data = Document(workspace_file.read_text(encoding='utf-8-sig')).data
            if not isinstance(data, dict) or not isinstance(data.get('folders'), list):
                raise ValueError('workspace 必须包含 folders 数组')
            root = args.config_root.absolute()
            if root.is_symlink():
                raise ValueError('专用配置目录不能是符号链接')
            # Validate the destination boundary even before the directory exists.
            project_root(root if root.exists() else root.parent)
            if root.name in {'.github', '.agents', '.codex', '.claude', '.codebuddy', 'node_modules'}:
                raise ValueError('专用配置目录不能直接指向宿主配置目录')
            if not root.exists():
                if '--check' in remaining or '--uninstall' in remaining:
                    raise ValueError('专用配置目录尚未安装；检查和卸载不会创建目录')
                if '--plan' in remaining:
                    print(json.dumps({'config_root': str(root), 'workspace_file': str(workspace_file.absolute()),
                                      'action': 'create one shared configuration directory; no per-project installs'}))
                    return 0
                # Check disabled settings and workspace format before creating anything.
                from editor_workspace import attach_assistant
                attach_assistant(workspace_file, root.parent, dry_run=True)
                root.mkdir()
            root = project_root(root)
        else:
            root = project_root(args.workspace)
        storage_root = root
        # A workspace folder must contain .github, not be .github itself.
        # Keep the business parent out of Explorer and keep all managed files in one root.
        native_install = bool(editor) or (args.host == 'copilot' and not args.config_root and
                                          (root / 'industrial-agent/.github/.industrial-entry.json').is_file())
        if native_install and not args.config_root:
            target = root / 'industrial-agent'
            if target.is_symlink():
                raise ValueError('助手配置根不能是符号链接')
            if target.exists() and not (target / '.github/.industrial-entry.json').is_file() and any(target.iterdir()):
                raise ValueError('industrial-agent 目录已有非受管内容，请用 --config-root 明确指定专用位置')
            if not target.exists():
                if '--check' in remaining or '--uninstall' in remaining:
                    raise ValueError('原生助手配置根尚未安装，请运行安装完成接入')
                if '--plan' in remaining:
                    print(json.dumps({'installation_root': str(target), 'native_discovery': True, 'editor_workspace': str(editor)}))
                    return 0
                from editor_workspace import attach_assistant
                attach_assistant(editor, root, dry_run=True, native_root=True)
                target.mkdir()
            root = project_root(target)
        if editor and '--uninstall' not in remaining:
            remaining.append('--native-workspace-root')
        if any(arg.split('=')[0] in ('--workspace-file', '--workspace-folder') for arg in remaining):
            raise ValueError('独立多根安装请使用已检测的解释器直接执行 initialize.py；前置脚本仅集中准备一套环境')
        if '--uninstall' in remaining:
            options = [arg for arg in remaining if arg != '--uninstall']
            return subprocess.run([sys.executable, '-B', str(ROOT / 'scripts/uninstall.py'),
                                   '--host', args.host, '--workspace', str(root)] + options).returncode
        executable = runtime(storage_root, readonly='--check' in remaining or '--plan' in remaining,
                             offline='--offline' in remaining)
        if demo_root:
            remaining += ['--business-root', str(demo_root)]
        result = subprocess.run([executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                 '--host', args.host, '--workspace', str(root)] + remaining)
        if result.returncode == 0 and editor and '--check' not in remaining and '--plan' not in remaining:
            verified = subprocess.run([executable, '-B', str(ROOT / 'scripts/initialize.py'),
                                       '--host', args.host, '--workspace', str(root), '--check',
                                       '--attach-assistant-folder', str(editor), '--native-workspace-root'])
            if verified.returncode:
                return verified.returncode
        if result.returncode == 0 and '--check' not in remaining and '--plan' not in remaining:
            # Stored outside skill trees; survives removal of the source download.
            record = storage_root / '.industrial-agent/python-runtime.json'
            if record.parent.is_symlink() or record.is_symlink():
                raise ValueError('环境记录路径为符号链接，未写入记录')
            record.parent.mkdir(parents=True, exist_ok=True)
            metadata = {'python': executable, 'version': probe(executable)['version'], 'installation_root': str(root)}
            if editor:
                metadata['editor_workspace'] = str(editor.resolve())
            record.write_text(json.dumps(metadata, indent=2) + '\n')
        if result.returncode == 0 and editor and '--plan' not in remaining:
            print('工作区接入检查通过：' + str(editor) + '；宿主实际加载仍需新会话验证', flush=True)
        return result.returncode
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        print('安装前置检查失败：' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())

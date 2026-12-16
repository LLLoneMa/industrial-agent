"""Build and register native packages without treating file checks as runtime discovery."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import plugin_recovery as recovery

HOSTS = ('copilot', 'codex', 'claude-code', 'workbuddy')
MARKER = '.industrial-native-plugin.json'


def write(path, text):
    recovery.ordinary(path)
    if path.exists() and not path.stat().st_mode & 0o222:
        raise PermissionError('配置不可写，未修改：' + str(path))
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        staged = Path(tmp) / 'file'
        staged.write_bytes(text.encode('utf-8'))
        staged.chmod(path.stat().st_mode & 0o777 if path.exists() and path.name != MARKER else 0o600)
        staged.replace(path)


def hashes(root):
    if any(p.is_symlink() for p in root.rglob('*')):
        raise ValueError('插件存在符号链接，保留原内容，不自动复制或卸载')
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.rglob('*')) if p.is_file() and p != root / MARKER and '__pycache__' not in p.parts}


def populate_native(host, destination, include_ui=False):
    from build import ROOT, IGNORE, core_ignore, copy_runtime, load_roles, skill_sources
    from host_instructions import agent_fields
    from conformance import frontmatter, load_manifest, validate_tree
    ROOT = ROOT.resolve()
    copy_runtime(destination, include_ui)
    for name, source in skill_sources().items():
        shutil.copytree(source, destination / 'skills' / name, ignore=core_ignore)
        entry = destination / 'skills' / name / 'SKILL.md'
        entry.write_text(entry.read_text().replace('../../agents/', '../../role-sources/'))
    manifest = load_manifest(ROOT / 'plugin.json')
    agent_dir = 'com.github.copilot/agents' if host == 'copilot' else 'agents'
    entries = {'industrial-agent': ('统一工业开发子代理：识别 HMI／RT 工程和资料，执行工业流程并协调四种专业职责。', ROOT / 'agents/industrial-agent.md')}
    entries.update({f'industrial-{name}': (item['description'], ROOT / 'agents' / f'{name}.md') for name, item in load_roles().items()})
    suffix = '.agent.md' if host == 'copilot' else '.md'
    remap = {str(source.relative_to(ROOT)): f'{agent_dir}/{name}{suffix}' for name, (_, source) in entries.items()}
    for name, (description, source) in entries.items():
        target = destination / agent_dir / (name + suffix)
        def link(match):
            relative = match.group(1)
            if ':' in relative or relative.startswith('#'):
                return match.group()
            resource, separator, anchor = relative.partition('#')
            canonical = str((source.parent / resource).resolve().relative_to(ROOT))
            mapped = destination / remap.get(canonical, canonical)
            return '](' + os.path.relpath(mapped, target.parent).replace(os.sep, '/') + (separator + anchor if separator else '') + ')'
        body = re.sub(r'\]\(([^)]+)\)', link, source.read_text())
        fields = agent_fields(host, name)
        write(target, frontmatter(name, description, **fields) + body)
        if host == 'codex':
            # Codex plugins don't promise agent registration: project TOML is an explicit bridge.
            config = {'name': name, 'description': description,
                      'developer_instructions': '先定位已安装 industrial-agent 插件根，按其中 skills/industrial-development/SKILL.md 执行。\n' + body}
            write(destination / '.codex/agents' / f'{name}.toml', ''.join(f'{key} = {json.dumps(value, ensure_ascii=False)}\n' for key, value in config.items()))
    identity = {key: value for key, value in manifest.items() if key != '$schema'}
    if host == 'claude-code':
        (destination / 'plugin.json').unlink()
        write(destination / '.claude-plugin/plugin.json', json.dumps(identity, ensure_ascii=False, indent=2) + '\n')
    elif host == 'workbuddy':
        (destination / 'plugin.json').unlink()
        for marker in ('.codebuddy-plugin', '.workbuddy-plugin'):
            write(destination / marker / 'plugin.json', json.dumps(identity, ensure_ascii=False, indent=2) + '\n')
    # Runtime source used only for optional project compatibility installation.
    shutil.copytree(ROOT / 'agents', destination / 'role-sources', ignore=IGNORE)
    validate_native(host, destination)


def validate_native(host, root):
    from conformance import load_manifest, validate_tree, yaml, UniqueSafeLoader
    validate_tree(root)
    manifest_path = root / {'claude-code': '.claude-plugin/plugin.json', 'workbuddy': '.codebuddy-plugin/plugin.json'}.get(host, 'plugin.json')
    metadata = load_manifest(manifest_path) if host in ('copilot', 'codex') else json.loads(manifest_path.read_text())
    if metadata.get('name') != 'industrial-agent':
        raise ValueError('插件身份不匹配')
    folder = root / ('com.github.copilot/agents' if host == 'copilot' else 'agents')
    expected = {'industrial-agent', 'industrial-process-requirements-lead', 'industrial-it-engineer', 'industrial-ot-engineer', 'industrial-test-engineer'}
    found = set()
    for path in folder.glob('*.md'):
        parts = path.read_text().split('---', 2)
        if len(parts) != 3 or parts[0] or not parts[2].strip():
            raise ValueError('原生 Agent 缺少有效声明：' + str(path))
        header = yaml.load(parts[1], Loader=UniqueSafeLoader)
        if not isinstance(header, dict) or not header.get('description'):
            raise ValueError('原生 Agent 缺少描述')
        if header.get('name') in found:
            raise ValueError('原生 Agent 重名')
        found.add(header.get('name'))
        if host == 'copilot':
            if header.get('disable-model-invocation', False) is not False:
                raise ValueError('Copilot Agent 已禁止子代理调用')
            if header.get('user-invocable', True) is not (header.get('name') == 'industrial-agent'):
                raise ValueError('Copilot 应仅主入口对用户可见，四角色须为内部可委派')
    if found != expected:
        raise ValueError('统一入口和四角色原生声明不完整')
    if not (root / 'skills/industrial-development/SKILL.md').is_file():
        raise ValueError('缺少工业开发入口技能')


def merged_json(path, additions):
    from editor_workspace import Document
    if path.is_symlink():
        raise ValueError('保留符号链接配置：' + str(path))
    original = path.read_bytes().decode('utf-8-sig') if path.exists() else '{}\n'
    text = original
    for keys, value in additions:
        data = Document(text).data
        for depth, key in enumerate(keys):
            if not isinstance(data, dict):
                raise ValueError('设置不是对象：' + '.'.join(keys[:depth]))
            if key not in data:
                fragment = json.dumps(key) + ': ' + json.dumps(value if depth == len(keys)-1 else {}, ensure_ascii=False)
                text = Document(text).append(list(keys[:depth]), fragment)
                data = Document(text).data
                for part in keys[:depth+1]:
                    data = data[part]
            else:
                data = data[key]
            if depth == len(keys)-1 and data != value and isinstance(data, list) and isinstance(value, list):
                for item in value:
                    found = next((old for old in data if isinstance(old, dict) and old.get('name') == item.get('name')), None)
                    if found is None:
                        text = Document(text).append(list(keys), json.dumps(item, ensure_ascii=False))
                    elif found != item:
                        raise ValueError('保留已有同名插件来源：' + item['name'])
                continue
            if depth == len(keys)-1 and data != value:
                raise ValueError('保留已有冲突／禁用设置：' + '.'.join(keys))
    return original, text


def prepare_registration(host, workspace, plugin, editor=None):
    from editor_workspace import Document
    changes = []
    def merge(path, additions):
        if path != editor and not path.resolve().is_relative_to(workspace):
            raise ValueError('注册配置路径越界：' + str(path))
        old, new = merged_json(path, additions)
        changes.append((path, old, new))
    market = 'industrial-agent-local'
    if host == 'copilot':
        config = editor if editor else workspace / '.vscode/settings.json'
        prefix = ('settings',) if editor else ()
        if editor and not editor.is_file():
            raise ValueError('活动 workspace 文件不存在')
        data = Document(config.read_text(encoding='utf-8-sig')).data if config.exists() else {}
        settings = data.get('settings', {}) if editor else data
        if settings.get('chat.plugins.enabled') is False:
            raise ValueError('用户已禁用插件，不自动更改')
        merge(config, [(prefix + ('chat.pluginLocations', str(plugin)), True)])
    elif host == 'codex':
        marketplace = workspace / '.agents/plugins/marketplace.json'
        if marketplace.is_file():
            market = Document(marketplace.read_text()).data.get('name', market)
        item = {'name': 'industrial-agent', 'source': {'source': 'local', 'path': './industrial-agent'},
                'policy': {'installation': 'AVAILABLE', 'authentication': 'ON_INSTALL'}, 'category': 'Productivity'}
        merge(marketplace, [(('name',), market), (('plugins',), [item])])
        import tomllib
        config = workspace / '.codex/config.toml'
        if config.is_symlink() or not config.resolve().is_relative_to(workspace):
            raise ValueError('保留符号链接 Codex 配置')
        old = config.read_bytes().decode('utf-8-sig') if config.exists() else ''
        data = tomllib.loads(old)
        key = 'industrial-agent@' + market
        existing = data.get('plugins', {}).get(key)
        if existing is not None and existing.get('enabled') is not True:
            raise ValueError('用户已禁用／定制该插件，不自动更改')
        new = old if existing else old + '\n[plugins.' + json.dumps(key) + ']\nenabled = true\n'
        changes.append((config, old, new))
    else:
        marker = '.claude-plugin' if host == 'claude-code' else '.codebuddy-plugin'
        index = workspace / marker / 'marketplace.json'
        if index.is_file():
            market = Document(index.read_text()).data.get('name', market)
        merge(index, [(('name',), market), (('owner',), {'name': 'Industrial Agent'}),
                      (('plugins',), [{'name': 'industrial-agent', 'source': './industrial-agent'}])])
        settings = workspace / ('.claude' if host == 'claude-code' else '.codebuddy') / 'settings.local.json'
        merge(settings, [(('extraKnownMarketplaces', market, 'source'), {'source': 'directory', 'path': str(workspace)}),
                         (('enabledPlugins', 'industrial-agent@' + market), True)])
    # Preserve the original UTF-8 BOM and line endings while the plugin is installed.
    for index, (path, old, new) in enumerate(changes):
        if old != new and path.exists():
            if '\r\n' in old:
                new = new.replace('\r\n', '\n').replace('\n', '\r\n')
            if path.read_bytes().startswith(b'\xef\xbb\xbf'):
                new = '\ufeff' + new
            changes[index] = (path, old, new)
    return changes


def codex_bridges(workspace, plugin):
    import tomllib
    outputs = []
    for source in (plugin / '.codex/agents').glob('*.toml'):
        data = tomllib.loads(source.read_text())
        # The bridge has an absolute, verified resource root; regenerate after moving the project.
        data['developer_instructions'] = ('插件根目录：' + str(plugin) + '\n先读取并遵循角色定义：' + str(plugin / 'agents' / (source.stem + '.md')) + '\n再按需读取工业入口：' + str(plugin / 'skills/industrial-development/SKILL.md') + '\n运行时读取业务 docs，不将插件缓存当作业务工程。')
        text = ''.join(f'{key} = {json.dumps(value, ensure_ascii=False)}\n' for key, value in data.items())
        outputs.append((workspace / '.codex/agents' / source.name, text))
    if len(outputs) != 5:
        raise ValueError('Codex 原生角色桥接不完整')
    return outputs


def copilot_install_request(source, workspace, editor=None, plan=False, check=False, uninstall=False, update=False, business=None):
    """Offer the host's native installer; never impersonate it with a settings write."""
    if editor and not editor.is_file():
        raise ValueError('活动工作区文件不存在')
    manifest = json.loads((source / 'plugin.json').read_text())
    if manifest.get('name') != 'industrial-agent' or not (source / 'com.github.copilot/agents/industrial-agent.agent.md').is_file():
        raise ValueError('来源缺少 Copilot 原生插件清单或统一入口')
    action = 'uninstall' if uninstall else 'update' if update else 'install'
    print(json.dumps({'host': 'copilot', 'mode': 'host-native-install', 'source': str(source),
                      'workspace': str(editor or workspace), 'action': action,
                      'host_command': 'Chat: Install Plugin from Source' if action == 'install' else 'Agent Customizations > Plugins',
                      'scope': 'Workspace', 'source_layout_checked': True,
                      'host_installed': 'not_verified', 'runtime_verified': False}, ensure_ascii=False))
    if check:
        print('仅确认来源具备原生插件入口；宿主安装、启用、Agent／Skill 发现与子代理调用均未验证。')
        return 0
    if plan:
        print('预览：通过宿主原生插件管理器安装，不写 chat.pluginLocations 或 folders。')
        return 0
    if uninstall or update:
        print('待宿主操作：在 Agent Customizations → Plugins 中选择 industrial-agent，由宿主执行' + ('卸载' if uninstall else '更新') + '；不手工修改安装缓存。')
        return 2
    if business:
        from project_docs import source_inbox
        print('客户资料入口：' + str(source_inbox(business, create=True)))
    print('待宿主操作：在 Agent Customizations → Plugins → Workspace → + 输入上述 source，或通过宿主可用命令发起。仅含核心的发布仓库 URL 也可作为来源。遵循宿主信任确认；未在宿主确认前不能报告安装完成。')
    return 2


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', required=True, choices=HOSTS)
    parser.add_argument('--source', type=Path, required=True)
    roots = parser.add_mutually_exclusive_group(required=True)
    roots.add_argument('--workspace', type=Path)
    roots.add_argument('--config-root', type=Path, help='专用注册目录，与业务根分开')
    parser.add_argument('--business-root', type=Path, help='实际 Demo 的根目录，可与注册配置根不同')
    parser.add_argument('--editor-workspace', type=Path)
    parser.add_argument('--plan', action='store_true')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--update', action='store_true')
    parser.add_argument('--uninstall', action='store_true')
    parser.add_argument('--workbuddy-api-url', help='宿主明确提供且确认属于当前桌面会话的 HTTP API 地址；不扫描端口')
    parser.add_argument('--workbuddy-token-env', help='已有授权环境变量名；不传令牌值、不读取私有凭据文件')
    parser.add_argument('--development-register', action='store_true', help='仅 Copilot 开发调试：显式写 chat.pluginLocations；不是宿主原生安装')
    parser.add_argument('--recovery-status', action='store_true', help='仅输出中断安装状态及路径，不输出配置正文')
    parser.add_argument('--recover', action='store_true', help='恢复当前配置根的中断安装/更新/卸载，保留客户后续修改')
    args = parser.parse_args(argv)
    lock = None
    transaction_started = False
    allowed = set()
    try:
        if (args.workbuddy_api_url or args.workbuddy_token_env) and args.host != 'workbuddy':
            raise ValueError('WorkBuddy 运行时参数不能用于其他宿主')
        if args.workbuddy_token_env and not args.workbuddy_api_url:
            raise ValueError('授权环境变量需要明确运行时 URL')
        if args.workbuddy_api_url and (args.plan or args.update or args.uninstall):
            raise ValueError('运行时安装适配仅支持首次安装／查询；计划不连接宿主，更新卸载用原生管理器')
        workspace = (args.workspace or args.config_root).resolve()
        if args.editor_workspace:
            args.editor_workspace = args.editor_workspace.resolve()
            if args.host != 'copilot':
                raise ValueError('--editor-workspace 仅用于 Copilot 当前工作区')
        if not workspace.is_dir() or workspace == Path(workspace.anchor) or workspace.name in ('.github', '.claude', '.codex', '.codebuddy'):
            raise ValueError('需要明确的业务／工作区配置根')
        allowed = {workspace / name for name in ('.vscode/settings.json', '.agents/plugins/marketplace.json',
                   '.codex/config.toml', '.claude-plugin/marketplace.json', '.claude/settings.local.json',
                   '.codebuddy-plugin/marketplace.json', '.codebuddy/settings.local.json')}
        if args.editor_workspace:
            allowed.add(args.editor_workspace)
        if args.recovery_status or args.recover:
            if any((args.plan, args.check, args.update, args.uninstall, args.workbuddy_api_url)) or (args.recovery_status and args.recover):
                raise ValueError('恢复/状态查询应单独执行')
            if args.recovery_status:
                print(json.dumps(recovery.status(workspace, allowed), ensure_ascii=False, indent=2))
                return 0
            lock = recovery.locked(workspace); lock.__enter__()
            report = recovery.restore(workspace, args.host, allowed, hashes, MARKER)
            print(json.dumps(report, ensure_ascii=False, indent=2))
            return int(report['status'] == 'conflict')
        if not (args.plan or args.check) and (args.host != 'copilot' or args.development_register):
            if not args.uninstall:
                validate_native(args.host, args.source.resolve())
            lock = recovery.locked(workspace); lock.__enter__()
        recovery.assert_ready(workspace)
        source = args.source.resolve()
        if args.development_register and args.host != 'copilot':
            raise ValueError('--development-register 仅用于 Copilot 开发调试')
        demo_root = args.business_root or (args.workspace if not args.editor_workspace else None)
        if args.host == 'copilot' and not args.development_register:
            return copilot_install_request(source, workspace, args.editor_workspace, args.plan, args.check, args.uninstall, args.update, demo_root)
        target = workspace / 'industrial-agent'
        if target.is_symlink() or (source == target and not (args.check or args.uninstall)):
            raise ValueError('插件目标不能是符号链接或临时来源本身')
        marker = target / MARKER
        previous = json.loads(marker.read_text()) if marker.is_file() and not marker.is_symlink() else None
        if target.exists() and (not previous or previous.get('host') != args.host or previous.get('files') != hashes(target)):
            raise ValueError('插件目标已有非受管内容或本地修改，保留并报告：' + str(target))
        if args.uninstall:
            if not previous:
                raise ValueError('没有原生插件安装记录，不删除未知目录')
            allowed = {workspace / '.vscode/settings.json', workspace / '.agents/plugins/marketplace.json', workspace / '.codex/config.toml', workspace / '.claude-plugin/marketplace.json', workspace / '.claude/settings.local.json', workspace / '.codebuddy-plugin/marketplace.json', workspace / '.codebuddy/settings.local.json'}
            if args.editor_workspace:
                allowed.add(args.editor_workspace.resolve())
            for item in previous.get('registrations', []):
                path = Path(item['path'])
                if path.resolve() not in allowed:
                    raise ValueError('需要显式指定原活动工作区，或注册路径越界：' + str(path))
                if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != item['sha256']:
                    raise ValueError('注册配置已变化，保留插件并说明人工处理：' + str(path))
            for relative, digest in previous.get('bridges', {}).items():
                path = workspace / relative
                if (path.parent != workspace / '.codex/agents' or path.resolve() != path
                        or path.suffix != '.toml'):
                    raise ValueError('桥接路径越界')
                if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                    raise ValueError('子代理桥接已变化，保留插件：' + str(path))
            if args.plan:
                print('卸载预览：仅移除未修改的原生插件、注册配置和受管桥接；保留业务 docs 与源码')
                return 0
            changes_to_restore = {Path(item['path']): item['original'].encode() if item['existed'] else None
                                  for item in previous.get('registrations', [])}
            changes_to_restore.update({workspace / name: None for name in previous.get('bridges', {})})
            changes_to_restore[marker] = None
            rollback = workspace / ('.industrial-previous-' + uuid.uuid4().hex)
            recovery.begin(workspace, args.host, rollback, None, previous, changes_to_restore, MARKER)
            transaction_started = True
            target.rename(rollback)
            recovery.sync_dir(workspace)
            for path, content in changes_to_restore.items():
                if path == marker:
                    continue
                recovery.check_current(workspace, path)
                if content is None:
                    path.unlink()
                else:
                    write(path, content.decode())
            recovery.finish(workspace, 'committed')
            transaction_started = False
            shutil.rmtree(rollback)
            print('原生插件已卸载；业务 docs、源码及运行环境保留，宿主新会话核对退出。')
            return 0
        if args.check:
            source = target
        # Validate package resources and identity before registration.
        if args.plan or args.check:
            validate_native(args.host, source)
        changes = prepare_registration(args.host, workspace, target, args.editor_workspace)
        bridges = codex_bridges(workspace, target if args.check else source) if args.host == 'codex' else []
        # Bridge rendering must always reference the final plugin root.
        if args.host == 'codex' and not args.check:
            bridges = [(path, text.replace(str(source), str(target))) for path, text in bridges]
        owned_bridges = previous.get('bridges', {}) if previous else {}
        for path, text in bridges:
            if path.resolve() != path or path.is_symlink() or (path.exists() and path.read_text() != text and hashlib.sha256(path.read_bytes()).hexdigest() != owned_bridges.get(str(path.relative_to(workspace)))):
                raise ValueError('原生角色桥接存在用户修改：' + str(path))
        if args.check:
            if not previous or previous.get('files') != hashes(target):
                raise ValueError('插件文件缺失或已变化')
            if any(old != new for _, old, new in changes):
                raise ValueError('插件注册／启用配置缺失')
            if any(not path.is_file() or path.read_text() != text for path, text in bridges):
                raise ValueError('子代理桥接缺失')
            if args.host == 'workbuddy' and args.workbuddy_api_url:
                from host_installation import WorkBuddyRuntime
                version = json.loads((target / '.codebuddy-plugin/plugin.json').read_text()).get('version')
                print(json.dumps(WorkBuddyRuntime(args.workbuddy_api_url, args.workbuddy_token_env).install_and_verify(workspace, check=True, expected_version=version), ensure_ascii=False))
                return 0
            print('PASS: ' + ('Copilot 开发注册配置' if args.development_register else '插件文件、注册启用配置及适用的角色桥接') + '；宿主原生安装和实际子代理调用未验证')
            return 0
        if args.plan:
            print(json.dumps({'host': args.host, 'plugin': str(target), 'registration': [str(path) for path, _, _ in changes],
                              'bridge_agents': [str(path) for path, _ in bridges], 'runtime_verified': False}, ensure_ascii=False))
            return 0
        if demo_root:
            from project_docs import source_inbox
            source_inbox(demo_root)
        incoming = hashes(source)
        if previous and previous['files'] != incoming and not args.update:
            raise ValueError('插件版本变化，请显式 --update；不自动升级')
        # A matching bridge may predate this installation. Never claim it on a later update.
        bridges = [(path, text) for path, text in bridges
                   if not path.exists() or str(path.relative_to(workspace)) in owned_bridges]
        # Preflight every destination and keep rollback data until all writes finish.
        registrations = list(previous.get('registrations', [])) if previous else []
        snapshots = {}
        for path, old, new in changes:
            if path.with_name(path.name + '.industrial-plugin.bak').is_symlink():
                raise ValueError('配置备份为符号链接')
            legacy = path.with_name(path.name + '.industrial-plugin.bak')
            if legacy.exists():
                mode = legacy.stat().st_mode & 0o777
                warning = '，宽于仅当前用户访问' if mode & 0o077 else ''
                print(f'保留旧配置备份：{legacy}，权限 {mode:04o}{warning}；旧副本未删除或采用，请按保密要求核实访问权限。', file=sys.stderr)
            if old != new and path.exists() and not path.stat().st_mode & 0o222:
                raise PermissionError('配置不可写，未修改：' + str(path))
            snapshots[path] = path.read_bytes() if path.exists() else None
            current = snapshots[path].decode('utf-8-sig') if snapshots[path] is not None else '{}\n' if path.suffix == '.json' else ''
            if current != old:
                raise ValueError('配置被其他操作修改：' + str(path))
            if not any(item['path'] == str(path) for item in registrations) and old != new:
                original = snapshots[path].decode('utf-8') if snapshots[path] is not None else old
                registrations.append({'path': str(path), 'existed': path.exists(), 'original': original, 'sha256': hashlib.sha256(new.encode()).hexdigest()})
        for path, text in bridges:
            snapshots[path] = path.read_bytes() if path.exists() else None
        receipt_text = json.dumps({'host': args.host, 'mode': 'development-registration' if args.development_register else 'native-registration-config', 'files': incoming, 'host_installed': 'not_verified', 'invocation_verified': False, 'registrations': registrations, 'bridges': {str(path.relative_to(workspace)): hashlib.sha256(text.encode()).hexdigest() for path, text in bridges}}, indent=2) + '\n'
        outputs = {path: new.encode() for path, old, new in changes if old != new}
        outputs.update({path: text.encode() for path, text in bridges})
        outputs[marker] = receipt_text.encode()
        print('正在准备 industrial-agent 原生插件', flush=True)
        with tempfile.TemporaryDirectory(dir=workspace) as temporary:
            # A second failure during recovery must not let temporary cleanup discard the old install.
            rollback = workspace / ('.industrial-previous-' + Path(temporary).name)
            if rollback.exists() or rollback.is_symlink():
                raise ValueError('恢复路径已被占用，保留原安装')
            recovery.begin(workspace, args.host, rollback, incoming, previous, outputs, MARKER)
            transaction_started = True
            replaced = not previous or previous['files'] != incoming
            if replaced:
                staged = Path(temporary) / 'plugin'
                shutil.copytree(source, staged, ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
                (staged / MARKER).unlink(missing_ok=True)
                if hashes(staged) != incoming or (previous and hashes(target) != previous['files']):
                    raise ValueError('复制期间插件内容已变化，保留原安装')
                if target.exists():
                    target.rename(rollback)
                try:
                    staged.rename(target)
                except OSError:
                    if rollback.exists():
                        rollback.rename(target)
                    raise
            for path, old, new in changes:
                if old != new:
                    # The owner-only receipt already holds the exact rollback bytes.
                    # Never duplicate them next to potentially tracked settings.
                    recovery.check_current(workspace, path)
                    write(path, new)
            for path, text in bridges:
                recovery.check_current(workspace, path)
                write(path, text)
            write(marker, receipt_text)
            if replaced and previous and rollback.exists():
                if hashes(rollback) != previous['files'] or json.loads((rollback / MARKER).read_text()) != previous:
                    raise ValueError('原安装在更新期间出现新改动，已保留：' + str(rollback))
            recovery.finish(workspace, 'committed')
            transaction_started = False
            if replaced and previous and rollback.exists():
                shutil.rmtree(rollback)
        if demo_root:
            print('客户资料入口：' + str(source_inbox(demo_root, create=True)))
        if args.host == 'workbuddy' and args.workbuddy_api_url:
            from host_installation import WorkBuddyRuntime
            version = json.loads((target / '.codebuddy-plugin/plugin.json').read_text()).get('version')
            report = WorkBuddyRuntime(args.workbuddy_api_url, args.workbuddy_token_env).install_and_verify(workspace, expected_version=version)
            print(json.dumps(report, ensure_ascii=False))
            print('宿主安装／启用已查询确认；仍需当前会话核对组件并实际调用统一子代理。')
            return 2
        if args.host == 'codex':
            from urllib.parse import urlencode
            print('打开当前 Codex 插件详情并确认安装：codex://plugins/?' + urlencode({'marketplacePath': str(workspace / '.agents/plugins/marketplace.json')}))
        print(('Copilot 开发注册完成（不是宿主原生安装）；' if args.development_register else '插件接入配置完成；') + '待宿主完成原生安装、组件发现及子代理调用；业务 docs 未修改。')
        return 2 if args.host in ('codex', 'workbuddy') else 0
    except (OSError, ValueError, KeyError) as error:
        if transaction_started:
            try:
                report = recovery.restore(workspace, args.host, allowed, hashes, MARKER)
                print(json.dumps(report, ensure_ascii=False), file=sys.stderr)
            except (OSError, ValueError, KeyError) as restore_error:
                print('安装恢复尚未完成，保留记录与旧安装：' + str(restore_error), file=sys.stderr)
        print('原生插件接入失败：' + str(error), file=sys.stderr)
        return 1
    finally:
        if lock is not None:
            lock.__exit__(None, None, None)


if __name__ == '__main__':
    sys.exit(main())

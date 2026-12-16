"""Install bundled and pinned external skills with visible, per-skill progress."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import sys
import tempfile
import zipfile
from conformance import validate_tree, validate_skill
from skill_registry import load_registry, download_archive, materialize, tree_digest

ROOT = Path(__file__).resolve().parents[1]
# Receipt ownership IDs remain stable across the public industrial-agent rename.
RECEIPT = '.industrial-skill.json'
from host_instructions import HOST_PATHS


def emit(event, **values):
    record = {'event': event, **values}
    if JSON_EVENTS:
        print(json.dumps(record, ensure_ascii=False), flush=True)
    else:
        labels = {'workspace': '目标项目根目录', 'check': '检查技能', 'available': '技能可用', 'missing': '缺少技能', 'bootstrap': '助手入口已接入', 'agents': '原生角色文件已准备', 'verified': '宿主文件检查通过', 'plan': '安装计划', 'planned': '计划安装', 'start': '正在安装', 'installed': '安装成功', 'skipped': '已安装，跳过',
                  'failed': '安装失败', 'summary': '初始化结果', 'ready': '后续步骤'}
        print(f'[{labels[event]}] ' + ' '.join(f'{key}={value}' for key, value in values.items()), flush=True)


JSON_EVENTS = False


def owned_identity(source, context_digest):
    return {'kind': 'owned', 'source_sha256': tree_digest(source), 'context_sha256': context_digest}


def external_identity(item):
    return {'kind': 'github', 'repository': item['repository'], 'revision': item['revision'],
            'skill_sha256': item['skill_sha256'], 'definition_sha256': hashlib.sha256(
                json.dumps(item, sort_keys=True).encode()).hexdigest()}


def install_one(name, identity, destination, prepare, update=False):
    target = destination / name
    existing = target.exists() or target.is_symlink()
    if existing:
        if target.is_symlink() or not target.is_dir() or not (target / RECEIPT).is_file():
            raise ValueError('同名目录不由本安装器管理，保留原文件；请选择另一目标或手动合并')
        receipt = json.loads((target / RECEIPT).read_text())
        if receipt.get('installer') != 'industrial-ai-assistant' or receipt.get('tree_sha256') != tree_digest(target):
            raise ValueError('已安装目录存在本地修改或无效记录，保留原文件')
        if receipt.get('source') == identity:
            return 'skipped'
        if not update:
            raise ValueError('来源版本已变化；使用 --update 更新未被本地修改的受管技能')
    with tempfile.TemporaryDirectory(prefix='.industrial-install-', dir=destination) as temporary:
        stage = Path(temporary) / name
        prepare(stage)
        validate_tree(stage)
        receipt = {'installer': 'industrial-ai-assistant', 'source': identity, 'tree_sha256': tree_digest(stage)}
        (stage / RECEIPT).write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
        backup = Path(temporary) / 'previous'
        if existing:
            target.rename(backup)
        try:
            stage.rename(target)
        except OSError:
            if backup.exists():
                backup.rename(target)
            raise
    return 'installed'


def initialize(destination, selected=None, plan=False, offline=False, update=False, cache=None, on_demand=False):
    from build import skill_sources, bundle_skill
    core = skill_sources()
    external = {item['name']: item for item in load_registry(ROOT / 'skills.json')}
    names = list(dict.fromkeys([*core, *external])) if selected is None else list(dict.fromkeys(selected))
    unknown = set(names) - core.keys() - external.keys()
    if unknown:
        raise ValueError('unknown skills: ' + ', '.join(sorted(unknown)))
    destination = Path(destination).absolute()
    if destination.is_symlink():
        raise ValueError('技能目标目录不能是符号链接')
    destination = destination.resolve()
    if destination == ROOT / 'skills' or destination.is_relative_to(ROOT / 'skills'):
        raise ValueError('不能将已安装技能写入本仓库的 skills 源码目录')
    emit('plan', count=len(names), destination=str(destination), mode='plan' if plan else 'install')
    if not plan:
        destination.mkdir(parents=True, exist_ok=True)
    # Keep mutable cache outside installed skill trees so receipts remain stable.
    cache = Path(cache) if cache else destination.parent / '.industrial-agent-cache' / 'downloads'
    context = hashlib.sha256()
    for folder in ('references', 'agents', 'scripts', 'skills'):
        context.update(tree_digest(ROOT / folder).encode())
    for name in ('roles.json', 'skills.json', 'plugin.json', 'requirements-dev.txt'):
        context.update((ROOT / name).read_bytes())
    results = []
    for index, name in enumerate(names, 1):
        identity = owned_identity(core[name], context.hexdigest()) if name in core else external_identity(external[name])
        if name in core and external.get(name, {}).get('bundled'):
            identity = {'kind': 'bundled-third-party', 'source_sha256': tree_digest(core[name]),
                        'upstream': external_identity(external[name])}
        emit('planned' if plan else 'start', progress=f'{index}/{len(names)}', skill=name, source=identity['kind'])
        if plan:
            results.append({'skill': name, 'status': 'planned'})
            continue
        try:
            target = destination / name
            if name in external and not update and (target.exists() or target.is_symlink()):
                # Reuse a readable external skill without adopting user files into our receipt.
                if not (target / RECEIPT).is_file():
                    if validate_skill(target / 'SKILL.md', allow_host_metadata=True)['name'] != name:
                        raise ValueError('已有技能名称不匹配，保留原目录')
                    validate_tree(target, host_skill=True)
                    origin = skill_origin(target, external)
                    results.append({'skill': name, 'status': 'skipped', 'reused': True,
                                    'path': origin['path'], 'source': origin})
                    emit('skipped', skill=name, path=origin['path'], message='复用已有外部技能，不接管所有权')
                    continue
            def prepare(stage):
                if name in core:
                    bundle_skill(core[name], stage)
                else:
                    item = external[name]
                    archive = cache / (item['repository'].replace('/', '--') + '-' + item['revision'] + '.zip')
                    if offline and not archive.is_file():
                        raise ValueError('离线缓存不存在；未访问网络')
                    archive = download_archive(item, cache)
                    materialize(item, archive, stage)
            status = install_one(name, identity, destination, prepare, update)
            results.append({'skill': name, 'status': status})
            emit(status, skill=name)
        except (ValueError, OSError, RuntimeError, zipfile.BadZipFile) as error:
            results.append({'skill': name, 'status': 'failed', 'reason': str(error)})
            emit('failed', skill=name, reason=str(error))
    failed = sum(item['status'] == 'failed' for item in results)
    emit('summary', installed=sum(item['status'] == 'installed' for item in results),
         skipped=sum(item['status'] == 'skipped' for item in results), failed=failed,
         planned=sum(item['status'] == 'planned' for item in results))
    emit('ready', message='安装计划未写入文件' if plan else
         ('技能文件已准备好，可读取后继续原任务；宿主原生发现另行验证' if on_demand else
          '文件已安装；按宿主支持确认原生发现。可读取 SKILL.md 使用指导，不自动注册钩子或运行第三方脚本。'))
    return results



def discovery_roots(destination, host=None, workspace=None, search_dirs=()):
    """Explicit host-known roots, project/user skills, then our install/source fallback."""
    roots = list(search_dirs)
    if host == 'cline':
        roots.append(Path.home() / '.cline/skills')
        if workspace:
            roots.extend(Path(workspace) / folder for folder in
                         ('.cline/skills', '.clinerules/skills', '.claude/skills'))
    if workspace and host in HOST_PATHS:
        current = Path(workspace).resolve()
        # Only walk the supplied project; stop at the Git boundary.
        while True:
            roots.append(current / HOST_PATHS[host])
            if (current / '.git').exists() or current == current.parent:
                break
            current = current.parent
    if host in HOST_PATHS:
        home = Path.home()
        roots.extend({'codex': [home / '.agents/skills', home / '.codex/skills'],
                      'claude-code': [home / '.claude/skills'],
                      'copilot': [home / '.copilot/skills', home / '.agents/skills'],
                      'workbuddy': [home / '.codebuddy/skills', home / '.workbuddy/skills']}[host])
    roots.extend([destination, ROOT / 'skills'])
    return list(dict.fromkeys(Path(root).absolute() for root in roots))


def assistant_copy(candidate):
    """Keep our bundled/managed fallback behind independent host installations."""
    if candidate.parent.resolve() == (ROOT / 'skills').resolve():
        return True
    marker = candidate / RECEIPT
    try:
        if marker.is_file() and json.loads(marker.read_text()).get('installer') == 'industrial-ai-assistant':
            return True
        manifest = candidate.parent.parent / 'plugin.json'
        if candidate.parent.name == 'skills' and manifest.is_file():
            return json.loads(manifest.read_text()).get('name') == 'industrial-agent'
    except (OSError, ValueError, AttributeError):
        pass
    return False


def skill_origin(candidate, registry):
    """Report paths and recorded provenance; don't invent versions for user skills."""
    name = candidate.name
    marker = candidate / RECEIPT
    provenance = candidate / 'provenance.json'
    origin = {'path': str((candidate / 'SKILL.md').resolve()), 'kind': 'existing'}
    if candidate.parent.resolve() == (ROOT / 'skills').resolve():
        origin['kind'] = 'bundled-third-party' if registry.get(name, {}).get('bundled') else 'bundled-own'
    if provenance.is_file():
        data = json.loads(provenance.read_text())
        if isinstance(data, dict):
            origin['recorded_provenance'] = {key: data[key] for key in ('repository', 'commit', 'source_path') if key in data}
    elif marker.is_file():
        data = json.loads(marker.read_text())
        if isinstance(data, dict) and isinstance(data.get('source'), dict):
            origin['recorded_provenance'] = {key: data['source'][key] for key in ('kind', 'repository', 'revision', 'skill_sha256') if key in data['source']}
    return origin


def ensure_skills(destination, selected, host=None, workspace=None, search_dirs=(),
                  offline=False, cache=None, skill_paths=None):
    from build import skill_sources
    if not selected:
        raise ValueError('--ensure requires at least one --skill')
    registry = {item['name']: item for item in load_registry(ROOT / 'skills.json')}
    known = set(skill_sources()) | registry.keys()
    names = list(dict.fromkeys(selected))
    if set(names) - known:
        raise ValueError('unknown skills: ' + ', '.join(sorted(set(names) - known)))
    specified = skill_paths or {}
    if set(specified) - set(names):
        raise ValueError('--skill-path must match a selected --skill')
    roots = discovery_roots(destination, host, workspace, search_dirs)
    results = []
    for name in names:
        emit('check', skill=name)
        if name in specified:
            exact = Path(specified[name]).expanduser().absolute()
            candidate = exact.parent if exact.name == 'SKILL.md' else exact
            candidates = [candidate]
        else:
            candidates = list(dict.fromkeys(root / name for root in roots
                                           if (root / name).exists() or (root / name).is_symlink()))
            candidates.sort(key=assistant_copy)
        failures = []
        result = None
        for candidate in candidates:
            try:
                host_copy = not assistant_copy(candidate)
                metadata = validate_skill(candidate / 'SKILL.md', allow_host_metadata=host_copy)
                if metadata['name'] != name:
                    raise ValueError('技能名称与请求不一致')
                source_root = ROOT.resolve()
                if candidate.parent.resolve() == (ROOT / 'skills').resolve() and not registry.get(name, {}).get('bundled'):
                    validate_tree(source_root, exclude=('.git', '.venv', '.cache', 'local-tests', 'dist', 'output',
                                  '__pycache__', '.industrial-agent', '.industrial-agent-cache'))
                elif (candidate.parent.name == 'skills'
                      and (candidate.parent.parent / 'plugin.json').is_file()
                      and (candidate.parent.parent / 'references').is_dir()
                      and not registry.get(name, {}).get('bundled')):
                    from conformance import load_manifest
                    load_manifest(candidate.parent.parent / 'plugin.json')
                    validate_tree(candidate.parent.parent)
                else:
                    validate_tree(candidate, host_skill=host_copy)
                origin = skill_origin(candidate, registry)
                alternatives = [str((path / 'SKILL.md').resolve()) for path in candidates
                                if path.resolve() != candidate.resolve()]
                result = {'skill': name, 'status': 'available', 'path': origin['path'],
                          'source': origin, 'selection': 'user-specified' if name in specified else 'existing-before-bundled',
                          'alternatives': alternatives, 'rejected_sources': failures,
                          'discovery': 'file-readable; native host discovery not verified'}
                emit('available', **result)
                break
            except (ValueError, OSError) as error:
                failures.append({'path': str(candidate / 'SKILL.md'), 'reason': str(error)})
        if result is not None:
            results.append(result)
            continue
        # A user-selected invalid path is blocking, never silently switch versions.
        # Preserve incomplete user folders; don't install over them.
        if candidates:
            reason = '指定或已有技能不完整／不兼容，保留原目录；请确认来源：' + json.dumps(failures, ensure_ascii=False)
            results.append({'skill': name, 'status': 'failed', 'reason': reason})
            emit('failed', skill=name, reason=reason)
            continue
        emit('missing', skill=name, message=f'当前任务需要 {name}，正在补齐；完成后继续原任务')
        installed = initialize(destination, [name], offline=offline, cache=cache, on_demand=True)
        result = installed[0]
        if result['status'] in ('installed', 'skipped'):
            candidate = Path(destination) / name
            origin = skill_origin(candidate, registry)
            result = dict(result, path=origin['path'], source=origin, selection='installed-from-pinned-registry',
                          discovery='file-readable; native host discovery not verified')
            emit('available', **result)
        results.append(result)
    emit('summary', available=sum(item['status'] == 'available' for item in results),
         installed=sum(item['status'] == 'installed' for item in results),
         failed=sum(item['status'] == 'failed' for item in results))
    emit('ready', message='只读取所选真实路径的 SKILL.md 与必要资源，不混用同名版本；宿主原生发现与附加能力另行验证')
    return results


def add_workspace_root(workspace_file, root, dry_run=False):
    """Append one IDE folder without reformatting JSONC or installing sibling copies."""
    workspace_file = Path(workspace_file).absolute()
    root = Path(root).resolve()
    if workspace_file.is_symlink() or not workspace_file.is_file() or not root.is_dir():
        raise ValueError('需要实际存在的业务根目录和非符号链接 workspace 文件')
    original = workspace_file.read_bytes()
    text = original.decode('utf-8-sig')
    # Keep offsets stable while hiding comments; quoted strings are preserved.
    masked = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/',
                    lambda m: m.group(1) or re.sub(r'[^\r\n]', ' ', m.group()), text, flags=re.S)
    clean = re.sub(r'("(?:\\.|[^"\\])*")|,\s*(?=[}\]])',
                   lambda m: m.group(1) or '', masked)
    data = json.loads(clean)
    if not isinstance(data, dict) or not isinstance(data.get('folders'), list):
        raise ValueError('workspace 文件必须包含 folders 数组')
    for folder in data['folders']:
        if not isinstance(folder, dict) or not isinstance(folder.get('path'), str):
            raise ValueError('自动追加仅支持 path 文件夹；URI 工作区请通过 IDE 添加业务根目录')
        if (workspace_file.parent / folder['path']).resolve() == root:
            return False
    tokens = list(re.finditer(r'"(?:\\.|[^"\\])*"|[{}\[\]:,]', masked))
    depth, arrays = 0, []
    for index, token in enumerate(tokens):
        value = token.group()
        if depth == 1 and value == '"folders"' and [t.group() for t in tokens[index+1:index+3]] == [':', '[']:
            arrays.append(index + 2)
        depth += (value in ('{', '[')) - (value in ('}', ']'))
    if len(arrays) != 1:
        raise ValueError('folders 定义不唯一，保留原 workspace')
    start = arrays[0]
    depth = 0
    for token in tokens[start:]:
        value = token.group()
        depth += (value == '[') - (value == ']')
        if depth == 0:
            end = token.start()
            break
    inside = masked[tokens[start].end():end].rstrip()
    separator = ',' if inside and not inside.endswith(',') else ''
    newline = '\r\n' if '\r\n' in text else '\n'
    entry = json.dumps({'path': str(root)}, ensure_ascii=False)
    updated = text[:end] + separator + newline + '    ' + entry + newline + '  ' + text[end:]
    if dry_run:
        return True
    backup = workspace_file.with_name(workspace_file.name + '.industrial-agent.bak')
    if backup.is_symlink():
        raise ValueError('workspace 备份路径为符号链接，保留原文件')
    if not backup.exists():
        with backup.open('xb') as handle:
            handle.write(original)
    if workspace_file.read_bytes() != original:
        raise ValueError('workspace 在准备期间被修改，请重新读取后重试')
    encoded = updated.encode('utf-8')
    if original.startswith(b'\xef\xbb\xbf'):
        encoded = b'\xef\xbb\xbf' + encoded
    with tempfile.NamedTemporaryFile(dir=workspace_file.parent, delete=False) as handle:
        temporary = Path(handle.name)
        handle.write(encoded)
    try:
        temporary.chmod(workspace_file.stat().st_mode & 0o777)
        temporary.replace(workspace_file)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def workspace_roots(workspace_file=None, folders=()):
    """Resolve explicitly selected roots; never guess a common parent or change the IDE."""
    roots = list(folders)
    if workspace_file:
        workspace_file = Path(workspace_file).resolve()
        # JSONC: preserve strings while stripping comments and trailing commas.
        tokens = re.findall(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*.*?\*/|[^"/]+|/',
                            workspace_file.read_text(encoding='utf-8-sig'), re.S)
        tokens = [t for t in tokens if not t.startswith(('//', '/*'))]
        text = ''.join(tokens)
        text = re.sub(r'("(?:\\.|[^"\\])*")|,\s*(?=[}\]])',
                      lambda m: m.group(1) or '', text)
        data = json.loads(text)
        if not isinstance(data, dict) or not isinstance(data.get('folders'), list):
            raise ValueError('workspace 文件必须包含 folders 数组')
        for item in data['folders']:
            if not isinstance(item, dict) or not isinstance(item.get('path'), str) or not item['path']:
                raise ValueError('workspace folders 仅支持 path；URI／虚拟目录请用 --workspace-folder 指定当前执行环境可访问的实际路径')
            path = Path(item['path'])
            roots.append(path if path.is_absolute() else workspace_file.parent / path)
    resolved = list(dict.fromkeys(Path(root).resolve() for root in roots))
    if not resolved:
        raise ValueError('未找到工作区文件夹')
    for root in resolved:
        if not root.is_dir():
            raise ValueError(f'工作区目录不存在或当前环境不可访问：{root}')
        if any(part in {'.agents', '.codex', '.github', '.claude', '.codebuddy', 'node_modules'}
               for part in root.parts):
            raise ValueError(f'不能将宿主配置或依赖目录作为项目根目录：{root}')
    return resolved


def main(argv=None):
    if sys.version_info < (3, 11):
        print('Python 3.11+ is required; run this installer with python3.11 or newer.', file=sys.stderr)
        return 1
    global JSON_EVENTS
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', choices=(*HOST_PATHS, 'cline', 'custom'), required=True)
    parser.add_argument('--workspace', type=Path, help='默认目标：整个业务根目录，仅安装一套助手')
    parser.add_argument('--native-workspace-root', action='store_true', help='仅将专用配置根加入 workspace，内部使用原生 .github 布局')
    parser.add_argument('--attach-assistant-folder', type=Path, help='将 .github 助手目录加入当前 workspace 并配置搜索位置，不加入整个业务根目录')
    parser.add_argument('--add-workspace-root', type=Path, help='显式允许将 --workspace 追加到指定 .code-workspace；不逐根安装')
    parser.add_argument('--independent-workspaces', action='store_true', help='仅用户明确要求各工程独立安装时启用；普通多根 workspace 禁用')
    parser.add_argument('--workspace-file', type=Path, help='可选独立多根模式：读取 folders 并分别安装，仅用于用户明确要求逐根接入')
    parser.add_argument('--workspace-folder', action='append', type=Path, default=[], help='可选独立多根模式：显式选择多个根目录，可重复；每根安装一套')
    parser.add_argument('--dest', type=Path, help='Required for a custom host; explicit override for other hosts')
    parser.add_argument('--skill', action='append', help='Check or install named skills; repeatable')
    parser.add_argument('--check', action='store_true', help='Verify project entry, native agents and skill resources without writes')
    parser.add_argument('--ensure', action='store_true', help='Reuse available skills and install only missing task dependencies')
    parser.add_argument('--search-dir', action='append', type=Path, default=[], help='Additional host-known skill roots in priority order')
    parser.add_argument('--skill-path', action='append', default=[], metavar='NAME=PATH', help='User-selected exact SKILL.md or skill directory, only with --ensure')
    parser.add_argument('--all', action='store_true', help='Eagerly prepare bundled and all optional external skills')
    parser.add_argument('--plan', action='store_true', help='Show the plan without writes or downloads')
    parser.add_argument('--offline', action='store_true', help='Use only cached GitHub archives')
    parser.add_argument('--update', action='store_true', help='Update managed, unmodified skill directories')
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--business-root', type=Path, help='Demo 实际业务根，与安装配置根分开时指定')
    parser.add_argument('--accept-local-rules', action='store_true', help='确认上次升级已列出的规则冲突保留客户版本')
    parser.add_argument('--events-json', action='store_true', help='Stream JSON Lines progress events')
    parser.add_argument('--report', type=Path, help='Optional machine-readable result file')
    argv = list(sys.argv[1:] if argv is None else argv)
    args = parser.parse_args(argv)
    if args.host == 'cline':
        if not args.ensure or not args.workspace or args.dest or not args.workspace.is_dir():
            parser.error('Cline 仅使用 --ensure --skill NAME --workspace 已打开的工作区，安装入口请使用交付包 install.py')
        args.dest = args.workspace / '.cline/skills'
        if args.workspace.is_symlink() or args.dest.parent.is_symlink() or args.dest.is_symlink():
            parser.error('Cline 工作区和技能目录不能为链接')
    JSON_EVENTS = args.events_json
    if args.accept_local_rules and (not args.update or not args.workspace or args.skill or args.plan):
        parser.error('--accept-local-rules 仅用于显式升级整个工程入口')
    if args.business_root and (args.workspace_folder or args.workspace_file):
        parser.error('独立多根安装分别使用各业务根，不共用 --business-root')
    if args.skill_path and not args.ensure:
        parser.error('--skill-path requires --ensure')
    if args.native_workspace_root and not args.attach_assistant_folder:
        parser.error('--native-workspace-root 需要 --attach-assistant-folder')
    if args.add_workspace_root and args.attach_assistant_folder:
        parser.error('助手文件夹模式不与旧的添加业务根目录模式混用')
    if (args.add_workspace_root or args.attach_assistant_folder) and (not args.workspace or args.host != 'copilot' or
            any((args.workspace_file, args.workspace_folder, args.dest, args.skill, args.ensure))):
        parser.error('workspace 接入需要 copilot 和单个 --workspace；不能与逐根或单技能模式混用')
    if args.independent_workspaces and not (args.workspace_file or args.workspace_folder):
        parser.error('--independent-workspaces 需要显式逐根目标')
    if args.workspace_file or args.workspace_folder:
        if not args.independent_workspaces:
            parser.error('多根工作区默认只安装一套：请传 --workspace /业务根目录 和 --attach-assistant-folder /活动.code-workspace；仅用户明确要求各工程独立安装时使用 --independent-workspaces')
        if args.workspace or args.dest or args.report or args.host == 'custom' or (args.workspace_file and args.workspace_folder):
            parser.error('多根模式不与 --workspace、--dest、--report 或 custom 宿主混用；文件和显式目录二选一')
        try:
            roots = workspace_roots(args.workspace_file, args.workspace_folder)
        except (ValueError, OSError) as error:
            emit('failed', skill='workspace', reason=str(error))
            return 1
        # Validate every root before writing anything. Each root remains independently portable.
        emit('plan', count=len(roots), workspaces=[str(root) for root in roots],
             message='为每个选定工作区文件夹分别接入；不写共同父目录，不修改 workspace 文件')
        child_args = []
        index = 0
        while index < len(argv):
            if argv[index] == '--independent-workspaces':
                index += 1
                continue
            if argv[index] in ('--workspace-file', '--workspace-folder'):
                index += 2
                continue
            if argv[index].startswith(('--workspace-file=', '--workspace-folder=')):
                index += 1
                continue
            child_args.append(argv[index])
            index += 1
        failed = False
        for root in roots:
            failed = bool(main(child_args + ['--workspace', str(root)])) or failed
        return int(failed)
    if args.workspace:
        args.workspace = args.workspace.resolve()
        if any(part in {'.agents', '.codex', '.github', '.claude', '.cline', '.codebuddy', 'node_modules'}
               for part in args.workspace.parts):
            parser.error('--workspace 必须是业务项目根目录，不能指向宿主配置或依赖目录')
        emit('workspace', path=str(args.workspace), message='目标业务项目根目录；请核对该路径与宿主打开的工作区一致')
    if args.dest:
        destination = args.dest
    elif args.host in HOST_PATHS and args.workspace:
        destination = args.workspace / HOST_PATHS[args.host]
    else:
        parser.error('use --workspace for a supported host or --dest for an explicit skills directory')
    if args.attach_assistant_folder:
        try:
            from editor_workspace import attach_assistant
            pending = attach_assistant(args.attach_assistant_folder, args.workspace, dry_run=True, native_root=args.native_workspace_root)
            if args.check and pending['changed']:
                raise ValueError('助手目录或搜索设置尚未接入；--check 保持只读')
            if args.check and not (args.workspace / '.github/instructions/industrial-assistant.instructions.md').is_file():
                raise ValueError('共享助手指令缺失')
        except (ValueError, OSError) as error:
            emit('failed', skill='workspace', reason=str(error))
            return 1
    if args.add_workspace_root:
        try:
            pending = add_workspace_root(args.add_workspace_root, args.workspace, dry_run=True)
            if args.check and pending:
                raise ValueError('业务根目录尚未加入指定 workspace；--check 保持只读')
            emit('workspace', path=str(args.add_workspace_root), root=str(args.workspace),
                 message='将追加业务根目录（仅预览时不写入）' if pending else '业务根目录已存在，不重复添加')
        except (ValueError, OSError) as error:
            emit('failed', skill='workspace', reason=str(error))
            return 1
    if args.check:
        if not args.workspace or args.host not in HOST_PATHS or any((args.ensure, args.plan, args.update, args.all, args.skill, args.dest, args.report)):
            parser.error('--check needs a supported --host and --workspace; cannot combine with install options')
        try:
            from host_instructions import check_workspace
            paths = check_workspace(args.workspace, args.host)
            emit('verified', host=args.host, count=len(paths), message='入口、原生角色与技能资料完整；请在该工作目录新建宿主会话验证实际发现')
            return 0
        except (ValueError, OSError) as error:
            emit('failed', skill='host-entry', reason=str(error))
            return 1
    if args.ensure and (not args.skill or args.plan or args.update or args.all):
        parser.error('--ensure needs --skill and cannot be combined with --plan, --update or --all')
    if args.all and args.skill:
        parser.error('--all cannot be combined with --skill')
    try:
        if args.skill_path and not args.ensure:
            raise ValueError('--skill-path requires --ensure')
        paths = {}
        for value in args.skill_path:
            name, separator, path = value.partition('=')
            if not separator or not name or not path or name in paths:
                raise ValueError('--skill-path requires unique NAME=PATH entries')
            paths[name] = path
        if args.ensure:
            results = ensure_skills(destination, args.skill, args.host, args.workspace,
                                    args.search_dir, args.offline, args.cache, paths)
        else:
            from build import skill_sources
            selected = args.skill if args.skill is not None else (None if args.all else list(skill_sources()))
            whole_workspace = args.skill is None and args.workspace and args.host in HOST_PATHS
            from host_instructions import previous_entry_base
            demo_root = args.business_root or (args.workspace if not args.native_workspace_root else None)
            if whole_workspace and demo_root and not args.plan:
                from project_docs import source_inbox
                if args.business_root or demo_root.exists():
                    source_inbox(demo_root)
            old_base = (previous_entry_base(args.workspace, args.host, save=True)
                        if whole_workspace and args.update and not args.plan else None)
            results = initialize(destination, selected, args.plan, args.offline, args.update, args.cache)
            if (not args.plan and args.skill is None and args.workspace and args.host in HOST_PATHS
                    and all(item['status'] != 'failed' for item in results)):
                expected = args.workspace / HOST_PATHS[args.host]
                if Path(destination).resolve() != expected.resolve():
                    raise ValueError('自定义 --dest 未写宿主入口；请按实际目录手动接入项目指令')
                from host_instructions import connect_workspace, connect_agents
                agents = connect_agents(args.workspace, args.host)
                emit('agents', host=args.host, paths=[str(path) for path in agents])
                target = connect_workspace(args.workspace, args.host, editor_instructions=bool(args.attach_assistant_folder), old_base=old_base,
                                           accept_local=args.accept_local_rules)
                if demo_root:
                    inbox = source_inbox(demo_root, create=True)
                    emit('workspace', path=str(inbox), message='客户原始资料目录已就绪')
                emit('bootstrap', path=str(target), message='在此工程目录新建或刷新宿主会话后直接描述任务；可用 --check 核对入口文件')
                if args.attach_assistant_folder:
                    outcome = attach_assistant(args.attach_assistant_folder, args.workspace, native_root=args.native_workspace_root)
                    emit('workspace', **outcome,
                         message=('助手目录已接入；无法确认原父目录条目归属，已保留该条目' if outcome['retained_existing_root'] else
                                  '助手配置根已接入；内部使用原生 .github 布局，请在宿主新会话核对角色、技能和入口'))
                if args.add_workspace_root:
                    changed = add_workspace_root(args.add_workspace_root, args.workspace)
                    emit('workspace', path=str(args.add_workspace_root), added=changed,
                         message='保留原 folders 和 settings；刷新 IDE／新建聊天后验证入口实际加载')
    except (ValueError, OSError) as error:
        emit('failed', skill='initialization', reason=str(error))
        return 1
    if args.report and not args.plan:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps({'results': results}, ensure_ascii=False, indent=2) + '\n')
    return int(any(item['status'] == 'failed' for item in results))


if __name__ == '__main__':
    sys.exit(main())

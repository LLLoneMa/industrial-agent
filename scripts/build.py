"""Build a portable assistant; shared resources appear once in complete packages."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile
import zipfile
from urllib.parse import urlsplit, unquote
from conformance import frontmatter, load_manifest, read_json, validate_package, validate_tree
import industry_catalog
from skill_registry import load_registry

ROOT = Path(__file__).resolve().parents[1]
BUILD_MARKER = '.industrial-build'
# Keep the historical ownership marker so prior generated outputs remain replaceable.
MARKER_TEXT = 'industrial-ai-assistant export v2\n'
PLATFORMS = ('copilot', 'claude-code', 'codex', 'workbuddy')
EXPORTS = ('agent-plugin', 'cline') + PLATFORMS
IGNORE = shutil.ignore_patterns('.DS_Store', '__pycache__', '*.pyc', '.industrial-skill.json',
                                '.industrial-agent', '.industrial-agent-cache', 'node_modules', 'dist', '.git', '.env', '.env.*',
                                'tests', '__tests__', 'test_*.py', 'test_*.cjs', '*.test.mjs', '*.test.js', '*.test.ts')
INDUSTRY_SKILLS = {'gravure-machine-configuration', 'gravure-metallic-parts', 'gravure-process-engineering-ui',
                   'gravure-production-preparation-ui', 'registration-monitor-ui'}


def core_ignore(folder, names):
    skipped = set(IGNORE(folder, names))
    folder = Path(folder)
    if folder.name == 'hmi-development':
        skipped.update({'assets', 'scripts'})
    if folder.name == 'hmi-screen-design':
        skipped.add('examples')
    return skipped


RUNTIME_SCRIPTS = (
    'entry_merge.py', 'project_docs.py', 'industry.py', 'industry_sources.py', 'industry_resources.py',
    'industry_modules.py', 'industry_catalog.py', 'industry_match.py', 'module_upgrade.py', 'verification.py',
    'level_simulation.py', 'gravure_demo.py', 'point_contract.py', 'file_transaction.py',
    'host_installation.py', 'native_plugins.py', 'plugin_recovery.py', 'editor_workspace.py', 'uninstall.py', 'bootstrap.py',
    'initialize.py', 'skill_registry.py', 'conformance.py', 'build.py', 'host_instructions.py',
)


def skill_sources():
    sources = {entry.parent.name: entry.parent for entry in sorted((ROOT / 'skills').glob('*/SKILL.md'))
               if entry.parent.name not in INDUSTRY_SKILLS and not entry.parent.name.startswith('industrial-role-')}
    for entry in (ROOT / 'skills').rglob('SKILL.md'):
        if len(entry.relative_to(ROOT / 'skills').parts) != 2:
            raise ValueError(f'source skills must be flat: {entry}')
    registry = {item['name']: item for item in load_registry(ROOT / 'skills.json')}
    bundled = {name for name, item in registry.items() if item.get('bundled')}
    if (registry.keys() & sources.keys()) != bundled or not bundled <= sources.keys():
        raise ValueError('local/external overlap must exactly match declared bundled third-party skills')
    for name in bundled:
        record = read_json(sources[name] / 'provenance.json')
        item = registry[name]
        if (record.get('repository') != item['repository'] or record.get('commit') != item['revision']
                or record.get('source_path') != item['path']
                or record.get('upstream_files', {}).get('SKILL.md') != item['skill_sha256']):
            raise ValueError(f'{name}: bundled skill provenance does not match skills.json')
    return sources


def role_file(role):
    for name in (f'{role}.md', f'industrial-{role}.md', f'industrial-{role}.agent.md'):
        path = (ROOT / 'role-sources' if (ROOT / 'role-sources').is_dir() else ROOT / 'agents') / name
        if path.is_file():
            return path
    raise ValueError(f'{role}: missing role document')


def load_roles():
    roles = read_json(ROOT / 'roles.json')
    if not isinstance(roles, dict) or not roles:
        raise ValueError('roles.json must be a nonempty object')
    for role, config in roles.items():
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', role):
            raise ValueError(f'invalid role: {role}')
        if not isinstance(config, dict) or set(config) != {'description'}:
            raise ValueError(f'{role}: only description belongs in the role index')
        if not isinstance(config['description'], str) or not config['description'].strip():
            raise ValueError(f'{role}: missing description')
        role_file(role)
    return roles


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')


def copy_resources(destination, include_ui=False):
    registry = read_json(ROOT / 'references/industries/registry.json')
    if 'distribution' in registry:
        industry_catalog.check_channel(registry.pop('distribution'))
    industry_catalog.compatible(registry, {'industries': []})

    def ignore(folder, names):
        skipped = set(IGNORE(folder, names)) | set(names).intersection({'node_modules', 'dist'})
        if Path(folder).resolve() == (ROOT / 'references').resolve():
            skipped.update({'gravure-integration.md', 'industry-examples.md'})
            if not include_ui:
                skipped.add('hmi-common-components')
        if Path(folder).resolve() == (ROOT / 'references/industries').resolve():
            skipped.update(set(names) - {'registry.json'})
        return skipped
    shutil.copytree(ROOT / 'references', destination, ignore=ignore)


def copy_runtime(destination, include_ui=False):
    """Portable source inputs for the installer, kept once per complete package."""
    copy_resources(destination / 'references', include_ui)
    for name in ('roles.json', 'skills.json', 'plugin.json', 'THIRD-PARTY-NOTICES.md', 'requirements-dev.txt'):
        if name == 'plugin.json' and not (ROOT / name).exists():
            native = next((ROOT / marker / 'plugin.json' for marker in ('.claude-plugin', '.codebuddy-plugin', '.workbuddy-plugin') if (ROOT / marker / 'plugin.json').is_file()), None)
            if native is None:
                raise ValueError('missing plugin manifest')
            metadata = read_json(native)
            metadata['$schema'] = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
            write(destination / name, json.dumps(metadata, ensure_ascii=False, indent=2) + '\n')
        else:
            shutil.copy2(ROOT / name, destination / name)
    for name in RUNTIME_SCRIPTS:
        target = destination / 'scripts' / name
        target.parent.mkdir(parents=True, exist_ok=True)
        entry = ROOT / 'scripts/gravure_entry.py'
        source = entry if name == 'gravure_demo.py' and entry.is_file() else ROOT / 'scripts' / name
        shutil.copy2(source, target)


def bundle_skill(source, destination, include_ui=False):
    """An explicitly standalone skill contains only its required shared resources."""
    shutil.copytree(source, destination, ignore=core_ignore)
    entry = destination / 'SKILL.md'
    text = entry.read_text().replace('../../role-sources/', '../../agents/')
    context = destination / 'context'
    if source.name == 'industrial-initialize':
        copy_runtime(context, include_ui)
        for name, folder in skill_sources().items():
            shutil.copytree(folder, context / 'skills' / name, ignore=core_ignore)
        shutil.copytree(ROOT / ('role-sources' if (ROOT / 'role-sources').is_dir() else 'agents'), context / 'agents', ignore=core_ignore)
    else:
        needed = [ROOT / 'references' / unquote(link.split('#')[0])
                  for link in re.findall(r'\]\(../../references/([^)]+)\)', text)]
        copied = set()
        while needed:
            path = needed.pop().resolve()
            if path in copied:
                continue
            resource_root = (ROOT / 'references').resolve()
            if not path.is_relative_to(resource_root) or not path.is_file():
                raise ValueError(f'invalid shared resource: {path}')
            target = context / 'references' / path.relative_to(resource_root)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
            copied.add(path)
            if path.suffix == '.md':
                for link in re.findall(r'\]\(([^)]+)\)', path.read_text()):
                    parsed = urlsplit(link)
                    if not parsed.scheme and not parsed.netloc and parsed.path:
                        needed.append(path.parent / unquote(parsed.path))
        if '../../agents/' in text:
            shutil.copytree(ROOT / ('role-sources' if (ROOT / 'role-sources').is_dir() else 'agents'), context / 'agents', ignore=core_ignore)
        if '../../roles.json' in text:
            context.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / 'roles.json', context / 'roles.json')
    for name in ('references/', 'agents/', 'scripts/', 'roles.json', 'skills.json'):
        text = text.replace('../../' + name, 'context/' + name)
    entry.write_text(text)
    validate_tree(destination)


def populate(platform, output, include_ui=False):
    from host_instructions import agent_fields
    base = output / {'copilot': '.github', 'codex': '.agents', 'workbuddy': '.codebuddy',
                     'cline': 'plugin'}.get(platform, '.')
    base.mkdir(parents=True, exist_ok=True)
    for name, source in skill_sources().items():
        shutil.copytree(source, base / 'skills' / name, ignore=core_ignore)
    copy_runtime(base, include_ui)
    if platform in PLATFORMS:
        shutil.copytree(ROOT / 'agents', base / 'role-sources', ignore=core_ignore)
    for role, config in load_roles().items():
        body = role_file(role).read_text()
        if platform in ('copilot', 'claude-code', 'workbuddy'):
            suffix = '.agent.md' if platform == 'copilot' else '.md'
            write(base / 'agents' / f'industrial-{role}{suffix}',
                  frontmatter(f'industrial-{role}', config['description'], **agent_fields(platform, f'industrial-{role}')) + body)
        else:
            write(base / 'agents' / f'{role}.md', body)
    manifest = load_manifest(ROOT / 'plugin.json')
    if platform == 'cline':
        from cline_install import inventory
        write(base / 'agents/industrial-agent.md', (ROOT / 'agents/industrial-agent.md').read_text())
        shutil.copy2(ROOT / 'scripts/cline_install.py', output / 'install.py')
        shutil.copy2(ROOT / 'scripts/cline_probe.py', base / 'scripts/cline_probe.py')
        entry = output / 'industrial-agent/SKILL.md'
        write(entry, frontmatter('industrial-agent', '工业工程开发与只读检查。生成凹版印刷、污水处理等项目，处理 HMI、RT、网关、工艺、点表、客户资料和仿真。Industrial automation, HMI and RT engineering.')
              + (ROOT / 'scripts/cline_entry.md').read_text(encoding='utf-8'))
        write(output / 'INSTALL.md', (ROOT / 'docs/cline.md').read_text(encoding='utf-8'))
        write(output / 'manifest.json', json.dumps(inventory(output), sort_keys=True, indent=2) + '\n')
        return
    if platform == 'agent-plugin':
        shutil.copytree(ROOT / 'com.github.copilot', output / 'com.github.copilot')
        write(output / 'agents/industrial-agent.md', (ROOT / 'agents/industrial-agent.md').read_text())
    if platform == 'claude-code':
        write(output / '.claude-plugin/plugin.json', json.dumps(
            {key: value for key, value in manifest.items() if key != '$schema'}, ensure_ascii=False, indent=2) + '\n')
    from host_instructions import instruction_block, native_agents
    if platform in PLATFORMS:
        for path, content in native_agents(platform).items():
            export_path = path.removeprefix('.claude/') if platform == 'claude-code' else path
            write(output / export_path, content)
    if platform in PLATFORMS:
        root = {'copilot': '.github', 'codex': '.agents', 'workbuddy': '.codebuddy'}.get(platform, '.')
        write(output / 'install.py',
              'from pathlib import Path\nimport sys\n'
              f'sys.path.insert(0, str(Path(__file__).resolve().parent / {root!r} / \'scripts\'))\n'
              'from bootstrap import main\n'
              f'if __name__ == \'__main__\':\n    sys.argv[1:1] = [\'--host\', {platform!r}]\n    sys.exit(main())\n')
        shutil.copy2(ROOT / 'requirements-dev.txt', output / 'requirements.txt')
    if platform == 'copilot':
        write(base / 'copilot-instructions.md', instruction_block(
            'skills/industrial-development/SKILL.md', 'scripts/initialize.py'))
    if platform == 'codex':
        write(output / 'AGENTS.md', instruction_block(
            '.agents/skills/industrial-development/SKILL.md', '.agents/scripts/initialize.py'))
    if platform == 'workbuddy':
        write(base / 'rules/industrial-assistant.md', '---\nalwaysApply: true\nenabled: true\n---\n\n' + instruction_block(
            '../skills/industrial-development/SKILL.md', '../scripts/initialize.py'))
        write(output / '.workbuddy-plugin/plugin.json', json.dumps(
            {**{key: value for key, value in manifest.items() if key != '$schema'},
             'skills': './.codebuddy/skills/', 'agents': './.codebuddy/agents/'},
            ensure_ascii=False, indent=2) + '\n')
    if platform in PLATFORMS:
        from native_plugins import populate_native
        populate_native(platform, output / 'plugin', include_ui)
        write(output / 'install-plugin.py',
              'from pathlib import Path\nimport sys\n'
              "root = Path(__file__).resolve().parent / 'plugin'\n"
              "sys.path.insert(0, str(root / 'scripts'))\n"
              'from bootstrap import main\n'
              f"if __name__ == '__main__':\n    sys.argv[1:1] = ['--host', {platform!r}, '--native-plugin', str(root)]\n    sys.exit(main())\n")
    if platform == 'copilot':
        native_hint = (
            '正式安装：在 Agent Customizations → Plugins → Workspace → + 输入 本包 plugin/ 的实际路径或仅含核心文件的发布仓库地址；由宿主取得资源、确认信任并安装。code-server 本地路径属于服务端。'
            '自然语言有宿主工具时可发起，没有则给出上述一步操作。宿主不执行 README 或自动构建 output。'
            'install-plugin.py 默认仅输出来源并返回 2（待宿主安装），不准备 Python、不写配置；--check 仅核对来源，不证明安装成功。'
            '只有用户明确开发调试时才加 --development-register，写入 chat.pluginLocations 属于开发注册，不是原生安装。'
            '原生插件通过宿主管理器更新和卸载；开发注册的检查、更新和卸载须重复显式开关。')
    elif platform in PLATFORMS:
        native_hint = (
            'plugin/ 是完整原生插件包。可交给当前宿主插件管理器；install-plugin.py --workspace /明确安装根 完成本地接入配置，--plan 预览、--check 只读检查，--update 显式更新，--uninstall 安全卸载。'
            '前置入口复用兼容 Python／已有 uv 的隔离环境，不修改系统软件。Codex 另生成五个项目 TOML 子代理桥接；WorkBuddy 桌面与 Code CLI 分别验收，不把 CLI 配置当作桌面加载成功。')
    else:
        native_hint = '本目录自身为 Agent Plugins 1.0 包，交给支持该格式的宿主安装。skills/ 为通用技能，com.github.copilot/agents 为 Copilot 原生角色；其他客户端不保证读取 Copilot 专属组件。'
    write(output / 'INSTALL.md', '# Industrial Agent\n\n' + native_hint +
          '\n\n对外只使用 industrial-agent，四个内部专业角色按任务需要使用，不要求用户分别启动。Copilot 选择器仅主入口可见，管理页仍可能统计 5 个定义；其他宿主不保证隐藏内部定义。references/ 为通用方法；客户原件存入 Demo 的 documentation/，项目说明和业务 reference 分别存入业务根的 `.industrial-agent/docs/` 和 `.industrial-agent/references/`，读取实际 docs/、documentation/ 或已有资料目录及子目录，不复制入插件。'
          '先读取 plugin/references/plugin-installation.md（通用包为 references/plugin-installation.md）。Codex／WorkBuddy 本地准备返回 2 表示待宿主步骤，不是安装失败或已安装；确认后查询并继续验收。安装文件校验、注册配置、宿主发现、子代理实际调用分别报告；刷新并新建会话，真实调用统一助手验证，不以文字模拟角色代替。'
          '\n\n兼容项目配置：只有用户指定或宿主确认不支持原生插件时，才使用外层 install.py --workspace /业务根目录。Copilot 多根兼容额外传 --multi-root --editor-workspace /活动.code-workspace，生成内部含 .github 的配置根，不逐项目安装；这不是原生插件注册。'
          '兼容配置用 install.py --workspace /原根 --uninstall 或 scripts/uninstall.py 卸载，不整目录删除宿主配置。'
          '\n\n宿主接入后，由 industrial-initialize 的工程接入流程完整梳理实际项目，复用或创建工程总览与各项目说明；安装器不代替源码阅读，明确只安装插件时保持该范围。首次生成前及后续任务检查相关资料，开发完成后自动维护受影响说明。OD 与编译使用实际工具，仿真按任务需要启动；工具不可调用时由客户协助一步，检查产物后继续。第一版自动流程不含现场部署与设备重启。'
          '\n\n升级由客户主动发起；已有规则、本地修改、显式禁用及客户文档保留。插件 hooks、MCP 和角色调用分开验证；本项目不额外启用 hooks 或连接设备。'
          '可选 HMI 组件默认不包含，显式 --with-components 构建时提供。\n')


def build(destination, platforms=EXPORTS, include_ui=False, archives=False):
    platforms = tuple(platforms)
    if not platforms or set(platforms) - set(EXPORTS) or len(set(platforms)) != len(platforms):
        raise ValueError('select valid, unique export platforms')
    load_manifest(ROOT / 'plugin.json')
    if (ROOT / 'mcp.json').exists():
        raise ValueError('MCP export is not implemented')
    skill_sources()
    load_roles()
    validate_tree(ROOT, exclude=('.git', '.venv', '.cache', 'local-tests', 'dist', 'output', '__pycache__', '.industrial-agent', '.industrial-agent-cache'))
    destination = Path(destination).absolute()
    if destination.is_symlink():
        raise ValueError(f'output must not be a symlink: {destination}')
    destination = destination.resolve()
    if destination.exists():
        marker = destination / BUILD_MARKER
        if not destination.is_dir() or not marker.is_file() or marker.read_text() != MARKER_TEXT:
            raise FileExistsError(f'refusing to overwrite an unowned export: {destination}')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as temporary:
        staging = Path(temporary) / 'export'
        staging.mkdir()
        for platform in platforms:
            populate(platform, staging / platform, include_ui)
            if platform == 'agent-plugin':
                validate_package(staging / platform)
            else:
                validate_tree(staging / platform)
        if archives:
            archive_root = staging / 'archives'
            archive_root.mkdir()
            from package_industries import export
            export(archive_root / 'industries')
            if 'workbuddy' in platforms:
                skill_archives = archive_root / 'skills/workbuddy'
                skill_archives.mkdir(parents=True)
                with tempfile.TemporaryDirectory() as standalone_temporary:
                    for skill in sorted(skill_sources().values()):
                        standalone = Path(standalone_temporary) / skill.name
                        bundle_skill(skill, standalone, include_ui)
                        with zipfile.ZipFile(skill_archives / f'{skill.name}.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
                            for file in sorted(standalone.rglob('*')):
                                if file.is_file():
                                    archive.write(file, file.relative_to(standalone.parent))
            checksums = []
            for platform in platforms:
                archive_path = archive_root / f'industrial-agent-{platform}.zip'
                with zipfile.ZipFile(archive_path, 'w', zipfile.ZIP_DEFLATED) as archive:
                    for file in sorted((staging / platform).rglob('*')):
                        if file.is_file():
                            archive.write(file, file.relative_to(staging / platform))
                checksums.append(f'{hashlib.sha256(archive_path.read_bytes()).hexdigest()}  {archive_path.name}')
            write(archive_root / 'SHA256SUMS', '\n'.join(checksums) + '\n')
        write(staging / BUILD_MARKER, MARKER_TEXT)
        backup = Path(temporary) / 'previous'
        if destination.exists():
            destination.rename(backup)
        try:
            staging.rename(destination)
        except OSError:
            if backup.exists():
                backup.rename(destination)
            raise
    return destination


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', default=str(ROOT / 'output'))
    parser.add_argument('--platform', choices=(*EXPORTS, 'all'), default='all')
    parser.add_argument('--archives', action='store_true', help='Create per-host ZIP downloads and SHA256SUMS')
    parser.add_argument('--with-components', '--with-ui', dest='with_ui', action='store_true', help='Include optional Vue HMI component reference source')
    args = parser.parse_args()
    chosen = EXPORTS if args.platform == 'all' else (args.platform,)
    output = build(args.output, chosen, args.with_ui, args.archives)
    for platform in chosen:
        print(f'已导出 {platform}: {output / platform}')

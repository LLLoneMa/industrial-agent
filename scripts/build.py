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
from skill_registry import load_registry

ROOT = Path(__file__).resolve().parents[1]
BUILD_MARKER = '.industrial-build'
# Keep the historical ownership marker so prior generated outputs remain replaceable.
MARKER_TEXT = 'industrial-ai-assistant export v2\n'
PLATFORMS = ('copilot', 'claude-code', 'codex', 'workbuddy')
EXPORTS = ('agent-plugin',) + PLATFORMS
IGNORE = shutil.ignore_patterns('.DS_Store', '__pycache__', '*.pyc', '.industrial-skill.json')
RUNTIME_SCRIPTS = ('editor_workspace.py', 'uninstall.py', 'bootstrap.py', 'initialize.py', 'skill_registry.py', 'conformance.py', 'build.py', 'host_instructions.py')


def skill_sources():
    sources = {entry.parent.name: entry.parent for entry in sorted((ROOT / 'skills').glob('*/SKILL.md'))
               if not entry.parent.name.startswith('industrial-role-')}
    for entry in (ROOT / 'skills').rglob('SKILL.md'):
        if len(entry.relative_to(ROOT / 'skills').parts) != 2:
            raise ValueError(f'source skills must be flat: {entry}')
    if {item['name'] for item in load_registry(ROOT / 'skills.json')} & sources.keys():
        raise ValueError('owned and external skill names must not overlap')
    return sources


def role_file(role):
    for name in (f'{role}.md', f'industrial-{role}.md', f'industrial-{role}.agent.md'):
        path = ROOT / 'agents' / name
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
    def ignore(folder, names):
        skipped = set(IGNORE(folder, names)) | set(names).intersection({'node_modules', 'dist'})
        if not include_ui and Path(folder).resolve() == (ROOT / 'references').resolve():
            skipped.add('hmi-common-components')
        return skipped
    shutil.copytree(ROOT / 'references', destination, ignore=ignore)


def copy_runtime(destination, include_ui=False):
    """Portable source inputs for the installer, kept once per complete package."""
    copy_resources(destination / 'references', include_ui)
    for name in ('roles.json', 'skills.json', 'plugin.json', 'THIRD-PARTY-NOTICES.md', 'requirements-dev.txt'):
        shutil.copy2(ROOT / name, destination / name)
    for name in RUNTIME_SCRIPTS:
        target = destination / 'scripts' / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / 'scripts' / name, target)


def bundle_skill(source, destination, include_ui=False):
    """An explicitly standalone skill contains only its required shared resources."""
    shutil.copytree(source, destination, ignore=IGNORE)
    entry = destination / 'SKILL.md'
    text = entry.read_text()
    context = destination / 'context'
    if source.name == 'industrial-initialize':
        copy_runtime(context, include_ui)
        for name, folder in skill_sources().items():
            shutil.copytree(folder, context / 'skills' / name, ignore=IGNORE)
        shutil.copytree(ROOT / 'agents', context / 'agents', ignore=IGNORE)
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
            shutil.copytree(ROOT / 'agents', context / 'agents', ignore=IGNORE)
        if '../../roles.json' in text:
            context.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / 'roles.json', context / 'roles.json')
    for name in ('references/', 'agents/', 'scripts/', 'roles.json', 'skills.json'):
        text = text.replace('../../' + name, 'context/' + name)
    entry.write_text(text)
    validate_tree(destination)


def populate(platform, output, include_ui=False):
    base = output / {'copilot': '.github', 'codex': '.agents', 'workbuddy': '.codebuddy'}.get(platform, '.')
    base.mkdir(parents=True, exist_ok=True)
    for name, source in skill_sources().items():
        shutil.copytree(source, base / 'skills' / name, ignore=IGNORE)
    copy_runtime(base, include_ui)
    for role, config in load_roles().items():
        body = role_file(role).read_text()
        if platform in ('copilot', 'claude-code', 'workbuddy'):
            suffix = '.agent.md' if platform == 'copilot' else '.md'
            write(base / 'agents' / f'industrial-{role}{suffix}',
                  frontmatter(f'industrial-{role}', config['description']) + body)
        else:
            write(base / 'agents' / f'{role}.md', body)
            if platform == 'agent-plugin':
                name = f'industrial-role-{role}'
                write(base / 'skills' / name / 'SKILL.md',
                      frontmatter(name, config['description'] + ' 用户要求以该职责开展工作时使用。') + body)
    manifest = load_manifest(ROOT / 'plugin.json')
    if platform == 'claude-code':
        write(output / '.claude-plugin/plugin.json', json.dumps(
            {key: value for key, value in manifest.items() if key != '$schema'}, ensure_ascii=False, indent=2) + '\n')
    from host_instructions import instruction_block, native_agents
    if platform == 'codex':
        for path, content in native_agents(platform).items():
            write(output / path, content)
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
    installer_hint = (f'先按 [{base.relative_to(output) / "skills/industrial-initialize/references/python-runtime.md"}]({base.relative_to(output) / "skills/industrial-initialize/references/python-runtime.md"}) 的规则执行环境准备：安装 Agent 用现有 Python 3.8+ 执行 install.py --workspace /业务根目录，前置脚本自动选择兼容环境；依赖来自包内 requirements-dev.txt（与 requirements.txt 一致）。'
                      if platform in PLATFORMS else
                      '标准插件包按宿主支持加载；接入项目入口请运行 scripts/initialize.py --host 实际宿主 --workspace /业务根目录。')
    write(output / 'INSTALL.md', '# Industrial Agent\n\n'
          '完整包解压到临时目录，保留内部相对路径，使用安装入口接入目标业务根目录，不直接覆盖现有宿主配置。'
          + installer_hint + '默认仅在 IDE 打开的整个业务根目录安装一套，覆盖 HMI、RT 和其他子应用；不自动逐根安装。已有规则保留，安装后新建宿主会话。'
          '\n\nCodex 使用 .agents/skills、.codex/agents 和 AGENTS.md；Copilot 使用 .github；'
          'WorkBuddy 使用 .codebuddy/skills、agents 和 rules/industrial-assistant.md。Claude 仍支持原生插件布局。'
          '\n\n用户直接描述任务，按需 --ensure 补缺失技能并展示进度。源码安装器默认安装自有技能并合并项目指令，'
          '外部依赖从固定来源获取；文件指导与原生工具、hooks 分开验证。'
          '\n\narchives/skills/workbuddy 下的逐项 ZIP 是补充独立包，不属于宿主安装目录；完整包内的单个技能目录依赖公共资源，不应单独拷走。'
          '可选 Vue 组件源码位于 references/hmi-common-components，仅在 --with-components（兼容 --with-ui）时包含。构建不安装、发布或连接设备。'
          '\n\n卸载：完整宿主包运行 python3 install.py --workspace /业务根目录 --uninstall（可先加 --plan）；通用包使用 scripts/uninstall.py --host 实际宿主 --workspace /业务根目录。'
          '仅移除未修改的助手受管内容，保留 docs、补充资料、业务源码及其他用户配置，不直接删除宿主配置目录。\n')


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

"""Prepare the customer's source inbox and check their separate engineering records."""
import argparse
import json
import os
import platform
from pathlib import Path
import re
import shutil
import sys
import tempfile

if getattr(sys.flags, "safe_path", False):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from workspace_materials import SOURCE_DIRS, material_dirs
from urllib.parse import unquote, urlsplit


def business_root(path):
    root = Path(path).resolve(strict=True)
    if not root.is_dir() or root == root.parent or root == Path.home():
        raise ValueError('请指定本次 Demo 的实际业务根目录')
    return root


def source_inboxes(root, create=False):
    root = business_root(root)
    existing = material_dirs(root)
    if existing:
        return existing
    inbox = root / 'documentation'
    if inbox.is_symlink() or inbox.exists():
        raise ValueError('资料入口路径已被其他文件占用：' + str(inbox))
    if create:
        inbox.mkdir(exist_ok=True)
    return [inbox]


def source_inbox(root, create=False):
    return source_inboxes(root, create)[0]


def area_path(root, requested):
    area = Path(requested) if requested else root.with_name(root.name + '-agent-data')
    if area.is_symlink():
        raise ValueError('客户资料区不能是符号链接')
    area = area.resolve()
    plugin = Path(__file__).resolve().parents[1]
    if area == root or root in area.parents or area in root.parents or area == plugin or plugin in area.parents:
        raise ValueError('客户资料区需要独立于业务根与插件目录')
    return area


def ensure_record(root, area):
    manifest = area / 'project.json'
    if manifest.is_symlink() or any((area / name).is_symlink() for name in ('docs', 'references')):
        raise ValueError('客户资料区入口存在符号链接')
    area.mkdir(exist_ok=True, parents=True)
    if not manifest.exists():
        if any(area.iterdir()):
            raise ValueError('该目录已有资料但没有工程归属记录，请指定独立的 --data-root')
        try:
            relative = os.path.relpath(root, area)
        except ValueError:  # Separate volumes on Windows
            relative = str(root)
        record = {'businessRoot': relative, 'overview': 'docs/工程总览.md', 'projects': []}
        with manifest.open('x', encoding='utf-8') as stream:
            json.dump(record, stream, ensure_ascii=False, indent=2)
            stream.write('\n')
    return read_manifest(root, area)


def prepare_area(root, area):
    ensure_record(root, area)
    inboxes = source_inboxes(root)
    for name in ('docs', 'references'):
        (area / name).mkdir(exist_ok=True)
    return {'inbox': str(inboxes[0]), 'inboxes': list(map(str, inboxes)), 'dataRoot': str(area), 'manifest': str(area / 'project.json')}


def read_manifest(root, area):
    path = area / 'project.json'
    if path.is_symlink():
        raise ValueError('project.json 需要是客户资料区内的普通文件')
    record = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(record, dict) or not isinstance(record.get('businessRoot'), str):
        raise ValueError('project.json 缺少 businessRoot')
    if (area / record['businessRoot']).resolve() != root:
        raise ValueError('资料区已关联其他业务根目录')
    if not isinstance(record.get('projects'), list):
        raise ValueError('project.json 的 projects 需要是项目清单')
    roots = record.get('materialRoots', [])
    if not isinstance(roots, list) or any(not isinstance(x, str) or not x.strip() for x in roots):
        raise ValueError('materialRoots 需要是目录路径列表')
    return record


def update_source(root, area, source, remove=False):
    path = Path(os.path.abspath(root / source))
    if not remove:
        if path.is_symlink() or not path.is_dir() or path.resolve() != path:
            raise ValueError('请指定已有资料目录的实际路径')
        plugin = Path(__file__).resolve().parents[1]
        if (path == root / '.industrial-agent' or root / '.industrial-agent' in path.parents
                or path == root or path in root.parents or path == area or area in path.parents
                or path in area.parents or path == plugin or plugin in path.parents
                or (path / 'skills/industrial-initialize/SKILL.md').is_file()):
            raise ValueError('请指定业务资料原件目录')
    local = area == root.with_name(root.name + '-agent-data')
    if local:
        store = root / '.industrial-agent'
        manifest = store / 'materials.json'
        if store.is_symlink() or manifest.is_symlink():
            raise ValueError('资料位置记录不能是符号链接')
        record = json.loads(manifest.read_text()) if manifest.exists() else {'materialRoots': []}
        if not isinstance(record, dict) or not isinstance(record.get('materialRoots'), list) or any(not isinstance(x, str) for x in record['materialRoots']):
            raise ValueError('资料位置记录无效')
    else:
        record = read_manifest(root, area) if remove else ensure_record(root, area)
        store = area
        manifest = area / 'project.json'
    key = str(path.relative_to(root) if path.is_relative_to(root) else path)
    roots = record.setdefault('materialRoots', [])
    changed = key in roots if remove else key not in roots
    if changed:
        roots.remove(key) if remove else roots.append(key)
        store.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=store, delete=False) as tmp:
            pending = Path(tmp.name)
        try:
            pending.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
            if manifest.exists():
                shutil.copymode(manifest, pending)
            pending.replace(manifest)
        finally:
            pending.unlink(missing_ok=True)
    return {'manifest': str(manifest), 'changed': changed, 'materialRoots': roots}


def guide_path(area, relative):
    if not isinstance(relative, str) or not relative or Path(relative).is_absolute():
        raise ValueError('指南需要使用资料区内的相对路径')
    path = (area / relative).resolve()
    if area / 'docs' not in path.parents or path.suffix.lower() != '.md':
        raise ValueError('工程说明必须位于客户资料区 docs/ 下：' + relative)
    return path


def local_links(page):
    # Ignore code samples. Angle brackets allow spaces in an inline link destination.
    content = re.sub(r'^[ \t]*(`{3,}|~{3,})[^\n]*\n.*?^\s*\1\s*$', '',
                     page.read_text(encoding='utf-8'), flags=re.M | re.S)
    content = re.sub(r'(`+)[^`\n]*?\1', '', content)
    destination = r'(?:<([^>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))'
    inline = re.finditer(r'\]\(\s*' + destination, content)
    definitions = re.finditer(r'^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*' + destination,
                              content, flags=re.M)
    for match in (*inline, *definitions):
        url = urlsplit(match.group(1) or match.group(2))
        if url.scheme or url.netloc or not url.path:
            continue
        yield (page.parent / unquote(url.path)).resolve()


def check_project(root, area, tools, files, required_platform=None):
    record = read_manifest(root, area)
    missing = []
    for name in ('docs', 'references'):
        path = area / name
        if path.is_symlink() or not path.is_dir():
            raise ValueError('资料区子目录缺失或无效：' + str(path))
    overview = guide_path(area, record.get('overview'))
    if not overview.is_file():
        missing.append(str(overview))
    projects = record['projects']
    if not projects:
        missing.append('请按已识别的实际项目填写 project.json 的 projects')
    guides, sources = set(), set()
    for project in projects:
        if not isinstance(project, dict) or not isinstance(project.get('path'), str) or not project['path']:
            raise ValueError('项目记录需包含实际 path 和 guide')
        source = (root / project['path']).resolve()
        guide = guide_path(area, project.get('guide'))
        if source in sources or guide in guides or guide == overview:
            raise ValueError('项目或指南重复：' + str(project))
        sources.add(source)
        guides.add(guide)
        if not source.is_dir():
            missing.append('项目目录：' + str(source))
        if not guide.is_file():
            missing.append('项目指南：' + str(guide))

    graph = {}
    for name in ('docs', 'references'):
        for page in (area / name).rglob('*.md'):
            if page.is_symlink() or area not in page.resolve().parents:
                raise ValueError('生成文档需要位于资料区：' + str(page))
            links = set(local_links(page))
            graph[page.resolve()] = links
            missing.extend(f'{page.relative_to(area)} → {link}' for link in links if not link.exists())
    reachable = set()
    pending = [overview]
    while pending:
        page = pending.pop()
        if page not in reachable:
            reachable.add(page)
            pending.extend(link for link in graph.get(page, ()) if link in graph)
    missing.extend('总览未链接到项目指南：' + str(path) for path in sorted(guides - reachable) if path.is_file())
    if required_platform:
        actual = sys.platform + '/' + platform.machine().lower()
        if actual != required_platform.lower():
            missing.append(f'运行平台：需要 {required_platform}，当前为 {actual}')
    for program in tools:
        if not shutil.which(program):
            missing.append('命令：' + program)
    for filename in files:
        if not (root / filename).is_file():
            missing.append('环境前提文件：' + filename)
    return {'projects': len(projects), 'documents': len(graph), 'missing': missing}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('inbox', 'prepare', 'check', 'add-source', 'remove-source'))
    parser.add_argument('--business-root', type=Path, required=True)
    parser.add_argument('--data-root', type=Path)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--task', choices=('build', 'simulation'))
    parser.add_argument('--require-platform', help='实际任务运行平台，例如 linux/x86_64')
    parser.add_argument('--require-tool', action='append', default=[])
    parser.add_argument('--require-file', action='append', default=[])
    args = parser.parse_args(argv)
    if (args.action in ('add-source', 'remove-source')) != bool(args.source):
        parser.error('仅 add-source/remove-source 需要 --source')
    requirements = args.require_tool or args.require_file or args.require_platform
    if args.task or requirements:
        if args.action != 'check' or not (args.task and requirements):
            parser.error('构建或仿真预检需要 check、--task 和按实际工程发现的工具或文件前提')
    try:
        root = business_root(args.business_root)
        if args.action == 'inbox':
            paths = source_inboxes(root)
            result = {'inbox': str(paths[0]), 'inboxes': list(map(str, paths))}
        elif args.source:
            result = update_source(root, area_path(root, args.data_root), args.source, args.action == 'remove-source')
        else:
            area = area_path(root, args.data_root)
            result = (prepare_area(root, area) if args.action == 'prepare'
                      else check_project(root, area, args.require_tool, args.require_file, args.require_platform))
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return int(bool(result.get('missing')))
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

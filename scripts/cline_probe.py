"""Read-only inspection of one explicitly scoped, co-located Demo. No project imports."""
import argparse
import json
from pathlib import Path
import sys

REQUIRED = ('hmi', 'rt-app', 'edge-gateway')
OPTIONAL = ('alarm-server', 'alarm-database', 'user-backend', 'user-database')
DOCS = ('documentation', 'docs', 'document')


def inspect(workspace, business_root):
    for path in (workspace, business_root):
        if path.is_symlink() or not path.is_dir():
            raise ValueError(f'目录不存在或为链接 {path}')
    workspace = workspace.resolve()
    root = business_root.resolve()
    if root in (root.parent, Path.home()) or workspace not in (root, root / 'hmi'):
        raise ValueError('仅接受明确指定的 Demo 根或其 hmi 子项目，不自动扩展到其他工程')
    projects, docs, missing = [], [], []
    for name in (*REQUIRED, *OPTIONAL, *DOCS):
        folder = root / name
        if folder.is_symlink() or (folder.exists() and not folder.is_dir()):
            raise ValueError(f'需核实映射，路径为链接或非目录 {name}')
        if folder.is_dir():
            (docs if name in DOCS else projects).append(name)
        elif name in REQUIRED:
            missing.append(name)
    if missing:
        raise ValueError('不符合共同父目录布局，需核实映射 ' + ', '.join(missing))
    for project in projects:
        for name in DOCS:
            folder = root / project / name
            if folder.is_symlink():
                raise ValueError(f'资料目录需核实归属 {project}/{name}')
            if folder.is_dir():
                docs.append(f'{project}/{name}')
    return {'status': 'layout-only', 'businessRoot': str(root), 'projects': projects,
            'documents': docs, 'entry': 'industrial-agent', 'version': json.loads(
                (Path(__file__).resolve().parents[1] / 'plugin.json').read_text(encoding='utf-8'))['version']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', type=Path)
    parser.add_argument('--business-root', type=Path)
    args = parser.parse_args()
    if bool(args.workspace) != bool(args.business_root):
        parser.error('跨项目检查需同时指定已核实的工作区和业务根')
    try:
        workspace = args.workspace or Path.cwd()
        # The installed checker may only inspect its own working tree.
        entry = Path(__file__).resolve().parents[3]
        if entry.name == 'skills' and entry.parent.name == '.cline' and workspace.resolve() != entry.parent.parent:
            raise ValueError('本工作区技能不能代查其他工程')
        print(json.dumps(inspect(workspace, args.business_root or workspace), ensure_ascii=False))
    except (OSError, ValueError, KeyError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

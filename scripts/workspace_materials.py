"""Read-only search of explicitly scoped engineering materials."""
import argparse
import json
import os
from pathlib import Path

SOURCE_DIRS = ('docs', '_docs', 'doc', 'documentation', 'references', 'document')
TEXT_LIMIT = 2 * 1024 * 1024
TEXT_TYPES = {'.md', '.txt', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml', '.log', '.rst'}


def material_dirs(root):
    return [root / name for name in SOURCE_DIRS if (root / name).is_dir() and not (root / name).is_symlink()]


def assistant_area(path):
    return any((p / 'skills/industrial-initialize/SKILL.md').is_file()
               or (p.name.endswith('-agent-data') and (p / 'project.json').is_file())
               for p in (path, *path.parents))


def search(locations, *, explicit=False, name='', text='', limit=20, data_root=None, allowed=()):
    if limit < 1:
        raise ValueError('limit 必须大于零')
    result = dict(sources=[], matches=[], truncated=False, skipped_text=0, issues=[])
    seen = set()
    allowed = [Path(p).absolute() for p in allowed]

    def issue(path, reason):
        result['issues'].append(dict(path=str(path), reason=str(reason)))

    def real(path):
        path = Path(path).absolute()
        if path.resolve(strict=True) != path:
            raise ValueError('请使用实际路径，不跟随符号链接')
        return path

    for location in locations:
        try:
            root = real(location)
            if root in (Path.home(), root.parent) or assistant_area(root):
                raise ValueError('请指定实际业务工程或原件目录')
            if explicit:
                sources = [root]
            else:
                if not root.is_dir():
                    raise ValueError('--root 需要目录')
                sources = []
                area = Path(data_root).absolute() if data_root else root.with_name(root.name + '-agent-data')
                manifest = area / 'project.json' if data_root else root / '.industrial-agent/materials.json'
                if manifest.exists() or manifest.is_symlink():
                    try:
                        real(manifest)
                        record = json.loads(manifest.read_text())
                        if not isinstance(record, dict):
                            raise ValueError('资料位置记录需要是对象')
                        if data_root and (area / record['businessRoot']).resolve() != root:
                            raise ValueError('资料区归属不匹配')
                        entries = record.get('materialRoots', [])
                        if not isinstance(entries, list) or any(not isinstance(x, str) or not x.strip() for x in entries):
                            raise ValueError('materialRoots 需要目录路径列表')
                        for entry in entries:
                            candidate = root / entry
                            try:
                                if '..' in Path(entry).parts:
                                    raise ValueError('资料入口不能包含父路径跳转')
                                candidate = real(candidate)
                                if not any(candidate.is_relative_to(base) for base in [root, *allowed]):
                                    raise ValueError('外部资料目录需要当前 --allow-root 授权')
                                if candidate == root or candidate in root.parents or candidate == area or area in candidate.parents or assistant_area(candidate):
                                    raise ValueError('不能把工程根或生成资料区当作原件目录')
                                if not candidate.is_dir():
                                    raise ValueError('资料目录不存在')
                                sources.append(candidate)
                            except (OSError, ValueError, RuntimeError) as error:
                                issue(candidate, error)
                    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as error:
                        issue(manifest, error)
            for source in sources:
                if str(source) in result['sources']:
                    continue
                result['sources'].append(str(source))
                paths = [source] if source.is_file() else walk(source, issue)
                for path in paths:
                    if path in seen or name.casefold() not in str(path.relative_to(source.parent)).casefold():
                        continue
                    seen.add(path)
                    hit = dict(path=str(path))
                    if text:
                        try:
                            if path.suffix.lower() not in TEXT_TYPES or path.stat().st_size > TEXT_LIMIT:
                                result['skipped_text'] += 1
                                continue
                            for number, line in enumerate(path.read_text(encoding='utf-8-sig').splitlines(), 1):
                                pos = line.casefold().find(text.casefold())
                                if pos >= 0:
                                    hit.update(line=number, excerpt=line[max(0, pos-60):pos+140])
                                    break
                            else:
                                continue
                        except (OSError, UnicodeError) as error:
                            issue(path, error)
                            continue
                    if len(result['matches']) == limit:
                        result['truncated'] = True
                        return result
                    result['matches'].append(hit)
        except (OSError, ValueError, RuntimeError) as error:
            issue(location, error)
    return result


def walk(source, issue):
    for folder, dirs, files in os.walk(source, onerror=lambda e: issue(e.filename, e)):
        base = Path(folder)
        dirs[:] = sorted(n for n in dirs if n not in {'.git', 'node_modules'} and not (base / n).is_symlink() and not assistant_area(base / n))
        for name in sorted(files):
            path = base / name
            if path.is_file() and not path.is_symlink():
                yield path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument('--root', type=Path, action='append')
    scope.add_argument('--path', type=Path, action='append')
    parser.add_argument('--allow-root', type=Path, action='append', default=[])
    parser.add_argument('--data-root', type=Path)
    parser.add_argument('--name', default='')
    parser.add_argument('--text', default='')
    parser.add_argument('--limit', type=int, default=20)
    args = parser.parse_args()
    if args.limit < 1 or (args.data_root and len(args.root or []) != 1) or (args.path and args.allow_root):
        parser.error('请核对 limit、data-root 和检索范围')
    if any(p.is_symlink() or p.absolute() in (Path.home(), p.absolute().parent) or p.resolve() != p.absolute() for p in args.allow_root):
        parser.error('--allow-root 需要具体授权目录的真实路径')
    result = search(args.path or args.root, explicit=bool(args.path), name=args.name, text=args.text,
                    limit=args.limit, data_root=args.data_root, allowed=args.allow_root)
    print(json.dumps(result, ensure_ascii=False))
    return int(not result['sources'])


if __name__ == '__main__':
    raise SystemExit(main())

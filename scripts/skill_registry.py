"""Pinned external skill sources and safe, complete GitHub archive materialization."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import zipfile

from conformance import read_json, portable_skill_text, validate_skill, validate_tree

NAME = r'[a-z0-9]+(?:-[a-z0-9]+)*'


def relative_path(value):
    if not isinstance(value, str) or not value or '\\' in value:
        raise ValueError(f'invalid relative path: {value!r}')
    path = PurePosixPath(value)
    if path.is_absolute() or '..' in path.parts or value in ('.', ''):
        raise ValueError(f'path must stay inside its repository: {value}')
    return path


def load_registry(path):
    data = read_json(path)
    if not isinstance(data, dict) or data.get('version') != 1 or not isinstance(data.get('skills'), list):
        raise ValueError('skills.json must have version 1 and a skills list')
    seen = set()
    for item in data['skills']:
        if not isinstance(item, dict):
            raise ValueError('each external skill must be an object')
        name = item.get('name')
        if not isinstance(name, str) or not re.fullmatch(NAME, name) or len(name) > 64 or name in seen:
            raise ValueError(f'invalid or duplicate skill: {name}')
        seen.add(name)
        if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', item.get('repository', '')):
            raise ValueError(f'{name}: repository must be owner/repo')
        if not re.fullmatch(r'[a-f0-9]{40}', item.get('revision', '')):
            raise ValueError(f'{name}: pin a full commit SHA, not a branch')
        if not re.fullmatch(r'[a-f0-9]{64}', item.get('skill_sha256', '')):
            raise ValueError(f'{name}: missing SKILL.md SHA-256')
        if 'archive_sha256' in item and not re.fullmatch(r'[a-f0-9]{64}', item['archive_sha256']):
            raise ValueError(f'{name}: invalid archive SHA-256')
        relative_path(item.get('path'))
        if not isinstance(item.get('files', {}), dict):
            raise ValueError(f'{name}: files must map target paths to repository paths')
        for target, source in item.get('files', {}).items():
            relative_path(target)
            relative_path(source)
        if not isinstance(item.get('bundled', False), bool):
            raise ValueError(f'{name}: bundled must be a boolean')
        native = item.get('native_frontmatter_fields', [])
        templates = item.get('resource_templates', [])
        if not isinstance(native, list) or any(not isinstance(v, str) for v in native):
            raise ValueError(f'{name}: native metadata fields must be a list of strings')
        if not isinstance(templates, list) or any(not isinstance(v, str) for v in templates):
            raise ValueError(f'{name}: resource templates must be a list of paths')
        if set(native) - {'hooks'}:
            raise ValueError(f'{name}: unsupported native metadata')
        for template in item.get('resource_templates', []):
            relative_path(template)
    return data['skills']


def tree_digest(folder):
    digest = hashlib.sha256()
    for file in sorted(Path(folder).rglob('*')):
        if file.is_symlink():
            raise ValueError(f'symlink is not an installed skill file: {file}')
        if '__pycache__' in file.parts or file.name == '.DS_Store':
            continue
        if file.is_file():
            if file.name == '.industrial-skill.json' and file.parent == Path(folder):
                continue
            digest.update(file.relative_to(folder).as_posix().encode() + b'\0')
            digest.update(hashlib.sha256(file.read_bytes()).digest())
    return digest.hexdigest()


def download_archive(item, cache):
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / (item['repository'].replace('/', '--') + '-' + item['revision'] + '.zip')
    expected = item.get('archive_sha256')
    if target.exists() and expected and hashlib.sha256(target.read_bytes()).hexdigest() != expected:
        raise ValueError(f'{item["name"]}: cached archive checksum mismatch; remove {target} and retry')
    if not target.exists():
        temporary = target.with_suffix('.download')
        url = f'https://codeload.github.com/{item["repository"]}/zip/{item["revision"]}'
        try:
            # curl uses the host certificate store; no TLS verification bypass or shell interpolation.
            subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error',
                            '--max-time', '180', '--output', str(temporary), url], check=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            if expected and hashlib.sha256(temporary.read_bytes()).hexdigest() != expected:
                raise ValueError(f'{item["name"]}: downloaded archive checksum mismatch')
            temporary.replace(target)
        except subprocess.CalledProcessError as error:
            raise ValueError(f'{item["name"]}: GitHub download failed (curl exit {error.returncode})') from error
        finally:
            temporary.unlink(missing_ok=True)
    return target


def materialize(item, archive_path, destination):
    """Copy a full skill subtree, resolving only repository-contained archive symlinks."""
    destination = Path(destination)
    destination.mkdir(parents=True)
    with zipfile.ZipFile(archive_path) as archive:
        entries = archive.infolist()
        if len(entries) > 30000 or sum(e.file_size for e in entries) > 512 * 1024 * 1024:
            raise ValueError('repository archive exceeds installation limits')
        roots = set()
        members = {}
        for entry in entries:
            path = relative_path(entry.filename.rstrip('/'))
            roots.add(path.parts[0])
            if entry.file_size > 64 * 1024 * 1024:
                raise ValueError(f'archive member too large: {path}')
            if entry.filename in members:
                raise ValueError(f'duplicate archive member: {entry.filename}')
            members[entry.filename] = entry
        if len(roots) != 1:
            raise ValueError('expected a single GitHub repository root')
        prefix = next(iter(roots)) + '/'

        def resolve(path, chain=()):
            if path in chain or len(chain) > 20:
                raise ValueError('cyclic repository symlink')
            entry = members.get(path)
            if entry is not None and stat.S_ISLNK(entry.external_attr >> 16):
                target = archive.read(entry).decode()
                combined = PurePosixPath(path).parent / target
                parts = []
                for part in combined.parts:
                    if part == '..':
                        if not parts:
                            raise ValueError('repository symlink escapes root')
                        parts.pop()
                    elif part not in ('.', ''):
                        parts.append(part)
                resolved = '/'.join(parts)
                if not resolved.startswith(prefix):
                    raise ValueError('repository symlink escapes root')
                return resolve(resolved, chain + (path,))
            return path

        def copy(source, target, chain=()):
            source = resolve(source)
            if source in chain:
                raise ValueError('cyclic repository directory link')
            entry = members.get(source)
            if entry is not None and not entry.is_dir():
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.read(entry))
                return
            directory = source.rstrip('/') + '/'
            children = {key[len(directory):].split('/')[0] for key in members
                        if key.startswith(directory) and key != directory}
            if not children:
                raise ValueError(f'missing repository resource: {source}')
            target.mkdir(parents=True, exist_ok=True)
            for name in sorted(children):
                copy(directory + name, target / name, chain + (source,))

        copy(prefix + item['path'], destination)
        for target, source in item.get('files', {}).items():
            copy(prefix + source, destination / target)
    entry = destination / 'SKILL.md'
    if not entry.is_file() or hashlib.sha256(entry.read_bytes()).hexdigest() != item['skill_sha256']:
        raise ValueError(f'{item["name"]}: SKILL.md checksum mismatch')
    original_hashes = {file.relative_to(destination).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
                       for file in destination.rglob('*') if file.is_file()}
    text, removed = portable_skill_text(entry.read_text())
    entry.write_text(text)
    validate_skill(entry)
    if entry.parent.name != item['name']:
        raise ValueError('installed directory must match skill name')
    record = {'kind': 'upstream-skill', 'repository': item['repository'],
              'commit': item['revision'], 'source_path': item['path'],
              'upstream_files': original_hashes,
              'native_frontmatter_fields': [], 'resource_templates': item.get('resource_templates', [])}
    if removed:
        record['export_adjustments'] = {'removed_frontmatter_fields': removed,
                                       'sha256': {'SKILL.md': hashlib.sha256(entry.read_bytes()).hexdigest()}}
    (destination / 'provenance.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
    validate_tree(destination)

"""Offline package checks for Agent Plugins 1.0.0 and Agent Skills."""
import json
import hashlib
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

try:
    import yaml
    from jsonschema import Draft202012Validator
except ImportError as error:
    raise SystemExit('Install build tools first: python3 -m pip install -r requirements-dev.txt') from error

SCHEMA_FILE = Path(__file__).resolve().parents[1] / 'references/plugin.schema.json'


def _unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'duplicate key: {key}')
        result[key] = value
    return result


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'), object_pairs_hook=_unique_pairs)


def load_manifest(path):
    manifest = read_json(path)
    schema = read_json(SCHEMA_FILE)
    errors = sorted(Draft202012Validator(schema).iter_errors(manifest), key=lambda e: str(e.path))
    if errors:
        raise ValueError(f'{path}: {errors[0].message}')
    for namespace in manifest.get('extensions', {}):
        if not re.fullmatch(r'(?:[a-z][a-z0-9-]*\.)+[a-z][a-z0-9-]*', namespace):
            raise ValueError(f'{path}: extension namespace must be reverse-domain: {namespace}')
    return manifest


class UniqueSafeLoader(yaml.SafeLoader):
    pass


def _yaml_mapping(loader, node):
    return _unique_pairs((loader.construct_object(key), loader.construct_object(value))
                         for key, value in node.value)


UniqueSafeLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _yaml_mapping)


def frontmatter(name, description, **fields):
    return '---\n' + yaml.safe_dump(
        {'name': name, 'description': description, **fields}, allow_unicode=True, sort_keys=False
    ) + '---\n\n'


def validate_skill(entry, native_fields=(), allow_host_metadata=False):
    entry = Path(entry)
    text = entry.read_text(encoding='utf-8')
    parts = text.split('---', 2)
    if not text.startswith('---\n') or len(parts) != 3:
        raise ValueError(f'{entry}: missing YAML frontmatter')
    metadata = yaml.load(parts[1], Loader=UniqueSafeLoader)
    allowed = {'name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'} | set(native_fields)
    if set(native_fields) - {'hooks'}:
        raise ValueError(f'{entry}: unsupported native metadata')
    if isinstance(metadata, dict) and 'hooks' in metadata and not isinstance(metadata['hooks'], dict):
        raise ValueError(f'{entry}: hooks must be a mapping')
    if not isinstance(metadata, dict) or (not allow_host_metadata and set(metadata) - allowed):
        raise ValueError(f'{entry}: invalid/unknown frontmatter fields')
    name = metadata.get('name')
    if (not isinstance(name, str) or len(name) > 64
            or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', name)
            or name != entry.parent.name):
        raise ValueError(f'{entry}: invalid or mismatched name')
    description = metadata.get('description')
    if not isinstance(description, str) or not description.strip() or len(description) > 1024:
        raise ValueError(f'{entry}: invalid description')
    for field in ('license', 'compatibility', 'allowed-tools'):
        if field in metadata and not isinstance(metadata[field], str):
            raise ValueError(f'{entry}: {field} must be a string')
    if 'compatibility' in metadata and not 1 <= len(metadata['compatibility']) <= 500:
        raise ValueError(f'{entry}: invalid compatibility length')
    if 'metadata' in metadata:
        values = metadata['metadata']
        if not isinstance(values, dict) or any(not isinstance(k, str) or not isinstance(v, str)
                                               for k, v in values.items()):
            raise ValueError(f'{entry}: metadata must map strings to strings')
    if not parts[2].strip():
        raise ValueError(f'{entry}: empty skill instructions')
    return metadata


def _contained(root, path):
    resolved = path.resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f'{path}: path escapes package root {root}')
    if not path.exists():
        raise ValueError(f'{path}: missing package resource')
    return resolved


def _check_link(root, source, target, allow_missing=False):
    target = target.strip()
    parsed = urlsplit(target)
    if parsed.scheme or parsed.netloc or not parsed.path:
        return
    destination = source.parent / unquote(parsed.path)
    if allow_missing:
        if not destination.resolve().is_relative_to(root):
            raise ValueError(f'{destination}: path escapes package root {root}')
    else:
        _contained(root, destination)


class ResourceParser(HTMLParser):
    def __init__(self, root, source, allow_missing=False):
        super().__init__()
        self.root, self.source, self.allow_missing = root, source, allow_missing

    def handle_starttag(self, tag, attrs):
        for key, target in attrs:
            if key in ('src', 'href', 'poster') and target:
                _check_link(self.root, self.source, target, self.allow_missing)


def portable_skill_text(text):
    """Keep original bodies; omit Claude-only hooks in portable exports."""
    parts = text.split('---', 2)
    metadata = yaml.load(parts[1], Loader=UniqueSafeLoader)
    if 'hooks' not in metadata:
        return text, []
    metadata.pop('hooks')
    return '---\n' + yaml.safe_dump(metadata, allow_unicode=True, sort_keys=False) + '---' + parts[2], ['hooks']


def upstream_contracts(root, exclude):
    """Verify vendored bytes before allowing their native metadata or example paths."""
    contracts = {}
    for marker in root.rglob('provenance.json'):
        if marker.relative_to(root).parts[0] in exclude:
            continue
        data = read_json(marker)
        if not isinstance(data, dict) or data.get('kind') not in ('upstream-skill', 'upstream-ui-skill'):
            continue
        folder = marker.parent
        files = data.get('upstream_files', {})
        if not files or 'SKILL.md' not in files:
            raise ValueError(f'{marker}: missing upstream file hashes')
        export = data.get('export_adjustments', {})
        hashes = dict(files, **export.get('sha256', {}))
        for relative, digest in hashes.items():
            file = _contained(folder.resolve(), folder / relative)
            if not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest() != digest:
                raise ValueError(f'{file}: upstream file hash mismatch')
        templates = set(data.get('resource_templates', []))
        if not templates.issubset(files):
            raise ValueError(f'{marker}: unpinned upstream templates')
        native = data.get('native_frontmatter_fields', [])
        contracts[folder] = (templates, native)
    return contracts


def validate_tree(root, exclude=(), host_skill=False):
    root = Path(root).resolve()
    skills = 0
    contracts = upstream_contracts(root, exclude)
    for path in root.rglob('*'):
        if path.relative_to(root).parts[0] in exclude:
            continue
        _contained(root, path)
        if not path.is_file():
            continue
        vendor = next((parent for parent in path.parents if parent in contracts), None)
        templates, native = contracts.get(vendor, (set(), []))
        template = vendor is not None and str(path.relative_to(vendor)) in templates
        if path.name == 'SKILL.md':
            validate_skill(path, native_fields=native,
                           allow_host_metadata=host_skill and path == root / 'SKILL.md')
            skills += 1
        if path.suffix.lower() == '.md':
            for link in re.findall(r'\]\(([^)]+)\)', path.read_text(encoding='utf-8')):
                _check_link(root, path, link, template)
        if path.suffix.lower() in ('.html', '.htm'):
            ResourceParser(root, path, template).feed(path.read_text(encoding='utf-8'))
    return skills


def validate_package(root):
    root = Path(root).resolve()
    _contained(root, root / 'plugin.json')
    load_manifest(root / 'plugin.json')
    # This project has no MCP server. Do not silently ship an unvalidated future one.
    if (root / 'mcp.json').exists():
        raise ValueError('MCP export is not implemented; add MCP schema checks before shipping mcp.json')
    if (root / 'skills').exists() and not (root / 'skills').is_dir():
        raise ValueError('skills must be a directory')
    validate_tree(root)
    entries = sorted((root / 'skills').glob('*/SKILL.md'))
    for entry in entries:
        validate_skill(entry)  # Core package discovery never permits native-only metadata.
    return [entry.parent.name for entry in entries]

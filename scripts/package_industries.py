"""Build versioned industry ZIPs from reviewed source paths, outside the host plugins."""
import argparse
import hashlib
from fnmatch import fnmatch
import io
import json
from pathlib import Path
import zipfile

import industry_catalog as catalog
import industry_modules as modules

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'references/industries/registry.json'
EXAMPLES = modules.EXAMPLES
GENERATOR = modules.GENERATOR
INPUTS = {
    'gravure': [
        'references/industries/gravure.json', 'references/gravure-integration.md',
        'scripts/gravure_demo.py', 'skills/hmi-development/scripts/create-gravure-hmi.mjs',
        'skills/hmi-development/assets/gravure-hmi', 'skills/hmi-development/assets/gravure-integration',
        'skills/hmi-development/assets/gravure-model-files.json',
        'skills/gravure-production-preparation-ui', 'skills/gravure-process-engineering-ui',
        'skills/gravure-machine-configuration', 'skills/gravure-metallic-parts',
        'skills/registration-monitor-ui', GENERATOR, EXAMPLES + '/assets/gravure',
    ],
    'wastewater': ['references/industries/level.html.in', 'references/industries/wastewater.json'],
    **{key: [GENERATOR, EXAMPLES + '/assets/spatial', EXAMPLES + '/assets/presets/' + key + '.js']
       for key in ('transfer', 'campus')},
}


def inputs(identity):
    if not catalog.ID.fullmatch(identity):
        raise ValueError('行业标识异常')
    for relative in INPUTS.get(identity, ['templates/' + identity]):
        path = ROOT / relative
        if not path.exists():
            raise ValueError('行业包来源缺失 ' + relative)
        for file in [path, *sorted(path.rglob('*'))]:
            name = file.relative_to(ROOT)
            if file.is_symlink() or not file.resolve().is_relative_to(ROOT):
                raise ValueError('行业包禁止符号链接 ' + str(name))
            if not file.is_file() or any(part in {'.DS_Store', 'node_modules', 'dist', '__pycache__',
                                                 '.git', '.industrial-agent', '.industrial-agent-cache', 'tests', '__tests__'}
                                        for part in name.parts):
                continue
            if any(fnmatch(file.name, pattern) for pattern in
                   ('test_*.py', 'test_*.cjs', '*.test.mjs', '*.test.js', '*.test.ts')):
                continue
            if file.name.lower().startswith('.env') or file.suffix.lower() in {'.pem', '.key', '.p12', '.pfx', '.pyc'}:
                raise ValueError('行业包存在敏感或非源码文件 ' + str(name))
            data = file.read_bytes()
            if file.name == '.npmrc' and any(k in data.lower() for k in (b'_auth', b'password', b'token')):
                raise ValueError('行业包禁止携带 npm 凭据 ' + str(name))
            if identity not in INPUTS:
                relative_file = file.relative_to(path)
                if any(part.startswith('.') for part in relative_file.parts):
                    raise ValueError('通用示范不能包含隐藏文件')
                yield 'template/' + relative_file.as_posix(), data
            else:
                yield name.as_posix(), data
    if identity in ('gravure', 'transfer'):
        text = (ROOT / 'references/industry-examples.md').read_text(encoding='utf-8')
        sections = text.split('\n## ')
        yield 'references/industry-examples.md', ('## ' + sections[1 if identity == 'gravure' else 2]).encode()


def archive(item, module=None):
    identity = item['id']
    version = item['preferred']
    pin = item['releases'][version]
    meta = {'id': identity, 'version': version, 'mode': 'simulation',
            'plugin': pin['plugin'], 'dependencies': pin['dependencies']}
    files = dict(inputs(identity))
    if identity not in INPUTS and (pin['dependencies'] != {'template': 1} or
            not all(files.get(k) for k in ('template/index.html', 'template/README.md'))):
        raise ValueError('新行业通用示范需要 template 版本 1、index.html 和 README.md')
    if identity in ('gravure', 'wastewater'):
        manifest = json.loads(files[f'references/industries/{identity}.json'])
        if any(manifest[k] != meta[k] for k in ('id', 'version', 'mode')):
            raise ValueError('请同步行业清单版本 ' + identity)
    if module:
        files = {k: v for k, v in files.items() if any(
            k == root or k.startswith(root + '/') for root in modules.PATHS[module])}
        modules.check_files(module, files)
        meta.update(module=module, requires=modules.REQUIRES.get(module, []))
    files['industry.json'] = json.dumps(meta, sort_keys=True, separators=(',', ':')).encode()
    # Fixed timestamps, order, platform and stored bytes keep the digest independent of zlib.
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as package:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            package.writestr(info, data)
    return output.getvalue()


def export(destination, review=False):
    registry = json.loads(CATALOG.read_text(encoding='utf-8'))
    destination.mkdir(parents=True, exist_ok=False)
    checksums = []
    (destination / 'modules').mkdir()
    for item in registry['industries']:
        key = item['id']
        current = item['preferred']
        if not catalog.VERSION.fullmatch(current):
            raise ValueError('行业版本格式异常')
        pin = item['releases'][current]
        data = archive(item)
        sha = hashlib.sha256(data).hexdigest()
        if not review and pin['sha256'] != sha:
            raise ValueError(f'{key} 内容已变化，请递增行业版本并审核新摘要')
        pin['sha256'] = sha
        name = f'{key}-{current}.zip'
        (destination / name).write_bytes(data)
        checksums.append(f'{sha}  {name}')
        if key == 'gravure':
            module_pins = {}
            for module in modules.PATHS:
                payload = archive(item, module)
                digest = hashlib.sha256(payload).hexdigest()
                module_pins[module] = dict(sha256=digest, requires=modules.REQUIRES.get(module, []))
                filename = f'modules/{key}-{current}-{module}.zip'
                (destination / filename).write_bytes(payload)
                checksums.append(f'{digest}  {filename}')
            if not review and module_pins != pin.get('modules'):
                raise ValueError('模块摘要或依赖已变化，请审核清单')
            pin['modules'] = module_pins
    (destination / 'SHA256SUMS').write_text('\n'.join(checksums) + '\n', encoding='utf-8')
    registry.pop('distribution', None)
    catalog.compatible(registry, {'industries': []})
    (destination / 'registry.json').write_text(json.dumps(registry, ensure_ascii=False, indent=2) + '\n',
                                               encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--review', action='store_true', help='仅输出供审核的新清单，不改源码或发布')
    args = parser.parse_args()
    export(args.output, args.review)

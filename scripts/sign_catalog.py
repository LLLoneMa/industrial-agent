"""Maintainer only. Sign a reviewed build locally, without publishing it."""
import argparse
import hashlib
import json
import os
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import industry_catalog as catalog
from package_industries import CATALOG


def sign(folder, revision, installed, key):
    channel = installed.get('distribution', {})
    public = key.public_key().public_bytes_raw().hex()
    if public != channel.get('publicKey'):
        raise ValueError('请核实插件内固定的验签公钥与签名密钥')
    registry = json.loads((folder / 'registry.json').read_text(encoding='utf-8'))
    if registry != {k: v for k, v in installed.items() if k != 'distribution'}:
        raise ValueError('候选索引与已审核清单不符')
    catalog.compatible(registry, installed)
    for item in registry['industries']:
        version = item['preferred']
        prefix = item['id'] + '-' + version
        release = item['releases'][version]
        files = {prefix + '.zip': release['sha256']}
        for module, pin in release.get('modules', {}).items():
            files[f'modules/{prefix}-{module}.zip'] = pin['sha256']
        for name, digest in files.items():
            path = folder / name
            if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError('待签名资源与已审核摘要不符 ' + name)
    signature = key.sign(catalog.message(revision, registry)).hex()
    envelope = dict(registry=registry, revision=revision, signature=signature)
    raw = json.dumps(envelope, ensure_ascii=False, sort_keys=True).encode() + b'\n'
    catalog.verify(raw, public, installed)
    with (folder / catalog.INDEX).open('xb') as stream:
        stream.write(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--folder', type=Path, required=True)
    parser.add_argument('--revision', type=int, required=True)
    args = parser.parse_args()
    seed = os.environ.pop('INDUSTRIAL_AGENT_SIGNING_KEY', '')
    if not catalog.DIGEST.fullmatch(seed):
        parser.error('请从维护方密钥存储注入有效的签名密钥')
    key = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(seed))
    sign(args.folder, args.revision, json.loads(CATALOG.read_text(encoding='utf-8')), key)


if __name__ == '__main__':
    main()

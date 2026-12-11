"""Validate source plugin metadata or a built Agent Plugins package."""
import argparse
from pathlib import Path
from build import ROOT, load_roles, skill_sources
from conformance import load_manifest, validate_package, validate_tree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, help='Check a built standard package')
    args = parser.parse_args()
    if args.package:
        skills = validate_package(args.package)
        print(f'PASS: standard manifest, {len(skills)} discoverable skills, resources and containment')
    else:
        load_manifest(ROOT / 'plugin.json')
        load_roles()
        count = validate_tree(ROOT, exclude=('.git', '.venv', '.cache', 'local-tests', 'dist', 'output', '__pycache__', '.industrial-agent', '.industrial-agent-cache'))
        print(f'PASS: source manifest, roles, {count} skill documents, resources and containment')
        print(f'PASS: {len(skill_sources())} flat bundled skill entries (own + third-party); external sources are pinned in skills.json')


if __name__ == '__main__':
    main()

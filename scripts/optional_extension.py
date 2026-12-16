"""Route a short task to one explicitly trusted local template provider."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def discover():
    configured = os.environ.get('INDUSTRIAL_AGENT_EXTENSION')
    if not configured:
        return None
    root = Path(configured)
    if not root.is_absolute():
        raise ValueError('扩展需要可信运行目录的绝对路径')
    root = root.resolve(strict=True)
    manifest = root / 'extension.json'
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError('需要本地扩展清单')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    if (not isinstance(data, dict) or type(data.get('contractVersion')) is not int
            or data['contractVersion'] != 1 or data.get('mode') != 'simulation'):
        raise ValueError('仅支持 v1 模拟模板扩展')
    entry = data.get('entry')
    if not isinstance(entry, str) or not re.fullmatch(r'scripts/[a-zA-Z_][a-zA-Z_0-9]*\.py', entry):
        raise ValueError('扩展入口应为 scripts 下的 Python 文件')
    path = root / entry
    if not path.is_file() or path.resolve() != path:
        raise ValueError('扩展入口缺失或含符号链接')
    return path


def invoke(entry, action, args, business_root):
    command = [sys.executable, '-E', '-s', '-B', str(entry), action, *args]
    if business_root is not None:
        root = business_root.resolve(strict=True)
        if not root.is_dir() or entry.is_relative_to(root) or root.is_relative_to(entry.parents[1]):
            raise ValueError('业务根与扩展目录需相互独立')
        command.extend(['--business-root', str(root)])
    # Do not inherit host credentials or a project-controlled Python path.
    allowed = ('PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'TEMP', 'TMP', 'LANG', 'LC_ALL',
               'INDUSTRIAL_AGENT_PACKS', 'INDUSTRIAL_AGENT_CACHE')
    result = subprocess.run(command, cwd=entry.parents[1], stdin=subprocess.DEVNULL,
                            env={k: os.environ[k] for k in allowed if k in os.environ},
                            capture_output=True, timeout=60)
    if result.returncode:
        raise ValueError(f'扩展 {action} 失败，请核对工程索引、资源来源与版本')
    data = json.loads(result.stdout)
    if not isinstance(data, dict) or data.get('errors') != []:
        raise ValueError('扩展未返回成功回执')
    return data


def route(request, fetch=False, business_root=None):
    entry = discover()
    if entry is None:
        return {'decision': {'status': 'disabled'}}
    reply = invoke(entry, 'match', ['--request', request], business_root)
    decision = reply.get('decision')
    if not isinstance(decision, dict) or decision.get('status') not in (
            'none', 'clarify', 'unsupported', 'review', 'matched'):
        raise ValueError('无法识别扩展匹配结果')
    result = {'decision': decision}
    if decision['status'] != 'matched' or decision.get('scope') == 'update':
        return result
    industry, module = decision.get('industry'), decision.get('module')
    for key in ([industry] if module is None else [industry, module]):
        if not isinstance(key, str) or not re.fullmatch('[a-z][a-z0-9-]{0,63}', key):
            raise ValueError('扩展返回的标识无效')
    if decision.get('scope') != ('module' if module else 'full'):
        raise ValueError('扩展匹配范围与模块不一致')
    if fetch:
        # Pass only the selected identifiers. Never reclassify a module as a full project.
        args = ['--industry', industry] + (['--module', module] if module else [])
        resource = invoke(entry, 'fetch', args, business_root).get('resource')
        if (not isinstance(resource, dict) or resource.get('id') != industry
                or resource.get('module') != module or not resource.get('version')
                or not isinstance(resource.get('directory'), str)
                or not Path(resource['directory']).is_absolute() or not Path(resource['directory']).is_dir()):
            raise ValueError('扩展资源与匹配结果不一致或目录不可用')
        result['resource'] = resource
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--request', required=True)
    parser.add_argument('--business-root', type=Path)
    parser.add_argument('--fetch', action='store_true', help='仅在授权范围内获取匹配的模板')
    try:
        print(json.dumps(route(**vars(parser.parse_args())), ensure_ascii=False))
    except subprocess.TimeoutExpired:
        sys.exit('扩展调用超时')
    except (OSError, ValueError, RuntimeError) as error:
        sys.exit(str(error))

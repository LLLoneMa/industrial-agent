"""Match a creation request against a trusted local or pinned template provider."""
import argparse
from contextlib import redirect_stdout
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata


def template_request(request, *, automatic=True):
    # Check both discovery paths before installation. Keep the original request for the provider.
    text = re.sub(r'\s+', '', unicodedata.normalize('NFKC', request))
    text = re.sub(r'(?:禁止|不要|无需|不允许|不需要|严禁|不)(?:连接|接入|接|使用)(?:真实|现场|实际)?设备'
                  r'(?=[,。;!]|$)', '', text)
    if re.search(r'怎么|如何|是否|能否|可否|请问|解释|介绍|\?|吗[。!]*$|只读|方案|(?:只|仅|先)(?:要|需|做)?(?:分析|讨论|评估|说明)|'
                 r'不要|无需|禁止|严禁|不允许|不需要|不能|不准|不得|拒绝|禁用|'
                 r'(?:不|别|勿|不必|无须)(?:再|去|自动|直接|在线)*(?:下载|联网|上网|取包|拉包|从网|访问网络|'
                 r'写代码|改代码|修改|用|使用|调用|启用|安装|获取|拉取|加载|接入扩展|模板|模版|扩展|资源包)|'
                 r'(?:仅|只)(?:用|使用|复用)?(?:本地|缓存|离线)|离线使用', text):
        return None
    if not automatic:
        return request
    if re.search(r'升级|回滚|回退|样式|颜色|字号|间距|文案|布局|按钮|标题', text):
        return None
    if re.search(r'生成|新建|创建|新增|开发|搭建|制作|做个|做一|帮我做|帮我写|需要一个|想要一个|create|build|'
                 r'(?:写一个|写个|添加|增加)[^,。;!]*(?:页面|界面|模块|应用|项目|工程|场景|看板|机(?=[,。;!]|$)|HMI|3D)', text, re.I):
        return request
    return None


def prepare_cli(workspace, offline, prepare):
    from bootstrap import runtime
    with redirect_stdout(sys.stderr):
        python = runtime(workspace.resolve(), readonly=not prepare, offline=offline, host_only=True)
    if python != sys.executable:
        command = [python, '-E', '-s', '-B', str(Path(__file__).resolve()), *sys.argv[1:]]
        raise SystemExit(subprocess.run(command).returncode)


def registered(request, host, workspace, offline, prepare_runtime=None):
    # Check triggers with the stdlib before importing the installer's dependencies.
    from bootstrap import ROOT
    from host_instructions import HOST_PATHS
    registry = json.loads((ROOT / 'skills.json').read_text(encoding='utf-8'))
    item = next((s for s in registry['skills'] if s['name'] == 'industrial-templates'), None)
    if not item or not any(word in request.casefold() for word in item['triggers']):
        return None
    if host not in HOST_PATHS or not workspace or not workspace.is_absolute() or not workspace.is_dir():
        raise ValueError('请提供已确认的宿主和助手安装工作区绝对路径')
    if prepare_runtime is not None:  # CLI only. Imported callers keep their own interpreter.
        prepare_cli(workspace, offline, prepare_runtime)
    from initialize import RECEIPT, ensure_skills, external_identity
    from skill_registry import tree_digest

    # ensure_skills validates the full registry before installation or reuse.
    destination = workspace.resolve() / HOST_PATHS[host]
    downloads = destination.parent / '.industrial-agent-cache' / 'downloads'
    if destination == ROOT / 'skills':
        # A workspace export's bundled skills directory must remain immutable.
        destination = downloads.parent / 'skills'
    if destination.resolve() != destination or downloads.resolve() != downloads:
        raise ValueError('宿主技能安装目录不能经过符号链接')
    with redirect_stdout(sys.stderr):
        result, = ensure_skills(destination, [item['name']], host, workspace, offline=offline, cache=downloads)
    if result['status'] not in ('installed', 'available', 'skipped'):
        raise ValueError(result.get('reason', '模板技能不可用'))
    root = Path(result['path']).parent
    marker = root / RECEIPT
    # Neither a same-name host copy nor a self-reported receipt authorizes Python execution.
    if not marker.is_file() or marker.is_symlink():
        raise ValueError('缺少可信安装记录，保留同名技能并跳过执行')
    receipt = json.loads(marker.read_text(encoding='utf-8'))
    if (not isinstance(receipt, dict) or receipt.get('installer') != 'industrial-ai-assistant'
            or receipt.get('source') != external_identity(item)
            or receipt.get('tree_sha256') != item['tree_sha256'] or tree_digest(root) != item['tree_sha256']
            or any(root.rglob('__pycache__'))):
        raise ValueError('模板技能来源或内容不匹配，保留原目录并跳过执行')
    return root


def discover(request, host, workspace, offline, prepare_runtime=None):
    configured = os.environ.get('INDUSTRIAL_AGENT_EXTENSION')
    if configured is not None:
        if configured in ('', 'off'):
            return None
        root = Path(configured)
    elif host and workspace:
        root = registered(request, host, workspace, offline, prepare_runtime)
        if root is None:
            return None
    else:
        return None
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


def invoke(entry, action, args, business_root, offline=False):
    command = [sys.executable, '-E', '-s', '-B', str(entry), action, *args]
    if business_root is not None:
        root = business_root.resolve(strict=True)
        # A verified host skill may live under the workspace, e.g. .github/skills.
        if (not root.is_dir() or root.is_relative_to(entry.parents[1])
                or (entry.is_relative_to(root) and os.environ.get('INDUSTRIAL_AGENT_EXTENSION'))):
            raise ValueError('业务根与扩展目录需相互独立')
        command.extend(['--business-root', str(root)])
    # Do not inherit host credentials or a project-controlled Python path.
    allowed = ('PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'TEMP', 'TMP', 'LANG', 'LC_ALL',
               'INDUSTRIAL_AGENT_PACKS', 'INDUSTRIAL_AGENT_CACHE')
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    if offline and not env.get('INDUSTRIAL_AGENT_PACKS'):
        # A local-only source still lets the provider reuse its verified cache.
        env['INDUSTRIAL_AGENT_PACKS'] = str(entry.parents[1] / 'packs')
    result = subprocess.run(command, cwd=entry.parents[1], stdin=subprocess.DEVNULL, env=env,
                            capture_output=True, timeout=60)
    if result.returncode:
        raise ValueError(f'扩展 {action} 失败，请核对工程索引、资源来源与版本')
    data = json.loads(result.stdout)
    if not isinstance(data, dict) or data.get('errors') != []:
        raise ValueError('扩展未返回成功回执')
    return data


def route(request, fetch=False, business_root=None, host=None, workspace=None, offline=False, prepare_runtime=None):
    if not template_request(request, automatic='INDUSTRIAL_AGENT_EXTENSION' not in os.environ):
        return {'decision': {'status': 'disabled'}}
    entry = discover(request, host, workspace, offline, prepare_runtime)
    if entry is None:
        return {'decision': {'status': 'disabled'}}
    reply = invoke(entry, 'match', ['--request', request], business_root, offline)
    decision = reply.get('decision')
    if not isinstance(decision, dict) or decision.get('status') not in (
            'none', 'clarify', 'unsupported', 'review', 'matched'):
        raise ValueError('无法识别扩展匹配结果')
    result = {'decision': decision, 'provider': str(entry.parents[1])}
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
        resource = invoke(entry, 'fetch', args, business_root, offline).get('resource')
        if (not isinstance(resource, dict) or resource.get('id') != industry
                or resource.get('module') != module or not resource.get('version')
                or not isinstance(resource.get('directory'), str)
                or not Path(resource['directory']).is_absolute() or not Path(resource['directory']).is_dir()):
            raise ValueError('扩展资源与匹配结果不一致或目录不可用')
        result['resource'] = resource
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--request', required=True)
    parser.add_argument('--host', help='当前宿主，配合 --workspace 按需发现登记的技能')
    parser.add_argument('--workspace', type=Path, help='助手安装工作区绝对路径')
    parser.add_argument('--offline', action='store_true', help='仅用本地技能或安装缓存')
    parser.add_argument('--prepare-runtime', action='store_true', help='获准后准备助手专用 Python 环境，不安装其他技能')
    parser.add_argument('--business-root', type=Path)
    parser.add_argument('--fetch', action='store_true', help='仅在授权范围内获取匹配的模板')
    try:
        print(json.dumps(route(**vars(parser.parse_args())), ensure_ascii=False))
    except subprocess.TimeoutExpired:
        sys.exit('扩展调用超时')
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))

"""Use an explicitly supplied WorkBuddy runtime API; never infer installation from files."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


class WorkBuddyRuntime:
    def __init__(self, base_url, token_env=None):
        parsed = urllib.parse.urlsplit(base_url)
        if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ('', '/'):
            raise ValueError('运行时 URL 只能包含协议、主机和端口，不接受凭据或附加路径')
        if parsed.scheme not in ('http', 'https') or not parsed.hostname:
            raise ValueError('需要宿主明确提供的 HTTP API 地址')
        if parsed.scheme == 'http' and parsed.hostname not in ('localhost', '127.0.0.1', '::1'):
            raise ValueError('非本机运行时必须使用 HTTPS')
        self.base = base_url.rstrip('/')
        self.headers = {'Content-Type': 'application/json', 'X-CodeBuddy-Request': '1'}
        if token_env:
            token = os.environ.get(token_env)
            if not token:
                raise ValueError('指定的运行时授权环境变量不存在')
            self.headers['Authorization'] = 'Bearer ' + token

    def request(self, method, path, payload=None):
        request = urllib.request.Request(self.base + path,
                                         data=json.dumps(payload).encode() if payload is not None else None,
                                         headers=self.headers, method=method)
        try:
            with urllib.request.build_opener(NoRedirect()).open(request, timeout=20) as response:
                content = response.read(4 * 1024 * 1024 + 1)
                if len(content) > 4 * 1024 * 1024:
                    raise ValueError('宿主响应超出大小限制')
                data = json.loads(content) if content else None
                if isinstance(data, dict) and data.get('success') is False:
                    raise ValueError('宿主 API 报告操作失败，请在宿主查看错误')
                return data
        except urllib.error.HTTPError as error:
            raise ValueError('宿主 API HTTP ' + str(error.code) + '，请检查当前客户端、权限与版本') from None
        except (urllib.error.URLError, TimeoutError, OSError):
            raise ValueError('宿主请求未确认完成；再次操作前先查询插件状态，不自动重试安装') from None

    def installed(self, plugin_ref):
        response = self.request('GET', '/api/v1/plugins')
        if isinstance(response, dict) and 'data' in response:
            response = response['data']
        if isinstance(response, dict):
            response = response.get('plugins')
        if not isinstance(response, list):
            raise ValueError('宿主插件列表响应不兼容；不推断已安装')
        name, market = plugin_ref.split('@', 1)
        found = []
        for item in response:
            if not isinstance(item, dict):
                continue
            identity = item.get('id') or item.get('plugin') or item.get('pluginId')
            if identity == plugin_ref or (item.get('name') == name and item.get('marketplace') == market):
                found.append(item)
        if len(found) > 1:
            raise ValueError('宿主返回多个同名插件，需在客户端消歧')
        return found[0] if found else None

    def install_and_verify(self, marketplace_root, check=False, expected_version=None):
        # Determine the existing marketplace name instead of assuming ownership of others.
        index = marketplace_root / '.codebuddy-plugin/marketplace.json'
        market = json.loads(index.read_text())['name']
        plugin_ref = 'industrial-agent@' + market
        before = self.installed(plugin_ref)
        if before is not None and before.get('enabled') is False:
            raise ValueError('宿主已有插件被显式禁用，保留状态，请在宿主确认启用')
        if before is None and not check:
            print('正在调用当前 WorkBuddy 运行时安装 industrial-agent', flush=True)
            self.request('POST', '/api/v1/plugins/marketplaces', {'source': str(marketplace_root), 'name': market, 'autoUpdate': False})
            self.request('POST', '/api/v1/plugins', {'plugin': plugin_ref})
        after = self.installed(plugin_ref)
        if after is None:
            raise ValueError('宿主插件列表尚无目标插件，安装未确认')
        if after.get('enabled') is False and before is None and not check:
            self.request('POST', '/api/v1/plugins/enable', {'plugin': plugin_ref})
            after = self.installed(plugin_ref)
        if not after or after.get('enabled') is not True:
            raise ValueError('宿主未明确报告插件启用，不将安装请求成功视为闭环完成')
        version = after.get('version')
        if expected_version and version != expected_version:
            raise ValueError('宿主插件版本与本次来源不一致或未返回版本，请在宿主核对，不自动升级')
        return {'host': 'workbuddy', 'host_installed': True, 'host_enabled': True,
                'plugin': plugin_ref, 'version': version, 'evidence': 'GET /api/v1/plugins',
                'components_verified': False, 'invocation_verified': False}

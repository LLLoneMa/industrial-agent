"""Replay customer lifecycle using local, trusted release candidates. Never install into a real host."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from build import PLATFORMS, ROOT
from industry_resources import plugin_version
from module_upgrade import COMPONENT, TARGET
from test_module_upgrade import CURRENT, NEXT, NEW_LABEL, ORIGINAL, fixture_channel, next_release


def require(condition, message):
    if not condition:
        raise ValueError(message)


def hashes(base):
    return {file.relative_to(base).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in sorted(base.rglob('*')) if file.is_file()}


def invoke(env, script, *values, expected=0):
    result = subprocess.run([sys.executable, '-B', str(script), *map(str, values)], cwd=script.parent,
                            capture_output=True, text=True, env=env)
    require(result.returncode == expected, f'{script.name} {values}: {result.stdout} {result.stderr}')
    return result.stdout


def stage_upgrade(original, newer, version):
    shutil.copytree(original, newer)
    for name in ('plugin.json', '.claude-plugin/plugin.json', '.codebuddy-plugin/plugin.json',
                 '.workbuddy-plugin/plugin.json'):
        path = newer / 'plugin' / name
        if path.is_file():
            data = json.loads(path.read_text())
            path.write_text(json.dumps({**data, 'version': version}, ensure_ascii=False, indent=2))


def run_host(host, workspace, archives, registry, updated_packs, preview=None):
    work = workspace / host
    work.mkdir()
    package = work / 'original'
    config, demo, cache = work / 'config', work / 'Demo', work / 'cache'
    for folder in (config, demo, work / 'home'):
        folder.mkdir()
    env = {k: os.environ[k] for k in ('PATH', 'PYTHONPATH', 'SYSTEMROOT', 'TMPDIR') if k in os.environ}
    env.update(HOME=str(work / 'home'), USERPROFILE=str(work / 'home'), INDUSTRIAL_AGENT_CACHE=str(cache),
               INDUSTRIAL_AGENT_PACKS=str(archives / 'industries'), PYTHONDONTWRITEBYTECODE='1')
    with zipfile.ZipFile(archives / f'industrial-agent-{host}.zip') as source:
        require(source.testzip() is None, '候选包 CRC 错误')
        source.extractall(package)
    core = package / 'plugin'
    # Only the disposable, extracted copy gets this ephemeral public key.
    (core / 'references/industries/registry.json').write_text(json.dumps(registry))
    old_plugin = plugin_version(core)
    major, minor, patch = old_plugin.split('.')
    next_plugin = f'{major}.{minor}.{int(patch) + 1}'
    updated = work / 'updated'
    stage_upgrade(package, updated, next_plugin)
    installed = config / 'industrial-agent'
    args = ['--config-root', config, '--business-root', demo, '--offline']
    if host == 'copilot':
        handoff = invoke(env, package / 'install-plugin.py', *args, expected=2)
        require('host-native-install' in handoff and not installed.exists(), '宿主接管流程异常')
        args.append('--development-register')
    pending = 2 if host in ('codex', 'workbuddy') else 0

    def install(source, *flags, code=pending):
        return invoke(env, source / 'install-plugin.py', *args, *flags, expected=code)

    def tool(name, action, *values, code=0):
        return json.loads(invoke(env, installed / 'scripts' / name, action, '--business-root', demo,
                                 *values, expected=code))

    install(package, '--plan', code=0)
    require(not installed.exists(), '预览不应写入插件')
    install(package)
    install(package, '--check', code=0)
    require(plugin_version(installed) == old_plugin, '初始插件版本不符')
    require(len(list((installed / 'skills').glob('*/SKILL.md'))) == 14, '核心技能数量不符')
    area = demo / '.industrial-agent'
    require(not area.exists() and not cache.exists(), '仅安装不应建档或取包')
    require(tool('industry.py', 'match', '--request', '怎么安装凹印模板？')['decision']['status'] == 'none',
            '问答触发获取')
    require(not area.exists() and not cache.exists(), '问答不应建档或取包')
    tool('project_docs.py', 'prepare')
    (demo / 'documentation/机型.md').write_text('设备类型：六色凹版印刷机\n企业主色 #124E76\n')
    (area / 'docs/工程总览.md').write_text('[HMI](HMI.md)')
    (area / 'docs/HMI.md').write_text('六色模拟界面，客户主题由工程维护。')
    (area / 'references/保留.md').write_text('客户原有记录')
    (area / 'python-runtime.json').write_text('{"fixture": true}')
    config_file = area / 'project.json'
    data = json.loads(config_file.read_text())
    data.update(status='ready', projects=[{'path': '.', 'guide': 'docs/HMI.md', 'revision': 'demo-fixture-1'}])
    config_file.write_text(json.dumps(data))
    tool('project_docs.py', 'check')
    statement = '帮我做一个套准监测页面'
    result = tool('industry.py', 'fetch', '--request', statement)
    part = result['resource']
    require(part['module'] == 'registration' and part['source'] == 'offline', '首次匹配未按需取包')
    require(len(list(cache.rglob('*.zip'))) == 1, '不应预取其他行业或模块')
    require(tool('industry.py', 'fetch', '--request', statement)['resource']['source'] == 'cache', '重复取包')
    starter = Path(part['directory']) / 'skills/registration-monitor-ui/scripts/create-project.mjs'
    hmi = demo / 'hmi'
    subprocess.run(['node', str(starter), str(hmi)], check=True, capture_output=True, env=env)
    data['projects'][0]['path'] = 'hmi'
    config_file.write_text(json.dumps(data))
    (area / 'docs/HMI.md').write_text('六色模拟界面，企业主题 #124E76。[历史组件](../../hmi/' + TARGET + ')')

    def module(action, *flags, code=0):
        return tool('module_upgrade.py', action, '--component', COMPONENT, '--project', 'hmi', *flags, code=code)

    module('record', '--pack', 'registration', '--version', CURRENT)
    for name, original, custom in [('src/monitor-config.ts', 'units: 8,', 'units: 6,'),
                                    ('src/palette.css', '#137e9a', '#124e76'),
                                    (TARGET, '.axis-unit { color:', '.axis-unit { font-weight: 600; color:')]:
        path = hmi / name
        require(original in path.read_text(), '试点基线已变化 ' + name)
        path.write_text(path.read_text().replace(original, custom))
    (hmi / 'customer-local.txt').write_text('保留尚未提交的客户资料')
    before = hashes(demo)
    install(updated, code=1)
    require(plugin_version(installed) == old_plugin and hashes(demo) == before, '不得自动升级')
    install(updated, '--update')
    install(updated, '--check', code=0)
    require(plugin_version(installed) == next_plugin and hashes(demo) == before, '核心升级影响业务文件')
    env['INDUSTRIAL_AGENT_PACKS'] = str(updated_packs)
    fetch = tool('industry.py', 'fetch', '--module', 'registration', '--industry', 'gravure',
                 '--resource-version', NEXT)
    require(fetch['catalog']['revision'] == 2 and hashes(demo) == before, '取包不应应用升级')
    chart = hmi / TARGET
    customized = chart.read_bytes()
    chart.write_text(chart.read_text().replace(ORIGINAL, ' 客户样本'))
    conflict_snapshot = hashes(demo)
    conflict = module('plan', '--version', NEXT, code=1)
    require(conflict['status'] == 'conflict' and hashes(demo) == conflict_snapshot, '冲突时改动了工程')
    chart.write_bytes(customized)
    business = hashes(hmi)
    for outcome in ('restore', 'pending'):
        plan = module('plan', '--version', NEXT)
        token = plan['token']
        module('apply', '--version', NEXT, '--token', token)
        require(tool('project_docs.py', 'check', code=1)['modules'][0]['pending'], '待验收状态缺失')
        after = hashes(hmi)
        require(after.keys() == business.keys() and [p for p in after if after[p] != business[p]] == [TARGET],
                '升级范围超过历史组件')
        require(NEW_LABEL in chart.read_text() and 'font-weight: 600' in chart.read_text(), '客户样式或新标签缺失')
        if outcome == 'restore':
            module('restore', '--token', token)
            require(hashes(hmi) == business, '模拟验收失败后未恢复完整内容')
        else:
            invoke(env, installed / 'scripts/module_upgrade.py', 'accept', '--business-root', demo,
                   '--component', COMPONENT, '--project', 'hmi', '--token', token,
                   '--evidence', '隔离样例静态回归，六色与主题原样，仅历史组件变化', expected=1)
    require(tool('project_docs.py', 'check', code=1)['modules'][0]['pending'], '静态检查不得签收')
    require(tool('industry.py', 'fetch', '--request', statement)['resource']['version'] == CURRENT,
            '单组件更新不应改变父模板版本')
    notes = hashes(demo)
    install(updated, '--uninstall', code=0)
    require(not installed.exists() and hashes(demo) == notes, '卸载影响客户文件')
    install(updated)
    install(updated, '--check', code=0)
    require(hashes(demo) == notes and module('status')['active']['version'] == CURRENT and module('status')['pending']['incoming']['version'] == NEXT, '重装后记录丢失')
    require(tool('project_docs.py', 'check', code=1)['modules'][0]['pending'], '重装后待验收记录丢失')
    if preview:
        shutil.copytree(hmi, preview)
    return dict(plugin=old_plugin, simulatedUpdate=next_plugin, registration='development' if host == 'copilot'
                else 'local-config', actualHostInvocation=False, identity='industrial-agent', matched=result['decision'],
                downloads=sorted(p.name for p in cache.rglob('*.zip')), baseline=CURRENT,
                history=NEXT, acceptance='pending-runtime-verification', simulatedConflict=conflict['conflictLines'], simulationRestored=True,
                filesPreservedOnReinstall=len(notes), demoRevision=plan['demoRevision'],
                customerChartBefore=plan['before'], customerChartAfter=plan['after'])


def verify(archives, preview=None):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp).resolve()
        configured, key = fixture_channel(archives / 'industries')
        next_release(work / 'next', configured, key)
        return {host: run_host(host, work, archives, configured, work / 'next',
                               preview if host == 'copilot' else None) for host in PLATFORMS}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archives', type=Path, required=True)
    parser.add_argument('--preview', type=Path, help='可选的全新隔离示范目录')
    args = parser.parse_args()
    if args.preview and (args.preview.exists() or args.preview.resolve().is_relative_to(ROOT)):
        parser.error('请在仓库外提供全新预览目录')
    print(json.dumps(verify(args.archives.resolve(), args.preview), indent=2, ensure_ascii=False))

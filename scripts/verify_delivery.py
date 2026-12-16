"""Rebuild a delivery candidate from a Git file list and exercise extracted archives offline."""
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

from build import EXPORTS, ROOT


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def snapshot(destination, include_untracked):
    tracked = set(git('ls-files', '-z').decode().split('\0')) - {''}
    names = tracked.copy()
    if include_untracked:
        names.update(git('ls-files', '--others', '--exclude-standard', '-z', '--',
                         'skills', 'scripts', 'references', 'templates', 'agents', 'docs', 'com.github.copilot'
                         ).decode().split('\0'))
    files = {}
    for name in sorted(names - {''}):
        source = ROOT / name
        if (source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(ROOT)
                or {'.industrial-agent', 'node_modules', 'dist', '.git'} & set(Path(name).parts)
                or source.name.startswith('.env') or source.suffix in ('.key', '.pem', '.p12')):
            raise ValueError('请核实清单中的缺失、本地或敏感文件：' + name)
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
        files[name] = hashlib.sha256(target.read_bytes()).hexdigest()
    return {'revision': git('rev-parse', 'HEAD').decode().strip(), 'files': files,
            'untracked': sorted(files.keys() - tracked),
            'modified': git('diff', '--name-only', '-z', 'HEAD').decode().split('\0')[:-1]}


def verify_external(plugin, work, packs):
    # Use a separate workspace so neither the project plan nor the cache comes from the host.
    work.mkdir()
    demo = work / 'Demo'
    demo.mkdir()
    env = {**os.environ, 'INDUSTRIAL_AGENT_CACHE': str(work / 'cache')}

    def invoke(script, action, *options):
        command = [sys.executable, '-B', str(plugin / 'scripts' / script), action,
                   '--business-root', str(demo), *map(str, options)]
        return json.loads(subprocess.check_output(command, env=env))

    invoke('project_docs.py', 'prepare')
    area = demo / '.industrial-agent'
    manifest = area / 'project.json'
    data = json.loads(manifest.read_text())
    data.update(status='ready', projects=[{'path': 'hmi', 'guide': 'docs/HMI.md'}])
    (demo / 'hmi').mkdir()
    manifest.write_text(json.dumps(data))
    (area / data['overview']).write_text('[HMI](HMI.md)', encoding='utf-8')
    (area / 'docs/HMI.md').write_text('隔离模拟', encoding='utf-8')
    pack = packs / 'wastewater-1.1.0.zip'
    results = {}
    for route, count in [('prototype', 1), ('from-requirements', 2), ('customize', 2)]:
        args = ['--industry', '污水处理']
        if route == 'from-requirements':
            (demo / 'documentation/site.md').write_text('两座沉淀池', encoding='utf-8')
        if route == 'customize':
            args.extend(['--source', 'offline', '--offline-file', pack])
        sync = invoke('industry.py', 'sync', *args)
        check = invoke('project_docs.py', 'check')
        target = work / route
        invoke('industry.py', 'generate', '--artifact', target)
        result = invoke('industry.py', 'check', '--artifact', target)
        if (result['plan']['route'] != route or result['actual']['tankCount'] != count
                or check['industry']['status'] != 'ready'):
            raise ValueError('污水处理资料与产物不一致')
        for path in target.iterdir():
            if any(term in path.read_text(encoding='utf-8') for term in ('凹印', '套准', 'gravure', 'PU1')):
                raise ValueError('混入其他行业内容')
        results[route] = result['actual']
    if sync['resource']['source'] != 'offline' or result['resource']['source'] != 'cache':
        raise ValueError('离线导入或缓存复用失败')
    results['resource'] = result['resource']
    return results


def verify_package(archive, folder, host):
    with zipfile.ZipFile(archive) as package:
        for name in package.namelist():
            if any(part in name for part in ('scripts/fixtures/', 'skills/gravure-', 'skills/registration-monitor-ui/',
                                             'assets/gravure', 'industrial-3d/', 'create-gravure-hmi.mjs',
                                             'gravure-integration.md', 'industry-examples.md', 'level.html.in',
                                             'industries/wastewater.json', 'industries/gravure.json')):
                raise ValueError('外置示范或测试资料进入核心包')
            if (Path(name).is_absolute() or '..' in Path(name).parts or
                    {'.industrial-agent', '.git', 'node_modules', 'dist'} & set(Path(name).parts)):
                raise ValueError('交付包包含越界路径或本机数据：' + name)
        package.extractall(folder)
    plugin = folder if host == 'agent-plugin' else folder / 'plugin'
    demo = folder.parent / (host + '-Demo')
    demo.mkdir()
    if host == 'cline':
        installer = [sys.executable, '-I', '-B', '-S', str(folder / 'install.py'), '--workspace', str(demo)]
        for flags, expected in ((['--plan'], 'planned'), ([], 'installed'), (['--check'], 'unchanged')):
            outcome = json.loads(subprocess.check_output(installer + flags))
            if outcome['status'] != expected or outcome['actualHostInvocation'] is not False:
                raise ValueError('Cline 文件接入未达到预期')
        plugin = demo / '.cline/skills/industrial-agent/core'
    tool = plugin / 'scripts/project_docs.py'
    command = [sys.executable, '-B', str(tool)]
    args = ['--business-root', str(demo)]
    subprocess.run(command + ['inbox', *args], check=True, stdout=subprocess.PIPE)
    area = demo / '.industrial-agent'
    if area.exists():
        raise ValueError('安装阶段提前建档')
    subprocess.run(command + ['prepare', *args], check=True, stdout=subprocess.PIPE)
    packs = archive.parent / 'industries'
    env = {**os.environ, 'INDUSTRIAL_AGENT_CACHE': str(folder.parent / (host + '-cache')),
           'INDUSTRIAL_AGENT_PACKS': str(packs)}
    planner = [sys.executable, '-B', str(tool.with_name('industry.py'))]
    selection = json.loads(subprocess.check_output(
        planner + ['fetch', '--request', '帮我做一个凹印套准监测页面'], env=env))
    part = selection['resource']
    if (part['module'] != 'registration' or part['requires'] or part['source'] != 'offline'
            or len(list(Path(env['INDUSTRIAL_AGENT_CACHE']).rglob('*.zip'))) != 1
            or not (Path(part['directory']) / 'skills/registration-monitor-ui/SKILL.md').is_file()):
        raise ValueError('专项任务没有按需获取套准监测模块')
    info = json.loads(subprocess.check_output(planner + ['fetch', '--industry', '凹印'], env=env))['resource']
    if info['source'] != 'offline' or info['id'] != 'gravure':
        raise ValueError('凹印外置包获取失败')
    generator = Path(info['directory']) / 'skills/hmi-development/scripts/create-gravure-hmi.mjs'
    subprocess.run(['node', str(generator), str(demo / 'hmi'), '--units', '5', '--unwind', '1'],
                   check=True, stdout=subprocess.PIPE)
    for name in ('package.json', 'package-lock.json', '.npmrc', 'tsconfig.json', 'src/main.ts',
                 'src/components/PressOverview.vue', 'src/components/gravure/GravureLine.vue'):
        if not (demo / 'hmi' / name).is_file():
            raise ValueError('示范应用缺少 ' + name)
    profile = (demo / 'hmi/src/domain/machineDefaults.ts').read_text()
    if '"units":5,"unwind":1,"rewind":2' not in profile:
        raise ValueError('五色示范机型生成失败')
    manifest = area / 'project.json'
    data = json.loads(manifest.read_text())
    data.update(status='ready', projects=[{'path': 'hmi', 'guide': 'docs/HMI.md'}])
    manifest.write_text(json.dumps(data))
    (area / data['overview']).write_text('[HMI](HMI.md)', encoding='utf-8')
    (area / 'docs/HMI.md').write_text('[入口](../../hmi/src/main.ts)', encoding='utf-8')
    (demo / 'documentation/首单.md').write_text('五色、单放双收，首单五组全部参与。企业主色 #124E76', encoding='utf-8')
    subprocess.run(planner + ['sync', *args, '--industry', '凹印', '--source', 'auto'], env=env, check=True, stdout=subprocess.PIPE)
    wrong = subprocess.run(planner + ['check', *args, '--artifact', str(demo / 'hmi')], env=env, stdout=subprocess.PIPE)
    if not wrong.returncode or 'recipeUnits' not in str(json.loads(wrong.stdout)['errors']):
        raise ValueError('错误配方未被拦截')
    artifact = str(folder.parent / (host + '-simulation'))
    subprocess.run(planner + ['generate', *args, '--artifact', artifact], env=env, check=True, stdout=subprocess.PIPE)
    actual = json.loads(subprocess.check_output(planner + ['check', *args, '--artifact', artifact], env=env))['actual']
    if actual != {'units': 5, 'unwind': 1, 'rewind': 2, 'primaryColor': '#124e76',
                  'recipeUnits': ['PU1', 'PU2', 'PU3', 'PU4', 'PU5']}:
        raise ValueError('实际示范与原件要求不一致')
    report = json.loads(subprocess.check_output(command + ['check', *args], env=env))
    report['simulation'] = actual
    if host == 'cline':
        report['cline'] = outcome
    report['module'] = {k: v for k, v in part.items() if k != 'directory'}
    report['gravureResource'] = {k: v for k, v in info.items() if k != 'directory'}
    report['wastewater'] = verify_external(plugin, folder.parent.resolve() / (host + '-wastewater'), packs)
    # Run the extracted tool against a small, non-customer host fixture.
    from test_gravure_demo import fixture
    base = folder.parent.resolve() / (host + '-integration')
    base.mkdir()
    fixture(base)
    subprocess.run(planner + ['sync', '--business-root', str(base), '--source', 'auto'],
                   check=True, stdout=subprocess.PIPE, env=env)
    adapter = [sys.executable, '-B', str(tool.with_name('gravure_demo.py'))]
    for action in ('plan', 'apply', 'check'):
        result = json.loads(subprocess.check_output(adapter + [action, '--business-root', str(base)], env=env))
        if action == 'check':
            report['integration'] = result
    if not (base / 'rt-app/application/sim/gravure.c').is_file():
        raise ValueError('缺少仿真模块')
    loop = base / 'edge-gateway/src/rt_loop'
    for name in ('cycle.c.in', 'sdk.py', 'run.py', 'gateway.cjs', 'loop.cjs', 'verify.cjs',
                 'preview/preview.cjs', 'preview/package.json', 'preview/package-lock.json'):
        if not (loop / name).is_file():
            raise ValueError('交付包缺少厂商仿真资源 ' + name)
    subprocess.run([sys.executable, '-B', str(loop / 'run.py'), '--help'],
                   check=True, stdout=subprocess.PIPE)
    report['integration']['rtLoopGenerated'] = True
    return report


def verify(output, include_untracked):
    output.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary)
        source = work / 'source'
        report = snapshot(source, include_untracked)
        subprocess.run([sys.executable, '-B', 'scripts/build.py', '--platform', 'all',
                        '--archives', '--output', str(work / 'build')], cwd=source, check=True)
        archives = work / 'build/archives'
        checksums = {name: value for value, name in
                     (line.split() for line in (archives / 'SHA256SUMS').read_text().splitlines())}
        report['packages'] = {}
        for host in EXPORTS:
            archive = archives / f'industrial-agent-{host}.zip'
            if hashlib.sha256(archive.read_bytes()).hexdigest() != checksums[archive.name]:
                raise ValueError('校验和不符：' + archive.name)
            report['packages'][host] = verify_package(archive, work / host, host)
        shutil.copytree(archives, output / 'archives')
        (output / 'baseline.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n',
                                              encoding='utf-8')
        print(f"已检查 {len(report['files'])} 个输入和 {len(EXPORTS)} 个包，"
              f"其中 {len(report['untracked'])} 个输入尚未跟踪。仅验证本地候选包。")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='新的本地验收目录')
    parser.add_argument('--include-untracked', action='store_true', help='同时检查已审阅的未跟踪源码')
    args = parser.parse_args()
    target = args.output.resolve()
    if target.is_relative_to(ROOT) and not target.is_relative_to(ROOT / 'output'):
        parser.error('仓库内验收产物只写入 output/ 的新子目录')
    if target == ROOT / 'output':
        parser.error('请指定 output/ 内的新子目录')
    verify(target, args.include_untracked)

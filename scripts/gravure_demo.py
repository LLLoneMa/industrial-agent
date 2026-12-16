"""Plan, apply or validate the gravure simulation inside a registered Vue/RT/gateway Demo."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import subprocess

import yaml

import industry
import file_transaction
from project_docs import area_path, business_root, read_manifest
from point_contract import validate_points, compare_points, describe

PACK = Path(__file__).resolve().parents[1]
ASSETS = PACK / 'skills/hmi-development/assets'
TEMPLATE = ASSETS / 'gravure-integration'
RECEIPT = '.industrial-agent/references/gravure-demo.json'
HMI = 'hmi/src/gravure/'
RT = 'rt-app/application/sim/'
EDGE = 'edge-gateway/src/'
RT_LOOP = EDGE + 'rt_loop/'
LOOP_FILES = ('cycle.c.in', 'sdk.py', 'run.py', 'gateway.cjs', 'loop.cjs', 'verify.cjs',
              'preview/preview.cjs', 'preview/package.json', 'preview/package-lock.json')
THEME = HMI + 'theme.css'
NOTE = '.industrial-agent/references/gravure-demo.md'


def checked(root, name):
    path = root / name
    if not path.is_relative_to(root) or '..' in Path(name).parts:
        raise ValueError('超出业务根')
    for parent in [path, *path.parents]:
        if parent == root:
            break
        if parent.is_symlink():
            raise ValueError('不沿符号链接写入或读取文件 ' + name)
    return path


def text(root, name):
    return checked(root, name).read_text(encoding='utf-8')


def checksum(value):
    return hashlib.sha256(value.encode()).hexdigest()


def plugin_version():
    for folder in ('.', '.claude-plugin', '.codebuddy-plugin', '.workbuddy-plugin', '.codex-plugin'):
        manifest = industry.PLUGIN / folder / 'plugin.json'
        if manifest.is_file():
            return json.loads(manifest.read_text(encoding='utf-8'))['version']
    raise ValueError('请核实宿主插件清单及版本')


def check_objects(root, points=None):
    """Read the base Demo exports as data, never evaluate the JS module."""
    actual = json.loads(text(root, 'rt-app/generated/available_objects.json'))
    edge = json.loads(text(root, EDGE + 'assets/available_objects.json'))
    module = text(root, 'hmi/src/assets/available_objects.js')
    match = re.fullmatch(r'\s*export\s+default\s+(\{.*\})\s*;?\s*', module, re.S)
    if not match or not isinstance(actual, dict) or not actual:
        raise ValueError('无法安全核实对象导出格式')
    hmi = json.loads(match[1])
    invalid = validate_points(actual, label='RT 导出') + validate_points(hmi, label='HMI 导出')
    if invalid:
        raise ValueError(describe(invalid))
    if set(hmi) != set(actual) or actual != edge:
        raise ValueError('RT、网关、HMI 的对象导出不一致')
    source = json.loads(text(root, 'rt-app/object_dictionary/previous_session.json'))['object_dictionary']
    registrations = text(root, 'rt-app/generated/object_dictionary_generated.c')
    aggregate = text(root, 'hmi/src/assets/all_available_objects.ts')
    if '...available_objects' not in aggregate or any(name in aggregate for name in actual):
        raise ValueError('请核实 HMI 聚合字典及内部别名')
    if {k for k,v in source.items() if v.get('is_active')} != set(actual):
        raise ValueError('已启用的 OD 对象与 RT 导出不一致')
    if not {'rt_error.error_nr', 'rt_error.error_flag'} <= set(actual):
        raise ValueError('缺少基础 Demo 的诊断对象')
    for name, entry in actual.items():
        definition = source[name]
        if definition['var_type'].removesuffix('_t').upper() != entry['type']:
            raise ValueError('OD 类型不一致 ' + name)
        for field in ('oid', 'sid', 'is_read_only', 'is_persistent', 'unit', 'offset', 'multiplier'):
            if industry.encoded(entry.get(field)) != industry.encoded(definition.get(field)):
                raise ValueError(f'OD 定义与导出不一致 {name}.{field}')
        register = (rf"ObjectDictionary_Register\(\s*{entry['oid']},\s*{entry['sid']},\s*"
                    rf"\(object_dictionary_details_t\)\s*\{{\s*&{re.escape(name)},\s*"
                    rf"OD_VARTYPE_{re.escape(entry['type'])}\s*,")
        if len(re.findall(register, registrations)) != 1:
            raise ValueError('需核实 RT 注册代码 ' + name)
        for field in ('oid', 'sid', 'type', 'is_read_only', 'is_persistent'):
            if field not in entry or industry.encoded(entry[field]) != industry.encoded(hmi[name].get(field)):
                raise ValueError(f'对象导出不一致 {name}.{field}')
        # The vendor JSON uses null where its JS export omits an unset property.
        # Compare typed values so e.g. 0, 1 and false never count as unset.
        for field in ('unit', 'offset', 'multiplier'):
            if industry.encoded(entry.get(field)) != industry.encoded(hmi[name].get(field)):
                raise ValueError(f'HMI 与 RT 对象导出不一致 {name}.{field}，请核实转换依据')
    if points is not None:
        differences = compare_points(points, actual, exact=False)
        if differences:
            raise ValueError(describe(differences))
    return len(actual)


def dependencies(root):
    """Keep the original pnpm graph. Add only the pinned 3D packages and their transitive closure."""
    package = json.loads(text(root, 'hmi/package.json'))
    if not package.get('packageManager', '').startswith('pnpm@') or not all(
            key in package['dependencies'] for key in ('vue', 'vue-router', 'primevue')):
        raise ValueError('需要匹配 Vue、PrimeVue、pnpm 工程')
    raw = text(root, 'hmi/pnpm-lock.yaml')
    lock = yaml.safe_load(raw)
    if lock['lockfileVersion'] != '9.0':
        raise ValueError('请先核实 pnpm 锁文件版本')
    result = {}
    pinned = json.loads((TEMPLATE / 'three-lock.json').read_text())
    for section, name, version in [('dependencies', 'three', '0.178.0'), ('devDependencies', '@types/three', '0.178.1')]:
        importer = lock['importers']['.'][section]
        existing = package[section].get(name)
        if existing == version and importer.get(name, {}).get('version') == version:
            continue
        if any(name in package[x] or name in lock['importers']['.'][x] for x in ('dependencies','devDependencies')):
            raise ValueError('保留现有依赖，请核实版本 ' + name)
        package[section][name] = version
        marker = '\n    ' + section + ':\n'
        if raw.partition('\npackages:')[0].count(marker) != 1:
            raise ValueError('无法唯一识别 pnpm 入口')
        raw = raw.replace(marker, marker + f"      '{name}':\n        specifier: {version}\n        version: {version}\n", 1)
        result['hmi/package.json'] = json.dumps(package, ensure_ascii=False, indent=4) + '\n'
    for section, entries in pinned.items():
        additions = {}
        for name, info in entries.items():
            if name not in lock[section]:
                additions[name] = info
            elif lock[section][name] != info:
                raise ValueError('保留已有依赖摘要，请核实 ' + name)
        if additions:
            marker = '\n' + section + ':\n'
            if raw.count(marker) != 1:
                raise ValueError('无法识别锁文件段 ' + section)
            block = yaml.safe_dump({section: additions}, sort_keys=False, width=200).split('\n', 1)[1]
            raw = raw.replace(marker, marker + '\n' + block)
            result['hmi/pnpm-lock.yaml'] = raw
    return result


def hooks(root):
    changes = {}
    def patch(name, anchor, replacement):
        original = text(root, name)
        content = changes.get(name, original)
        if content.count(replacement) == 1:
            return
        if content.count(anchor) != 1 or 'gravure' in original and name not in changes:
            raise ValueError('接入位置冲突，保留现有代码 ' + name)
        changes[name] = content.replace(anchor, replacement)

    patch('hmi/src/router/index.js', '  routes: [', """  routes: [
    { path: '/gravure', name: 'gravure', component: () => import('@/gravure/Press.vue') },""")
    patch('hmi/src/router/index.js', 'export default router;', '''// Do not reuse ServiceCom state when crossing the simulation boundary.
router.beforeEach(to => {
  if ((to.name === 'gravure') !== /^[/]gravure[/]?$/i.test(location.pathname)) {
    location.assign(to.fullPath);
    return false;
  }
});
export default router;''')
    patch('hmi/src/layout/AppSidebar.vue', '    items: [', """    items: [
      { label: '凹印仿真', icon: 'pi pi-fw pi-sliders-h', url: '/gravure' },""")
    patch('hmi/src/main.js', 'alarmConnection.start();', """if (!document.querySelector('meta[name="ia-preview"]') &&
    !/^[/]gravure[/]?$/i.test(location.pathname)) alarmConnection.start();""")
    if checked(root, 'hmi/src/layout/AppTopbar.vue').exists():
        patch('hmi/src/layout/AppTopbar.vue', '<LoginComponent />',
              '<LoginComponent v-if="!gravurePreview" /><a v-else href="/gravure">进入凹印仿真</a>')
        patch('hmi/src/layout/AppTopbar.vue', '<script setup>',
              """<script setup>
const gravurePreview = !!document.querySelector('meta[name="ia-preview"]');""")
    if 'const model = computed(() => [' in text(root, 'hmi/src/layout/AppSidebar.vue'):
        patch('hmi/src/layout/AppSidebar.vue', 'const model = computed(() => [',
              """const model = computed(() => document.querySelector('meta[name="ia-preview"]')
  ? [{ items: [{ label: '只读诊断', to: '/' }, { label: '凹印仿真', url: '/gravure' }] }]
  : [""")
    patch('hmi/src/App.vue', 'setupTdsConnection({', """const gravureSimulation = /^[/]gravure[/]?$/i.test(location.pathname);
if (!gravureSimulation) setupTdsConnection({""")
    patch('hmi/src/App.vue', 'v-if="!allConnected"', 'v-if="!gravureSimulation && !allConnected"')
    patch('hmi/src/App.vue', 'const connState = useConnectionStatus();',
          'const connState = gravureSimulation ? null : useConnectionStatus();')
    patch('hmi/src/App.vue', '() => connState.wsConnected &&', '() => connState?.wsConnected &&')
    dashboard = 'hmi/src/views/Dashboard.vue'
    patch(dashboard, 'import { useLiveData }', 'import { useLiveData, useConnectionStatus }')
    patch(dashboard, 'const ld = useLiveData([', '''const gravureLink = useConnectionStatus();
const online = computed(() => gravureLink.wsConnected && gravureLink.machineConnected);
const ld = useLiveData([''')
    patch(dashboard, 'title="Sample"', 'title="ServiceCom · RT 只读诊断"')
    patch(dashboard, ':highlight="!!ld.errorFlag?.val"', ':highlight="online && !!ld.errorFlag?.val"')
    patch(dashboard, "ld.errorFlag?.val ? 'True' : 'False'",
          "!online.value || ld.errorFlag?.val == null ? '—' : ld.errorFlag.val ? 'True' : 'False'")
    patch(dashboard, 'ld.errorNr?.val != null ?', 'online.value && ld.errorNr?.val != null ?')
    main = 'rt-app/application/rt_main.c'
    patch(main, '#include "rt_main.h"', '#include "rt_main.h"\n#ifdef RT_APPLICATION_USE_SIM\n#include "sim/gravure.h"\n#endif')
    for name, call in [('init', 'init'), ('cyc', 'cycle')]:
        line = 'void rt_main_' + name + '(void) {'
        patch(main, line, line + '\n#ifdef RT_APPLICATION_USE_SIM\n    gravure_' + call + '();\n#endif')
    marker = '  add_compile_definitions(RT_APPLICATION_USE_SIM)'
    patch('rt-app/CMakeLists.txt', marker, marker + '\n  list(APPEND SIM_SOURCES ${CMAKE_CURRENT_SOURCE_DIR}/application/sim/gravure.c)')
    return changes


def rendered(model, report):
    data = {key: value for key, value in model.items() if key != 'primaryColor'}
    data['contract'] = industry.digest(data)
    mask = sum(1 << (int(id_[2:]) - 1) for id_ in data['recipeUnits'])
    profile = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    files = {
        HMI + 'profile.json': profile, EDGE + 'gravure.json': profile,
        THEME: '.press { --press-primary: ' + model.get('primaryColor', '#126784') + '; }\n',
        RT + 'gravure_profile.h': (f'#define PRESS_UNITS {data["units"]}\n#define PRESS_RECIPE {mask}\n'
                                   f'#define PRESS_PROFILE "{data["contract"]}"\n'),
    }
    files[NOTE] = (
        '# 凹印仿真接入\n\n'
        f"安装 {data['units']} 色组，放卷 {data['unwind']} 轴，收卷 {data['rewind']} 轴。"
        f"首单参与组为 {'、'.join(data['recipeUnits'])}，与运行时切换的仿真配方分开记录。\n\n"
        f"主色 {model.get('primaryColor', '#126784')}。套准统计页{'已接入' if report else '未启用'}。"
        '详见[目标与资料来源](industry-plan.json)。\n\n'
        '现有 Vue 工程的 /gravure 入口只读写隔离仿真。网关按 100 ms 周期运行同一 C 模块，'
        '速度为 m/min，偏差为 mm。仿真启停、配方、套准、报警均无设备写入。'
        'ServiceCom 诊断仍使用原有导出。SDK 构建、实时性与现场验证单独记录。\n\n'
        '从业务根运行 `python3 edge-gateway/src/gravure_sim.py --rt rt-app/application/sim --dist hmi/dist`，'
        '使用已构建的 HMI 和本机 C 编译器。\n')
    for name, folder in [('Press.vue', HMI), ('usePress.ts', HMI), ('gravure.c', RT),
                         ('gravure.h', RT), ('gravure_sim.py', EDGE)]:
        files[folder + name] = (TEMPLATE / name).read_text(encoding='utf-8')
    for filename in LOOP_FILES:
        files[RT_LOOP + filename] = (TEMPLATE / 'rt-loop' / filename).read_text(encoding='utf-8')
    files[NOTE] += (
        '\n厂商仿真在 Linux x64 隔离副本中执行。运行 '
        '`python3 -B edge-gateway/src/rt_loop/run.py verify` 验证组件、ServiceCom 和 RT，'
        '已构建 HMI 后使用同一入口的 serve 启动。仅限仿真，生产字典不变。'
        '生成源码不代表已完成厂商验证。\n')
    files[NOTE] += (
        '\n在线隔离预览仅供受限的 HTTPS 独立域名。先构建当前 HMI，再从业务根执行 '
        '`npm ci --ignore-scripts --no-audit --no-fund --prefix edge-gateway/src/rt_loop/preview`，'
        '然后运行 `python3 -B edge-gateway/src/rt_loop/run.py serve --preview-host "$PREVIEW_HOST"`。'
        'PREVIEW_HOST 取自受限 Ports 的 8080 域名，不含协议和路径。'
        '在终端输入本浏览器配对编号后刷新，10 分钟有效，输入 revoke 撤销。'
        '首页仅显示隔离诊断，/gravure 只操作本次仿真。Ctrl+C 结束。\n')
    files[HMI + 'pages.ts'] = ("export { default as Report } from './Report.vue';\n"
                               if report else "export const Report = null;\n")
    if report:
        files[HMI + 'Report.vue'] = (TEMPLATE / 'Report.vue').read_text(encoding='utf-8')
    manifest = json.loads((PACK / 'references/industries/gravure.json').read_text(encoding='utf-8'))
    origin = PACK / manifest['resources']['overview']
    for name in json.loads((ASSETS / 'gravure-model-files.json').read_text()):
        files[HMI + 'line/' + name] = (origin / name).read_text(encoding='utf-8')
    return files


def prepare(root, scope='full', points=None):
    file_transaction.assert_ready(root)
    result = industry.run('check', root, {})
    if result['errors']:
        raise ValueError('，'.join(result['errors']))
    plan = result['plan']
    if plan['industry'] != 'gravure' or plan['manualFields']:
        raise ValueError('需要已核实的凹印模型，扩展字段请按实际需求适配')
    manifest = read_manifest(root, area_path(root))
    if not {'hmi','edge-gateway','rt-app'} <= {p['path'] for p in manifest['projects'] if 'workspace' not in p}:
        raise ValueError('请核实当前业务根的三个已登记目标')
    receipt = industry.load_plan(checked(root, RECEIPT))
    if not receipt and scope != 'full':
        raise ValueError('尚未完整接入，不能局部更新')
    report = bool(receipt.get('report')) or scope == 'report'
    expected = rendered(plan['model'], report)
    previous = receipt.get('files', {})
    changes = {}
    if scope == 'full':
        changes.update(hooks(root))
        changes.update(dependencies(root))
    objects = check_objects(root, points) if scope == 'full' or points is not None else None
    for name, value in expected.items():
        if scope != 'full' and name not in (NOTE, THEME, HMI+'profile.json', HMI+'pages.ts', HMI+'Report.vue'):
            continue
        file = checked(root, name)
        actual = text(root, name) if file.exists() else None
        if actual == value:
            continue
        # Preserve appended customer styles only when our original rule is unchanged.
        # Never adopt the customer's suffix into the generated-file checksum.
        if (name == THEME and previous.get(name) == checksum(value) and actual
                and actual.startswith(value) and '--press-primary' not in actual[len(value):]):
            continue
        if actual is not None and previous.get(name) != checksum(actual):
            raise ValueError('客户修改或同名文件，保留并核实差异 ' + name)
        if previous.get(name) and actual is None:
            raise ValueError('已有文件缺失，先核实删除原因 ' + name)
        if (scope == 'theme' and name not in (NOTE, THEME)) or (scope == 'report' and name not in (NOTE, HMI+'Report.vue', HMI+'pages.ts')):
            raise ValueError('超出局部任务范围 ' + name)
        if receipt and name in previous and name not in {HMI+'profile.json', EDGE+'gravure.json', RT+'gravure_profile.h',
                                                        NOTE, THEME, HMI+'pages.ts'}:
            raise ValueError('示范版本与现有工程不同，需显式升级 ' + name)
        changes[name] = value
    if receipt and any(k not in expected for k in changes):
        raise ValueError('客户接入位置发生变化，需复核')
    if not receipt:
        guides = [manifest['overview']] + [p['guide'] for p in manifest['projects']
                                         if p['path'] in ('hmi', 'rt-app', 'edge-gateway')]
        for guide in guides:
            name = '.industrial-agent/' + guide
            current = text(root, name)
            link = os.path.relpath(root / NOTE, (root / name).parent).replace(os.sep, '/')
            if link not in current:
                changes[name] = current.rstrip() + '\n\n[凹印仿真接入与运行范围](' + link + ')\n'
    baseline = receipt.copy() or {
        'schemaVersion': 1, 'mode': 'simulation', 'industryVersion': plan['version'],
        'pluginVersion': plugin_version(),
        'projects': {p['path']: p.get('revision') for p in manifest['projects']},
        'files': {key: checksum(value) for key,value in expected.items()}}
    baseline['report'] = report
    baseline['files'].update({key: checksum(value) for key,value in changes.items() if key in expected})
    if not receipt or changes:
        changes[RECEIPT] = json.dumps({**baseline,'checksum':industry.digest(baseline)}, indent=2) + '\n'
    return changes, objects


def apply(root, changes, scope='full', points=None):
    # Freeze the observed files before revalidating the business plan; persist recovery data first.
    before = {name: file_transaction.fingerprint(checked(root, name)) for name in changes}
    guard_names = ['.industrial-agent/project.json', '.industrial-agent/' + industry.PLAN]
    plan = industry.load_plan(checked(root, '.industrial-agent/' + industry.PLAN))
    guard_names.extend(s['path'] for s in plan.get('sources', []) if not s.get('workspace'))
    guard_names.extend(['rt-app/generated/available_objects.json',
                        EDGE + 'assets/available_objects.json', 'hmi/src/assets/available_objects.js',
                        'rt-app/object_dictionary/previous_session.json',
                        'rt-app/generated/object_dictionary_generated.c'])
    guards = {name: file_transaction.fingerprint(checked(root, name)) for name in guard_names}
    if prepare(root, scope, points)[0] != changes:
        raise ValueError('工程已变化，请重新核实计划')
    result = file_transaction.apply(root, changes, receipt=RECEIPT if changes else None,
                                    guards=guards, expected=before)
    if result['status'] == 'conflict':
        raise ValueError('事务存在冲突，先核对 file_transaction.py status：' + result['id'])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['plan','apply','check','verify-rt'])
    parser.add_argument('--business-root', type=Path, required=True)
    parser.add_argument('--scope', choices=['full','theme','report'], default='full')
    parser.add_argument('--points', help='已核实的业务根内 JSON 点表相对路径')
    parser.add_argument('--sdk-python', default='python3', help='厂商 OD 配置器所在的 Python 解释器')
    args = parser.parse_args()
    try:
        root = business_root(args.business_root)
        if args.points and (Path(args.points).is_absolute() or not args.points.endswith('.json')
                            or '.industrial-agent' in Path(args.points).parts):
            raise ValueError('请使用工程内业务点表 JSON 相对路径')
        points = json.loads(text(root, args.points)) if args.points else None
        changes, objects = prepare(root, args.scope, points)
        if args.action == 'verify-rt':
            if args.scope != 'full' or changes:
                raise ValueError('请先完成全量接入并核对源码差异，再运行厂商仿真')
            # The host SDK can use a different interpreter from the plugin.
            subprocess.run([args.sdk_python, '-B', str(checked(root, RT_LOOP + 'run.py')), 'verify'],
                           cwd=root, check=True, stdout=sys.stderr)
        if args.action == 'apply' and changes:
            apply(root, changes, args.scope, points)
            if prepare(root, args.scope, points)[0]:
                raise ValueError('写入后仍存在差异')
        print(json.dumps({'mode':'simulation', 'action':args.action, 'objects':objects, 'files':list(changes)},
                         ensure_ascii=False, indent=2))
        return int(bool(changes) and args.action == 'check')
    except (OSError, ValueError, KeyError, TypeError, yaml.YAMLError, subprocess.CalledProcessError) as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())

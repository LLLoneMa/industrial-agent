"""Build only the simulation target, in a private fresh copy of this Demo."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
BASE = {'rt_error.error_nr', 'rt_error.error_flag'}
FIELDS = 'command ack accepted speed fault recipe rev heartbeat units'.split()
TARGET = 'rt_app_sample-linux_x64_sim'
BUILD_LINKS = {
    'compile_commands.json': Path('.build') / TARGET / 'Debug/compile_commands.json',
    'coverage_report': Path('.build') / ('testing-' + TARGET) / 'Debug/coverage_report',
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def sim_version(binary):
    path = binary.with_name('rt-app.version_info.json')
    require(path.is_file() and path.resolve() == path, '本次仿真构建缺少有效的版本文件')
    record = read(path)
    require(isinstance(record, dict) and record.get('name') == 'rt-app'
            and record.get('target') == 'linux_x64_sim'
            and isinstance(record.get('version'), str) and record['version'].strip()
            and isinstance(record.get('dependencies'), list), '厂商仿真版本信息无效')
    return path


def profile_for(root):
    profile = read(root / 'hmi/src/gravure/profile.json')
    require(profile == read(root / 'edge-gateway/src/gravure.json'), 'HMI 与网关机型不一致')
    data = {k: v for k, v in profile.items() if k != 'contract'}
    digest = hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    n, recipe = data['units'], data['recipeUnits']
    ids = [f'PU{i}' for i in range(1, n + 1)]
    require(profile['contract'] == digest and 3 <= n <= 14 and recipe
            and len(set(recipe)) == len(recipe) and set(recipe) <= set(ids), '无效机型或首单')
    mask = sum(1 << ids.index(unit) for unit in recipe)
    header = (root / 'rt-app/application/sim/gravure_profile.h').read_text()
    require(header == f'#define PRESS_UNITS {n}\n#define PRESS_RECIPE {mask}\n#define PRESS_PROFILE "{digest}"\n',
            'RT 机型与首单不一致')
    return profile


def inject(rt, profile):
    # Use positive signed INT32 chunks for the complete model fingerprint.
    tags = [int(profile['contract'][i:i+7], 16) for i in range(0, 64, 7)]
    outputs = {f'tag{i}': str(v) for i, v in enumerate(tags)}
    outputs.update({f'dev{i}': f'gravure_deviation({i})' for i in range(1, profile['units'] + 1)})
    fields = FIELDS + list(outputs)
    declarations = ''.join(f'    int32_t {k};\n' for k in fields)
    assignments = '\n'.join(f'    ia_sim.{k} = {value};' for k, value in outputs.items())
    header = '#ifdef RT_APPLICATION_USE_SIM\ntypedef struct {\n' + declarations
    header += '} ia_sim_t;\nextern ia_sim_t ia_sim;\n#endif'
    code = (HERE / 'cycle.c.in').read_text().replace('/* outputs */', assignments)

    def patch(name, anchor, after):
        path = rt / 'application' / name
        source = path.read_text()
        require(source.count(anchor) == 1 and 'ia_sim' not in source, f'仿真接入冲突 {name}')
        path.write_text(source.replace(anchor, after))

    marker = 'extern rt_error_t rt_error;'
    patch('rt_main.h', marker, marker + '\n' + header)
    marker = '#include "rt_sdk.h"'
    # Both edits to rt_main.c are scoped to this copy.
    main = rt / 'application/rt_main.c'
    call = '#ifdef RT_APPLICATION_USE_SIM\n    gravure_cycle();\n#endif'
    require(main.read_text().count(call) == 1, '请核实 RT 仿真周期入口')
    main.write_text(main.read_text().replace(call, call.replace('gravure_cycle', 'press_step')))
    patch('rt_main.c', marker, marker + '\n' + code)
    return fields


def validate(old, new, fields, source):
    expected = {'ia_sim.' + field for field in fields}
    require(set(old) == BASE and set(new) == BASE | expected and all(new[k] == v for k, v in old.items()),
            '厂商导出与基础对象或仿真字段不一致')
    ids = {(o['oid'], o['sid']) for o in new.values()}
    require(len(ids) == len(new), '对象标识重复')
    for name in expected:
        o = new[name]
        require(o['type'] == 'INT32' and o['is_read_only'] is (name != 'ia_sim.command')
                and o['is_persistent'] is False, '仿真读写属性异常 ' + name)
        pattern = (rf"ObjectDictionary_Register\(\s*{o['oid']},\s*{o['sid']},\s*"
                   rf"\(object_dictionary_details_t\)\s*\{{\s*&{re.escape(name)},\s*OD_VARTYPE_INT32\s*,")
        require(len(re.findall(pattern, source)) == 1, '仿真注册不一致 ' + name)


def copy_sources(source, rt):
    require(not source.is_symlink(), '请核实 RT 源树中的符号链接')
    ignore = shutil.ignore_patterns('.git', '.build', 'build', 'analysis', 'CMakeUserPresets.json',
                                    '.industrial-agent', '.env*', '*.pem', '*.key', '*.p12', 'node_modules')

    def exclude(directory, names):
        skipped = ignore(directory, names)
        if Path(directory) == source:
            # Skip known SDK outputs without ever following them into a prior build.
            for name, target in BUILD_LINKS.items():
                link = source / name
                if link.is_symlink() and link.readlink() in (target, source / target):
                    skipped.add(name)
        return skipped

    shutil.copytree(source, rt, symlinks=True, ignore=exclude)
    require(not any(p.is_symlink() for p in rt.rglob('*')), '请核实 RT 源树中的符号链接')


def build(root, work):
    from tds_rt_variable_configurator.object_dictionary.api.object_dictionary_configurator import ObjectDictionaryConfigurator
    profile = profile_for(root)
    rt = work / 'rt-app'
    copy_sources(root / 'rt-app', rt)
    session = read(rt / 'object_dictionary/previous_session.json')
    require(session['source_dir'] == 'application' and set(session['object_dictionary']) == BASE,
            '仅适配基础 Demo 的 OD 会话，保留客户定义')
    exported = rt / 'generated/available_objects.json'
    original = read(exported)
    require(set(original) == BASE and original == read(root / 'edge-gateway/src/assets/available_objects.json'),
            '请先核对原字典')
    fields = inject(rt, profile)
    eni = rt / 'eni/rt_app_sample.xml'
    require(eni.is_file(), '缺少仿真 ENI')

    def compile_rt(stage):
        print(stage, profile['units'], flush=True)
        subprocess.run(['bash', 'build.sh', '-b', 'Debug', '-e', str(eni), '-t', 'linux_x64_sim', 'build'],
                       cwd=rt, check=True, timeout=600)
        binary = rt / '.build' / TARGET / 'Debug/rt-app'
        require(binary.is_file() and (rt / 'build/rt-app').resolve() == binary, '缺少本次仿真程序')
        return binary

    compile_rt('SDK_BOOTSTRAP')
    require((rt / 'build/compile_commands.json').is_file(), '缺少编译数据库')
    tool = ObjectDictionaryConfigurator(rt)
    loaded = tool.load_object_dictionary(Path('previous_session.json'))
    require(not loaded['invalid_variables'], 'OD 扫描失败')
    unregistered = tool.list_unregistered_variables()
    for field in fields:
        name = 'ia_sim.' + field
        require(name in unregistered, '厂商扫描缺少变量 ' + name)
        tool.register_variable(name, is_read_only=field != 'command')
    tool.save_object_dictionary('industrial_sim.json')
    tool.generate_code('json')
    generated = read(exported)
    registrations = rt / 'generated/object_dictionary_generated.c'
    validate(original, generated, fields, registrations.read_text())
    binary = compile_rt('SDK_FINAL')
    require(read(exported) == generated, '构建后对象发生变化')
    validate(original, generated, fields, registrations.read_text())
    client = work / 'client'
    (client / 'src/scripts').mkdir(parents=True)
    (client / 'src/assets').mkdir()
    # Keep the expectation separate from the file that ServiceCom will read.
    version = sim_version(binary)
    shutil.copyfile(version, client / 'expected-version.json')
    print('SDK_VERSION_SHA256', hashlib.sha256(version.read_bytes()).hexdigest(), flush=True)
    for name in ['scripts/connection.ts', 'scripts/connection.types.ts', 'scripts/tds-ws.ts',
                 'assets/all_available_objects.ts']:
        shutil.copyfile(root / 'hmi/src' / name, client / 'src' / name)
    (client / 'src/assets/available_objects.js').write_text('export default ' + json.dumps(generated) + ';\n')
    shutil.copyfile(exported, client / 'od.json')
    for name in ['Press.vue', 'usePress.ts', 'profile.json']:
        shutil.copyfile(root / 'hmi/src/gravure' / name, client / name)
    require(read(client / 'profile.json') == profile, '构建期间机型发生变化')
    digest = hashlib.sha256(binary.read_bytes()).hexdigest()
    (client / 'binary.sha256').write_text(digest, encoding='ascii')
    print('SDK_OK', profile['units'], len(fields), digest, flush=True)

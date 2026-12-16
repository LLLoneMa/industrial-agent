"""Small project instruction blocks that route industrial tasks into the assistant."""
import hashlib
import json
from pathlib import Path
import tempfile

START = '<!-- industrial-ai-assistant:start -->'
END = '<!-- industrial-ai-assistant:end -->'
INSTRUCTION_PATHS = {'codex': 'AGENTS.md', 'claude-code': 'CLAUDE.md',
                     'copilot': '.github/copilot-instructions.md',
                     'workbuddy': '.codebuddy/rules/industrial-assistant.md'}
HOST_PATHS = {'codex': '.agents/skills', 'claude-code': '.claude/skills',
              'copilot': '.github/skills', 'workbuddy': '.codebuddy/skills'}


def instruction_block(entry, resolver):
    return f'''{START}
## Industrial Agent

对外统一入口为 industrial-agent，四个专业角色仅供内部按需使用。局部任务由主入口直接完成，复杂且可独立拆分时才考虑委派；用户无需逐个选择角色。仅当本次承担的职责相关且任务触发具体用途时读取技能正文；先看名称／简介选路，不预读角色表中的全部技能，不为选技能而读取全部角色。首次业务接入或首次在尚未接入的工程开发时，按 industrial-initialize 完整识别全部实际项目并保存工程总览与各项目说明；问答、只读和明确只安装插件保持原范围。已接入后，涉及 HMI、RT、PLC 或工业服务时，先按 [工业开发入口]({entry}) 分流，再读取适用技能与参考章节。局部文案、样式和布局且不改变绑定／权限／控制语义时，直接定位文件、修改并做相关检查；不默认读取共同流程、整套 HMI 参考、角色、交付模板，不扫描全部 docs／RT／服务或安排四角色交接。新增功能按相关工艺与接口实施；完整应用再使用完整流程；命令、联锁、单位、共享契约变化即使改动很小也核对控制与跨端影响。明确任务已有授权就继续，只询问阻塞信息；用户无需先说“初始化”。

助手只安装一套，安装目录不代表业务资料根或修改目标。按依赖读取宿主提供且有权限的 workspace 相关工程，遵守各工程指令；目标明确不重建整个 workspace 拓扑，多套目标有歧义才按入口消歧，不默认选第一个项目。每次新任务检查相关资料变化，需要时按需读取目标及 workspace 的 docs/、documentation/、document/ 或已有资料目录及子目录，各种格式均可参考；无法解析时说明。安装时为已确定的 Demo 复用或创建 documentation/，原件保留。仅安装不建档。首次接入或首次开发在已确认业务根的 .industrial-agent/ 维护 project.json、docs/ 和 references/，工程内路径用相对路径。首次生成前就检查资料。核对清单和预检结果，不凭目录判断已接入。多根按业务隔离，复制后核对资料适用性。默认 Git 忽略，保留已有环境、安装记录和客户修改，不自动回传客户资料。建档和资料变更后按 industrial-initialize 自动运行工程预检，无后台监听；无需重装。开发完成后自动更新受影响总览和项目说明，不重写整套资料。跨工程读取不自动授权修改。写入前简述实际范围；同一会话已核实且未变的上下文复用，文件／需求变化、冲突或上下文丢失时才复核相关部分。

所有外部技能按用户指定来源优先，其次复用宿主已有适用技能，再用插件内置备用；一次只选一份真实路径，不混用版本资源，不覆盖或接管用户副本。确需补齐时用 [技能检查与安装器]({resolver}) --ensure，仅传本次 --skill、实际 --host 和安装 --workspace，已知其他技能目录可用 --search-dir；用户准确指定可用 --skill-path NAME=/路径/SKILL.md。遵循 industrial-initialize 的 Python 环境规则，复用兼容解释器或已有 uv 隔离环境，不修改系统 Python。普通检查不反复播报；确实缺失时提示“正在安装 xxx 技能”，报告成功或失败后继续。仅从固定来源补齐，保留同名目录和本地修改，不自动升级；文件可读不代表原生发现、工具或 hooks 已注册。

只读分析与纯页面修改保持 OD／available_objects 只读；已授权开发必要的源定义、真实生成和实际消费者同步按共同数据契约执行，检查生成副作用，不要求额外的同步口令。RT 修改后重新编译，仿真按任务决定；无法自动调用的工具由客户协助，检查产物后续接。第一版自动流程不含现场部署与设备重启。不编造工艺、点位、设备反馈和验证结果。验证按实际影响及工程要求执行，局部任务不默认全量联调；新差异或疑点出现前不重复有效检查。小任务返回修改、结果与未验证项即可，复杂任务再做正式记录。失败仅阻塞依赖任务；不自动安装系统依赖、扩大权限、部署或连接设备。
{END}
'''


def write_entry_receipt(path, record):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        json.dump(record, file, indent=2, ensure_ascii=False)
        file.write('\n')
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def previous_entry_base(workspace, host, save=False):
    from entry_merge import legacy_base
    skills = workspace / HOST_PATHS[host]
    receipt = skills.parent / '.industrial-entry.json'
    if not receipt.is_file() or receipt.is_symlink() or not receipt.resolve().is_relative_to(workspace.resolve()):
        return None
    previous = json.loads(receipt.read_text())
    if not isinstance(previous, dict) or previous.get('merge_base'):
        return None
    prefix = {'codex': '.agents/skills', 'claude-code': '.claude/skills',
              'copilot': 'skills', 'workbuddy': '../skills'}[host]
    values = {'START': START, 'END': END, 'entry': prefix + '/industrial-development/SKILL.md',
              'resolver': prefix + '/industrial-initialize/context/scripts/initialize.py'}
    base = legacy_base(skills / 'industrial-initialize/context/scripts/host_instructions.py',
                       values, previous.get('block_sha256'))
    if save and base is not None:
        # Keep the verified old baseline even if a later skill prevents this upgrade finishing.
        write_entry_receipt(receipt, {**previous, 'merge_base': base})
    return base


def connect_workspace(workspace, host, editor_instructions=False, old_base=None, accept_local=False):
    """Append or refresh only our block; preserve all other project instructions."""
    workspace = Path(workspace).resolve()
    if host not in INSTRUCTION_PATHS:
        raise ValueError('custom host must connect its own supported instruction entry')
    target = workspace / INSTRUCTION_PATHS[host]
    if target.is_symlink() or not target.resolve().is_relative_to(workspace):
        raise ValueError('project instruction target must stay within the workspace')
    skills = {'codex': '.agents/skills', 'claude-code': '.claude/skills', 'copilot': 'skills', 'workbuddy': '../skills'}[host]
    block = instruction_block(f'{skills}/industrial-development/SKILL.md',
                              f'{skills}/industrial-initialize/context/scripts/initialize.py')
    existed = target.exists()
    original = target.read_text() if existed else ''
    if original.count(START) != original.count(END) or original.count(START) > 1:
        raise ValueError('project instructions contain malformed assistant markers; merge manually')
    receipt = workspace / Path(HOST_PATHS[host]).parent / '.industrial-entry.json'
    if receipt.is_symlink() or not receipt.resolve().is_relative_to(workspace):
        raise ValueError('入口所有权记录必须位于业务根目录内')
    previous = json.loads(receipt.read_text()) if receipt.is_file() else {}
    if not isinstance(previous, dict):
        raise ValueError('入口所有权记录无效，保留原文件')
    from entry_merge import digest, merge_rules
    incoming = block.rstrip('\n')
    retry_base = incoming
    conflicts = []
    pending_choice = None
    if START in original:
        before, rest = original.split(START, 1)
        if END not in rest:
            raise ValueError('入口标记顺序无效，保留原文件')
        middle, after = rest.split(END, 1)
        local = START + middle + END
        expected = previous.get('block_sha256')
        base = previous.get('merge_base') or old_base
        if base is None and (digest(local) == expected or local == incoming):
            base = local
        if base is None or (expected and digest(base) != expected):
            from difflib import unified_diff
            difference = ''.join(unified_diff(local.splitlines(True), incoming.splitlines(True),
                                               fromfile='客户入口', tofile='新版入口'))
            raise ValueError('无法还原原安装版本，保留客户规则并请客户选择：\n' + difference)
        merged, retry_base, conflicts = merge_rules(base, local, incoming)
        if conflicts:
            pending_choice = digest(incoming + '\0' + '\0'.join(conflicts))
            if accept_local and previous.get('pending_choice') == pending_choice:
                retry_base = incoming
                conflicts = []
                pending_choice = None
        updated = before + merged + after
    elif previous:
        raise ValueError('客户已移除入口规则，保留当前文件；请确认是否恢复')
    else:
        updated = original + ('\n\n' if original and not original.endswith('\n\n') else '') + block
    if host == 'workbuddy' and not updated.startswith('---\n'):
        updated = '---\nalwaysApply: true\nenabled: true\n---\n\n' + updated
    if host == 'workbuddy':
        from conformance import yaml, UniqueSafeLoader
        header = yaml.load(updated.split('---', 2)[1], Loader=UniqueSafeLoader)
        if not isinstance(header, dict) or header.get('enabled', True) is not True or header.get('alwaysApply', True) is not True:
            raise ValueError('现有 WorkBuddy 入口规则已禁用或非始终加载，保留设置；需手动确认启用后接入')
    extra_files = dict(previous.get('extra_files', {}))
    if editor_instructions:
        if host != 'copilot':
            raise ValueError('编辑器共享指令仅用于 Copilot')
        relative = '.github/instructions/industrial-assistant.instructions.md'
        wrapper = workspace / relative
        wrapper_text = ('---\napplyTo: "**"\n---\n\n'
                        '工业开发任务先读取 [Industrial Agent 入口](../copilot-instructions.md)，'
                        '先分流；局部修改直接定位目标文件，仅在跨工程依赖或目标有歧义时识别相关 HMI、RT 和服务。助手安装目录不是业务开发范围。\n')
        if wrapper.is_symlink() or not wrapper.resolve().is_relative_to(workspace):
            raise ValueError('共享指令必须位于项目内')
        if wrapper.exists() and wrapper.read_text() != wrapper_text:
            if hashlib.sha256(wrapper.read_bytes()).hexdigest() != extra_files.get(relative):
                raise ValueError('已有共享指令含用户修改，保留原文件')
        wrapper.parent.mkdir(parents=True, exist_ok=True)
        if not wrapper.exists() or wrapper.read_text() != wrapper_text:
            wrapper.write_text(wrapper_text)
        extra_files[relative] = hashlib.sha256(wrapper_text.encode()).hexdigest()
    if updated != original:
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=target.parent, delete=False) as file:
            temporary = Path(file.name)
            file.write(updated)
        try:
            temporary.chmod(target.stat().st_mode & 0o777 if target.exists() else 0o644)
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
    write_entry_receipt(receipt, {'path': INSTRUCTION_PATHS[host],
                                  'created': previous.get('created', not existed),
                                  'block_sha256': digest(retry_base), 'merge_base': retry_base,
                                  'pending_choice': pending_choice, 'extra_files': extra_files})
    if conflicts:
        raise ValueError('已合并独立改动。以下规则保留客户版本，请核对后手动采纳新版，或用 --update --accept-local-rules 确认保留所列客户规则：\n' + '\n'.join(conflicts))
    return target


def agent_fields(host, name):
    """Copilot picker visibility is separate from model delegation eligibility."""
    return {'user-invocable': name == 'industrial-agent', 'disable-model-invocation': False} if host == 'copilot' else {}


def native_agents(host):
    """Render native role definitions without selecting models or changing permissions."""
    from build import load_roles, role_file
    from conformance import frontmatter
    result = {}
    for role, config in load_roles().items():
        name = f'industrial-{role}'
        body = role_file(role).read_text()
        if body.startswith('---\n'):
            body = body.split('---', 2)[2].lstrip()
        if host == 'codex':
            fields = {'name': name, 'description': config['description'], 'developer_instructions': body}
            result[f'.codex/agents/{name}.toml'] = ''.join(
                f'{key} = {json.dumps(value, ensure_ascii=False)}\n' for key, value in fields.items())
        else:
            folder = {'copilot': '.github/agents', 'workbuddy': '.codebuddy/agents',
                      'claude-code': '.claude/agents'}[host]
            suffix = '.agent.md' if host == 'copilot' else '.md'
            fields = agent_fields(host, name)
            result[f'{folder}/{name}{suffix}'] = frontmatter(name, config['description'], **fields) + body
    runtime_root = Path(__file__).resolve().parents[1]
    body = (runtime_root / ('role-sources' if (runtime_root / 'role-sources').is_dir() else 'agents') / 'industrial-agent.md').read_text()
    # Installed standalone initializers carry role sources in their runtime root.
    roots = {'copilot': '.github', 'codex': '.agents', 'workbuddy': '.codebuddy', 'claude-code': '.claude'}
    resource_root = roots[host]
    if host == 'codex':
        body = body.replace('../skills/', '../../.agents/skills/').replace('[共同流程](../references/workflow.md)', '工业开发入口所链接的共同流程')
        body = body.replace('(process-requirements-lead.md)', '(industrial-process-requirements-lead.toml)').replace('(it-engineer.md)', '(industrial-it-engineer.toml)').replace('(ot-engineer.md)', '(industrial-ot-engineer.toml)').replace('(test-engineer.md)', '(industrial-test-engineer.toml)')
        result['.codex/agents/industrial-agent.toml'] = ''.join(
            f'{key} = {json.dumps(value, ensure_ascii=False)}\n' for key, value in
            {'name': 'industrial-agent', 'description': '统一工业助手：根据真实工艺完成 HMI、RT、服务接入及联合验证，协调四种专业职责。', 'developer_instructions': body}.items())
    else:
        body = body.replace('[共同流程](../references/workflow.md)', '工业开发入口所链接的共同流程')
        for role in load_roles():
            suffix = '.agent.md' if host == 'copilot' else '.md'
            body = body.replace(f'({role}.md)', f'(industrial-{role}{suffix})')
        suffix = '.agent.md' if host == 'copilot' else '.md'
        fields = agent_fields(host, 'industrial-agent')
        result[f'{resource_root}/agents/industrial-agent{suffix}'] = frontmatter(
            'industrial-agent', '统一工业助手：HMI、RT、服务接入及联合验证；根据真实工程与工艺协调四种专业职责。', **fields) + body
    return result


def connect_agents(workspace, host):
    """Preflight all native agent files; replace only unchanged files we own."""
    workspace = Path(workspace).resolve()
    receipt = workspace / Path(HOST_PATHS[host]).parent / '.industrial-agents.json'
    if receipt.is_symlink() or not receipt.resolve().is_relative_to(workspace):
        raise ValueError('agent receipt must stay within workspace')
    owned = json.loads(receipt.read_text()) if receipt.exists() else {}
    if not isinstance(owned, dict):
        raise ValueError('invalid agent ownership record; preserve existing files')
    rendered = native_agents(host)
    for relative, content in rendered.items():
        target = workspace / relative
        if target.is_symlink() or not target.resolve().is_relative_to(workspace):
            raise ValueError(f'agent target must stay within workspace: {target}')
        if target.exists() and target.read_text() != content:
            digest = hashlib.sha256(target.read_bytes()).hexdigest()
            if owned.get(relative) != digest:
                raise ValueError(f'已有 Agent 含本地修改或不由本助手管理，保留原文件：{target}')
    for relative, content in rendered.items():
        target = workspace / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists() or target.read_text() != content:
            with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=target.parent, delete=False) as file:
                file.write(content)
                temporary = Path(file.name)
            try:
                temporary.replace(target)
            finally:
                temporary.unlink(missing_ok=True)
    receipt.parent.mkdir(parents=True, exist_ok=True)
    receipt.write_text(json.dumps({name: hashlib.sha256(content.encode()).hexdigest()
                                   for name, content in rendered.items()}, indent=2) + '\n')
    return [workspace / name for name in rendered]


def check_workspace(workspace, host):
    """Verify installed inputs; this does not impersonate the host's discovery engine."""
    from build import skill_sources
    from conformance import validate_tree
    workspace = Path(workspace).resolve()
    paths = [workspace / INSTRUCTION_PATHS[host],
             *(workspace / path for path in native_agents(host)),
             *(workspace / HOST_PATHS[host] / name / 'SKILL.md' for name in skill_sources())]
    for path in paths:
        if not path.is_file() or not path.resolve().is_relative_to(workspace):
            raise ValueError(f'缺失或越界的宿主入口：{path}')
    entry = paths[0].read_text()
    if entry.count(START) != 1 or entry.count(END) != 1:
        raise ValueError('助手入口缺失或标记无效')
    if host == 'workbuddy':
        from conformance import yaml, UniqueSafeLoader
        header = yaml.load(entry.split('---', 2)[1], Loader=UniqueSafeLoader) if entry.startswith('---\n') else {}
        if not isinstance(header, dict) or header.get('enabled', True) is not True or header.get('alwaysApply', True) is not True:
            raise ValueError('WorkBuddy 入口规则未启用或不是始终加载')
    from conformance import yaml, UniqueSafeLoader, _check_link
    import re
    import tomllib
    block = entry.split(START, 1)[1].split(END, 1)[0]
    for link in re.findall(r'\]\(([^)]+)\)', block):
        _check_link(workspace, paths[0], link)
    receipt = workspace / Path(HOST_PATHS[host]).parent / '.industrial-entry.json'
    if receipt.is_file():
        metadata = json.loads(receipt.read_text())
        extra_files = metadata.get('extra_files', {}) if isinstance(metadata, dict) else None
        if not isinstance(extra_files, dict):
            raise ValueError('入口附属文件记录无效')
        for relative in extra_files:
            if host != 'copilot' or relative != '.github/instructions/industrial-assistant.instructions.md':
                raise ValueError('未知的入口附属文件')
            wrapper = workspace / relative
            if not wrapper.is_file() or not wrapper.resolve().is_relative_to(workspace):
                raise ValueError('共享助手指令缺失或越界')
            parts = wrapper.read_text().split('---', 2)
            header = yaml.load(parts[1], Loader=UniqueSafeLoader) if len(parts) == 3 and not parts[0] else {}
            if not isinstance(header, dict) or header.get('applyTo') != '**':
                raise ValueError('共享助手指令未配置 applyTo: **')
            for link in re.findall(r'\]\(([^)]+)\)', parts[2]):
                _check_link(workspace, wrapper, link)
    for relative in native_agents(host):
        text = (workspace / relative).read_text()
        try:
            if relative.endswith('.toml'):
                metadata = tomllib.loads(text)
                if not metadata.get('developer_instructions'):
                    raise ValueError('missing developer_instructions')
            else:
                parts = text.split('---', 2)
                if not text.startswith('---\n') or len(parts) != 3 or not parts[2].strip():
                    raise ValueError('invalid agent frontmatter or empty body')
                metadata = yaml.load(parts[1], Loader=UniqueSafeLoader)
            if not isinstance(metadata, dict) or not metadata.get('name') or not metadata.get('description'):
                raise ValueError('missing agent name/description')
            if host == 'copilot' and (metadata.get('disable-model-invocation', False) is not False or metadata.get('user-invocable', True) is not (metadata.get('name') == 'industrial-agent')):
                raise ValueError('Copilot 主入口／内部角色可见性错误或已禁用子代理调用')
        except (ValueError, yaml.YAMLError) as error:
            raise ValueError(f'无效原生角色 {relative}: {error}') from error
    from skill_registry import load_registry
    registry_root = Path(__file__).resolve().parents[1]
    external_names = {item['name'] for item in load_registry(registry_root / 'skills.json')}
    for name in skill_sources():
        candidate = workspace / HOST_PATHS[host] / name
        # Installed standalone skills and copied complete exports are both supported.
        try:
            validate_tree(candidate, host_skill=name in external_names and not (candidate / '.industrial-skill.json').exists())
        except ValueError:
            validate_tree(workspace / Path(HOST_PATHS[host]).parent)
    return paths

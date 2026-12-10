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

当用户要求实现、设计、修改或测试 HMI、RT、PLC 控制或工业服务时，自动进入本助手流程；例如“根据当前项目工艺实现 HMI”。先按 [工业开发入口]({entry}) 识别任务再实施，按入口规定读取共同流程和专项参考。先检查实际工程、工艺与对象资料，列出与规模相称的任务、依赖、负责角色和验收，再推进实现与验证；小修改直接实施，不只输出计划。多步骤任务按入口链接的执行方法推进需求、计划、执行、需求符合性／代码质量复核及证据交付；故障先定位根因，已有授权不新增固定审批。只询问阻塞信息，不编造工艺、设备点位或验证结果。用户可直接描述需求，不要求先说“初始化”。

助手集中安装在业务根目录或工作区专用配置目录，仅保存一套；不默认选择多根工作区的第一个项目。安装位置不限制开发读取范围。开始任务先识别整个业务 workspace 的相关项目，按依赖读取 HMI、RT 和服务的配置、源码、接口与工艺资料，不局限终端当前子目录，也不全量预读。多根 workspace 仅访问宿主提供且有权限的相关目录，遵守各工程适用指令；跨工程读取不代表获准修改，缺少路径或权限时说明，不为新增子工程重复安装助手。任务运行时按需递归检查目标项目及 workspace 相关 docs/ 的各类资料，按格式使用实际可用工具；资料持续新增无需重装或打包进技能，无法解析时说明，不把助手安装目录当作业务资料根。多套 HMI／RT 按共同流程的目标判断规则识别实际工程和关联证据，写入前简述修改与只读范围；不默认选择第一个项目或聊天主目录，目标有歧义先询问，明确且已授权时直接继续。

使用技能前先看当前宿主已提供的技能及其真实路径；已有适用能力就读取使用，不因为列表没显示就重复安装。需要补齐时，用 [技能检查与安装器]({resolver}) 的 --ensure 模式，使用初始化技能规定的已检测 Python 环境执行，复用已有兼容解释器，必要时通过已有 uv 准备隔离环境，不修改系统 Python；仅传本次所需的 --skill；按当前宿主和工程传 --host、--workspace，宿主已知的其他技能目录可用 --search-dir 指定。

普通检查无需向用户反复汇报。确实缺失时说明“正在安装 xxx 技能”，展示成功或失败；读取返回的 SKILL.md 及必要资源后继续原任务，不要求用户重新发起任务。文件可读与宿主原生发现分别判断，不冒充钩子、工具或原生注册已生效。

OD／available_objects 是工程数据契约核心，默认只读；只有用户明确要求按 RT 变量同步整个 workspace 的 available_objects 时才执行，不通过构建、生成或复制脚本间接改写。

只从项目固定来源清单补齐，保留已有同名目录和本地修改，不自动升级。失败只阻塞依赖任务；遵守宿主实际网络、文件权限及用户授权，不自动安装系统依赖、部署或连接设备。
{END}
'''


def connect_workspace(workspace, host, editor_instructions=False):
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
    if START in original:
        before, rest = original.split(START, 1)
        _, after = rest.split(END, 1)
        updated = before + block.rstrip('\n') + after
    else:
        updated = original + ('\n\n' if original and not original.endswith('\n\n') else '') + block
    if host == 'workbuddy' and not updated.startswith('---\n'):
        updated = '---\nalwaysApply: true\nenabled: true\n---\n\n' + updated
    if host == 'workbuddy':
        from conformance import yaml, UniqueSafeLoader
        header = yaml.load(updated.split('---', 2)[1], Loader=UniqueSafeLoader)
        if not isinstance(header, dict) or header.get('enabled', True) is not True or header.get('alwaysApply', True) is not True:
            raise ValueError('现有 WorkBuddy 入口规则已禁用或非始终加载，保留设置；需手动确认启用后接入')
    receipt = workspace / Path(HOST_PATHS[host]).parent / '.industrial-entry.json'
    if receipt.is_symlink() or not receipt.resolve().is_relative_to(workspace):
        raise ValueError('入口所有权记录必须位于业务根目录内')
    previous = json.loads(receipt.read_text()) if receipt.is_file() else {}
    if not isinstance(previous, dict):
        raise ValueError('入口所有权记录无效，保留原文件')
    extra_files = dict(previous.get('extra_files', {}))
    if editor_instructions:
        if host != 'copilot':
            raise ValueError('编辑器共享指令仅用于 Copilot')
        relative = '.github/instructions/industrial-assistant.instructions.md'
        wrapper = workspace / relative
        wrapper_text = ('---\napplyTo: "**"\n---\n\n'
                        '工业开发任务先读取 [Industrial Agent 入口](../copilot-instructions.md)，'
                        '再按入口识别 workspace 中相关的 HMI、RT 和服务工程。助手安装目录不是业务开发范围。\n')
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
    installed = updated[updated.index(START):updated.index(END) + len(END)]
    receipt.parent.mkdir(parents=True, exist_ok=True)
    receipt.write_text(json.dumps({'path': INSTRUCTION_PATHS[host],
                                  'created': previous.get('created', not existed),
                                  'block_sha256': hashlib.sha256(installed.encode()).hexdigest(),
                                  'extra_files': extra_files}, indent=2) + '\n')
    return target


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
            fields = {'user-invocable': True, 'disable-model-invocation': False} if host == 'copilot' else {}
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
        fields = {'user-invocable': True, 'disable-model-invocation': False} if host == 'copilot' else {}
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
            if host == 'copilot' and (metadata.get('disable-model-invocation', False) is not False or metadata.get('user-invocable', True) is not True):
                raise ValueError('Copilot 角色不可调用或已禁用子代理调用')
        except (ValueError, yaml.YAMLError) as error:
            raise ValueError(f'无效原生角色 {relative}: {error}') from error
    for name in skill_sources():
        candidate = workspace / HOST_PATHS[host] / name
        # Installed standalone skills and copied complete exports are both supported.
        try:
            validate_tree(candidate)
        except ValueError:
            validate_tree(workspace / Path(HOST_PATHS[host]).parent)
    return paths

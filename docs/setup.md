# 接入与验证

面向使用者的四宿主安装提示词、项目选择和任务示例见根目录 [README](../README.md)。本页是安装位置、范围及参数的维护依据，供执行安装的 Agent 和维护者查阅。源码运行需要 Python 3.11+ 及 requirements-dev.txt 中的 Python 依赖；资源包使用 requirements.txt。外部技能在线下载需要 curl，已有本地资源的核心安装无需下载外部技能。

## 默认安装规则与命令

必须安装到目标业务项目根目录。安装前结合宿主打开的工作区、工程清单和目录结构确定根目录，并向用户说明绝对路径；有歧义才询问。不把 src、assets、下载/解压目录或宿主配置目录当作根目录。默认在 IDE 打开的整个业务根目录只安装一套，覆盖下面的 HMI／RT 和其他应用；不随子工程增减重复安装。当前仅打开多个子工程时，引导用户在 IDE 中打开整个业务根目录，不默认逐根接入，不擅改 workspace 文件。不能仅凭 Git 根目录判断（单仓库可能包含多个独立项目）。

`--workspace` 必须传上述根目录，而不是技能目录；安装器会在其下创建对应宿主配置。先确定业务项目根目录的绝对路径，再在临时获取的助手源码目录中准备独立环境。不要将目标 workspace 误设为助手源码目录；以下命令使用源码布局：

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt

# 按实际宿主选择一条，不对同一请求安装全部宿主
python -B scripts/initialize.py --host workbuddy --workspace "/业务项目根目录绝对路径"
python -B scripts/initialize.py --host copilot --workspace "/业务项目根目录绝对路径"
python -B scripts/initialize.py --host codex --workspace "/业务项目根目录绝对路径"
python -B scripts/initialize.py --host claude-code --workspace "/业务项目根目录绝对路径"
```

在目标宿主完成文件接入后，使用相同 host 与 workspace 运行只读检查，例如：

```sh
python -B scripts/initialize.py --host workbuddy --workspace "/业务项目根目录绝对路径" --check
```

如果来源是解压后的 output/<宿主> 完整包，应在包目录准备独立环境，使用包内 requirements.txt 和固定宿主入口：

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -B install.py --workspace "/业务项目根目录绝对路径"
python -B install.py --workspace "/业务项目根目录绝对路径" --check
```

Windows 使用虚拟环境的 Scripts/python.exe 执行相同命令。缺少 Python 3.11+、curl 或宿主执行能力时报告阻塞，不自动安装系统软件；依赖准备使用独立环境。技能安装、原生角色准备及入口接入应报告进度和实际失败项。最后提示在目标业务工程新建宿主会话进行发现验收，不仅凭退出码声称宿主已加载。

预览使用 --plan；更新未修改的受管技能使用 --update。任务内补齐单个依赖可运行：

```sh
python -B scripts/initialize.py --ensure --host workbuddy --workspace "/业务项目根目录绝对路径" --skill vue
```

安装过程不写业务代码、修改 OD／available_objects、连接设备或启用额外 hooks。保留用户规则和本地修改；仅报告真正阻塞的冲突，不扩大安装范围。

## VS Code／code-server 中的 Copilot

本助手使用项目级接入，与 GitHub Copilot IDE 扩展自身的安装位置无关。无论从桌面 IDE 还是浏览器 IDE 发起，都将 `--workspace` 显式指向当前业务项目根目录；安装器没有隐式的工作区默认值，不从扩展目录、用户主目录或终端 cwd 推断目标。

- VS Code 本地窗口：使用本地打开的业务项目目录。
- VS Code Remote、Dev Container、code-server：在与当前工作区相同的远程／容器文件系统中执行安装，使用远程绝对路径，不使用浏览器所在电脑的路径。
- 当前为多根工作区：识别整体业务根目录并引导用户在 IDE 中直接打开该目录，再集中安装一次；不默认向每个 folders 项安装。共同父目录未被 IDE 打开时，不仅写入该处便宣称宿主已接入。
- 安装前报告目标路径；完成后核对该路径下的 `.github/copilot-instructions.md`、`.github/skills/` 和 `.github/agents/`，再在同一工作区新建／刷新 Copilot 会话验收。code-server 中扩展可用性、登录及指令支持依实际版本检查，不能用文件写入成功代替宿主加载成功。

例如当前远程业务工程为 `/workspaces/water-treatment`，使用 `--host copilot --workspace /workspaces/water-treatment`。助手临时源码可以位于其他目录，二者不混淆。桌面客户端也必须具备目标项目的文件与执行能力，本项目不假定存在统一的“桌面 Copilot 插件安装目录”。

## 集中安装后的跨项目开发

集中安装路径不限制任务读取范围。入口加载后，按业务根目录及宿主实际提供的 workspace 文件夹识别相关 HMI、RT 和服务工程，依据依赖关系按需读取，遵循 references/workflow.md 的跨项目规则；不为读取其他子工程重新安装。若当前目录仅是子工程，先核实整体 workspace，不能把终端 cwd 当作全部工程。新增或移除项目后重新识别实际结构。遵守目标工程指令、访问权限和任务修改范围，路径不可访问时明确说明。

## 可选：独立多根 workspace 安装与检查

这不是默认安装方式。只有用户明确要求多个工程各自独立接入时，才使用以下逐根模式；普通“安装助手”请求使用一个业务根目录，不因发现 `.code-workspace` 自动选择多根参数。该模式会重复安装角色与技能。先向用户展示本次目标目录列表，排除无关项目，不改写 `.code-workspace`。

```sh
# 文件中的全部 folders 都属于本次业务时；支持 JSONC 注释和尾逗号
python -B scripts/initialize.py --host copilot --workspace-file "/业务目录/system.code-workspace"
python -B scripts/initialize.py --host copilot --workspace-file "/业务目录/system.code-workspace" --check

# 仅选择业务相关根目录；也适用于未保存的多根工作区
python -B scripts/initialize.py --host copilot --workspace-folder "/业务目录/hmi" --workspace-folder "/业务目录/realtime"
```

完整下载包的 `install.py` 支持相同参数，只需省略固定的 `--host`。其他受支持宿主也可逐根安装，但其跨根发现能力需在实际客户端验收。多根参数不能与 `--workspace`、`--dest`、`--report` 或 custom 宿主混用；`--plan`、`--check`、`--ensure --skill ...` 等操作按根执行。

文件内相对 `path` 以 `.code-workspace` 所在目录解析，绝对路径原样解析，重复目录去重。所有目标必须在执行安装的环境中实际存在；URI／虚拟目录不猜测映射，改用 `--workspace-folder` 提供远程环境实际路径。开始前检查所有路径，再逐根安装并报告进度与失败，某根失败时保留已成功结果，不宣称整体成功。

每个选定根目录各自保存入口、四角色和技能的完整资源，不使用跨目录软链接。这样根目录单独打开或复制后仍能使用；代价是每根有一套小型助手资源。后续按需检查以任务实际所在根目录为 `--workspace`。安装完成逐根 `--check`，再在原多根 IDE 会话中刷新／新建聊天，核对 HMI／RT 任务的入口读取；文件检查成功不等于宿主实际加载。多根窗口中的指令合并、优先级和跨根访问以宿主实际行为为准。

## 接入范围

安装器支持 workbuddy、copilot、codex、claude-code。默认准备自有技能、四个原生角色及宿主入口，保留既有指令；不改模型、权限、网络、全局配置或业务代码。入口通过技能引导执行工作流，普通 workflow.md 不是宿主原生自动化任务。

--plan 仅展示技能计划，不写入口；--all 才预装外部技能；--offline 仅使用缓存。单项 --skill 和 --ensure 不顺带写项目入口或安装原生角色；--dest 自定义目录时不假设宿主会发现它。未知宿主使用 --host custom --dest /技能目录，并自行接入实际支持的入口。

入口写入失败时报告失败，已安装成功的技能可以保留以便重试。被用户修改的受管技能和角色文件不覆盖；技能版本更新需 --update。入口只合并带助手标记的段落。WorkBuddy 已禁用或非始终加载的同名规则不会被强行启用，需用户按自己的设置处理。

## 实际发现机制

| 宿主 | 项目入口 | 原生角色 |
| --- | --- | --- |
| WorkBuddy | .codebuddy/rules/industrial-assistant.md | .codebuddy/agents/*.md |
| Copilot | .github/copilot-instructions.md | .github/agents/*.agent.md |
| Codex | AGENTS.md | .codex/agents/*.toml |
| Claude Code | CLAUDE.md | .claude/agents/*.md |

WorkBuddy 的本地项目配置读取机制见 [官方项目说明](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Project)。Codex 的 TOML 原生角色见 [官方自定义 Agent 说明](https://learn.chatgpt.com/docs/agent-configuration/subagents)。Copilot 的不同客户端支持范围见 [官方定制说明](https://docs.github.com/en/copilot/reference/customization-cheat-sheet)。安装后在实际业务工作目录新建／刷新会话；不绕过信任、禁用或管理员设置。

WorkBuddy 导出中另有 .workbuddy-plugin/plugin.json，用于声明插件组件；其插件安装与项目规则加载是不同路径。要保证本助手项目入口存在，使用 install.py 或源码安装器。Claude 原生插件加载同样不能代替向目标工程写入入口。Codex/Copilot 当前交付主路径是项目配置包；本项目未向任何宿主市场发布。

## 检查与验收

--check 不写文件，不下载技能，不启动业务任务。检查项目入口、原生角色文件和技能资源；它不向宿主运行时注册配置，也不证明模型一定选择该技能。实际验收应在各宿主新会话中检查工业入口与角色，继而要求规划一个 HMI 任务并核对是否读取共同流程、HMI 参考及真实工程资料。需要触发时可显式要求“按工业开发入口处理本次任务”，不要求每次初始化。

本库自动测试覆盖四宿主安装、原生文件解析、规则保留、冲突保护、下载 ZIP 迁移和按需解析器。宿主端是否实际加载、模型执行质量、设备联调分别记录，不以包校验冒充运行验收。

2026-12-09 在 WorkBuddy 5.5.6 的隔离本地工作区完成自然语言冒烟测试：仅发送“帮我实现一个污水处理系统的 HMI”的只读规划请求，未指定技能名。宿主自动读取 industrial-development、workflow.md、HMI 参考及四角色说明，调用 HMI、需求和测试技能，输出任务依赖、职责、验证及工艺待补信息；空工作区被正确识别为未接入业务工程。该测试验证入口路由与参考读取，不代表实际 HMI 实现或现场验收。Codex、Copilot、Claude Code 本轮已通过安装与格式集成测试，尚未逐一进行客户端对话验收。

## 按需依赖

安装器 --ensure 只接受本任务明确所需技能，优先复用已存在完整技能；额外已知目录用 --search-dir 传入。按宿主检查项目、用户目录及当前技能源。不会因为宿主列表未显示就认定未安装，也不覆盖用户文件。禁用技能即使磁盘存在也不能绕过宿主设置使用。

技能来源固定在 skills.json。CLI flush 输出进度；--events-json 提供结构化事件，聊天宿主应在缺失项安装前后展示消息。返回的 path 是可读取的 SKILL.md，不代表 hooks 或原生工具已注册。新安装能力是否需要刷新按宿主实际行为处理。

## 复制与发布

默认产物位于 output/<宿主>/，对应目录就是该宿主的完整安装单元；下载 ZIP 和补充独立技能 ZIP 位于 output/archives/。完整包保留 skills、references、agents、scripts 和清单之间的相对路径，不单独搬走原始技能叶目录。独立 ZIP 包含该技能的必要引用；安装器生成的独立初始化技能使用 context/scripts/initialize.py，可在临时下载目录移除后继续检查依赖。

GitHub CI 每次 push／PR 生成资源附件；v版本号 标签触发正式 Release，标签须匹配 plugin.json。仓库为 https://github.com/LLLoneMa/industrial-agent 。源码安装以仓库实际可访问版本为准，固定下载 URL 仅在匹配版本的 Release 已发布后可用。每次提交不发布正式版本，构建产物不回写源码。

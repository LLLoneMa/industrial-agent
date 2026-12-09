# 接入与验证

面向使用者的四宿主安装提示词、项目选择和任务示例见根目录 [README](../README.md)。本页是安装位置、范围及参数的维护依据，供执行安装的 Agent 和维护者查阅。源码运行需要 Python 3.11+ 及 requirements-dev.txt 中的 Python 依赖；资源包使用 requirements.txt。外部技能在线下载需要 curl，已有本地资源的核心安装无需下载外部技能。

## 自动选择 Python 环境

安装 Agent 先识别 IDE 实际业务根目录，并用现有 Python 3.8+ 执行标准库前置脚本 `scripts/bootstrap.py`，按 [Python 环境选择](../skills/industrial-initialize/references/python-runtime.md) 自动检测路径、版本和依赖：优先复用已有兼容隔离环境，再寻找 Python 3.11+；必要时通过已存在的 uv 准备隔离环境。不要求升级系统 Python，不自动安装 uv 或系统软件。环境准备展示进度，成功后记录解释器路径，后续安装、技能补齐和检查复用同一路径。

推荐将专用环境放在业务根目录 `.industrial-agent/python/`，不放在即将清理的助手下载目录。已有项目环境若缺少依赖，不自动修改它，改用专用环境。--offline 的准备过程不得联网；--check 只使用已有环境，不创建或修改环境。前置脚本不从 cwd 猜测 IDE 根目录；宿主提供明确路径后脚本核对存在性和配置目录边界，有歧义才询问。常规检测不逐项播报，最终简述结果即可。以下 `/已检测的环境/python` 用于已准备环境的直接调用；首次集中安装优先使用前置入口。

## 默认安装规则与命令

必须安装到目标业务项目根目录。安装前结合宿主打开的工作区、工程清单和目录结构确定根目录，常规路径核验由前置脚本执行，无需逐项展示，结果中简述安装位置；有歧义才询问。不把 src、assets、下载/解压目录或宿主配置目录当作根目录。默认在 IDE 打开的整个业务根目录只安装一套，覆盖下面的 HMI／RT 和其他应用；不随子工程增减重复安装。当前仅打开多个子工程时，按下述规则将业务根目录加入已有 workspace（须有用户授权），保留子工程布局并集中安装；无法接入时再引导打开整个业务根目录，不默认逐根安装。不能仅凭 Git 根目录判断（单仓库可能包含多个独立项目）。

`--workspace` 必须传上述根目录，而不是技能目录；安装器会在其下创建对应宿主配置。先确定业务项目根目录的绝对路径，再按上述流程检测并准备可复用的独立环境。不要将目标 workspace 误设为助手源码目录；以下命令使用源码布局：

```sh
# Agent 在源码目录执行；选一项，workspace 由宿主提供
python3 scripts/bootstrap.py --host workbuddy --workspace "/业务项目根目录绝对路径"
python3 scripts/bootstrap.py --host copilot --workspace "/业务项目根目录绝对路径"
python3 scripts/bootstrap.py --host codex --workspace "/业务项目根目录绝对路径"
python3 scripts/bootstrap.py --host claude-code --workspace "/业务项目根目录绝对路径"
```

在目标宿主完成文件接入后，使用相同 host 与 workspace 运行只读检查，例如：

```sh
"/已检测的环境/python" -B scripts/initialize.py --host workbuddy --workspace "/业务项目根目录绝对路径" --check
```

如果来源是解压后的 output/<宿主> 完整包，固定宿主入口会自动执行前置检测及隔离准备，无需先手动安装 Python 依赖：

```sh
python3 install.py --workspace "/业务项目根目录绝对路径"
python3 install.py --workspace "/业务项目根目录绝对路径" --check
```

Windows 使用虚拟环境的 Scripts/python.exe 执行相同命令。系统默认 Python 版本不足时继续检测其他解释器或已有 uv；仅在兼容环境无法准备、curl 确实用于本次下载且不可用，或宿主无执行能力时报告阻塞。不自动安装系统软件。技能安装、原生角色准备及入口接入应报告进度和实际失败项。最后提示在目标业务工程新建宿主会话进行发现验收，不仅凭退出码声称宿主已加载。

预览使用 --plan；更新未修改的受管技能使用 --update。任务内补齐单个依赖可运行：

```sh
"/已检测的环境/python" -B scripts/initialize.py --ensure --host workbuddy --workspace "/业务项目根目录绝对路径" --skill vue
```

安装过程不写业务代码、修改 OD／available_objects、连接设备或启用额外 hooks。保留用户规则和本地修改；仅报告真正阻塞的冲突，不扩大安装范围。

## VS Code／code-server 中的 Copilot

本助手使用项目级接入，与 GitHub Copilot IDE 扩展自身的安装位置无关。无论从桌面 IDE 还是浏览器 IDE 发起，都将 `--workspace` 显式指向当前业务项目根目录；安装器没有隐式的工作区默认值，不从扩展目录、用户主目录或终端 cwd 推断目标。

- VS Code 本地窗口：使用本地打开的业务项目目录。
- VS Code Remote、Dev Container、code-server：在与当前工作区相同的远程／容器文件系统中执行安装，使用远程绝对路径，不使用浏览器所在电脑的路径。
- 当前为多根工作区：识别整体业务根目录。用户授权后，可将其自动追加到当前工作区，保留原有 HMI／RT 布局并仅在业务根目录安装；不默认逐根安装。工作区写入与入口实际加载分别验收，不承诺仅添加文件夹就必然生效。
- 自动核验目标路径，完成后简述安装位置并核对其下的 `.github/copilot-instructions.md`、`.github/skills/` 和 `.github/agents/`，再在同一工作区新建／刷新 Copilot 会话验收。code-server 中扩展可用性、登录及指令支持依实际版本检查，不能用文件写入成功代替宿主加载成功。

例如当前远程业务工程为 `/workspaces/water-treatment`，使用 `--host copilot --workspace /workspaces/water-treatment`。助手临时源码可以位于其他目录，二者不混淆。桌面客户端也必须具备目标项目的文件与执行能力，本项目不假定存在统一的“桌面 Copilot 插件安装目录”。

## 保留多根布局，自动添加业务根目录

用户已明确要求自动添加，或使用 README 中允许追加的安装提示词时，无需重复询问。先确认当前 IDE 实际使用的已保存 `.code-workspace` 路径、业务根目录和远程执行环境，展示变更目标。只添加业务根目录，不单独添加 `.github`，不删除原有 HMI／RT 文件夹，不为这些子目录重复安装。

```sh
python3 scripts/bootstrap.py --host copilot --workspace "/业务根目录" --add-workspace-root "/实际路径/system.code-workspace"
```

`--add-workspace-root` 表示显式授权修改该配置，与逐根安装的 `--workspace-file` 含义不同。追加前保留原文件备份 `.code-workspace.industrial-agent.bak`（已有备份不覆盖），保留注释、原 folders 与 settings；同一路径不重复添加。`--plan` 预览不写配置，`--check` 仅核对文件夹是否已存在和安装文件是否完整，不执行追加。完整包 install.py 支持相同参数。配置使用无法映射的 URI 时，不猜远程路径，通过宿主提供的工作区工具处理。

脚本只能修改已保存配置，不能证明编辑的文件正是当前窗口使用的配置，也不能自动控制 IDE 重载。未保存或无文件访问权限时，优先用宿主提供的添加工作区文件夹能力（若当前 Agent 具备且用户已授权），否则说明这一步无法自动完成，给出手动添加／打开业务根目录的方式。改后通过实际 IDE 工具检查已打开文件夹并刷新聊天；Copilot 未读取根目录入口时，再建议打开整个业务根目录，不将配置修改成功宣称为接入成功。已有其他根目录助手副本不自动删除。

## 集中安装后的跨项目开发

集中安装路径不限制任务读取范围。入口加载后，按业务根目录及宿主实际提供的 workspace 文件夹识别相关 HMI、RT 和服务工程，依据依赖关系按需读取，遵循 references/workflow.md 的跨项目规则；不为读取其他子工程重新安装。若当前目录仅是子工程，先核实整体 workspace，不能把终端 cwd 当作全部工程。新增或移除项目后重新识别实际结构。遵守目标工程指令、访问权限和任务修改范围，路径不可访问时明确说明。

## 可选：独立多根 workspace 安装与检查

这不是默认安装方式。只有用户明确要求多个工程各自独立接入时，才使用以下逐根模式；普通“安装助手”请求使用一个业务根目录，不因发现 `.code-workspace` 自动选择多根参数。该模式会重复安装角色与技能。先向用户展示本次目标目录列表，排除无关项目，不改写 `.code-workspace`。

```sh
# 文件中的全部 folders 都属于本次业务时；支持 JSONC 注释和尾逗号
"/已检测的环境/python" -B scripts/initialize.py --host copilot --workspace-file "/业务目录/system.code-workspace"
"/已检测的环境/python" -B scripts/initialize.py --host copilot --workspace-file "/业务目录/system.code-workspace" --check

# 仅选择业务相关根目录；也适用于未保存的多根工作区
"/已检测的环境/python" -B scripts/initialize.py --host copilot --workspace-folder "/业务目录/hmi" --workspace-folder "/业务目录/realtime"
```

高级逐根模式请使用已检测解释器执行包内 scripts/initialize.py（位于对应宿主资源目录），显式传 --host；完整包 install.py 的自动前置入口用于默认集中安装。其他受支持宿主也可逐根安装，但其跨根发现能力需在实际客户端验收。多根参数不能与 `--workspace`、`--dest`、`--report` 或 custom 宿主混用；`--plan`、`--check`、`--ensure --skill ...` 等操作按根执行。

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

### 安装链路复核（2026-12-09）

在 macOS 的独立临时业务目录验证，启动器为系统 Python 3.9.6；限制 PATH 后通过已有 uv 发现兼容解释器，为每个宿主单独创建 Python 3.12.14 隔离环境并安装依赖。未修改系统 Python 或真实业务工程。

| 安装与检查 | WorkBuddy | Copilot | Codex | Claude Code |
| --- | --- | --- | --- | --- |
| 源码 bootstrap 安装及入口检查 | 通过 | 通过 | 通过 | 通过 |
| ZIP 解压后的 install.py 首次安装 | 通过 | 通过 | 通过 | 通过 |
| 重复安装复用技能并保留已有项目指令 | 通过 | 通过 | 通过 | 通过 |
| --check 不改写文件 | 通过 | 通过 | 通过 | 通过 |
| 移除下载包后自有技能检查 | 通过 | 通过 | 通过 | 通过 |
| 移除下载包后从缓存按需安装 Vue 技能 | 通过 | 通过 | 通过 | 通过 |
| 卸载预览只读，卸载保留 docs／业务源码／用户配置 | 通过 | 通过 | 通过 | 通过 |

Copilot 另验证了根目录追加到多根 workspace、备份及保留注释，只在业务根目录安装一套。自动测试覆盖未托管环境保护、离线准备、参数／路径校验、角色格式、卸载修改保护及配置冲突保护。

以上是安装脚本和配置资源的验证，不是四个客户端的完整对话验收；本轮未重测实际 code-server、Windows／Linux 安装和现场设备。客户端真实加载仍按前述新会话步骤核对，既有 WorkBuddy 自然语言冒烟结果单独记录。复核日志仅保留在本机 `.cache/install-review/` 及其记录的临时目录，不进入发布包。

## 卸载与资料保留

卸载是显式用户操作，任务结束不自动卸载。先定位原业务根目录和实际宿主，通过安装包、源码，或已安装 industrial-initialize 的 context/scripts/uninstall.py 执行。卸载脚本仅使用标准库，Python 3.8+ 可运行，不需要联网或重新准备依赖。

```sh
# 完整安装包仍在时
python3 install.py --workspace "/业务根目录" --uninstall --plan
python3 install.py --workspace "/业务根目录" --uninstall

# 源码或已安装技能的对应脚本；--host 按实际选择
python3 scripts/uninstall.py --host copilot --workspace "/业务根目录" --plan
python3 scripts/uninstall.py --host copilot --workspace "/业务根目录"
```

- 技能：仅删除带有效助手安装记录且摘要未变化的目录；已有未托管技能及本地修改保留。
- 原生角色：按安装记录和摘要移除未修改文件；修改过的角色保留并报告。
- 项目入口：仅移除校验通过的助手标记段落，保留用户自己的指令。助手创建的空入口可删除；含用户内容的 AGENTS.md、CLAUDE.md 或 Copilot／WorkBuddy 规则文件不会整文件删除。旧安装缺少入口记录时仅在标记段与当前规则完全一致时处理，否则报告待人工检查。
- 宿主目录：只清理空目录，绝不直接删除整个 `.github`、`.agents`、`.codex`、`.claude` 或 `.codebuddy`。CI、其他插件和用户配置保留。
- 业务资料：`docs/`、截图、工艺资料、HMI／RT 源码和对象文件均不属于卸载目标。工作区中已添加的业务根目录、备份、Python 环境及下载缓存也默认保留，不因卸载改变 IDE 布局或其他宿主的运行条件。

有本地修改或无法确认归属时，返回保留列表和非零状态，明确“部分卸载”；不强制清除。完成后新建／刷新宿主会话检查入口已退出；其他来源的全局插件或技能可能仍可用，项目卸载不代表宿主全局能力被移除。

## 按需依赖

安装器 --ensure 只接受本任务明确所需技能，优先复用已存在完整技能；额外已知目录用 --search-dir 传入。按宿主检查项目、用户目录及当前技能源。不会因为宿主列表未显示就认定未安装，也不覆盖用户文件。禁用技能即使磁盘存在也不能绕过宿主设置使用。

技能来源固定在 skills.json。CLI flush 输出进度；--events-json 提供结构化事件，聊天宿主应在缺失项安装前后展示消息。返回的 path 是可读取的 SKILL.md，不代表 hooks 或原生工具已注册。新安装能力是否需要刷新按宿主实际行为处理。

## 复制与发布

默认产物位于 output/<宿主>/，对应目录就是该宿主的完整安装单元；下载 ZIP 和补充独立技能 ZIP 位于 output/archives/。完整包保留 skills、references、agents、scripts 和清单之间的相对路径，不单独搬走原始技能叶目录。独立 ZIP 包含该技能的必要引用；安装器生成的独立初始化技能使用 context/scripts/initialize.py，可在临时下载目录移除后继续检查依赖。

GitHub CI 每次 push／PR 生成资源附件；v版本号 标签触发正式 Release，标签须匹配 plugin.json。仓库为 https://github.com/LLLoneMa/industrial-agent 。源码安装以仓库实际可访问版本为准，固定下载 URL 仅在匹配版本的 Release 已发布后可用。每次提交不发布正式版本，构建产物不回写源码。

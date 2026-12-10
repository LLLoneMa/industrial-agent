# 接入与验证

面向使用者的通用安装提示词、项目选择和任务示例见根目录 [README](../README.md)。本页是安装位置、范围及参数的维护依据，供执行安装的 Agent 和维护者查阅。源码运行需要 Python 3.11+ 及 requirements-dev.txt 中的 Python 依赖；资源包使用 requirements.txt。外部技能在线下载需要 curl，已有本地资源的核心安装无需下载外部技能。

## 一句话安装的自动识别流程

用户发送 README 中的通用安装提示词后，执行安装的 Agent 负责从自身宿主身份、宿主提供的当前项目路径、工作区文件夹清单和活动工作区文件识别安装上下文，再向脚本传入确定的参数。用户不必填写宿主名、路径或 Python 参数。

1. 用户明确指定的宿主／目标优先；否则使用当前 Agent 的真实宿主身份选择 `--host`。VS Code、code-server、终端类型和已有 .github／.codex 目录均不能单独证明聊天宿主；不根据这些线索猜测。
2. 以宿主提供的项目范围确定一个业务根目录，传 `--workspace`；没有共同业务根时选择工作区专用目录并传 `--config-root`，不默认选第一个项目。多根窗口结合实际项目范围确认共同业务根；不因存在共同父目录就默认该目录属于同一业务，不将助手下载目录当成目标。
3. 在 VS Code／code-server 多根工作区使用 GitHub Copilot 时，读取宿主确认正在使用的 .code-workspace，自动传 `--attach-assistant-folder`，仅接入助手目录及发现路径。遵循此安装说明的请求包含这项最小接入，保留原项目布局；显式用户限制优先。不能仅扫描到一个同名文件就认定它是活动工作区，也不扫描其他窗口／进程的私有状态。
4. 调用 bootstrap 完成路径校验、Python 检测和安装，再用同一组宿主／路径参数执行 --check。安装及环境准备保留进度提示，最后简述宿主、位置、工作区变化、检查结果和未完成的宿主加载验证。

独立 Python 脚本没有通用接口获知当前聊天宿主和 IDE 活动窗口，所以这些信息由宿主中的 Agent 自动提供；脚本仍显式接收参数以保证可复现，不增加不可靠的环境变量猜测。宿主信息不可用、多个业务根有歧义，或工作区未保存且宿主没有操作能力时，只询问阻塞的信息，不静默降级为错误安装。远程／容器窗口必须使用同一环境内的路径。

## 自动选择 Python 环境

安装 Agent 先识别 IDE 实际业务根目录，并用现有 Python 3.8+ 执行标准库前置脚本 `scripts/bootstrap.py`，按 [Python 环境选择](../skills/industrial-initialize/references/python-runtime.md) 自动检测路径、版本和依赖：优先复用已有兼容隔离环境，再寻找 Python 3.11+；必要时通过已存在的 uv 准备隔离环境。不要求升级系统 Python，不自动安装 uv 或系统软件。环境准备展示进度，成功后记录解释器路径，后续安装、技能补齐和检查复用同一路径。

推荐将专用环境放在业务根目录 `.industrial-agent/python/`，不放在即将清理的助手下载目录。已有项目环境若缺少依赖，不自动修改它，改用专用环境。--offline 的准备过程不得联网；--check 只使用已有环境，不创建或修改环境。前置脚本不从 cwd 猜测 IDE 根目录；宿主提供明确路径后脚本核对存在性和配置目录边界，有歧义才询问。常规检测不逐项播报，最终简述结果即可。以下 `/已检测的环境/python` 用于已准备环境的直接调用；首次集中安装优先使用前置入口。

## 安装方式判定

先确定实际宿主及工作区形态，再选择流程；不能仅因宿主运行在 IDE 中就采用 Copilot 的 workspace 处理。

1. **工程根目录直接安装**：适用于 Codex、Claude Code、WorkBuddy，以及单文件夹窗口中的 Copilot。使用 --workspace 指定业务根目录，直接写入对应宿主入口、角色和技能；不新增 IDE 工作区文件夹，不要求创建 .code-workspace，不创建 HMI／RT 副本。以用户及宿主确认的项目范围为准，不能因看到 hmi 就自动上移到父目录。
2. **VS Code／code-server 多根工作区（使用 GitHub Copilot）**：使用同一业务根目录安装一套，再用 --attach-assistant-folder 指向当前工作区文件，加入 .github 助手目录及搜索位置。保留已有 HMI／RT 文件夹，不加入整个父目录。

两种方式的安装文件都位于业务根目录，区别是第二种额外接入 IDE 工作区；数据资料和 docs 保留规则一致。Codex 即使在 IDE 中使用，也不自动采用 Copilot 专属参数；其入口仍按 Codex 的项目指令机制接入。高级独立逐根安装不是这两种默认方式，仅在用户明确要求时执行。

## 没有共同业务根：使用工作区专用配置目录

多根 workspace 是目录集合，没有唯一磁盘根目录。.code-workspace 所在目录、第一个 folders 条目、终端 cwd 和聊天主目录均不自动成为安装位置。用户指定或宿主已明确的业务根优先；没有共同业务根时，Agent 提议一个稳定的专用目录，例如已保存工作区旁的 assistant-config，位置不明确时询问一次。不将文件系统共同祖先（如 / 或 /home）作为业务根，不将无关项目强行归入某一项目。

源码前置入口和 Copilot 完整包 install.py 都支持 --config-root，替代 --workspace；仅适用于当前已保存的 VS Code／code-server 多根工作区使用 GitHub Copilot：

```sh
python3 scripts/bootstrap.py --host copilot --config-root /workspaces/water-treatment/assistant-config --attach-assistant-folder /workspaces/water-treatment/engineering.code-workspace
```

专用目录的父目录必须存在，目标目录可不存在；安装时创建，--plan 不创建，--check 不创建。仅在专用目录生成 .github 和运行环境，既有业务项目不变，当前工作区只加入专用目录下的 .github。已有专用目录复用；更新／检查传相同参数。卸载使用该专用目录作为 --workspace，仅移除受管内容，保留工作区配置、目录及用户资料。其他宿主不默认套用 Copilot 的配置发现机制。

专用目录不包含业务项目：开发 Agent 仍按活动 workspace 的目录清单读取相关 HMI、RT 和服务，不假定它们位于安装目录下，不为新增项目重装。资料保留在原业务项目的 docs 中，无需迁移到助手目录。

聊天会话的主目录只是宿主执行上下文，不代表工作区所有权或安装授权，不能据此默认选择第一个项目。具体主目录选择受客户端版本及 agent harness 影响，独立于本安装规则。参考 [VS Code 多根聊天说明](https://github.com/microsoft/vscode/wiki/Multi%E2%80%90root-Workspace-support-in-Chat)。

## 默认安装规则与命令

安装到已明确的业务根目录；无共同业务根时按上节使用专用配置目录。安装前结合宿主打开的工作区、工程清单和目录结构确定根目录，常规路径核验由前置脚本执行，无需逐项展示，结果中简述安装位置；有歧义才询问。不把 src、assets、下载/解压目录或宿主配置目录当作根目录。默认在选定的集中安装目录只安装一套，覆盖下面的 HMI／RT 和其他应用；不随子工程增减重复安装。当前为多根 workspace 时，按下述规则只加入助手配置目录并设置发现路径，不把整个业务父目录加入资源管理器；无法接入时说明版本／能力限制，不自动改成逐根安装。不能仅凭 Git 根目录判断（单仓库可能包含多个独立项目）。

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
- 当前为多根工作区：在业务根目录集中安装，仅将 .github 作为 industrial-agent 文件夹加入工作区，并配置指令／角色／技能搜索位置；不重复显示 HMI／RT，也不默认逐根安装。
- 自动核验目标路径，完成后简述安装位置并核对其下的 `.github/copilot-instructions.md`、`.github/skills/` 和 `.github/agents/`，再在同一工作区新建／刷新 Copilot 会话验收。code-server 中扩展可用性、登录及指令支持依实际版本检查，不能用文件写入成功代替宿主加载成功。

例如当前远程业务工程为 `/workspaces/water-treatment`，使用 `--host copilot --workspace /workspaces/water-treatment`。助手临时源码可以位于其他目录，二者不混淆。桌面客户端也必须具备目标项目的文件与执行能力，本项目不假定存在统一的“桌面 Copilot 插件安装目录”。

## 多根 workspace：只显示助手文件夹

读取当前 IDE 实际使用的已保存 `.code-workspace`，在业务根目录安装一套助手，然后仅将 `<业务根目录>/.github` 加入 folders，名称为 industrial-agent。保留原有 HMI／RT 文件夹；不把整个业务父目录、Python 环境或另一套 HMI／RT 加入资源管理器。README 的通用安装提示词遵循本页规则，包含此类最小 workspace 接入；无需重复询问常规操作，用户显式限制优先。

```sh
python3 scripts/bootstrap.py --host copilot --workspace "/业务根目录" --attach-assistant-folder "/实际路径/engineering.code-workspace"
```

已有安装迁移时追加 `--update`，仅更新未被用户修改的受管资源；修改过的文件保留并报告，不强制覆盖。

该模式会合并 workspace settings 中的 `chat.instructionsFilesLocations`、`chat.agentFilesLocations`、`chat.agentSkillsLocations`，分别指向 .github 下的 instructions、agents、skills；共享 instructions 文件引导 AI 读取现有助手入口。保留用户设置及注释，不覆盖显式禁用设置。开始前备份为 `.code-workspace.assistant-folders.bak`；`--plan` 只预览，`--check` 只检查。

若旧版 `--add-workspace-root` 已添加整个业务父目录，且 `.code-workspace.industrial-agent.bak` 能证明该父目录原本不在 folders 中，新模式会移除这个旧的工作区条目并只添加助手目录。只改资源管理器布局，不删除业务父目录或其中任何文件。无来源证据时保留原条目并说明需确认，不能任意删除用户自己的工作区文件夹。旧参数仅用于兼容历史操作，不再作为推荐安装步骤。

以上设置面向支持这些配置的 VS Code／code-server；其他 Copilot 客户端不继承 IDE 设置。具体版本和会话所选 harness 可能影响发现，`chat.agentSkillsLocations` 在较新版本中已弃用但仍兼容，不能仅凭写入设置宣布加载成功。安装后检查可用指令、角色、技能以及自然语言任务是否读取入口；不支持的版本说明限制，不默认添加整个父目录作为补救。

未保存或无法访问工作区配置时，使用宿主实际提供的工作区操作能力；否则说明无法自动完成。运行环境继续位于业务根目录的 .industrial-agent，不加入 folders。已安装文件本身无需移动；远程工程的实际布局应由运行在该 code-server 中的 Agent 执行，本地助手不宣称已修改远程窗口。

卸载移除受管共享指令，仍按原规则保留 workspace 布局及搜索设置，不改动用户自己的项目条目；如不再需要显示助手文件夹，可从 IDE 的工作区列表移除该条目，不删除磁盘项目文件。

依据：[VS Code AI 设置](https://code.visualstudio.com/docs/agents/reference/ai-settings)、[自定义指令位置](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference)。

## 集中安装后的跨项目开发

集中安装路径不限制任务读取范围。入口加载后，按业务根目录及宿主实际提供的 workspace 文件夹识别相关 HMI、RT 和服务工程，依据依赖关系按需读取，遵循 references/workflow.md 的跨项目规则；不为读取其他子工程重新安装。若当前目录仅是子工程，先核实整体 workspace，不能把终端 cwd 当作全部工程。新增或移除项目后重新识别实际结构。遵守目标工程指令、访问权限和任务修改范围，路径不可访问时明确说明。

多套 HMI／RT 的开发目标按 references/workflow.md 的“多套 HMI／RT 的目标判断”执行：安装目录与聊天主目录均不是默认业务目标。先用任务与工程证据定位，再明确修改／只读范围；有歧义只询问阻塞项，角色交接和测试结果携带实际项目路径。

## 防止逐项目重复安装

普通多根工作区必须使用单个 `--workspace /业务根目录`，Copilot IDE 同时传 `--attach-assistant-folder /活动.code-workspace`。不得遍历 folders 对每个项目调用安装器。

`--workspace-file`／`--workspace-folder` 是历史独立安装接口，未显式传 `--independent-workspaces` 时会拒绝执行；通用安装请求不授权该开关。仅用户明确要求每个工程各自保存独立助手时才使用；不能将它作为多根工作区集中安装失败的替代方案。

若此前已逐项目安装，先核对每个目录的安装记录和本地修改，再用卸载器逐项清理受管内容，保留用户文件；不要删除整个 .github。确定业务根目录后重新集中安装并接入活动 workspace。无法访问远程工程时仅提供修复方案，不声称已经清理。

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

此前验证了旧版根目录追加；当前另由自动测试覆盖仅添加助手目录、搜索设置合并、旧版条目迁移及共享指令卸载。只在业务根目录安装一套。自动测试覆盖未托管环境保护、离线准备、参数／路径校验、角色格式、卸载修改保护及配置冲突保护。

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

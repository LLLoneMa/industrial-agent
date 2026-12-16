# 安装、原生接入与验收

本项目提供唯一对外入口 `industrial-agent`、四个内部专业角色和工业技能。默认优先宿主原生插件；项目级规则／角色复制仅用于明确不支持插件的客户端兼容。用户安装提示词见 [README](../README.md)。

## 四个内部角色的职责边界

工艺与方案工程师负责工艺、需求与功能方案，IT 负责 HMI／非实时应用实现和现成服务接入，OT 负责 RT／控制应用实现，测试负责所有相关交付的验收证据与符合性核对；主入口负责任务分流、必要协调和统一交付。这里的 IT／OT 是本助手的实现分工，不将工业 HMI 排除出 OT 系统范畴。

HMI 单独验收视觉、触屏交互、功能、数据状态及工程质量，无需等待 RT／设备就绪；服务和 HMI／RT 联合验证另行记录。小修改由实现者执行相关检查，完整 HMI／关键新交互／正式交付核对对应验收范围，不机械启动独立测试 Agent。测试角色不自行确定未知工艺，不以软件测试替代用户业务接受或现场验收。

## 首次业务工程接入

安装接入实际 Demo 时，Agent 会复用或创建业务根的 documentation/。配置目录与 Demo 分开时，安装脚本传 `--business-root <Demo根>`。仅安装不建档。首次业务接入或开发时在业务根的 `.industrial-agent/` 建档，保留已有运行环境和安装记录。旧外部资料不删除、不自动搬迁。兼容安装的主入口升级会自动合并独立规则；有冲突时显示双方原文，客户可以采纳新版或明确保留已列出的本地规则。

客户首次使用时安装，随后由 industrial-initialize 按 [完整工程接入](../references/engineering-onboarding.md) 阅读全部实际项目、整理关系和数据流，保存工程总览与各项目说明；已有文档核对补充，缺少时创建。固定项目数量、名称和某个 Demo 版本不是接入前提。纯问答、只读或明确只安装插件保持原范围。

接入时只发现工具能力，不启动业务／设备。工具文件、宿主发现、工程说明与运行验证分别报告。客户主动升级才更新插件，保留业务文档和本地修改。

首次生成前及后续任务按 [客户资料整理](../references/customer-knowledge.md) 检查相关新增资料并写入业务根的 `.industrial-agent/references/`，无后台监听；开发完成后自动更新受影响说明。OD、编译和按需仿真按 [真实工具流程](../references/project-tasks.md) 执行，无法自动调用时由客户完成一步后检查续接。第一版不自动执行现场部署和设备重启。

## 升级、卸载与重新接入

插件按原安装渠道管理。更新核心不会自动更新行业模板，卸载时保留业务源码、客户原件及 `.industrial-agent/`。重装后在原业务根执行工程预检，核对组件版本和待验收记录，缺少缓存时按已登记版本补齐。原生安装须在宿主内核实。配置检查只能确认本地文件。

升级业务功能前先查[组件基线与恢复步骤](../references/industry-planning.md#选择性升级与恢复)。默认不共享 upgrades/，其中可能包含客户源码副本。受管插件更新中断时先核实原安装及注册记录，若目录切换和自动恢复均失败，原副本保留在安装根的 .industrial-previous-* 中。先核对记录和文件摘要，不直接覆盖当前同名目录。

## 行业来源

客户机只安装一个核心包。维护者在核心中配置公开 HTTPS 地址和验签公钥后，用户无需为下载行业包提供 GitHub 账号、口令或令牌。安装核心时不请求行业包。当前源码未绑定正式来源。离线环境可为 IDE 的 Agent 进程提供 `INDUSTRIAL_AGENT_PACKS`，值为发布目录中 industries/ 的绝对路径。可使用只读共享目录或仅含所需 ZIP 的离线介质。保留 modules/ 子目录。新增行业时将维护者提供的 catalog.signed.json 一同放入发布目录。缓存默认在用户目录 .cache/industrial-agent，必要时通过 INDUSTRIAL_AGENT_CACHE 指向独立绝对目录，禁止放在业务根或插件中。

仅在任务需要模板时按[行业资源规则](../references/industry-planning.md)匹配、校验及使用。凹印的五项专项技能在行业包内，按需读取，不参加宿主通用技能数量核对。旧版已有的专项技能和客户修改继续保留，不强制清理。原有内置凹印项目首次改用核心包时，以原版本运行行业同步并核对目标差异，确认匹配后再继续开发。

## 外部技能来源与重复副本

默认随包有 14 项技能，其中 11 项自有与 3 项第三方设计技能。skills.json 保存全部外部来源和固定提交，其中 bundled: true 表示已内置；其余仅任务需要且确实缺失时安装。用户指定来源／版本优先，其次宿主已有适用版本，再用插件备用；不要求用户降级到插件固定版本。

同名副本可能同时出现在宿主选择器，本插件不修改宿主库存或强制去重。运行时只选择一个真实 SKILL.md 路径并从该目录使用资源。宿主已提供准确路径时可直接读取；脚本核对用 --ensure --skill NAME --skill-path NAME=/路径/SKILL.md，或 --search-dir /已知技能根。指定来源失败不静默回退；非指定候选不完整时记录原因并检查下一份，不改动原目录；都不可用时报告，仅缺失才补齐。

已有宿主技能允许保留其扩展元数据，检查器仅读取并核对必要字段与资源，不改写元数据或执行 hooks；可移植内置包仍严格校验。宿主未提供任意其他插件缓存目录时不扫描猜测；--ensure 只核实文件可读与来源，不证明宿主原生发现。用户已有技能不会被写入本助手所有权记录。卸载仅处理本助手受管且未修改的资源，不删除全局技能、其他插件或业务 docs。完整规则见 [按需技能](../references/workflow.md#按需技能)。

## 任务分流与按需读取

完整接入后，日常任务由 industrial-development 按实际影响分流；已有宿主安装机制保留：

技能启用同时满足“本次专业职责相关”和“当前任务触发具体用途”；先用名称／简介判断，确认需要后才选来源、读正文或安装。角色表只供索引，不遍历加载；主入口直接承担 IT／OT 等职责时无需先加载该角色全文。任务变化或发现新依赖才追加对应能力，交接仅传必要上下文和路径。此规则约束助手的读取行为，不修改宿主的技能发现机制，也不能保证移除历史上下文中的已读内容。

| 范围 | 默认行为 |
| --- | --- |
| 局部文案／样式／布局 | 读取目标文件、适用工程指令和相关依赖，直接修改并检查；不默认读共同流程、RT、服务、角色或交付模板。 |
| 有界页面／组件／业务功能 | 读取所需工艺、接口与专项章节，有依赖时简短计划，按影响验证。 |
| 新工艺、完整应用／架构重构 | 工艺与需求、设计、实施、需求／质量复核及综合验证。 |
| 控制／契约变化 | 按相关对象、命令、权限、单位、联锁与跨端影响核对，不按代码行数豁免。 |

外部 docs 按本次依赖定位，保留递归发现各种格式的能力；局部任务不扫描全部 workspace。当前会话已核实且未变的上下文复用，资料变化或上下文丢失时复核相关部分。工程要求的必做检查、OD 数据契约与真实验证证据继续有效。子代理或外部技能仅在确需时使用。

维护者对比优化效果时，使用同一工程基线、同类模型与相同需求，分别记录读取文件／字符、工具调用、首次修改和总耗时，以及需求符合性和验证结果。覆盖局部样式、新页面及控制语义变化；文档体积缩小不等于已证明客户端耗时下降。

## Plugin、Agent、Skill 的区别

- **Plugin** 是宿主安装、启用和更新的分发单元，声明身份及组件位置。目录中有 plugin.json 不等于宿主已注册或启用。
- **Agent／子代理** 是宿主可选择或委派的执行者，有职责、上下文和可用工具。插件可以提供多个 Agent；安装不会自动启动它们。
- **Skill** 是任务需要时读取的方法及资源；并非独立执行进程。
- **references** 是助手通用知识；业务 docs 是运行时输入，不随插件打包。

例如宿主将“按工艺实现 HMI”委派给 industrial-agent；它定位目标、读取业务 docs 和工业开发入口，按需求、IT、OT、测试职责完成任务并返回证据。四角色仅按任务需要供内部使用；局部修改主入口直接实现，复杂且可独立拆分时才考虑委派，宿主禁止嵌套子代理时由统一入口按职责顺序执行；不为获得委派能力更改模型、权限或全局开关。角色可调用不等于模型必定自动选中，显式点名可用于验收。

## 自然语言安装闭环

安装 Agent 必须先读取 [三个客户端原生安装闭环](../references/plugin-installation.md)，按当前宿主执行安装、查询、组件发现和只读调用验收。需要宿主确认时暂停相应步骤，完成后继续查询，不重新安装。README 只保留用户入口；这里记录能力差异。

Codex／WorkBuddy 的本地接入脚本准备成功返回 **2（待宿主操作／验收）**；`--check` 返回 0 默认仅证明本地文件和配置。可选 WorkBuddy 运行时查询也只证明返回的安装状态，不能证明子代理调用。禁止把退出码、目录存在或 enabled 配置当作宿主安装证据。

## 自动安装规则

1. Agent 从自身宿主身份和活动工程／workspace 识别 host 与一个明确安装根；不凭终端 cwd、IDE 名称、第一个项目或目录名称猜测。多根没有共同业务根时，选择稳定的专用配置目录，有歧义只询问一次。远程／容器中使用同一环境的路径。
2. 检查客户端版本、插件能力及管理员限制；默认使用下述原生包与原生注册。不能通过本地写文件证明宿主插件运行时可用；无法获知版本或操作宿主时明确运行时待验收。
3. 从仓库构建或可信的当前版本完整包取得 `output/<host>/plugin/`。未推送的本地修改不会进入 GitHub URL 安装。Copilot 使用宿主原生“从来源安装”入口，安装仅含核心文件的发布仓库或本地插件根，不需要 Python；其他宿主完整包的 `install-plugin.py` 先检测 Python，再执行注册器。首次源码构建同样按 [Python 环境规则](../skills/industrial-initialize/references/python-runtime.md) 复用 Python 3.11+ 与依赖，现有 Python 3.8+ 可启动前置检测。必要时使用已有 uv 的隔离环境，不修改系统 Python 或安装系统软件。
4. Copilot 原生安装的磁盘位置由宿主管理，不假定业务根下存在插件副本；其他本地注册默认存放在 `<明确安装根>/industrial-agent/`。不得逐项目重复安装，也不把资料复制入插件。已存在同名非受管目录或本地修改时保留并报告，不覆盖旧项目配置安装；迁移旧安装按记录清理，禁止整目录删除 .github 等。
5. 常规检查安静执行，环境准备／安装显示进度。最终分别报告资源校验、原生注册配置、宿主发现与实际子代理调用结果，不能将前两项等同后两项。

源码构建命令供安装 Agent／维护者使用：

```sh
"/已检测的环境/python" -B scripts/build.py --archives
```

除 Copilot 交给宿主安装外，其他完整包的脚本入口（host 由对应包固定）：

```sh
python3 install-plugin.py --workspace "/明确业务或工作区配置根"
python3 install-plugin.py --workspace "/同一根目录" --check
```

## Copilot：宿主原生“从来源安装”

在当前 VS Code／code-server 中选择 Agent Customizations → Plugins → Workspace → +，输入只含核心文件的发布仓库地址，或包含插件清单的本地插件根。对应命令为 Chat: Install Plugin from Source。宿主负责取得资源、读取清单、安装并注册支持的组件；不执行 README，不运行构建脚本，不推断 output 子目录。开发仓库同时包含各行业模板，不作为客户默认安装源。构建包则选择其中 plugin/，不要选择外层兼容配置目录。

自然语言发起后，Agent 能调用宿主命令／界面时直接使用原生安装；不能调用时给出具体来源及 Workspace + 操作并标记待确认，用户完成后继续查询组件与调用验收，不重复安装。遵守宿主的来源信任、确认及策略，不静默切换到复制 .github、写插件搜索设置或修改宿主缓存。未看到宿主安装结果时报告“待宿主安装”，不报告已完成。

原生安装作用域由 UI／宿主决定，不等于将文件复制到每个 workspace 项目，也不等于增加 folders。多根布局保持不变，不默认把第一个项目当整个业务根。原生插件磁盘路径由宿主版本与运行环境决定；code-server 本地来源使用服务端路径，不能使用浏览器所在电脑的路径。Workspace 安装和市场插件的 Workspace 启用覆盖不是同一机制，不混用配置字段。

完整包 install-plugin.py 在 Copilot 默认模式下只给出原生安装来源及宿主操作，返回状态码 2 表示待宿主安装；--plan 只预览，--check 只确认来源入口存在，均不写配置、不创建插件副本、不准备 Python 环境，也不证明宿主安装或调用。它不能替代宿主的插件管理器。

### 显式开发调试选项

只有用户明确要求本地开发注册时使用 --development-register，才写 Experimental 的 chat.pluginLocations；这是注册现有开发目录，不是原生安装，不用于正式用户默认流程。

```sh
python3 install-plugin.py --workspace "/开发测试工程" --editor-workspace "/活动路径/project.code-workspace" --development-register
```

该模式沿用受管副本、备份与卸载保护。检查、更新及卸载必须重复传 --development-register；没有此开关时只能转交宿主原生管理器，不自动修改旧开发注册。远程窗口中该实验设置的支持范围以当前客户端为准，不能替代宿主安装；无能力访问 Remote settings 时说明限制。

## 四个宿主的原生适配

| 宿主／客户端 | 包内原生识别位置 | 本地注册与启用 |
| --- | --- | --- |
| GitHub Copilot（支持插件的 VS Code／code-server） | `plugin.json`（Agent Plugins 1.0）、`skills/`、`com.github.copilot/agents/*.agent.md` | Agent Customizations → Plugins → Workspace → +，由宿主原生安装核心发布仓库或本地 plugin/；不默认写 chat.pluginLocations |
| Codex | 根 plugin.json、skills/；不假设插件规范加载 agents | `.agents/plugins/marketplace.json` 注册本地来源，`.codex/config.toml` 为该项目启用；另复制五个 `.codex/agents/*.toml` 作为原生子代理桥接，桥接指向真实插件资源 |
| Claude Code | `.claude-plugin/plugin.json`、agents/、skills/ | 项目本地市场 `.claude-plugin/marketplace.json`，`.claude/settings.local.json` 的 extraKnownMarketplaces 与 enabledPlugins；宿主信任和实际安装缓存由 Claude 管理 |
| WorkBuddy Code（CLI／支持相同配置的版本） | `.codebuddy-plugin/plugin.json`，兼容 `.workbuddy-plugin/plugin.json`；agents/、skills/ | 项目本地市场 `.codebuddy-plugin/marketplace.json`，`.codebuddy/settings.local.json` 的 extraKnownMarketplaces 与 enabledPlugins |

WorkBuddy 桌面版须区分版本及产品面：官方桌面插件页面支持添加市场，但公开技术文件格式主要见 Code CLI 文档。本包同时提供 WorkBuddy 兼容清单；不能仅凭 CLI 配置写入就声称桌面插件已加载。当前桌面明确提供兼容运行时 API 时，可按闭环说明使用 --workbuddy-api-url 调用安装并查询；否则用其插件管理页面安装并核对，完成确认后继续原任务；不擅自修改全局缓存、私有数据库或伪造 installed_plugins 记录。无法验证时明确阻塞，不静默降级后称为原生插件成功。

Codex 插件注册与子代理桥接是两个组件，均需检查。桥接绝对路径在项目移动后应重新生成；有用户修改则保留。宿主只加载受信任项目配置，用户及管理员显式禁用不覆盖。

五份 Agent 定义中，唯一对外入口是 `industrial-agent`，另外四份是内部角色：`industrial-process-requirements-lead`、`industrial-it-engineer`、`industrial-ot-engineer`、`industrial-test-engineer`。实际 UI 名称可带插件命名空间；不得按示例假定工具注册标识，先核对宿主实际列表。

Copilot 主入口使用 user-invocable: true，四个内部角色使用 user-invocable: false，全部保持 disable-model-invocation: false，隐藏选择器入口而保留委派能力。Plugins／管理页面仍可列出五份定义；其他宿主保留其原生子代理配置及内部职责说明，不添加未经支持的隐藏字段，也不保证管理界面隐藏。用户始终只需通过 industrial-agent 发起任务。工艺与方案工程师保留稳定技术标识 industrial-process-requirements-lead 及原文件路径，避免升级后重复安装角色。

通用包仅导出 14 个随包技能，不再把四个角色额外发布为用户角色技能。更新到 0.14.0 后新建会话核对；原生安装使用宿主管理器更新，本地受管包使用显式 --update，保留本地修改与业务 docs。旧兼容安装遗留的角色技能仅按原安装记录清理，不整目录删除。

## 文件安全、更新与检查

`--plan` 只预览注册文件和桥接，不复制插件；`--check` 不写文件或启用设置。先核对来源、角色资源与路径闭合，再接入。注册器保留已有配置、JSONC 注释与其他市场条目；禁用设置／同名来源冲突不覆盖。只有安装记录及文件摘要一致的目录才允许 `--update`，不自动升级。原始配置修改前保留 .industrial-plugin.bak。

其他宿主本地注册或显式 Copilot 开发注册在完整包来源清理后，可用已安装脚本检查；开发注册必须同时传 --development-register。使用已准备的 Python 环境：

```sh
"/已检测的环境/python" -B "/安装根/industrial-agent/scripts/native_plugins.py" --host 实际宿主 --source "/安装根/industrial-agent" --workspace "/安装根" --check
```

Copilot 默认原生安装通过宿主管理器检查；开发注册多根检查才传 --editor-workspace 和 --development-register。安装资源只代表可供宿主发现；不能验证老版／未登录／策略禁用的客户端实际加载。

## 必须做的宿主验收

在受信任的目标工程刷新宿主并新建会话：

1. 插件管理器／自定义配置页面出现 industrial-agent，确认启用；Codex 同时检查项目自定义 Agent。
2. 核对 industrial-agent 主入口和工业技能；Copilot 选择器不应展示四个内部角色，但管理清单仍可能显示五份定义。核实内部角色可委派且来源正确，不把复制的 Markdown 当成已注册子代理。
3. 明确请求：“调用 industrial-agent 子代理，只读识别当前 workspace 的 HMI／RT 和 docs 资料，返回目标路径与待确认项，不修改代码。”检查真实子代理工具调用及结果，不接受在主会话里模拟角色的文字作为证据。
4. 再以自然语言工业任务核对是否读取工程资料和专项技能。默认描述支持自动匹配，但不保证每次必定委派，也不自动启动所有角色。

自动测试验证包、注册配置、桥接、更新及卸载保护；不能代替四个真实客户端验收。前期 WorkBuddy 自然语言规划测试只证明技能入口路由，不证明本次插件子代理接入。

## 业务资料在运行时读取

客户原件放在 Demo 的 documentation/，已有资料也可通过指定路径读取。生成的项目说明和业务参考分别写入业务根的 `.industrial-agent/docs/` 和 `.industrial-agent/references/`。按 [共同流程](../references/workflow.md) 先确定多套 HMI／RT 目标和资料归属，递归发现后只读取相关文件。工具无法解析则记录缺失能力，不假装已理解二进制内容。新增或更新资料无需重装、初始化、构建或复制进技能。共享规则位于插件 references/，源码库 docs/ 是本助手说明。

## 卸载与资料保留

先确认当前是原生插件还是兼容项目配置，不混用卸载器。Copilot 默认原生安装使用宿主 Plugins → Uninstall，不运行项目卸载脚本，也不删除宿主缓存。其他宿主本地注册入口（Copilot 显式开发模式额外传 --development-register）：

```sh
python3 install-plugin.py --workspace "/原安装根" --uninstall --plan
python3 install-plugin.py --workspace "/原安装根" --uninstall
```

Copilot 开发模式外部工作区配置须同时传原 --editor-workspace 和 --development-register。下载包不存在时，使用已安装 scripts/native_plugins.py，同上提供 --source、--host、--workspace，再传 --uninstall。仅清理摘要确认未变化的插件、桥接及本次注册内容；配置后来被用户修改时保留并报告，不整文件覆盖新修改。业务 docs、源码、截图、点位与运行环境保留。通过宿主插件管理器安装的缓存与启用状态用宿主卸载，不手工删除其缓存数据库。

## 兼容：项目配置接入

只有用户指定或当前客户端确认不支持原生插件时才使用完整包 `install.py`／源码 scripts/bootstrap.py 的旧入口，并明确结果为“项目配置兼容接入”。单项目生成对应入口与角色；Copilot 多根使用 --multi-root --editor-workspace，生成业务根/industrial-agent 下的 .github 标准布局并将配置根加入工作区，保留原业务项目布局。无共同业务根使用 --config-root；不把 .github 本身作为根后宣称原生插件注册。

旧 `--workspace-file`／`--workspace-folder` 接口必须明确加 --independent-workspaces；通用安装请求不授权逐根安装。项目配置卸载仍使用 scripts/uninstall.py 的 --host 与真实 --workspace，仅删除受管且未修改的内容，保留整个宿主目录的其他文件和 docs。新原生插件入口不会将旧项目配置目录当作可覆盖目标；迁移时先按旧安装记录检查、清理重复的受管入口与角色，保留本地修改。

## 官方依据

- [Copilot 插件及组件命名空间](https://code.visualstudio.com/docs/agents/reference/agent-plugin-reference)
- [Copilot 子代理字段](https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference)
- [Codex 插件与本地市场](https://developers.openai.com/plugins/build/plugins)
- [Codex 自定义子代理](https://developers.openai.com/codex/multi-agent)
- [Claude 插件清单及代理](https://code.claude.com/docs/en/plugins/manifest-reference)
- [WorkBuddy Code 插件规范](https://www.codebuddy.cn/docs/cli/plugins-reference)
- [WorkBuddy 桌面插件](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Plug-In)

# Industrial Agent

可迁移、可复制的工业 AI 助手库。根据真实工艺深度设计开发 Vue 3 / React HMI、C／ST RT 应用，并完成相关非实时应用集成与综合测试。

四个角色是工艺与需求负责人、IT 工程师、OT 工程师、测试工程师。IT 以 HMI 深度设计实现为核心；OT 以真实工艺驱动的 RT 开发为核心。网关、报警、用户、配方默认复用和配置，特殊需求再扩展。

HMI UI 默认选型为 **Vue 3 + antdv-next** 或 **React + Ant Design（`antd`）**；新建且未指定技术栈时采用 Vue 3 + antdv-next。用户明确指定其他 UI 组件库时遵循其选择；已有工程优先沿用现有组件库与主题，不自动迁移。

## 1. 复制提示词安装

仓库：[LLLoneMa/industrial-agent](https://github.com/LLLoneMa/industrial-agent)，插件标识统一为 `industrial-agent`。**本助手必须安装到目标业务项目根目录**，由安装器在根目录下创建对应宿主配置；不是安装到助手仓库、下载目录或 `src`、`assets` 等源码子目录。在宿主中打开目标业务项目根目录，复制下面的一段提示词发送给 Agent；如需固定版本，可补充 tag 或 commit。**仓库已建立，须上传本项目代码后才可按仓库安装；发布包链接在正式 Release 后生效。**

Agent 需要具备下载、文件及 Shell 工具，安装环境需要 Python 3.11+。提示词会引导 Agent 使用本项目提供的安装流程，并检查结果；不要求使用者手动执行脚本。环境能力不足时，Agent 应说明阻塞，不冒充安装成功。

### WorkBuddy 安装提示词

```text
请按照 https://github.com/LLLoneMa/industrial-agent 中 docs/setup.md 的安装说明，先识别并说明当前业务项目根目录，再将 industrial-agent 安装到该根目录，目标宿主为 WorkBuddy。完成后检查安装结果，并告诉我如何开始使用。
```

### GitHub Copilot 安装提示词

在 VS Code 或 code-server 的 Copilot Agent 聊天中使用以下提示词。安装的是当前项目的助手规则与技能，不是向 IDE 安装新的扩展。桌面端的本地工程使用本地项目根目录；VS Code Remote、容器或 code-server 使用远程环境中当前打开的业务项目根目录。

```text
请按照 https://github.com/LLLoneMa/industrial-agent 中 docs/setup.md 的安装说明，将 industrial-agent 安装到当前 IDE 打开的业务工作区根目录，目标宿主为 GitHub Copilot。先读取工作区信息并说明目标绝对路径，不以终端当前目录或助手下载目录代替。若在 code-server、Remote 或容器内，必须在该远程环境的工作区根目录安装，不安装到本机或 IDE 扩展目录；多根工作区先确定目标业务项目，有歧义再询问。完成后检查项目入口、角色和技能，并告诉我如何开始使用。
```

例如 code-server 打开的业务项目为 `/workspaces/water-treatment`，助手入口写入 `/workspaces/water-treatment/.github/copilot-instructions.md`，技能与角色分别位于其下的 `.github/skills/` 和 `.github/agents/`。安装器要求显式传入项目根目录，不会自动选择 IDE 扩展目录。桌面客户端若不支持本地项目文件和命令执行，不能仅凭聊天完成本项目安装。

### Codex 安装提示词

```text
请按照 https://github.com/LLLoneMa/industrial-agent 中 docs/setup.md 的安装说明，先识别并说明当前业务项目根目录，再将 industrial-agent 安装到该根目录，目标宿主为 Codex。完成后检查安装结果，并告诉我如何开始使用。
```

### Claude Code 安装提示词

```text
请按照 https://github.com/LLLoneMa/industrial-agent 中 docs/setup.md 的安装说明，先识别并说明当前业务项目根目录，再将 industrial-agent 安装到该根目录，目标宿主为 Claude Code。完成后检查安装结果，并告诉我如何开始使用。
```

项目根目录是本次开发工作区的顶层目录；若 HMI 与 RT 同属一个业务 workspace，安装在共同的 workspace 根目录。不要仅凭当前终端目录判断根目录；Agent 应结合宿主打开的目录和工程结构核对，只有存在歧义时才询问用户。

### 安装后开始使用

安装准备 11 项自有技能、4 个原生角色文件及对应项目入口；外部技能只在任务需要时检查安装。**在目标工程工作目录新建或刷新会话后，直接描述任务，不必每次初始化。** WorkBuddy 须选择实际本地项目目录；云工作区的安装须发生在实际执行代码的工作区。

可以先在新会话中说：

> 先检查本项目的工业助手入口、四个角色和相关技能，读取共同流程，说明你会如何处理 HMI／RT 任务；不要修改业务代码。

已在 WorkBuddy 5.5.6 隔离本地工作区验证普通 HMI 规划请求自动进入工业入口并读取相关参考。其他宿主已通过安装与原生格式集成测试，尚未逐一进行客户端对话验收。旧版本、禁用设置、信任限制或错误工作目录可能影响发现；原生角色存在不代表一定自动并行委派。

执行命令、预览、更新及排错仅供 Agent 或维护者查阅 [接入文档](docs/setup.md)。

## 2. 参考资料放在哪里

**本次设备／客户工程的资料放在目标业务 workspace 中**，助手库的 references/ 保存跨项目共享的方法和通用参考。此前只约定从项目 docs 读取工艺资料；现在将新增资料的推荐位置明确如下。已有目录与文件继续沿用，在任务中说明实际路径即可，不强制搬迁或重复保存。

| 资料 | 目标业务工程中的推荐位置 | 使用方式 |
| --- | --- | --- |
| HMI 截图、风格和交互参考 | `<workspace>/docs/references/hmi/` | 可按风格分子目录，配简短说明指出参考的配色、布局或交互；图片不作为变量来源 |
| 工艺流程、设备说明、操作要求、报警及恢复资料 | `<workspace>/docs/references/process/` | 保留原始文档／图片，说明版本与适用设备；不要求先改写为统一模板 |
| OD 导出的变量访问文件 | `<HMI项目根目录>/assets/available_objects.js`，已有工程也可能为 `src/assets/available_objects.js` | 用户通过 OD 插件导出并放置，助手只读核对，不把它当普通参考图或实时数据文件 |

例如 workspace 包含 HMI 与 RT 两个工程时：

```text
业务 workspace/
├── docs/references/
│   ├── hmi/                 总览、设备详情、报警等截图或风格说明
│   └── process/             工艺、设备和操作资料
├── hmi/                     实际 HMI 工程名可以不同
│   └── src/assets/available_objects.js
└── rt/                      实际 RT 工程名可以不同
```

这些是**可选的资料放置约定**，有资料再创建对应目录，不为安装创建空目录或强制生成文档。单工程 workspace 的 docs/references 可直接放在该工程根目录。OD 文件的位置以实际 HMI 引用为准，不能为了满足推荐目录自动移动或生成。

助手在工程识别时按需检查这些位置；需求梳理读取相关工艺资料，HMI 视觉设计读取用户指定风格或相关截图，绑定前读取真实 OD 导出文件。不加载全部资料，也不把不相关设备的参考混入本次实现；对无法读取的文件说明限制。

如果希望某套风格供本助手所有项目复用，可将可共享资料放在**助手库**的 `references/hmi/<风格名>/`，在 `references/hmi.md` 中登记路径、适用范围和读取时机。`references/hmi/` 与 `references/process/` 已预建：前者放跨项目可共享的截图／风格参考，后者放通用工艺／设备参考。目前仅含保留目录用的 .gitkeep，没有预置图片或工艺文件。不要把客户专有工艺、点位或凭据带进通用助手包。图片里的设备、数值和变量只是示意，真实绑定以目标项目 OD 导出为准。

可以这样发起任务：

> 帮我实现污水处理系统 HMI。工艺资料在 docs/references/process，界面参考在 docs/references/hmi，请采用其中的浅色风格。现有对象文件在 HMI 工程的 src/assets/available_objects.js。先读取相关资料、梳理工艺并规划任务，再实现与验证；缺少变量时提示我通过 OD 插件重新导出，不修改对象文件。

## 四个角色与协作

| 角色 | 核心职能 | 主要交付 |
| --- | --- | --- |
| [工艺与需求负责人](agents/process-requirements-lead.md) | 理解真实工艺、设备和操作员任务，统一 IT／OT 需求；梳理流程、模式、工步、异常恢复、接口语义和验收条件，协调需求歧义与范围变化 | 工艺及需求说明、HMI 操作与画面要求、契约语义、可观察的验收场景和待确认项 |
| [IT 工程师](agents/it-engineer.md) | 负责所有非实时应用的设计、开发、实现与集成，**核心是根据真实工艺深度设计实现 Vue 3 / React HMI**，包括导航、工艺画面、组件、交互、真实变量绑定及异常反馈；网关、报警、用户、配方优先复用与配置，特殊需求才扩展 | 实际应用代码、页面与绑定、模块复用／配置／扩展结果、接口说明和开发自测证据 |
| [OT 工程师](agents/ot-engineer.md) | **根据真实工艺深度设计开发 C／ST RT 应用**，完成控制架构、模块、运行模式、状态机、顺序与时序、联锁、参数、报警和故障恢复；按实际工具链调试，并完成适用的 PLC／运动代码自审 | 工艺到控制模型映射、实际 RT 源码、对外反馈语义、编译／隔离自测和代码审查证据 |
| [测试工程师](agents/test-engineer.md) | 覆盖 HMI、RT、网关、报警及相关模块的综合、接口契约、联合与回归测试；分别检查需求符合性和代码质量，验证命令／反馈、断线恢复、权限及报警完整链路，组织缺陷复测 | 测试场景与结果、可重复证据、缺陷与复现、回归结论、阻塞及现场待验项 |

协作时，工艺与需求负责人明确目标和验收，IT／OT 确认接口及各自负责文件，分别实现并开发自测，再由测试工程师核对相关完整链路。反馈按需求、IT 或 OT 归属处理，修复后复测；共享契约变化由相关角色共同核对，不默认扩大实现范围。

四个角色代表职责划分，不要求每次启动四个 Agent。同一助手可以顺序承担不同职责，但应区分实现自测与验收证据，不虚构独立审查。只有当前任务允许且宿主工具可用时才委派，已有规则和用户授权保持有效。

所有角色共同遵守 OD／available_objects 默认只读约定。文件或所需变量缺失时引导用户使用 OD 插件导出并放置；除非用户明确要求按 RT 变量同步 workspace，不自动修改或生成对象文件。普通软件测试不替代真实设备、实时性或现场验收。

## 核心数据约定

OD（对象字典）与 `available_objects` 是目标工程共享数据契约的核心。HMI 变量访问对象入口通常位于 `<HMI项目根目录>/assets/available_objects.js`，默认由 OD 插件根据对应 RT 变量导出、用户放置；文件或所需变量缺失时，助手会列出缺口并引导用户导出／重新导出及放置，不自行生成或补写。先检查该位置，再沿实际 import 与构建配置确认；工程采用其他路径时以真实消费关系为准。所有角色默认只读，不因 HMI／RT 开发、构建修复或发现不一致而自动修改，也不通过生成、复制脚本间接覆盖。**只有用户明确要求根据指定 RT 应用变量同步整个 workspace 各处的 available_objects 时**，才查清来源与消费关系，按原有生成／同步流程更新并验证，详见 [数据契约](references/workflow.md#od-与-available_objects-数据契约)。

## 开发方法与 Superpowers 复用

本项目借鉴 [obra/superpowers](https://github.com/obra/superpowers) 的组合技能模式：宿主入口 → 工业开发总入口 → 需求与工艺 → 可执行任务计划 → HMI／RT 实施 → 需求符合性和代码质量两层复核 → 证据交付。方法由既有技能共享，仍保持四角色、11 项自有技能和按需参考资料。

直接复用的外部技能是 **systematic-debugging**（故障根因分析）和 **verification-before-completion**（完成前证据核对），在 skills.json 固定到上游 7.0.2 的完整提交与摘要，按需安装并保留完整资料和 MIT 许可。没有安装整套 Superpowers，也没有引入其启动 hooks、视觉服务或遥测。详细映射及适配规则见 [执行与审查方法](references/engineering-method.md)。

默认顺序执行；仅在当前任务允许且宿主有能力时委派。小修改不强制出计划文档，已明确授权的实现不反复询问审批；不自动创建 worktree、提交、推送或部署。OD 插件导出和 available_objects 默认只读约定始终保留。

例如可以直接说：

> 为当前污水处理 HMI 增加设备详情页面，按真实对象和工艺先拆分任务，再实现与测试，分别核对需求和代码质量；不要修改 available_objects。

> 当前参数提交后界面显示成功，但 RT 未生效。先按根因调试方法检查现有证据和反馈契约，不连接真实设备试写，修复后验证相关回归。

## 使用示例

### 实现污水处理系统 HMI

> 帮我实现一个污水处理系统的 HMI。当前工作目录是 HMI 模板工程，工艺说明和设备资料在 docs/references/process，HMI 截图参考在 docs/references/hmi 中（如有）。请先读取现有代码、真实工艺和对象字典，规划页面、交互、数据绑定与验收，再完成设计、代码和相关测试。沿用当前 Vue 3 / React 技术栈；只询问阻塞的问题。

助手应识别工程，梳理处理工艺与操作员任务，再确定实际需要的工艺总览、设备、参数、报警或趋势页面，安排实现与测试。不能仅凭“污水处理”假定处理工艺、设备点位或控制阈值。资料缺失时明确待确认；只在共享接口或控制语义需要改变时安排 OT 工作，不默认重建网关或报警服务。

其他任务可以直接这样说：

> 根据当前工艺说明和 I/O 定义，实现 RT 中的自动运行顺序、超时报警和故障恢复，沿用现有 C／ST 框架，并完成自测与适用控制代码审查。

> 检查本次 HMI 与 RT 变更的联合行为，重点验证命令拒绝、执行反馈、断线恢复和报警闭环，给出证据与未验证项。

### 只做方案或演示

> 先为污水处理系统设计 HMI 信息架构与主要画面，不修改代码。将工艺未知项列出来。

> 先制作可运行的 HMI 演示，允许使用明确标注的模拟数据，不连接真实设备；后续再接入真实工艺对象。

助手会遵守本次范围，方案任务不擅自实施，演示结果不冒充真实设备验收。

## 按需技能与进度

已有适用技能直接读取。需要补齐时，助手只检查本任务依赖，缺失才从 `skills.json` 的固定来源安装，明确提示“当前任务需要 xxx，正在安装”，随后报告成功或失败并继续任务。无需每次先说“初始化”。安装脚本不执行第三方脚本，不自动注册 hooks。

例如可以直接说：

> 当前任务需要 Vue 开发能力，请检查是否已有适用技能，仅安装缺失项，保留明确进度，然后继续原任务。

网络、工具或权限缺失时说明阻塞；只影响依赖步骤。维护参数与结构化事件说明见 [接入文档](docs/setup.md)。来源与许可见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 导出、提交与未来固定 URL

构建按 `output/<宿主>/` 生成对应宿主的完整安装内容；启用下载包导出时，ZIP、校验和及补充技能包单独放在 `output/archives/`。例如：

```text
output/
├── codex/           Codex 项目配置与安装入口
├── copilot/         Copilot 项目配置与安装入口
├── workbuddy/       WorkBuddy 项目配置、插件组件清单与安装入口
├── claude-code/     Claude Code 插件与安装入口
├── agent-plugin/    通用插件包
└── archives/        下载 ZIP、SHA256SUMS 及补充独立技能 ZIP
```

每个宿主目录均保留真实宿主布局，例如 Codex 的 `.agents/`、`.codex/agents/` 和 AGENTS.md，WorkBuddy 的 `.codebuddy/`。这些目录只包含安装内容与安装说明，不包含源码测试、CI 或其他宿主的产物。Codex／Copilot 当前仍是项目配置安装包，不能将目录名等同于宿主市场已注册的原生插件。

使用已导出的安装目录或完整 ZIP 时，在上面的对应宿主提示词中将来源改为该本地目录或下载 URL，要求 Agent 阅读包内安装说明并完成接入，无需自己执行安装脚本。

构建目录 output/ 不提交源码，CI 每次 push／PR 自动校验、测试和生成下载包，供 Actions Artifacts 下载；不会在 git commit 时隐式构建或联网。维护者构建与发布步骤见 [维护规范](docs/contributing.md)。

将代码上传到上述仓库后，推送与 plugin.json 版本一致的 `v版本号` 标签，CI 会将相同命名的 ZIP 发布为 GitHub Release 附件。**当前尚未发布 Release，以下是发布后可用的固定下载地址：**

```text
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-workbuddy.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-copilot.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-codex.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-claude-code.zip
```

`latest` 指向最新正式 Release，普通提交只生成 CI 产物；要固定版本，将 `latest/download` 换为 `download/v版本号`。这些是**下载地址**，不保证三个宿主都能将任意 ZIP URL 直接作为原生插件安装源。

使用发布包时，Agent 应核对同版本 SHA256SUMS，解压到临时目录，按包内说明完成安装及只读检查。安装后可移除临时下载目录，已安装技能保留所需参考和后续依赖解析器。WorkBuddy 的逐项技能 ZIP 仅作补充，不代替完整入口安装。

## 源码结构

```text
agents/        四角色职责与技能调用建议
skills/        11 项平铺自有技能
references/    工业流程、HMI／RT／测试参考与交付格式
scripts/       安装、原生格式生成、校验、导出与测试
docs/          接入和维护说明
```

参考资料按各技能规定的时机读取，不由宿主自动扫描注册。原 templates 合并为 references/delivery.md，小任务无需额外生成文档。[HMI 通用组件封装示例](references/hmi-common-components/README.md) 精选为 4 项，每个组件目录含 SFC、必要辅助文件及独立说明；提交与发布产物不附测试、Demo 工程或大词库，默认不安装；开发测试保留在 Git 忽略的本地 `local-tests/hmi/`。

| 示例 | 封装基础 | 参考重点 |
| --- | --- | --- |
| [HmiInput](references/hmi-common-components/hmi-input/README.md) | antdv-next Input + HmiKeyboard | 字段输入、草稿及确认／取消 |
| [HmiKeyboard](references/hmi-common-components/hmi-keyboard/README.md) | vue3-virtual-keyboard-cn 候选引擎二次开发 | 自定义面板、输入会话及数字校验 |
| [HmiSegmented](references/hmi-common-components/hmi-segmented/README.md) | antdv-next Segmented | 互斥选项、触屏尺寸和主题 |
| [HmiRepeatButton](references/hmi-common-components/hmi-repeat-button/README.md) | Vue + 原生按钮 | 单击、长按重复与取消清理 |

需要封装业务组件时，AI 先读对应 README 中的来源、依赖和接入边界，再参考 SFC 按当前工程封装，不整包复制或自动安装全部依赖。这些仅是 Vue 3 示例，React 参考交互另行实现；均不修改 OD／available_objects，不直接连接设备。

更完整的 [接入说明](docs/setup.md)与[维护规范](docs/contributing.md)另见文档。

# 维护

安装步骤见[接入说明](setup.md)。修改资料处理或示范生成逻辑时，请核对[行业选择与一致性检查](../references/industry-planning.md)。

角色文档只声明职责、能力和技能调用时机；角色索引只保存描述。不按角色建立技能组。技能平铺在 skills/<name>/SKILL.md，入口只写触发条件、执行步骤及必要链接；通用规则放 references，技能独有资料留在该技能内。每个技能应明确参考资料的读取时机、适用范围和相对链接，不能只列“相关资料”；按任务读取，避免预加载全部参考。

新增技能前先判断能否扩展现有技能，避免一个步骤一个技能。外部技能在 skills.json 声明固定仓库、版本与路径，许可和来源写入 THIRD-PARTY-NOTICES.md，不复制整个上游仓库。可选大资料不进入默认安装。交付格式统一使用 references/delivery.md，不为每项任务创建模板目录或文档。

```sh
python3 -B scripts/validate.py
python3 -B -m unittest discover -s scripts -p 'test_*.py'
python3 -B scripts/build.py --platform all --archives --output /tmp/industrial-assistant-review
```

检查本地链接、技能平铺、四角色契约、清单、导出相对路径、独立 ZIP 与按需安装行为。构建只替换带有本工具标记的目录；不要把构建目录设为业务源码。业务工程中的类型、构建、控制逻辑、联合测试和现场验证需另行执行。

统一入口维护于 agents/industrial-agent.md，四个内部角色仍维护于 agents/，roles.json 只索引四种专业职责。原生插件构建／注册位于 scripts/native_plugins.py，项目配置兼容格式位于 scripts/host_instructions.py。修改入口路径时同步安装器、导出和 README。发布在 plugin.json 更新版本，提交后 CI 构建所有宿主资源；推送匹配的 v版本号 标签才发布正式附件。不要提交 output，也不在提交钩子中自动联网安装。 用户明确要求提交／推送时默认使用命令行 Git；认证失败先诊断凭据助手并通过标准登录流程修复，不默认操作 GitHub Desktop，也不读取、复制或打印访问令牌。

Superpowers 的复用映射维护在 references/engineering-method.md，原版按需依赖仅在 skills.json 声明；升级须同时复核依赖技能名、完整资源、许可、commit 和摘要。上游强制审批、默认子 Agent、全流程 TDD 或 Git 操作不得覆盖本项目的用户范围、最小任务流程和 OD 约定。

可选 HMI 组件源码维护在 references/hmi-common-components，完整包显式添加 --with-components 时才包含（--with-ui 为兼容别名）。默认核心包和技能安装不复制组件。HmiKeyboard 的内置拼音模块、dicts/ 下的两份 JSON 和 NOTICE.md 属于运行资源，迁移时一并保留。同步后更新 provenance.json 与对应说明，验证 Vite 子路径构建和中文选词。参考目录不包含测试、Demo、项目级 package.json、锁文件、node_modules 或 dist。

HMI 全局样式的默认值维护在 [变量样板](../references/hmi/index.css)。改色后运行 `python3 -B scripts/hmi_palette.py`，同步首页色样、两份 Markdown 色表和本地 SVG 色块。保留 `hmi-palette` 标记，避免在标记范围内手改。用浏览器打开[样式预览](../references/hmi/preview.html)核对主题切换和复制结果。发布预览时保留同目录的样板文件。

组件开发测试保留在本机 `local-tests/hmi/`，该目录由 `.gitignore` 排除，不提交到远程，也不进入宿主安装包。使用 Node >=20.19，在该目录安装开发依赖后运行 `pnpm test`；测试读取参考目录的实际源码。原始测试备份保留于本机 `.cache/ui-archive/`。本地测试与依赖不属于可迁移的助手资源，新克隆不会自动包含它们。

文档维护时，安装规则以 docs/setup.md 为依据，跨项目读取与 OD 授权边界以 references/workflow.md 为依据，HMI 选型／变量缺失／组件参考以 references/hmi.md 为依据。README 面向使用者做简述，技能保留触发条件、执行动作和共同规则链接，不复制整段专项规则。源码 AGENTS.md 与导出入口统一使用 scripts/host_instructions.py 的 instruction_block 生成；更新入口后同步两者并校验。组件参考不附本地测试的约定仅限 references/hmi-common-components，仓库的 scripts/test_*.py 仍提交并在 CI 执行。

## 工程流程与资料维护

首次完整接入与开发后说明维护的唯一规则源为 references/engineering-onboarding.md；客户资料到业务 reference 的职责在 references/customer-knowledge.md；工具发现、OD 生成／消费者同步、RT 构建和仿真生命周期在 references/project-tasks.md。使用现有 11 个通用自有 Skills、5 个按需行业 Skills 和统一 Agent 路由，3 个内置第三方设计 Skills 按需使用，不为每个步骤新增技能。

industrial-requirements 维护业务语义，HMI 技能维护前端实现。可选行业示例、触屏／Vue／身份与 3D 方法按需引用。工程指南、客户点表与实际运行记录不作为公共发布资源，也不把原方法包安装器并列安装一遍。随包行业模板的归属见[技能目录](../skills/README.md)，生成流程与验收方法由对应技能维护。

修改这些规则时同步入口与生成器，并验证各宿主完整包及独立技能的参考闭包。打包和单元测试只能证明分发结构、安装与保护行为，不能声称目标 IDE 的 OD 按钮或 Demo 运行已经验证。

## 导出、提交与固定下载地址

构建按 `output/<宿主>/` 生成对应宿主的完整安装内容；启用下载包导出时，ZIP、校验和及补充技能包单独放在 `output/archives/`。例如：

```text
output/
├── codex/           Codex 原生插件、TOML 桥接及兼容入口
├── copilot/         Copilot 原生插件及兼容入口
├── workbuddy/       WorkBuddy 原生兼容插件及项目入口
├── claude-code/     Claude Code 插件与安装入口
├── agent-plugin/    通用插件包
└── archives/        下载 ZIP、SHA256SUMS 及补充独立技能 ZIP
```

每个宿主包内 plugin/ 是优先交付的原生插件，install-plugin.py 为其他宿主执行本地接入；Copilot 默认只提供宿主原生安装来源，--development-register 才执行开发注册；旧 install.py 及 .github／.agents／.codebuddy 布局保留兼容。通用 agent-plugin 包包含 Copilot 命名空间统一入口与可移植技能，不假定其他客户端读取 Copilot 专属角色。生成包不包含源码测试、CI 或业务 docs。注册配置、宿主实际发现与子代理调用分层验收，不以目录或清单存在冒充运行时成功。

使用已导出的安装目录或完整 ZIP 时，在 README 的通用安装提示词中将来源改为该本地目录或下载 URL，要求 Agent 阅读包内安装说明并完成接入，无需自己执行安装脚本。

构建目录 output/ 不提交源码，CI 每次 push／PR 自动校验、测试和生成下载包，供 Actions Artifacts 下载；不会在 git commit 时隐式构建或联网。维护者构建与发布步骤见 [维护规范](contributing.md)。

推送与 plugin.json 版本一致的 `v版本号` 标签，CI 会将相同命名的 ZIP 发布为 GitHub Release 附件。以下地址仅在对应正式 Release 已发布时可用：

```text
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-workbuddy.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-copilot.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-codex.zip
https://github.com/LLLoneMa/industrial-agent/releases/latest/download/industrial-agent-claude-code.zip
```

`latest` 指向最新正式 Release，普通提交只生成 CI 产物；要固定版本，将 `latest/download` 换为 `download/v版本号`。这些是**下载地址**，不保证各宿主都能将任意 ZIP URL 直接作为原生插件安装源。

使用发布包时，Agent 应核对同版本 SHA256SUMS，解压到临时目录，按包内说明完成安装及只读检查。安装后可移除临时下载目录，已安装技能保留所需参考和后续依赖解析器。WorkBuddy 的逐项技能 ZIP 仅作补充，不代替完整入口安装。


## 源码结构

```text
agents/        统一工业助手入口和四角色职责
skills/        平铺自有技能
references/    工业流程、专项规则与可选组件参考
scripts/       安装、校验、导出与测试
docs/          接入和维护说明
```

README 仅面向使用者，说明产品能力、安装、资料准备和任务示例；实现细节、复用映射、构建发布与测试记录分别保留在维护文档、专项参考及来源许可中，避免在首页展开。

安装时的 Python 选择与隔离环境准备统一维护于 skills/industrial-initialize/references/python-runtime.md，由标准库 scripts/bootstrap.py 执行常规检测及隔离准备，Agent 负责提供 IDE 的实际业务根目录与处理歧义。系统 Python 版本不足本身不构成阻塞；优先复用兼容环境或已有 uv，并在独立技能及完整宿主包中保留该规则。

原生本地插件由 scripts/native_plugins.py --uninstall 按文件、注册配置与桥接摘要卸载；兼容配置由 scripts/uninstall.py 根据受管技能收据、角色摘要与入口段落摘要执行；不能整目录删除宿主配置。修改安装器／入口后同时验证卸载、用户资料保留及本地修改保护。GitHub URL 安装读取远程默认分支或指定版本，未提交／未推送的本地改动不会进入提示词安装流程；本地验证不能冒充远程版本已更新。

业务 docs 是运行时输入，不是发布资源。技能只链接通用资料读取规则；用户新增图纸、Excel 或工艺文件无需修改技能清单、构建插件或重新安装。不得将真实工程资料混入导出包。

## 维护任务读取边界

工业入口先按影响分流，避免在专项技能或角色中重新引入“小任务必须读完整流程”的前置。链接应说明触发条件与章节，通用边界保持单一来源；宿主指令由 scripts/host_instructions.py 生成并同步根 AGENTS.md。修改规则后检查原生插件与兼容入口都保留分流，以及 OD／控制契约和证据边界；用相同基线任务复测读取量与行为，不用文本长度宣称实际提速。

人工行为复测建议使用以下任务；自动打包测试不能替代模型实际选路验证：

| 示例 | 预期读取与行为 |
| --- | --- |
| 将指定页面按钮加大、调整间距 | 目标组件／样式、相关依赖和必要尺寸规则；直接修改并检查，不读 RT／服务／全部 docs。 |
| 根据指定资料新增报警页面 | 目标工程、相关资料及报警服务 README／接口；不自动重做整套工艺或新建报警服务。 |
| 将启动按钮改为长按且改变发送方式 | 识别命令语义影响，核对现有绑定和命令契约，必要时跨端验证；不能按视觉小修改豁免。 |
| 根据新工艺开发整套 HMI／RT | 工艺需求、工程关联、设计与依赖、实际实现及相关验证，必要 OD 生成同步按任务范围和真实工具执行。 |

对外入口仅 industrial-agent。维护 Copilot 角色时，主入口 user-invocable 为 true，内部四角色为 false，全部保留 disable-model-invocation: false；来源包装、原生包和兼容入口必须一致。其他宿主保留原生子代理格式，不照搬 Copilot 字段。角色不是额外用户技能，通用包只导出 14 个通用技能。内部技术标识保持兼容，展示名使用工艺与方案工程师。

## 第三方技能清单与审核

skills.json 是全部外部技能的固定来源清单。bundled: true 的三项设计技能完整保存在 skills/，包含许可、数据、脚本和 provenance.json；自有／外部名称仅允许这些已声明的内置项重叠，构建核对其来源摘要。不要在复制技能时运行其脚本或添加全局 hooks，也不要改写上游正文掩盖版本来源。新增外部依赖必须登记完整来源；独立用户版本不受插件固定版本约束。

| 来源分类 | 技能 |
| --- | --- |
| 内置第三方 | frontend-design、ui-ux-pro-max、emil-design-eng |
| 按需外部：工程 | vue、pinia、vite、vitest、unocss |
| 按需外部：设计与工程方法 | design-taste-frontend、systematic-debugging、verification-before-completion |

上游 using-superpowers／brainstorming／writing-plans 等名称仅标识已有参考方法的借鉴来源，不是额外安装依赖。来源选择统一适用于上述全部外部技能，代码返回单一来源、路径及冲突信息；用户指定路径不自动换版本。测试应验证优先级、内置离线可用、同名不覆盖、不重复下载、资源完整与卸载保留用户副本。

维护技能触发条件时区分职责与任务：角色所属、技术栈命中和已内置都不是单独启用理由；先看名称／简介，只有本次具体用途触发才读正文／补齐来源。不得通过预读所有角色、逐份比较所有技能正文或把完整会话复制给子代理来实现选路。

## 本地交付核验

使用已核对的 Python 3.11+ 环境、项目依赖、Git 和 Node。在仓库根执行以下命令，输出目录须为新路径。

```sh
python3 -B scripts/verify_delivery.py --output output/delivery-check
```

默认按 Git 已跟踪路径读取工作树当前内容。若要验证尚未提交的候选版本，先检查未跟踪文件，再追加 `--include-untracked`。工具在临时目录按清单重建通用包和四种宿主包，核对 ZIP 摘要，逐包解压，验证安装仅准备原件目录、首次建档、资料提取、错误配方拦截、五色 HMI 示范生成和工程预检。输出目录的 `baseline.json` 记录基线提交、文件摘要、改动、未跟踪输入和检查结果，`archives/` 保存候选包。工具不执行 Git 暂存、提交或发布。存在本地改动时，结果只适用于当前候选内容。

验证实际基础 Demo 时，另行记录每个 Git 根的分支和提交，排除客户知识、密钥、环境文件、未提交差异及本地运行环境。按[首次接入规则](../references/engineering-onboarding.md)在隔离副本中分别验证仅有框架文档和增加五色测试资料的场景，核对项目清单、入口、资料链接及构建前提。不要将业务源码和客户原件打入插件。生产构建、客户端发现和设备通信需单独验证。

## 凹印集成回归

使用 `python -B -m unittest discover -s scripts -p test_gravure_demo.py` 复核写入范围、文件保护、对象冲突和 C 周期。完整包核验还会在合成的最小工程中执行 plan、apply 和 check。

在[工程内集成](../references/gravure-integration.md)完成并构建 HMI 后，使用能解析 Playwright、已安装 Chromium 的 Node 环境运行 `node scripts/verify_gravure_ui.cjs "$DEMO"`。测试仅用于受信任的隔离副本，会运行该副本中的 Python 和 C 代码。可用 CHROME、PYTHON 指定可执行路径，用 SCREENSHOT 指定本地截图文件。用例要求至少两个首单参与组，检查 3D、配方、趋势、故障、恢复及页面刷新。原首页仅注入隔离 WebSocket 消息，未连接厂商服务。

## 外置行业资源维护

**一份开发源码，分别交付核心和各行业包。** 维护者保留完整仓库，客户安装时只取对应宿主的核心 ZIP。若客户习惯粘贴 Git 地址，提供只含该版本核心文件的独立发布仓库。不能用开发仓库地址承诺按需下载。

| 变更 | 修改位置 | 需重新交付 |
| --- | --- | --- |
| 工程接入、角色、通用技能、校验与获取逻辑 | agents/、通用 skills/、references/、scripts/ | 受影响的核心包 |
| 凹印页面、机型、3D、RT 仿真、工艺知识 | [凹印清单](../references/industries/gravure.json)所列资源，另含五个专项技能及凹印集成脚本 | 凹印整包、对应版本的模块 ZIP 及签名索引 |
| 污水处理液位回放 | [模拟数据](../references/industries/wastewater.json)和 [页面](../references/industries/level.html.in) | 污水处理 ZIP 和签名索引 |
| 转运、园区三维示例 | hmi-screen-design/examples/industrial-3d 下的 presets、spatial 和生成器 | 相应 ZIP 和签名索引。共享文件变更时复核所有引用包 |

### 更新一个模板

1. 在原目录维护唯一源码。按[打包输入](../scripts/package_industries.py)检查依赖。兼容的静态新行业在 templates/行业标识/ 中提供 index.html、README.md 和静态资源。登记别名、format 为 zip、dependencies 为 {"template":1}、sources 为 {"offline":true}，验证解压后的隔离示范。需要新增生成器、资料解析能力或模块契约时再更新核心及测试。没有专用适配器的行业仍能按资料做通用开发。
2. 在[行业索引](../references/industries/registry.json)的 releases 下新增版本，保留旧版本及摘要，更新 preferred。新条目的 sha256 可先留空。凹印和污水处理同步更新各自清单的 version。不要复用已交付版本号。插件兼容范围包含 min，不包含 before。
3. 在新的空输出位置运行下列前两条命令。核对 ZIP 文件列表、来源、许可、业务变更、版本及摘要。只将审核过的条目合入源码索引，保留本地维护的 distribution。凹印的 modules 清单包含各模块摘要及依赖，不能省略。review 仅生成候选文件，不会自动修改受信索引。用最终索引运行校验和交付检查。

```sh
python3 -B scripts/package_industries.py --review --output "$REVIEW"
git diff --no-index references/industries/registry.json "$REVIEW/registry.json"
python3 -B scripts/validate.py
python3 -B -m unittest discover -s scripts -p 'test_*.py'
python3 -B scripts/verify_delivery.py --output "$OUT"
```

比较有差异时 git diff 返回 1。未跟踪文件仅在审查后为本地内部验收加 --include-untracked。完整构建用 `python3 -B scripts/build.py --platform all --archives`。核心在 archives/，各独立包和单独的 SHA256SUMS 在 archives/industries/。打包会重算摘要，源码与索引不一致即失败。CI 另存 output/agent-plugin/ 为 plugin-core，供维护者交付单独的 Plugins 安装源。行业文件单独存为 industry-packs 构建产物，现有核心发布任务不上传行业包。旧版文件需在分发端保留，构建目录只输出每项当前首选版本。兼容的污水处理 1.0.0 单文件格式仍可按原摘要导入。

4. 先在隔离来源检验首次获取、断网命中、错误包拒绝和客户定制保留。在维护者环境签名，完成验证和发布授权后，先提供新行业文件，最后更新签名索引。已有工程仍固定原版本。

### 公开下载与独立索引

1. 首次交付前，在核心的 registry.json 顶层 distribution 配置 online 和 publicKey，可选 intranet。online 为公开的 HTTPS 根地址，例如由维护方在 GitHub 上托管的静态目录，提供无登录、无重定向的文件直链。publicKey 是 Ed25519 原始公钥的 64 位小写十六进制表示。仓库当前未配置正式地址或密钥。客户不需要访问开发仓库，也不需要签名私钥或 GitHub 令牌。
2. 在维护方可信环境为已审核的构建签名。由密钥存储向签名进程注入 INDUSTRIAL_AGENT_SIGNING_KEY，值为 32 字节 Ed25519 私钥种子的 64 位小写十六进制表示，不写入命令行、仓库或日志。使用比已发布修订号更大的正整数，不复用修订号。签名工具复核公钥、候选索引和每个首选版的文件摘要，拒绝覆盖已有签名文件。

```sh
python3 -B scripts/sign_catalog.py --folder "$OUT/archives/industries" --revision "$REVISION"
```

3. 只向公开目录提供审核过的 ZIP、modules/ 子目录和 catalog.signed.json，保留旧版文件。索引只含公共元数据，不分发私钥或客户资料。下载过程不依赖私有仓库权限。维护者必须有公开分发内容的权利。签名用于确认来源及完整性，任何人均可读取已发布资产。签名和本地构建均不自动发布。
4. 配有该地址和公钥的核心在需要发现模板时刷新索引。兼容的新行业与版本无需重新安装核心。更新地址、公钥或运行能力需交付新核心。索引冲突、别名冲突、重写旧包、签名错误均停止本次获取，旧工程和旧缓存保留。独立版本的校验与业务适配分别验收。

### 配置分发来源

- 离线或共享目录按原文件名放置需要的包，例如 gravure-1.0.5.zip。在 Agent 环境将 INDUSTRIAL_AGENT_PACKS 设为该目录的绝对路径。可只给客户准备其需要的行业包。独立模块保留 modules/ 子目录，使用新增索引时附带签名文件。
- 企业内网或公网通过核心内的 distribution 登记根地址。索引中的 sources 仅声明允许离线导入，不能改变核心指定的地址。地址不带凭据、查询串或片段，不跟随重定向。仅 127.0.0.1 可用于 HTTP 隔离测试。未配置正式服务器时使用离线渠道。
- 客户只描述需求。Agent 按[行业资源流程](../references/industry-planning.md)调用 sync 或 fetch。先核对指定版本、工程版本、首选版本，再查匹配缓存。自动获取按离线目录、内网、在线的顺序选第一个已配置的来源。失败即报告，不跨渠道回退。问答和普通局部改动不取包。
- 凹印及三维包包含生成脚本，必须从已审核的受信清单验证 SHA-256、版本、依赖和文件内容后使用。下载和解包不运行脚本。不得把客户工程、原始资料、凭据、构建依赖或重复基础 Demo 打入行业包。不要从下载内容自动采信新摘要。

## 隔离客户验收

使用已经核对过的本地候选包。以下命令在临时安装根模拟四种宿主配置、首次使用、自然语言选包、核心更新、套准历史单组件升级、冲突和恢复，再卸载重装。Copilot 同时核对正式宿主交接和显式开发注册。测试发布使用一次性密钥，测试版号仅在隔离副本内生效。无需访问 GitHub。

```sh
python3 -B scripts/verify_lifecycle.py --archives "$OUT/archives" --preview "$NEW_PREVIEW"
cd "$NEW_PREVIEW"
npm ci --offline --ignore-scripts --no-audit --no-fund
npm run build
cd "$AGENT_ROOT"
node scripts/verify_upgrade_ui.cjs "$NEW_PREVIEW/dist"
```

NEW_PREVIEW 是仓库外的全新目录。省略 --preview 时只做隔离脚本回归，不保留示范。浏览器测试需要已具备锁文件依赖缓存、Node、Playwright 和兼容浏览器，可用 CHROME_BIN 指定本机 Chrome。浏览器只加载本地构建，验证六色机型、客户主题和修改过的历史曲线。记录运行版本及结果，真实 IDE 安装、入口发现和新会话调用应独立验收。

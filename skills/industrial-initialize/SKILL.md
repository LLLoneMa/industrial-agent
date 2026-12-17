---
name: industrial-initialize
description: 工业助手首次安装与工程接入、完整项目说明、按需技能补齐和显式升级；保留客户资料与修改，区分宿主安装、工程理解和运行验证。
---

# 插件接入与按需技能准备

## 读取时机

安装或补齐前读取 [技能来源清单](../../skills.json) 和 [Python 环境规则](references/python-runtime.md)。来源及运行脚本为 [initialize.py](../../scripts/initialize.py)、[bootstrap.py](../../scripts/bootstrap.py)。明确只安装插件时不预读全部业务资料；首次业务接入继续下节完整工程梳理，之后开发按任务读取专项规则与用户资料。

## 自定义资料目录

用户要求登记、更换或取消本工程资料目录时，仅执行本节，不触发完整工程接入。仅当用户明确要求长期使用时登记；临时路径、单个文件和纯检索不登记。

1. 核实业务根与目录真实路径，说明将写入客户独立资料区 `project.json`，不复制原件。外部路径的记录不代表访问授权。
2. 用已有 Python 3.11+ 执行 [project_docs.py](../../scripts/project_docs.py) 的 `add-source --business-root <工程> --source <目录>`，自定义资料区传 `--data-root <资料区>`。相对路径以业务根为准，`materialRoots` 保存工程内相对路径或外部绝对路径。
3. 取消使用 `remove-source` 和相同参数；更换先登记并核实新目录，再移除旧记录。核对返回结果；失败时说明未保存，本次仍可在授权范围内只读查阅。
4. 已完成建档的工程，目录记录变化后按工程接入规则运行预检；尚未接入的工程只登记入口，不以缺少总览为由扩展建档。

## 首次接入优先使用原生插件

**先读取并执行 [三个客户端原生安装闭环](../../references/plugin-installation.md)**。自然语言是安装流程入口，不代表安装已发生；转交宿主确认后保留上下文，用户返回时从查询状态继续，不重复安装。Codex／WorkBuddy 脚本返回 2 表示仍有宿主步骤，禁止作为失败自动退回旧复制模式，也禁止报告已安装。

用户可只说“按仓库说明安装 industrial-agent”。识别真实宿主身份、业务项目与活动 workspace，不能由 cwd、首个项目或 IDE 名称猜测。安装根有歧义才询问一次；项目分散时用稳定工作区配置根，不默认安装到共同祖先或各个项目。

Copilot 默认通过宿主的 Chat: Install Plugin from Source／Agent Customizations → Plugins → Workspace → + 安装仓库或本地插件根；不要写 chat.pluginLocations 冒充原生安装。自然语言任务有宿主操作能力时调用该入口，没有则给出具体来源和一步手动操作，报告待宿主安装。URL 对应仓库必须已经具有可发现的清单和组件，宿主不执行 README 或自动构建 output；远程本地路径属于服务端。安装位置由宿主管理，不复制到每个项目或添加 folders。

其他完整宿主包使用 install-plugin.py --workspace /明确安装根；源码先在已检测 Python 环境构建 output/各宿主。该入口调用 bootstrap 的 --native-plugin，再通过 native_plugins.py 注册包内 plugin/。Copilot 的 install-plugin.py 默认只返回安装来源及宿主操作，状态码 2 为待宿主安装，--check 只核对来源，不证明宿主状态；不准备 Python 或写配置。只有用户明确开发调试时使用 --development-register，才启用实验性的本地开发注册；检查、更新、卸载均须重复该开关。无法访问活动工作区或确认客户端能力时报告缺口，不假装已完成。

industrial-agent 是唯一对外入口，四个专业角色仅供内部按需使用。Copilot 选择器中主入口可见、四角色隐藏且可委派；其他宿主保留原生子代理定义，不声称管理页面一定隐藏。Copilot 使用 plugin.json 和 com.github.copilot/agents；Claude 使用 .claude-plugin/plugin.json；WorkBuddy 包同时提供 .codebuddy-plugin 与 .workbuddy-plugin 兼容清单，但桌面与 Code CLI 须分别验证；Codex 插件分发技能，另以项目 .codex/agents TOML 桥接子代理，不能声称通用插件规范自动注册角色。

安装器保留既有配置和修改，拒绝禁用／同名来源冲突，不更改全局权限、模型、设备或宿主缓存数据库。--plan 只读预览，--check 只核对文件、原生注册配置和适用桥接，--update 仅用于未修改受管插件的显式更新。进度明确显示安装、成功或失败。最终区分：包资源完整、注册启用配置、宿主发现、实际子代理调用；新会话需真实调用一次统一入口，不能以主会话模拟角色或文本检查代替工具调用。

不支持原生插件的宿主只使用明确标注的兼容项目入口 install.py／bootstrap.py --host 实际宿主 --workspace /业务根。Copilot 多根兼容额外传 --multi-root --editor-workspace，生成内部含 .github 的配置根，不能将 .github 本身作为根后声称原生插件注册。历史 --workspace-file／--workspace-folder 必须显式 --independent-workspaces，普通安装不授权逐项目重复安装。

## 安装时准备客户资料入口

确定实际 Demo 业务根，仅使用用户指定的资料目录，不自动创建资料目录，其他名称可由用户指定，保留已有原件。安装器与 Demo 不在同一目录时显式传入 `--business-root`。宿主通过原生 UI 安装、未执行项目脚本时，由 Agent 在本次安装流程中运行 [工程资料工具](../../scripts/project_docs.py) 的 `inbox --business-root <Demo根>`（仅报告检索入口，不创建原件目录）。仅检查或预览安装时保持只读。首次建档与后续变更按工程接入参考自动运行 prepare／check。

## 首次完整工程接入与主动升级

宿主安装／发现核对后，首次为业务工程接入或开始开发时读取 [完整工程接入](../../references/engineering-onboarding.md)，识别全部实际项目及其关系，核对或创建工程总览和各项目说明。插件安装不是完成工程理解；只安装插件、只读和问答保持用户指定范围。已有接入记录时复用并核实变化，不每次重新生成。

客户业务资料的新增与整理按 [客户业务参考](../../references/customer-knowledge.md) 在下一次相关任务开始时处理；客户原件留在工程或用户指定的位置，生成的说明与业务参考分别在客户独立资料区的 docs/ 和 references/。客户主动要求升级才进入已有更新流程，本地 Skill 修改按差异保留，插件升级不覆盖工程说明、业务资料和历史记录。

## 任务中的按需技能检查

所有外部技能按 [来源选择规则](../../references/workflow.md#按需技能) 执行：用户指定路径／版本优先，其次宿主已有适用副本，再用插件内置备用，最后才下载缺失项。准确路径通过 --ensure --skill NAME --skill-path NAME=/路径/SKILL.md 指定；--search-dir 提供已知根。结果保留选定路径与来源、不兼容候选；一次只用一份，不混版本资源，不覆盖／接管用户副本。三项设计技能已内置，不代表全部任务都要读取。

先看当前宿主已提供技能及真实路径；适用能力存在就读取，不因当前列表没显示而重复下载。普通检查无需反复汇报。仅补本次确需的 --skill，使用准备好的 Python 调用 --ensure --host 实际宿主 --workspace /明确技能安装根。其他宿主已知技能目录可用 --search-dir。不要将聊天当前子项目误当助手安装位置；原生插件可位于只读缓存，补齐应使用宿主允许的项目技能目录，不改宿主缓存。

独立安装技能使用本文件链接对应的 context/scripts/initialize.py；完整原生包使用其 scripts/initialize.py。清单固定来源之外不下载，同名目录及本地修改保留，不自动升级。检查先复用完整技能，无法确认的冲突报告；缺失时提示“当前任务需要 xxx，正在安装”，展示结果后读取返回 SKILL.md 及必要资源，继续原任务，不要求用户重新初始化。失败只阻塞依赖任务，不自动安装系统软件或扩大权限。

原生插件注册、子代理工具、技能文件可读和 hooks 分别判断；本项目不通过安装启用额外 hooks。业务资料运行时读取目标项目和 workspace 相关 docs/ 及子目录，新增资料无需重装，不将其复制进插件包。

## 卸载

先根据安装记录区分原生插件和兼容配置。Copilot 原生安装用宿主插件管理器卸载；只有显式开发注册才调用脚本并传 --development-register。其他原生本地注册用 install-plugin.py --workspace /原根 --uninstall（可先 --plan），Copilot 多根传原 --editor-workspace。来源包不存在时用已安装 scripts/native_plugins.py，--source 指向安装插件目录。仅移除摘要未变的插件及受管注册／桥接；有用户修改先保留并报告，不整目录删除宿主配置或业务 docs。通过宿主管理器安装的插件用宿主卸载，不手工修改缓存数据库。

兼容项目配置使用 [安全卸载器](../../scripts/uninstall.py)，传实际 --host、--workspace；移除未修改的受管技能、角色与入口段落，其他规则、业务代码、OD、docs、截图和运行环境保留。文件已删除不等于宿主会话已刷新，完成后新会话核对退出。

## 资料读取范围

仅在用户指定资料路径或已有明确长期目录时读取；指定读取即为当次意图，不再请求整个 workspace 的授权。临时读取不登记，只有明确要求长期使用才调用 add-source，取消用 remove-source。不默认枚举常用资料目录，不创建原件目录。目录登记不突破宿主访问权限。

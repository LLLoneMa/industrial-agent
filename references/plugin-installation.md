# 工业助手的宿主接入方式

## Cline 工作区技能

Cline 使用独立的 industrial-agent-cline.zip 和包内 INSTALL.md。只在远端已确认的工作区安装一次，不走 Copilot 注册或其他宿主的原生插件脚本。通过输入栏的 Customize → Skills → Workspace Skills 检查唯一入口，再新建任务核实真实加载、工具调用和结果。安装器只验证文件，不能宣称已被模型调用或已通过原生插件验收。下文关于 Plugins 和子代理的要求适用于相应原生插件宿主。

## 读取时机与完成条件

用户要求安装、检查安装或说“已完成确认”时读取。先核实当前客户端、版本、活动会话及可用宿主工具；终端所在目录、Code CLI 的存在不证明桌面客户端身份。仅用宿主明确暴露的命令、界面、插件工具或下述 API，不能编造工具。读取本次来源的版本，保留既有安装、禁用状态和本地修改，不自动升级。

依次记录四项证据：

1. 来源完整：清单、唯一主入口、四个内部角色和 14 个通用技能可读。
2. 宿主已安装：当前客户端 Plugins 中身份、来源、实际版本和启用状态；已有同源启用版本直接复用。
3. 组件发现：当前客户端能使用主入口和 14 个通用技能，管理清单可核查四个内部角色及来源。Copilot 选择器只展示 industrial-agent，四角色保持可委派；其他宿主不保证隐藏管理项。不能用其他项目残留的同名项凑数。
4. 实际调用：使用宿主真正的子代理工具调用 industrial-agent，任务为“只读报告当前 workspace 可访问的项目及 docs 位置、可用工业技能；不要修改文件、安装依赖或连接设备”。保留调用结果；不以主会话模拟角色代替。

未具备查询或调用能力时明确哪项待验证，不能报全部完成。不支持子代理的客户端明确能力限制。安装本身不要求运行工业开发初始化、连接设备或补齐全部外部技能。

进度只在阶段变化时显示：“正在准备插件来源”→“正在调用宿主原生安装”→“等待客户端确认”→“正在核对插件与组件”→“正在验证子代理调用”。交互确认后继续原任务：先查询现状再操作，不重复下载或安装。失败报告具体阶段及下一步；网络不确定时先查询，禁止盲目重试写请求。成功报告版本、作用域、入口和调用结果；用户已通过 UI 安装时从查询开始。

确定本次安装面向的实际 Demo。插件注册或宿主 UI 安装流程中，由执行安装的 Agent 核对 Demo 根的 `documentation/`，缺少时创建并报告实际路径。宿主 UI 不运行项目脚本时，使用可写文件工具，或从插件的 scripts/ 调用 `project_docs.py inbox --business-root <Demo根>`。专用安装根与业务根分开时，脚本使用显式 `--business-root`。尚未打开具体 Demo 的全局安装，记录待接入工程，在首次关联 Demo 时完成目录准备。

## Copilot：VS Code／code-server

- 使用宿主暴露的 Install Plugin from Source 操作；VS Code 命令 ID 为 `workbench.action.chat.installPluginFromSource`。当前实现会弹出来源输入，不接受用 URL 参数直接代替输入的约定。
- 来源为只含核心文件的发布仓库或服务端可访问的宿主核心包 plugin/ 目录。开发仓库会取得全部行业源码，客户安装不使用该地址。保留当前多根布局，不复制 .github，不追加父目录。
- 有宿主界面工具时完成来源输入；信任和安装作用域遵循宿主确认。无宿主操作能力时，只提示用户在 Agent Customizations → Plugins → Workspace → + 输入上述核心来源；状态为待宿主操作。用户完成后继续核对，不再运行旧 install.py。
- 查询当前 Plugins 及 Agents／Skills 面板（或当前宿主的等价工具），核对管理清单中 1 个主入口＋4 个内部角色及 14 skills，选择器只显示主入口，再真实调用统一入口；不为验证数量逐个启动四角色。User 作用域安装同样有效，不因 Workspace 显示 0 重装；插件缓存不必出现在 Explorer。
- `install-plugin.py` 默认只交付来源，返回 2；`--check` 只校验来源。`chat.pluginLocations` 仅显式开发调试使用，不能作为正式安装替代。

## Codex 桌面

- 从完整包运行 install-plugin.py，在明确业务根或专用配置根准备本地市场及主入口及四个内部角色的 TOML 桥接；不按每个业务工程重复安装。脚本输出的 `codex://plugins/?marketplacePath=...` 使用 URL 编码后的绝对 marketplace.json 路径，打开当前桌面插件详情。
- 有宿主提供的正式插件安装工具时按其真实参数使用；否则通过桌面 Plugins 页面／上述详情确认安装。能打开链接不等于已安装。不得把项目 config 的 enabled=true 或 TOML 文件当作 Plugins 库存证据。
- 查询当前客户端插件详情中的来源、版本、启用状态，以及当前会话的技能和主入口及四个内部角色的桥接，再真实调用 industrial-agent。桥接属于项目作用域，应在目标项目会话核验；插件本体与角色桥接分别报告。
- 官方 app-server 文档将 plugin/list、plugin/read、plugin/install、plugin/uninstall 标为开发中并要求生产客户端暂勿调用，本流程不使用这些内部接口，不直接编辑缓存、私有数据库或伪造安装记录。工具未暴露时等待桌面确认后继续验收。

## WorkBuddy 桌面

- 先确认桌面版本及实际可用的插件管理器／运行时。Code CLI 的配置文件只能准备来源，不能证明桌面已加载。默认不从目录、端口或私有凭据存储猜测运行时。
- 完整包 install-plugin.py 准备本地市场后，若**当前桌面会话明确提供兼容 HTTP API 地址和授权方式**，可附加 `--workbuddy-api-url URL`，需要授权时使用 `--workbuddy-token-env 环境变量名`。只复用已获授权的变量，不打印或复制令牌，不安装另一个 CLI 服务冒充当前桌面。
- 适配器先 GET `/api/v1/plugins`；缺失时 POST `/api/v1/plugins/marketplaces` 添加当前本地市场，再 POST `/api/v1/plugins` 安装，随后再次 GET 确认版本及 enabled。已有显式禁用插件保留状态；响应字段不兼容、版本不明或请求不确定时停止并报告。`--check` 配合相同 API 参数只查询，不安装。
- 该 API 若仅由另一个 Code CLI 实例提供，不可用于证明桌面安装。没有当前桌面 API 时，转交其原生插件页面安装本地市场并确认；返回后读取桌面库存及组件，执行只读子代理调用。
- API 成功仅证明当前运行时报告已安装／启用，仍需组件与调用验收；脚本保留返回 2。API 参数不用于 --plan、--update、--uninstall，也不触发全量 reconcile 或自动升级。

## 官方依据

- [VS Code Agent plugins](https://code.visualstudio.com/docs/agent-customization/agent-plugins)
- [VS Code 原生安装动作实现](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/chat/browser/actions/chatPluginActions.ts)
- [Codex 插件构建与本地市场](https://developers.openai.com/plugins/build/plugins)
- [Codex 桌面链接](https://learn.chatgpt.com/docs/app/commands)
- [Codex app-server 接口状态](https://learn.chatgpt.com/docs/app-server)
- [WorkBuddy／CodeBuddy HTTP API](https://www.codebuddy.cn/docs/cli/http-api)

宿主会演进，文档与当前工具冲突时先核对官方说明及当前能力，不绕过确认或捏造调用。


## 本地接入中断后的恢复

安装、更新或卸载的本地文件阶段中断时，先查状态，再按当前任务恢复。状态接口只列路径和冲突，不输出配置内容；不要为诊断直接打印包含原始配置的安装回执或恢复记录。

```sh
python scripts/native_plugins.py --host "$HOST" --source "$SOURCE" --config-root "$CONFIG_ROOT" --recovery-status
python scripts/native_plugins.py --host "$HOST" --source "$SOURCE" --config-root "$CONFIG_ROOT" --recover
```

沿用实际宿主和配置根；涉及外部 `.code-workspace` 时仍需显式传原来的 `--editor-workspace`。恢复不依赖来源包仍可用，不连接宿主或设备。当前实现只支持本地 POSIX 文件系统，跨机器/跨文件系统恢复和宿主原生安装结果另行验证。

`.industrial-installation/` 为 0700，待恢复记录为 0600，记录当前根归属、原始字节/权限及本次文件摘要；默认内部忽略，不修改客户已有 Git 跟踪策略。成功或完整恢复后只保留不含配置正文的结果，长期恢复依据仍是插件内唯一受限安装回执。进程中断时可能保留私有临时目录与 `.industrial-previous-*` 旧安装，不要猜测或整批删除。状态里的 rollback 对应本次旧安装，先用恢复命令核对。

恢复仅处理仍与本次写入一致的配置及插件。客户后来改过的文件保留为 conflict，其他安全部分先恢复；未解决前不覆盖重装。没有持久记录的旧版半成品不能凭空重建原始配置。只读配置明确拒绝，不能通过原子替换绕过保护。遇到旧 `.industrial-plugin.bak`，工具只报告路径和权限，不读取正文、不另存一份，也不擅自删除；由客户已授权的保密处理任务核实留存与访问权限。

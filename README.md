# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

- **HMI**：基于实际工艺深度设计画面、业务组件、操作交互与变量绑定。Vue 3 默认使用 antdv-next，React 默认使用 Ant Design（antd）；用户指定其他组件库时遵循其选择，已有工程优先沿用现有方案。
- **RT**：根据真实工艺使用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用工程实际工具链。
- **配套服务**：网关、报警、用户、配方等模块服务默认开箱即用，助手按 workspace 中对应项目的 README 和现有接口接入 HMI／RT，默认不进行扩展开发。
- **测试**：覆盖 HMI／RT 及相关模块联合验证。

## 安装

在目标宿主的 Agent 聊天中发送：

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明安装 industrial-agent。
```

助手会识别当前客户端并使用其原生插件入口。需要客户端确认时，按提示完成后继续检查；安装完成以客户端中插件已启用、`industrial-agent` 可调用为准。

**Copilot 也可直接安装**：在 VS Code／code-server 的 Agent Customizations → Plugins → Workspace → `+` 中输入：

```text
https://github.com/LLLoneMa/industrial-agent
```

已通过图形界面安装成功，无需再次发送安装指令。安装不会搬迁业务代码或 `docs/`，也不需要把业务父目录加入 workspace。

客户端差异、确认步骤与排错见 [安装与验收](docs/setup.md)。

## 卸载

在原宿主聊天中发送：

```text
请按 industrial-agent 的卸载说明卸载助手，保留业务代码、docs、补充资料、用户配置及修改过的助手文件。
```

Copilot 原生插件通过 Plugins 中的 Uninstall 卸载，由宿主管理安装资源；其他本地接入仅移除未修改的受管技能、角色和入口段落，不整目录删除 `.github` 等配置目录。详细范围见 [卸载说明](docs/setup.md#卸载与资料保留)。

## 准备项目资料

将图纸、点位 Excel、工艺说明、操作手册、HMI 截图等放在**目标项目或当前 workspace 的 docs/ 及任意子目录**。无需固定文件夹结构，已有路径也可直接指定。

助手在执行任务时按需查找并读取相关文件，各种类型均可作为参考；遇到无法解析的格式，会说明缺失能力或需要的导出格式。资料可随时补充、更新，**不需要重新安装或打包进插件**。多套工程分别核实资料归属，避免混用。

插件 references/ 保存通用开发方法，用户工程资料留在业务 docs/；安装、更新和卸载不搬迁或删除这些资料。

## 开始使用

直接描述目标，例如：

- **HMI**：“根据当前项目工艺实现 HMI，请读取 docs 及子目录中的工艺和界面参考。沿用现有技术栈，完成设计、实现和测试。”
- **RT**：“根据工艺和 I/O 定义，实现自动运行顺序、超时报警与故障恢复，完成自测及控制代码审查。”
- **联合测试**：“验证 HMI／RT 的命令反馈、断线恢复和报警链路，给出证据及未验证项。”
- **只做方案**：“先设计 HMI 信息架构和主要画面，不修改代码，列出工艺未知项。”

助手会按任务需要读取整个业务 workspace 中相关的 HMI、RT 和服务工程，不局限当前子目录。缺少技能时会显示安装进度，完成后继续任务；缺少工艺、变量或环境时会说明受阻部分。跨工程读取遵守权限与工程规则，修改按本次授权执行；演示和软件测试不替代真实设备验收。

workspace 中有多套 HMI／RT 时，建议说明项目名或路径，例如：“为 project-a/hmi 增加设备控制画面，对应 RT 是 project-a/realtime”。助手会核实工程关联，修改前说明范围；无法唯一确定目标时才询问，不默认修改第一个项目。

## 四个角色

| 角色 | 职责 |
| --- | --- |
| [工艺与需求负责人](agents/process-requirements-lead.md) | 整理真实工艺、IT／OT 需求、操作流程和验收条件 |
| [IT 工程师](agents/it-engineer.md) | 负责非实时应用，核心是 HMI 深度设计与实现，按配套项目 README 接入已有服务 |
| [OT 工程师](agents/ot-engineer.md) | 根据真实工艺深度开发 C／ST RT 应用，完成控制逻辑、联锁和恢复 |
| [测试工程师](agents/test-engineer.md) | 组织各模块、接口、HMI／RT 联合及回归测试，核对实际证据 |

助手按任务规模安排这些职责，小修改直接处理，无需你逐个指定角色。

## HMI 组件参考

提供 4 项可选的 [组件封装示例](references/hmi-common-components/README.md)：HmiInput（输入确认）、HmiKeyboard（触屏键盘）、HmiSegmented（分段选择）、HmiRepeatButton（长按触发），各附使用及依赖说明。

示例基于 Vue 3，默认安装不包含源码。React 或其他 UI 库工程可参考其交互，并按实际技术栈迁移与验证。

安装排错见 [接入说明](docs/setup.md)；项目维护见 [维护文档](docs/contributing.md)；外部资源来源与许可见 [说明](THIRD-PARTY-NOTICES.md)。

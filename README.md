# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

- **HMI**：基于实际工艺深度设计画面、业务组件、操作交互与变量绑定。Vue 3 默认使用 antdv-next，React 默认使用 Ant Design（antd）；用户指定其他组件库时遵循其选择，已有工程优先沿用现有方案。
- **RT**：根据真实工艺使用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用工程实际工具链。
- **配套服务**：网关、报警、用户、配方等模块服务默认开箱即用，助手按 workspace 中对应项目的 README 和现有接口接入 HMI／RT，默认不进行扩展开发。
- **测试**：覆盖 HMI／RT 及相关模块联合验证。

| 配套服务 | 主要用途 |
| --- | --- |
| `edge-gateway` | OPC UA、Modbus 等协议接入及报警接入 |
| `alarm-server`、`alarm-database` | 报警服务及配套数据能力 |
| `user-server`、`user-database` | 为 HMI 提供用户登录和用户管理 |
| 配方服务 | 保存配方参数，接入方式见实际配套项目 README |

## 安装

**助手只在业务根目录安装一套。** 可以打开整个业务根目录，也可以保留 HMI／RT 多根 workspace，仅把助手配置目录加入工作区，后续增减子工程无需重复安装。

```text
业务根目录/                 ← 助手文件的实际安装位置
├── hmi/
├── realtime/
└── 其他应用/
```

### 选择安装方式

| 方式 | 适用场景 | 安装后的效果 |
| --- | --- | --- |
| **一：工程根目录直接安装** | Codex、Claude Code、WorkBuddy，以及单文件夹窗口中的 Copilot | 配置写入当前业务根目录，不新增 workspace 文件夹或项目副本 |
| **二：多根 IDE 接入助手文件夹** | VS Code／code-server 中的 Copilot，已打开 HMI、RT 等多个文件夹 | 配置仍只保存一套，仅将 .github 显示为 industrial-agent 并关联搜索位置，保留原布局 |

方式一无需 `.code-workspace`。例如 Codex 会在根目录合并 `AGENTS.md`，准备 `.agents/skills/` 和 `.codex/agents/`；不额外添加父目录。若当前只有 HMI 工程，需要统一支持 RT 时，应明确它们所属的业务根目录。

方式二只适用于上述 Copilot IDE 场景，不自动套用到 Codex、Claude Code 或 WorkBuddy。**两种方式都不会将助手资源放进业务 `docs/`，也不会因安装或卸载删除用户资料。**

在对应宿主的 Agent 聊天中粘贴下面的提示词即可，无需手动执行安装脚本。Agent 会自动检查路径和运行环境，必要时展示准备进度；仅在缺少条件或目标有歧义时提示。

### WorkBuddy

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明，为当前业务项目安装 industrial-agent，宿主为 WorkBuddy。完成后检查并报告结果。
```

### GitHub Copilot

在 VS Code 或 code-server 的 Copilot Agent 聊天中发送：

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明，为当前业务项目安装 industrial-agent，宿主为 GitHub Copilot；允许仅将助手配置目录加入现有多根 workspace 并配置发现路径，保留原布局。完成后检查并报告结果。
```

### Codex

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明，为当前业务项目安装 industrial-agent，宿主为 Codex。完成后检查并报告结果。
```

### Claude Code

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明，为当前业务项目安装 industrial-agent，宿主为 Claude Code。完成后检查并报告结果。
```

安装后，在同一业务根目录新建或刷新聊天，直接描述任务，**不需要每次初始化**。若已有本地安装包，可将提示词中的仓库来源替换为包的实际路径。安装与发现问题见 [接入说明](docs/setup.md)。

## 安装后的目录

以下是方式一安装后的磁盘结构，只会生成所选宿主的配置；方式二保持相同的文件位置，区别仅在 IDE 的工作区接入。安装记录等辅助文件已省略。

### WorkBuddy

```text
业务根目录/
├── .codebuddy/
│   ├── rules/industrial-assistant.md   助手入口
│   ├── agents/                        四个角色
│   └── skills/                        技能及必要参考
├── docs/                              业务文档与补充资料（如有）
├── hmi/
└── realtime/
```

### GitHub Copilot

```text
业务根目录/
├── .github/
│   ├── copilot-instructions.md         助手入口
│   ├── agents/                        四个角色
│   └── skills/                        技能及必要参考
├── docs/                              业务文档与补充资料（如有）
├── hmi/
└── realtime/
```

VS Code 与 code-server 使用相同的项目布局；远程环境中的文件保存在远程业务根目录。

采用方式二（Copilot 多根 IDE）时，资源管理器仅增加一个助手文件夹，不再加入整个业务父目录：

```text
engineering (Workspace)
├── realtime
├── hmi
└── industrial-agent          指向业务根目录下的 .github
    ├── agents/
    ├── skills/
    ├── instructions/
    └── copilot-instructions.md
```

运行环境仍留在磁盘上的 `.industrial-agent/`，不会额外显示一套 HMI／RT。安装时会配置助手搜索位置；实际加载仍需在当前客户端的新会话中检查。

### Codex

```text
业务根目录/
├── AGENTS.md                          助手入口
├── .agents/skills/                    技能及必要参考
├── .codex/agents/                     四个角色
├── docs/                              业务文档与补充资料（如有）
├── hmi/
└── realtime/
```

### Claude Code

```text
业务根目录/
├── CLAUDE.md                          助手入口
├── .claude/
│   ├── agents/                        四个角色
│   └── skills/                        技能及必要参考
├── docs/                              业务文档与补充资料（如有）
├── hmi/
└── realtime/
```

入口会合并到已有项目指令中，其他配置保留。四个平台也可能有 `.industrial-agent/`，保存运行环境记录及按需创建的 Python 隔离环境，不用于存放业务资料。

**`docs/` 属于你的业务项目，不是助手安装目录。** 安装和更新不会创建空资料目录或覆盖已有文档，卸载不会删除它。开发任务会按需读取相关资料，仅在任务需要且已获授权时新增或修改文档。助手自身的规则与参考随技能保存，不混入业务 `docs/`。

## 卸载

在原宿主聊天中发送：

```text
请按 industrial-agent 的卸载说明，从当前业务根目录移除该助手，保留所有业务代码、docs、补充资料和用户配置；被我修改过的助手文件保留并说明。
```

卸载只清理助手管理的技能、角色和入口段落，不直接删除整个 `.github` 等目录。你的截图、工艺资料和其他项目文档不会被删除。详细范围见 [卸载说明](docs/setup.md#卸载与资料保留)。

## 准备项目资料

资料放在你的业务项目中，已有路径可直接说明，无需搬迁。

| 资料 | 推荐位置 |
| --- | --- |
| HMI 截图、配色及交互参考 | `<业务根目录>/docs/references/hmi/` |
| 工艺流程、设备说明、操作与报警要求 | `<业务根目录>/docs/references/process/` |

参考图片可按风格分文件夹，配简短说明指出希望采用的布局、配色或交互。有资料再创建目录，无需提前准备整套文档。可跨项目共享的 HMI 风格和通用工艺参考，也可分别放到助手库的 `references/hmi/`、`references/process/`。

## 开始使用

### 开发 HMI

> 帮我实现一个污水处理系统的 HMI。请先识别业务根目录下的 HMI 模板工程及对应 RT。工艺资料在 docs/references/process，界面参考在 docs/references/hmi，请采用浅色风格。沿用现有技术栈，先梳理工艺、页面和验收，再完成实现与测试。

### 开发 RT

> 根据工艺说明和 I/O 定义，实现 RT 的自动运行顺序、超时报警与故障恢复，沿用现有 C／ST 框架，完成自测及相关控制代码审查。

### 联合测试

> 检查本次 HMI 与 RT 变更，重点验证命令拒绝、执行反馈、断线恢复和报警链路，给出结果、证据及未验证项。

### 只做方案或演示

> 先设计 HMI 信息架构与主要画面，不修改代码，把工艺未知项列出来。

> 制作可运行的 HMI 演示，允许使用明确标注的模拟数据，不连接真实设备。

助手会按任务需要读取整个业务 workspace 中相关的 HMI、RT 和服务工程，不局限当前子目录。缺少技能时会显示安装进度，完成后继续任务；缺少工艺、变量或环境时会说明受阻部分。跨工程读取遵守权限与工程规则，修改按本次授权执行；演示和软件测试不替代真实设备验收。

## 四个角色

| 角色 | 职责 |
| --- | --- |
| [工艺与需求负责人](agents/process-requirements-lead.md) | 整理真实工艺、IT／OT 需求、操作流程和验收条件 |
| [IT 工程师](agents/it-engineer.md) | 负责非实时应用，核心是 HMI 深度设计与实现，按配套项目 README 接入已有服务 |
| [OT 工程师](agents/ot-engineer.md) | 根据真实工艺深度开发 C／ST RT 应用，完成控制逻辑、联锁和恢复 |
| [测试工程师](agents/test-engineer.md) | 组织各模块、接口、HMI／RT 联合及回归测试，核对实际证据 |

助手按任务规模安排这些职责，小修改直接处理，无需你逐个指定角色。

## HMI 组件参考

提供 4 项可选的 [组件封装示例](references/hmi-common-components/README.md)：

| 示例 | 用途 |
| --- | --- |
| HmiInput | 字段输入、草稿确认与取消 |
| HmiKeyboard | 触屏软键盘与数字输入 |
| HmiSegmented | 互斥选项与分段选择 |
| HmiRepeatButton | 长按重复触发与取消清理 |

需要封装业务组件时可让助手按需参考，每项附独立使用及依赖说明。示例基于 Vue 3；目标为 React 或其他 UI 组件库时，助手会按实际工程迁移业务交互、组件接口和主题，并验证迁移后的实现；默认安装不包含这些可选源码。

安装排错见 [接入说明](docs/setup.md)；项目维护见 [维护文档](docs/contributing.md)；外部资源来源与许可见 [说明](THIRD-PARTY-NOTICES.md)。

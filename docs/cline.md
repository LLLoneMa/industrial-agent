# Cline 工作区技能接入

适用于在线 VS Code 的 Cline Skills。使用一个工作区入口，共享核心和内部职责。此包不注册 Copilot、MCP、全局指令或原生 Agent Plugins。宿主发现、模型调用、业务运行分别验收。

1. 核对交付清单的 SHA-256。在远端独立目录解压 `industrial-agent-cline.zip`，不要把解压目录作为业务工程。安装器和布局检查仅用标准库，已经在 Python 3.10.12 验证。完整业务工具仍需可信的 Python 3.11+ 及依赖。
2. 在 Cline 实际打开的目录安装一次。单根打开 Demo 时指向 Demo。多根窗口先核实 Cline 当前任务的起始目录，若为 hmi 则指向 hmi，业务根仍是已确认的共同父目录。不要把技能装进每个子项目或主目录。以下命令在解压目录执行，将路径改为真实远端目录。

```sh
python3 -I -B -S install.py --workspace "/path/to/hmi" --plan
python3 -I -B -S install.py --workspace "/path/to/hmi"
python3 -I -B -S install.py --workspace "/path/to/hmi" --check
```

3. 安装只写 `.cline/skills/industrial-agent/`，不会建立业务档案。避免将插件副本提交到客户仓库。重载独立测试窗口，在 Cline 聊天输入栏底部打开 Customize → Skills → Workspace Skills，在新任务输入“只读检查这个工业 Demo 的工程布局，报告入口版本、项目和资料目录”。查看实际技能调用和工具结果，不能仅凭对话文字判定通过。没有自动触发时可另测 `/industrial-agent`，分开记录。顶部 Customize 的 Installed 列表若出现 fetch failed，另查输入栏的 Workspace Skills 和实际会话记录。禁止为了测试关闭安全设置。
4. 宿主终端可能可以读取工作区以外的路径。工作区技能无法限制独立命令。试验只使用无客户资料的隔离目录，先检查终端审批、模型可见范围及宿主文件隔离策略。生产资料和真实设备不可作为测试输入。
5. 业务开发还需要核心的 `requirements-dev.txt` 依赖及已登记的行业资源。由平台在远端配置 `INDUSTRIAL_AGENT_PACKS` 指向已核验离线包目录。先验证软件仿真，单独核实厂商 SDK 和服务。不要将密钥或原件写入技能。
6. 已有同名目录、用户改动、全局同名技能或校验异常时保留现场。要停用本版本，使用同一份已核验的安装包执行 `python3 -I -B -S install.py --workspace "/path/to/hmi" --disable`，原目录移至 `.cline/industrial-agent.disabled`。备份已存在时停止。更新前先核对差异并保留备份，禁止覆盖客户修改。

参考 [Cline Skills](https://docs.cline.bot/customization/skills)。

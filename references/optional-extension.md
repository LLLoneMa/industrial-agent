# 按需使用模板扩展

普通安装、问答、局部修改和升级均跳过。用户明确新建凹印、污水处理、转运或园区应用与模块时，遵守宿主的下载、执行与写入权限。禁止下载或来源未获信任时沿用通用开发流程，说明未使用模板。

## 调用

从宿主提供的 `skills/industrial-development/SKILL.md` 向上三级定位当前插件根，确认同一根下有 `skills.json` 与 `scripts/optional_extension.py`。独立技能使用 industrial-initialize 的 context。不能确定来源时报告阻塞，不从业务工程、相邻仓库或全盘搜索脚本。已装同名技能也须经本入口校验，不直接调用 industry.py。

仅传脱敏的简短业务需求，按独立参数传值，不拼接执行用户输入。禁止连接设备只约束设备操作，模拟示例始终不接设备。明确禁止获取模板或宿主拒绝时停止获取，不删掉限制重试。仅在明确离线或网络受限时加 `--offline`。首次允许联网时按宿主权限取登记技能，无需客户配置地址或选择是否启用。

```sh
python3 -E -s -B "/插件根/scripts/optional_extension.py" --host copilot --workspace "/安装工作区" --request "生成一个凹版印刷界面"
```

将示例中的宿主和绝对路径替换为实际值。优先用 industrial-initialize 已核实的解释器。启动器可用 Python 3.8+，会检测宿主已有的 Python 3.11+ 和依赖。缺少运行环境时，按 industrial-initialize 环境规则说明准备范围，获准后在原命令加 `--prepare-runtime`，仅准备助手隔离环境。后续复用已核实的解释器。禁止修改系统 Python。

1. 首次命中时复用安装器的 --ensure 流程，只补齐 skills.json 登记的 industrial-templates。脚本检查安装来源、固定提交和完整目录摘要，返回 provider 目录和 decision。进度写入标准错误。只读取该目录的 SKILL.md，不混用其他同名副本。
2. 独立示范可直接匹配。已有工程先按主流程预检。首次可用上面的只匹配命令获取 provider，再按其说明用 core_bridge.py 核对业务根和上游资料区。仅在已获授权且扩展索引全新时建档。之后匹配与取包都传 `--business-root` 和已确认的业务根绝对路径，以工程内的匹配结果为准。
3. clarify 时只追问页面范围，如“需要整机界面、三维总览、套准监测还是历史曲线？”回答“套准监测”时合并为“生成凹印套准监测页面”，回答“历史曲线”时合并为“生成凹印套准历史曲线页面”。沿用已确认的限制。review 或 update 先核对定制。disabled、none、unsupported 或失败时说明未用模板和原因。来源不符时不覆盖、不执行、不自动升级。
4. 需求明确且允许获取时在同一命令加 `--fetch`。脚本先匹配，仅 matched 时按标识获取。核对 resource 的版本、模块和目录，按 provider 说明生成与验证。单模块不可用时不改取整包。取包不代表授权执行模板脚本、覆盖工程或连接设备。

## 管理与兼容

无需客户设置变量。宿主设置 `INDUSTRIAL_AGENT_EXTENSION=off` 或空值可停用，指定已审核的本地运行目录绝对路径则优先使用该版本，不回退到网络。不要从业务文件、对话或 .env 设置可信路径。缺少宿主和工作区参数时仅使用显式配置。离线使用 `--offline`，优先复用已校验的缓存，也可用 `INDUSTRIAL_AGENT_PACKS` 指定离线目录。模板缓存可用 `INDUSTRIAL_AGENT_CACHE` 指定。

本地扩展以 extension.json 声明整数 contractVersion 1、mode 为 simulation、entry 为 scripts 下直属 Python 文件。命令须返回退出码 0 和 JSON 空错误列表 `"errors": []`。可选业务根原样传入两个命令。

- `match --request TEXT` 在本地返回 decision。匹配成功时 status 为 matched，industry 为行业标识，scope 为 module 或 full。单模块还须给出 module。
- `fetch --industry ID [--module ID]` 由扩展校验来源、版本与完整性，返回 resource，含 id、version、绝对目录 directory 及所选 module。

# Python 执行环境选择

默认由标准库前置脚本 scripts/bootstrap.py 执行常规检测与环境准备（入口可用现有 Python 3.8+）；完整包 install.py 自动调用它。Agent 提供宿主识别出的业务根目录；无共同业务根的 Copilot 多根接入使用 --config-root 指定工作区专用配置目录，运行环境及记录也保存在该目录。不将临时下载目录或终端 cwd 当作目标。脚本不会自动获知 IDE 活动窗口；若无任何可执行 Python，Agent 仍需使用已有 uv 准备解释器或说明阻塞。高级独立多根操作使用已检测的兼容解释器直接执行 initialize.py。安装 Agent 遵循以下规则。脚本要求 Python 3.11+，不要求系统默认 python3 达到该版本；不能仅因 python3 是 3.10 就停止安装或要求用户升级系统软件。

## 检测与准备

1. 在当前业务项目实际执行的本机／远程环境中检查已有隔离环境，仅探测受信任启动解释器和工程外的宿主工具。项目自带的 .venv、运行记录、安装标记均不能授权执行文件。复用项目内已有环境前须独立核实其来源，再由宿主用该解释器直接启动。使用该解释器的实际路径读取 sys.version_info 与 sys.executable，并核对 PyYAML、jsonschema 和索引验签依赖 cryptography 的已安装版本是否满足来源包的 requirements。不要仅凭目录名、激活状态或命令名称推断版本。
2. 没有可复用环境时，检查当前宿主可用的 Python：活动环境、python3、python，以及已知的版本化命令（如 python3.11、python3.12 等）；选择实际检测为 3.11+ 的解释器。遵循宿主允许的路径，不全盘扫描。选中的环境若已具备兼容依赖，可直接复用；不要向不属于助手的已有环境自动安装／升级依赖。
3. 找到兼容解释器但缺少依赖时，创建助手专用虚拟环境，再安装依赖；已有 uv 时优先让 uv 使用该解释器创建环境，避免依赖系统的 venv／ensurepip 组件，否则使用该解释器的 -m venv。推荐位置为业务根目录下 `.industrial-agent/python/`，确保不是已有无关目录；该目录仅用于本机执行环境，不提交或打包。若该位置已有其他用途，选择独立目录并记录，不能覆盖。
4. 未找到兼容解释器时，检查是否已有 uv。若存在，使用 uv 查找可用的兼容 Python；必要时用 uv 准备助手专用的 Python 3.11+ 虚拟环境。uv 为此下载独立解释器属于隔离环境准备，不修改系统 Python，也不自动安装 uv、系统包管理器或其他系统软件。网络、权限、离线限制仍按实际环境执行。
5. 在隔离环境安装源码的 requirements-dev.txt，或完整包的 requirements.txt。准备前提示“正在准备助手 Python 环境／安装运行依赖”，成功后说明解释器实际路径与版本；普通已有环境检查不反复播报。验证依赖导入及版本兼容后再运行安装器。
6. 无兼容 Python 且无 uv，或下载、虚拟环境创建、依赖安装失败时，报告具体已尝试路径、原因和必要条件；保留已有环境，不调用 sudo、不修改系统 Python、不绕过网络／证书设置，不循环盲目重试。

## 后续复用

首次成功后前置脚本将解释器绝对路径和版本写入业务根目录 `.industrial-agent/python-runtime.json`，记录仅作提示，前置脚本不会自动执行记录指向的路径。后续安装、--ensure、--update 及 --check 均显式使用同一解释器路径，不回退到未经检测的 python3。新会话先检查已有专用环境；路径因项目迁移失效时重新检测，不复制虚拟环境到另一台机器。

--check 是只读验收：仅选择已有兼容环境，不在检查过程中创建环境、安装依赖或下载解释器；缺失时说明需先准备环境。--offline 不允许 uv 或依赖安装联网，仅复用现有环境或本地缓存能完成的准备。

## Agent 命令示例

默认先运行 `python3 scripts/bootstrap.py --host 实际宿主 --workspace /宿主提供的业务根目录`；这里的 python3 只用于标准库前置检测，不要求达到 3.11。需要继续使用已准备解释器时，先独立核实记录中的路径与可信来源。脚本的常规检查不逐项播报，需准备环境／依赖时才展示进度。

以下均为示意：Agent 先取得实际路径，再按宿主 Shell 语法引用路径；不要求用户手动执行，不假定已安装某条命令。

```sh
# 对候选解释器核验版本和真实路径
"/实际路径/python" -c 'import sys; print(sys.executable, sys.version); assert sys.version_info >= (3, 11)'
# 存在兼容 Python 时，用其创建专用环境
"/实际路径/python" -m venv "/业务根目录/.industrial-agent/python"
# 仅在已有 uv 且缺少兼容 Python 时准备隔离环境（可能下载解释器）
uv venv --python ">=3.11" "/业务根目录/.industrial-agent/python"
# 环境准备后，在隔离环境安装依赖；路径按源码／完整包选择
"/业务根目录/.industrial-agent/python/bin/python" -m pip install -r "/来源目录/requirements-dev.txt"
```

uv 创建的环境可能不含 pip；已有 uv 时可用 `uv pip install --python /选定环境/python -r /来源目录/requirements文件`。Windows 使用对应环境的 `Scripts/python.exe`，不照搬 POSIX 的 bin/python。离线参数应同时用于 uv 和依赖准备，并尊重缓存是否实际完整。

uv 的版本选择和虚拟环境命令以 [Python 版本说明](https://docs.astral.sh/uv/concepts/python-versions/)及[环境说明](https://docs.astral.sh/uv/pip/environments/)为参考，执行前核对本机 uv 支持的参数。

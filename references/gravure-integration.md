# 在基础 Demo 中接入凹印仿真

本流程由 industrial-agent 在客户要求生成完整凹印项目时执行。先按核心插件的 references/industry-planning.md核实原件、当前版本、目标模型及行业资源。只要方案时保持只读，未建档时直接分析，不运行写入命令。明确只开发一个模块时按指定范围处理。

## 确认适配范围

- 识别业务根内已登记的 hmi、rt-app 和 edge-gateway。当前适配器面向 Vue 3、PrimeVue、Vue Router、pnpm 锁文件 v9、C 的 rt_main_init 与 rt_main_cyc，以及 Python 边缘网关。核对原代码、未提交改动和生成副作用。其他结构、跨根项目、额外业务字段或同名文件冲突须按当前源码适配，不能套用相邻工程。
- 使用插件根目录的脚本和已确认的 Python 3.11+ 环境，独立技能使用 industrial-initialize 的 context。以下命令的 DEMO 指已确定的业务根。plan 只读，列出预计变更。apply 仅在已授权开发范围内执行。check 对现有源码和目标做比对，存在差异返回非零。
- 核实 OD 工程会话、C 注册、真实导出、界面聚合与网关字典。客户有适用点表时，在已核实的相对位置准备按对象名组织的 JSON 字段映射，逐项带入 `--points 相对路径.json`。只比较有效的元数据，例如 type、unit、oid、sid、is_read_only。plan、apply 和 check 静态核对对象，不执行 JS。厂商仿真另在副本生成字典，不改写生产导出。格式不匹配或存在差异时单独核实。缺少真实控制依据时不新增生产点位或联锁。

```sh
python scripts/gravure_demo.py plan --business-root "$DEMO"
python scripts/gravure_demo.py apply --business-root "$DEMO"
python scripts/gravure_demo.py check --business-root "$DEMO"
python scripts/project_docs.py check --business-root "$DEMO"
```

批量 apply 使用核心 `scripts/file_transaction.py` 保存恢复记录；中断后 plan/check 会提示未完成事务。先按核心 references/project-tasks.md 的“批量写入中断与恢复”检查 status，再根据当前任务选择 resume 或 restore，保留客户后续改动；恢复工具不依赖行业包缓存。完成续接后重新 check 和运行验证。

## 模拟和实际接口

沿用当前 HMI 入口与路由。原首页继续使用 ServiceCom 的 useLiveData 读取 rt_error.error_nr 和 rt_error.error_flag，断线显示未知。凹印仿真使用独立的 /gravure 路由和同源 /api/gravure，不连接生产 WebSocket，不允许切换为实机控制。原报警与用户服务、数据库、网关现有生产连接器均保留。仿真运行不依赖插件缓存。

- 首单使用已确认的对象集合。只在停机且没有仿真故障时切换配方，序号最小的参与组为模拟基准。若真实工艺指定不同基准、横纵向算法、速度或时序，应单独适配。仿真速度目标 120 m/min，每 100 ms 一个本机周期，偏差以 mm 展示。历史与报警保存在网关内存，刷新页面保留当前会话，重启网关恢复首单。
- 真实 RT 工程仅在 RT_APPLICATION_USE_SIM 分支接入 C 初始化与周期。隔离网关用本机 cc 编译加载同一模块，通过版本和会话检查拒绝过期请求。请求受理、周期回读和实际速度分别观察，超时或失联先对账，不盲目重发。不得将仿真回读记作设备反馈。厂商 SDK 和 ServiceCom 的真实联调按核心插件的 references/project-tasks.md另验。
- 同一工程的首次接入记录在 .industrial-agent/references/gravure-demo.json 和同名 Markdown。继续开发先对照原件、当前代码与变更清单。修改目标时先更新来源或 confirmed，执行行业同步。仅换主色时为 plan、apply 和 check 加 `--scope theme`，只改主题和知识记录。已接入后明确增加套准统计页时用 `--scope report`。局部任务无需重编未修改的 RT。默认完整检查会核对受管文件，检测到人工定制时保留原件并按差异处理，不能重建覆盖。

## 厂商仿真与验收

生成完整应用或修改 RT、机型、首单、通信契约后，由 Agent 先运行全量 check，再在已核实的云端开发环境执行下列命令。客户无需手动初始化。纯主题或统计页面变更按影响做 HMI 验证。未经核对的工程脚本不可直接运行。

```sh
python scripts/gravure_demo.py verify-rt --business-root "$DEMO"
```

- 插件使用自己的 Python 环境。厂商进程默认使用宿主 python3，也可用 `--sdk-python` 指定已核实的解释器。工程脱离插件后可从业务根执行 `python3 -B edge-gateway/src/rt_loop/run.py verify`。实际依赖包括 Linux x64、私有用户及网络命名空间、厂商 OD 配置器、rt-build 及 SDK、ServiceCom 与 FBS、Node WebSocket 和已安装的 HMI 依赖。按[工程任务](project-tasks.md)核对来源和可用性。缺失、权限受限或工具失败时保留失败信息，不改用默认网络，不安装系统依赖。
- 限已核实的基础 Demo、样例 ENI、1 ms 仿真周期和原有两个诊断对象。其他原始对象、别名、工程根或控制契约需先适配。脚本复制当前 RT 到独立临时目录，按机型生成仅供仿真的变量，预编译后使用厂商工具加载会话并分配标识，保留原对象，校验注册与导出，再按 linux_x64_sim 重新构建。只向临时客户端同步字典。不得把仿真对象注册到生产文件。
- 运行时使用私有网络、进程和共享内存，连接隔离 ServiceCom。复用原 HMI 通信代码和页面的 /api/gravure。完整机型摘要、首单和持续变化的心跳通过后才接收仿真命令。单个命令包含序号、动作和参数，序号对应 RT 确认，受理结果与修订号另验。只写一个仿真命令对象。服务写成功不证明 RT 执行成功。断线、超时或回读不匹配时禁用操作，禁止自动重发。未能对账时停止该次隔离会话并重新验证。
- 验收检查重复点击、过期请求、运行中拒绝换方、报警停机及复位、首末色配方、末色修正、启停、失联禁用以及新会话拒绝旧命令。记录 SDK_OK、SDK_VERSION_SHA256、VERSION_OK、RT_READY、RECOVERY_OK、机型、退出码和未验范围。使用实际 Vue 组件和内存渲染器，3D、浏览器和代理需另验。verify 只管理本次新建的仿真进程。
- 构建当前 HMI 后，从业务根执行 `python3 -B edge-gateway/src/rt_loop/run.py serve`。它重新构建仿真程序，在同一隔离策略下使用 Unix 套接字桥接回环 HTTP，仅打开打印的本机地址。远程 IDE 中的回环属于云端，核实宿主端口转发与同源策略，禁止直接公开端口或关闭来源校验。按 Ctrl+C 结束。verify 和 serve 使用独立会话，不继承配方和事件。

## 本机独立仿真与页面检查

在已确认可执行的隔离副本中，从业务根运行以下命令。按实际依赖来源和权限准备项目依赖。需要本机 C 编译器及支持共享库的 macOS 或 Linux 环境。

```sh
cd "$DEMO/hmi"
pnpm install --frozen-lockfile
pnpm run build
cd "$DEMO"
python3 edge-gateway/src/gravure_sim.py --rt rt-app/application/sim --dist hmi/dist
```

只打开进程打印的本机地址。结束当前隔离测试可按 Ctrl+C。RT 变更还需从项目任务核实 ENI、目标和工具，执行实际 Build Simulation RT 并记录结果。缺少 SDK 时继续本机模块测试，保留阻塞记录。不得用本机模块编译替代目标系统编译，也不启动部署、设备重启或联合启动任务。

分别检查无资料、有资料和资料变更三种输入。核对首末 3D 色组、收放卷、首单、配方切换、模拟启停、套准修正、历史、报警及断线恢复。向客户交付实际运行方式、资料来源、模拟假设、验证和未验范围，增量更新工程指南和证据。

- 厂商仿真只使用当前临时构建目录中的二进制和自动生成的 `rt-app.version_info.json`。启动前复核两份产物，通过 `RT_APP_VERSION_INFO_PATH` 将版本路径传给隔离 ServiceCom。首次连接与重连均须收到成功且内容一致的版本响应，才能读取有效帧与发送仿真命令。无响应、失败或版本不符时检查构建与 ServiceCom 日志，禁止补写版本文件。版本字段可能跨构建相同，应同时保留二进制摘要与本次启动记录。

## 在线 VS Code 受限预览

先确认 8080 由平台提供登录保护，使用独立 HTTPS 域名且监听空闲。禁止使用公开转发、共享域名子路径、设备端口或回退到原有 ServiceCom。使用当前 HMI 源码重新构建，确保 hmi/dist 对应本次机型，保留已有产物备份。预览需要 Node 20 及锁定的 ws 依赖。仅在首次使用或依赖变化时，在新的 preview 依赖目录按锁文件安装，不覆盖已有定制环境。若工作区存在受保护的 node_modules，先用隔离副本。

```sh
npm ci --ignore-scripts --no-fund --no-audit --prefix edge-gateway/src/rt_loop/preview
python3 -B edge-gateway/src/rt_loop/run.py serve --preview-host "$PREVIEW_HOST"
```

PREVIEW_HOST 仅取 Ports 中 8080 的域名。出现 PREVIEW_READY 后，访问该 HTTPS 首页，在启动终端输入自己浏览器显示的 12 位请求编号并回车，再刷新。请求两分钟有效，浏览器通过专属安全 Cookie 绑定十分钟。终端输入 revoke 立即撤销，重新配对需刷新。结束用 Ctrl+C，核实 8080 已释放。严禁通过 URL 或日志传递 Cookie。配对仅供受信单用户开发环境，不是生产权限或账号系统。拥有终端访问权者可批准配对。

首页走同源 /ws/，仅订阅隔离仿真的原两个诊断点，浏览器消息不能透传到 RT。进入 /gravure 使用同源 /api/gravure。普通 HMI sim 保留原有服务配置，若没有专用仿真服务，按页面提示改用上述入口。预览不代理用户、报警、日志、系统信息或任何现场服务。单独验证原首页和仿真页、断线与撤销、未配对访问、来源及会话边界。生产网关、数据库和原有服务按实际接口另测。

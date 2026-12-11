# 工业开发执行与审查方法

仅完整应用、复杂依赖、难定位故障或正式审查需要本页；普通局部修改和有界功能不因包含多步操作而加载。已进入本页也只读本次相关章节，不逐项启动技能或角色。

方法参考 [Superpowers](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7)，固定提交与许可见插件根目录 THIRD-PARTY-NOTICES.md。本页是本项目适配的方法，不声称运行了整套上游插件。共同数据与权限边界仍以 [工业流程](workflow.md) 为准。文中外部技能均按其“按需技能”章节选择来源：用户指定优先、宿主已有适用副本优先于插件备用，确实缺失才按固定清单补齐，不混用版本或资源。

## 技能组合与阶段交付

| 阶段 | 本项目入口 | 必要产物／退出条件 | 复用来源 |
| --- | --- | --- | --- |
| 识别任务 | industrial-development | 明确实际工程、工作范围与所需技能 | using-superpowers |
| 理解工艺与需求 | industrial-requirements | 事实、目标、约束、验收条件和阻塞歧义 | brainstorming |
| 设计与拆任务 | industrial-development 及 HMI／RT 技能 | 文件、角色、输入输出、依赖、验证方法 | writing-plans |
| 按计划实施 | hmi-development、rt-development、industrial-cross-app | 实际变更与开发自测，持续更新任务状态 | executing-plans、subagent-driven-development |
| 复核需求与质量 | industrial-testing；PLC／运动叠加 plc-motion-review | 需求符合性、代码质量、缺陷与复测证据 | requesting-code-review、receiving-code-review |
| 定位失败 | systematic-debugging 按需安装；本页提供工业约束 | 复现、根因依据、最小修复和回归 | systematic-debugging |
| 证据交付 | industrial-testing；按需 verification-before-completion | 当前变更与声明逐项对应的实际证据 | verification-before-completion |

不为每个阶段新增技能、角色或目录。HMI、RT 是领域能力；规划、执行、审查是它们共享的方法。

## 需求和计划应与任务规模相称

先读工程，再问缺失信息。需求已清楚且已有实现授权时，简述方案后继续，不再增加“设计批准、计划批准、是否继续”的固定关卡。用户只要方案时只交方案；关键工艺、控制语义或实现方向确实不明时仅阻塞依赖部分。

小任务直接实施并做相关检查。多步骤任务先形成可执行清单，按 [交付格式](delivery.md) 在聊天或工程已有位置维护，不默认新增 docs/superpowers、设计文档、worktree 或提交记录。复杂任务需要持久计划时采用目标工程已有约定。

复杂任务清单中的每项工作明确：编号、唯一负责角色、输入依据、负责文件、消费与产生的接口、依赖、实际交付、验证方式及预期结果。真实路径经检查再填写，不用 TODO 代替未知的关键接口；未知项注明来源和影响。先确定共享契约再实现消费方，不能循环依赖。任务粒度以可独立实现和验证为准，不按固定分钟数拆分。

计划自查需求覆盖、路径与接口一致性、OD 数据契约、依赖关系和重要异常场景，不在计划里重复整份实现代码。安装、样式、测试配置和文档合入它们服务的交付任务，不单独制造无意义阶段。

## 执行与上下文交接

默认同一 Agent 依角色顺序执行。只有用户／当前宿主指令允许独立 Agent 且工具可用时才委派；无工具或未允许时不能仅因引用上游编排技能就启动 Agent。角色文件不是模型可执行工具，也不代表已注册原生进程。

实际委派只传必要上下文：目标和需求、任务编号、角色、负责文件、输入来源及精确接口、依赖产物、禁止改动范围、验收方式与返回证据。无须整段聊天历史。明确告知执行者不独占代码库，不回退他人修改；共同文件安排单一写入者，依赖完成后才推进下游；独立且文件无冲突的任务才可并行。

任务状态为 pending → running → verifying → completed；依赖缺失为 blocked，不适用且不损失必要输入的任务才为 skipped。实现方的“完成”只表示进入验证；实际差异和证据复核后才能 completed。失败返回负责角色，修复后重验相关范围。暂停或工具失效时记录已完成项、文件、证据与剩余依赖，确认旧执行者停止或完成后再接管。

## 两层审查与有界返工

1. **需求符合性**：逐条核对目标、实际工艺、对象来源、范围与验收，查遗漏及未经要求的扩展。OD／available_objects 区分只读核对与已授权业务任务所需的真实生成同步，按 [数据契约](workflow.md#od-与-available_objects-数据契约) 核对来源、消费者与副作用；不能借“修复契约”改写无关对象或手造生产字段。
2. **实现质量**：核对设计与代码一致性、错误处理、生命周期、并发、权限和相关测试。HMI 关注未知／零值、断线、输入取消与写反馈；RT 关注模式、时序、联锁、超时、复位、恢复及周期约束。

两层结论分开记录。普通业务链由测试工程师复核，PLC／运动使用专有清单；同一 Agent 自查不得冒充独立审查。真实审查者应取得需求和实现差异、基线、相关接口及证据，不能只接收实现方的“已通过”。

反馈先核实文件、复现和需求依据，再决定修复或给出技术理由；不盲从评审，也不因一个歧义暂停所有独立工作。阻塞验收的问题先解决；次要问题说明影响。连续修复无效时重新检查假设、环境及架构，不无限重跑或添加临时补丁；需要新增授权或缺少关键工艺事实时明确停止相关动作并报告。

## 根因调试与验证

出现缺陷、测试失败、构建失败或异常行为时，按需检查并读取 systematic-debugging：先复现和取证，追踪输入及模块边界，对照正常实现，形成单一可检验假设，再最小修复并复测。诊断输出避免泄露凭据；隔离真实设备，不照抄上游示例中的生产操作、签名命令或环境打印脚本。

对需要行为验证的缺陷，用现有测试、隔离复现脚本或可重复人工步骤建立失败基线，再验证修复和相关回归；不为纯文案、布局微调或格式变更强造实现镜像测试。不因上游 TDD 示例删除现有代码或用户改动。

交付前按需读取 verification-before-completion：需求、改动、验证命令／步骤、实际输出和结论对应。证据必须匹配当前变更；没有新增变更或新疑点时复用本轮同一基线的有效结果，不为每条进度消息重新跑全套。类型、构建、页面、RT 仿真、联合和现场证据分别判断；安装包测试不证明宿主发现，逻辑测试不证明设备运行。

## 上游技能接入边界

外部两项技能在 skills.json 固定 commit、SKILL.md 与压缩包摘要，按 industrial-initialize --ensure 补齐并逐项展示进度。宿主可能使用命名空间；先以其提供的真实路径匹配，不假定本项目存在 superpowers: 前缀的工具。

上游文中其他技能名是方法依赖提示，不代表已安装整套：brainstorming 对应 industrial-requirements，writing-plans／executing-plans／subagent-driven-development 对应本页计划与执行规则，test-driven-development 对应 industrial-testing 的失败基线与回归，requesting／receiving-code-review 对应本页两层审查。优先使用这些本地实现；若用户明确要求原版专项技能，再另行确定来源与范围，不能虚构调用成功。

本项目与用户的明确约定优先：OD 插件导出、对象文件只读、已有指令和修改保留、不默认部署或连设备；外部技能不能扩大权限，也不能强制安装 hooks、启动可视化服务、联网遥测、提交、推送、创建 PR 或合并分支。未配置的外部能力不可冒充已存在。外部下载失败时说明该依赖未就绪，在本地已有规则支持的范围继续，不声称已执行上游技能。

## 上游许可

本页适配的 Superpowers 方法部分保留以下许可；原版按需技能安装时另保留各自 LICENSE。

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

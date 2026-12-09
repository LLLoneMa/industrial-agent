# 维护

角色文档只声明职责、能力和技能调用时机；角色索引只保存描述。不按角色建立技能组。技能平铺在 skills/<name>/SKILL.md，入口只写触发条件、执行步骤及必要链接；通用规则放 references，技能独有资料留在该技能内。每个技能应明确参考资料的读取时机、适用范围和相对链接，不能只列“相关资料”；按任务读取，避免预加载全部参考。

新增技能前先判断能否扩展现有技能，避免一个步骤一个技能。外部技能在 skills.json 声明固定仓库、版本与路径，许可和来源写入 THIRD-PARTY-NOTICES.md，不复制整个上游仓库。可选大资料不进入默认安装。交付格式统一使用 references/delivery.md，不为每项任务创建模板目录或文档。

```sh
python3 -B scripts/validate.py
python3 -B -m unittest discover -s scripts -p 'test_*.py'
python3 -B scripts/build.py --platform all --archives --output /tmp/industrial-assistant-review
```

检查本地链接、技能平铺、四角色契约、清单、导出相对路径、独立 ZIP 与按需安装行为。构建只替换带有本工具标记的目录；不要把构建目录设为业务源码。业务工程中的类型、构建、控制逻辑、联合测试和现场验证需另行执行。

宿主格式集中在 scripts/host_instructions.py；四角色内容仍维护于 agents/。修改入口路径时同步安装器、导出和 README。发布在 plugin.json 更新版本，提交后 CI 构建所有宿主资源；推送匹配的 v版本号 标签才发布正式附件。不要提交 output，也不在提交钩子中自动联网安装。

Superpowers 的复用映射维护在 references/engineering-method.md，原版按需依赖仅在 skills.json 声明；升级须同时复核依赖技能名、完整资源、许可、commit 和摘要。上游强制审批、默认子 Agent、全流程 TDD 或 Git 操作不得覆盖本项目的用户范围、最小任务流程和 OD 约定。

可选 HMI 组件源码维护在 references/hmi-common-components，完整包显式添加 --with-components 时才包含（--with-ui 为兼容别名）；默认核心包和技能安装不复制它们。提交的参考目录仅保存组件示例和必要辅助文件，不包含测试、Demo、项目级 package.json、锁文件或词库数据；依赖与封装来源写在每个组件的 README 中。采用时在目标工程检查构建和交互，不提交 node_modules 或 dist。

组件开发测试保留在本机 `local-tests/hmi/`，该目录由 `.gitignore` 排除，不提交到远程，也不进入宿主安装包。使用 Node >=20.19，在该目录安装开发依赖后运行 `pnpm test`；测试读取参考目录的实际源码。原始测试备份保留于本机 `.cache/ui-archive/`。本地测试与依赖不属于可迁移的助手资源，新克隆不会自动包含它们。

# 来源与许可说明

本文件记录外部开源技能与资料的来源、版本和许可。

## 外部技能

GitHub 仓库、固定提交、目录与摘要统一记录在 skills.json。frontend-design、ui-ux-pro-max、emil-design-eng 的 bundled 标记为 true，完整副本位于 skills/，保留上游正文、数据、脚本和 LICENSE；provenance.json 记录文件摘要、符号链接实体化及宿主元数据转换。其他条目按需下载。安装或构建不会运行其脚本或启用 hooks；使用时从实际选中的技能路径读取资源。固定版本只约束插件副本，保留用户已有版本。第三方许可适用于对应上游内容。

| 技能 | 上游仓库 | 原引入许可 |
| --- | --- | --- |
| vue、pinia、vite、vitest、unocss | https://github.com/antfu/skills | MIT |
| frontend-design | https://github.com/anthropics/skills | Apache-2.0 |
| design-taste-frontend | https://github.com/leonxlnx/taste-skill | MIT |
| emil-design-eng | https://github.com/emilkowalski/skills | MIT |
| systematic-debugging、verification-before-completion | https://github.com/obra/superpowers | MIT |
| ui-ux-pro-max | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill | MIT |

## 校验资料与可选 UI 包

references/plugin.schema.json 是 Agent Plugins 1.0.0 官方清单 Schema 的离线副本，来源：https://agent-plugins.org/schemas/1.0.0/plugin.schema.json 。只用于结构校验，不是额外服务。

references/hmi-common-components 保存四项 Vue 3 组件示例，仅在显式包含组件时随包提供。HmiKeyboard 的拼音引擎、baseDict.json 和 phrases.json 随组件迁移。phrases.json 转换自 hotoo 的 pinyin 4.0.0 词组数据，原始声明和 MIT 许可全文保留在 `hmi-keyboard/dicts/NOTICE.md`。该声明不扩展至基础字典或组件源码。文件来源与摘要记录在组件目录的 provenance.json。

## 自有指导与用户资料

本项目自有技能和规则由维护者维护；整体发布许可仍由维护者决定。PLC／运动审查根据用户提供的资料适配，来源摘要与范围在 skills/plc-motion-review/provenance.json 中记录；不包含原附件或个人路径，不推定额外发布许可。

## Superpowers 方法适配与许可

上游：https://github.com/obra/superpowers ，参考版本 7.0.2，固定提交 `22f0b463e7a5e579904dd6211a520321035526f7`。本项目参考其 using-superpowers、brainstorming、writing-plans、executing-plans、subagent-driven-development、requesting-code-review 和 receiving-code-review 的入口、渐进披露、任务交接和审查方法，并在 references/engineering-method.md 及既有技能中进行工业场景适配。具体映射和本项目约定见该参考文件。

直接按需安装的技能仅为 systematic-debugging 和 verification-before-completion；完整子目录、支持资料、LICENSE、源文件摘要均保留。未复制上游启动 hooks、可视化服务或遥测，也不把其所有技能加入默认安装。

适配部分的完整上游许可见 [执行方法中的 MIT 许可](references/engineering-method.md#上游许可)。该许可随独立技能所需的参考资料一并打包，不改变本项目其他内容的许可。

## UI 设计方法参考

本节记录方法借鉴来源与引入状态。方法以本项目表述融入现有规范；完整技能依赖及固定版本见 skills.json。

| 来源 | 本项目采用方式 | 引入状态与许可 |
| --- | --- | --- |
| [gemini-frontend-design · Google Gemini](https://github.com/google-gemini/demolab/tree/main/skills/gemini-frontend-design) | 借鉴按任务确定首屏、视觉方向与实际渲染复核的方法 | 未内置、未登记下载；上游标注 Apache-2.0 |
| [gemini-frontend-design-pro · endlessYoung](https://github.com/endlessYoung/gemini-frontend-design-pro) | 借鉴事实与决策分离、参考组合、表面几何一致性 | 未内置；上游标注 Apache-2.0；包含 Grill-me 结构化澄清思路 |
| [unslop-anything](https://github.com/erkamyaman/unslop-anything) | 借鉴任务优先审查、改版保护、状态真实性及证据分级 | 未内置；上游标注 MIT |
| ponytail（用户宿主技能） | 借鉴优先复用、完整且简单、简化不减保障 | 未内置；所阅宿主技能元数据标注 MIT，上游仓库未核实 |

承接位置为 hmi-screen-design、references/hmi.md 的视觉约定与数据映射、references/testing.md 的 HMI 专项及 references/workflow.md 的开发原则。frontend-design、ui-ux-pro-max 与 emil-design-eng 已按上方清单内置，分别按需负责视觉方向、设计检索及交互细化。

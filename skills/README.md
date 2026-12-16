# 技能目录

源码保留 15 项技能，核心包含 11 项通用项目技能和 3 项第三方设计技能。既有 gravure-metallic-parts 资产保留在源码中，行业专项资产不进入核心下载包。

- [gravure-metallic-parts](gravure-metallic-parts/SKILL.md)（凹版印刷机金属部件与八色整线模型）
- [hmi-development](hmi-development/SKILL.md)（HMI 功能与应用开发）
- [hmi-device-integration](hmi-device-integration/SKILL.md)
- [hmi-domain-modeling](hmi-domain-modeling/SKILL.md)
- [hmi-screen-design](hmi-screen-design/SKILL.md)
- [industrial-cross-app](industrial-cross-app/SKILL.md)
- [industrial-development](industrial-development/SKILL.md)
- [industrial-initialize](industrial-initialize/SKILL.md)
- [industrial-requirements](industrial-requirements/SKILL.md)
- [industrial-testing](industrial-testing/SKILL.md)
- [plc-motion-review](plc-motion-review/SKILL.md)
- [rt-development](rt-development/SKILL.md)

内置第三方技能：frontend-design、ui-ux-pro-max、emil-design-eng，保留完整资源、许可与 provenance.json。全部外部来源由根目录 skills.json 固定版本，bundled: true 表示随包提供；其余技能缺失时按需补齐。使用顺序为用户指定来源、宿主已有适用副本、插件备用副本、固定来源安装，每次只选一份真实路径，不覆盖或混用。参见 [接入说明](../docs/setup.md)和[维护规范](../docs/contributing.md)。

## 复用 Superpowers

工程入口和现有领域技能采用需求 → 计划 → 实施 → 两层审查 → 证据交付的方法，见 [执行与审查方法](../references/engineering-method.md)。上游 systematic-debugging 与 verification-before-completion 已加入固定来源清单，仅在故障或完成核验任务需要时检查安装；不复制整套仓库、岗位技能组或上游 hooks。

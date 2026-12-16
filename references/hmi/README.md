# HMI 首页原型与配色

[全部大屏与 HMI 参考图](gallery.md) · [工艺画法](#工艺画法) · [通用布局](#通用首页原型) · [配色板](#配色板) · [触屏案例](#行业应用示例) · [监测大屏](large-screen/README.md) · [按项目查配套画面](pairs.md)

按操作任务选**布局**，按现场光照和已有主题选**配色**。需要参考完整画面时，可指定**案例**或**大屏**。四类分别编号，可以直接说“用布局3和配色1做首页”“参考案例1，改用配色2”或“沿用大屏1的分栏布局”。只调色时保留项目布局。

**选配色时一起核对字号。** [全局变量样板](index.css)默认使用配色1。按初始化选用的样式语言，将变量合入项目全局入口，如 `index.scss`、`index.less` 或 `index.css`，只加载一次。已有主题沿用其入口和变量名。在样板的 `<html>` 上设置 `data-hmi-palette="p2"` 选用配色2，设置为 `"p3"` 选用配色3。

页面和组件默认使用正文 16px、输入及主操作 18px、辅助说明与单位 14px、标题 24px、关键读数 28px。按实际操作视口检查缩放后的字号，图片缩略图不作为字号依据。

[![四种通用首页的工艺区、导航和读数区，以及三套配色的面积比例](overview.png)](overview.png)

## 通用首页原型

四张图均为 1920 × 1080 PNG。**先为完整工艺流程留出大块区域**，再布置趋势、统计和事件。主工作区扣除顶部状态栏和全局导航。流程区包含设备、物料或介质路径、关联测点与必要留白。下表比例供布局时参考。

| 点击打开原型 | 流程区尺寸与占比 | 何时选用 | 适配方法 |
| --- | --- | --- | --- |
| [布局1 · 横向通栏](L1-inline.png) | 1920 × 606，约 68.6% | 操作员需要沿工序追踪进度，如装配、包装和连续加工 | 依实际方向排列输入、处理和输出。短引线连接测点，趋势、统计与事件集中放在下方。 |
| [布局2 · 中心辐射](L2-radial.png) | 1676 × 680，约 69.1% | 一个核心对象关联多条支路，如能源分配、集中供料和多工位设备 | 核心对象保留关键值，支路按现场位置或逻辑顺序排布。用编号关联下方读数。只有流向明确时才画方向箭头。 |
| [布局3 · 右侧详情](L3-inspector.png) | 1300 × 984，约 67.7% | 需要在巡检中切换设备，如泵站、空调机房和处理单元 | 左侧流程固定，选中标识与右侧对象名称一致。读数、单位、趋势和事件随对象一起更新。 |
| [布局4 · 并行对照](L4-parallel.png) | 两块 1864 × 304，合计约 66.8% | 需要比较同构对象，如双线分拣、并联机组和多通道检测 | 各行保留独立名称与状态，同环节上下对齐。对比同一指标时统一单位、时间范围和趋势纵轴。 |

示意框可以替换为目标项目的二维流程图、2.5D 设备插画或三维场景。节点数量、名称和连接关系以工程资料为准。屏幕较小时，先减少次要曲线和事件条数，把详细参数移入对应设备页。保留方向、编号、异常位置与单位，按实际缩放检查触控尺寸。

## 工艺画法

画法可以和布局、配色分开选择。多张参考图按操作任务搭配，优先用清晰的平面或分层插画表达工序。

| 画法 | 适合查看 | 参考图 |
| --- | --- | --- |
| 2D 平面与剖面 | 走向、分支、测点或工艺截面 | [供配电能流](large-screen/S10-distribution.webp) · [光刻胶层](equipment/E26-resist.webp) |
| 2.5D 分层插画 | 前后工位、上下层和局部遮挡 | [涂布走带](equipment/E8-coating.webp) · [双槽漂洗](equipment/E25-basket.webp) |
| 3D 写实近景 | 光束、液面或熔体的变化 | [晶体取像](equipment/E27-optics.webp) · [注塑成型](large-screen/S11-machine-energy.webp) |

[对照同一条闭环皮带的三种画法](gallery.md#同一工艺的三种画法)，也可以在[本地预览页](pairs.html#screen-16)分别切换大屏和触屏。画法描述工艺主图的视觉表现。2D 拍照和 3D 测高描述检测方式，三种画法都能展示这两项结果。

**想突出工艺本身时，先选一段能看见变化的过程。** [大屏14](large-screen/S14-crystal.webp)沿光束看样品和相机，[大屏11](large-screen/S11-machine-energy.webp)沿熔体看螺杆和模腔，[案例10](equipment/E10-extrusion.webp)沿管材看成型、冷却和测径。让前后工序共享同一场景，读数贴近测点，详情放在边缘。现场项目将文本、选中态和异常标识放在可更新的图层中。

## 配色板

色条按 **6∶3∶1** 绘制。约 **60%** 的画布底色承托流程与路径，约 **30%** 的面板色承载测点、读数和趋势，强调色控制在 **10% 以内**，优先标识当前页、选中设备和主要入口。无需填满强调色。固定导航、文字、设备材质和状态色单独处理。色条表达设计意图，右侧示例用于观察搭配效果。

| 用途 | [配色1 · 雾蓝银白](P1-mist.png) | [配色2 · 海军蓝与琥珀](P2-amber.png) | [配色3 · 石墨冰蓝](P3-graphite.png) |
| --- | --- | --- | --- |
| 界面示例 | [![浅底与蓝色选中项](P1-mist.png)](P1-mist.png) | [![深蓝导航与琥珀色选中项](P2-amber.png)](P2-amber.png) | [![暗色画布与冰蓝色选中项](P3-graphite.png)](P3-graphite.png) |
| 适用场景 | 浅色总览、日常触屏操作 | 多工位切换、深色侧栏 | 有低照度需求的夜班 |

### 从图集提取的新增模板

配色4–9复用现有参考图及其配色标注中的 HEX 值，不对抗锯齿像素逐点取色。保留原有配色1–3；大屏编号与通用配色编号分别使用。点击来源查看完整效果，在预览中切换主题并复制变量。状态色保持运行、预警、故障语义，并同时使用文字或图标。

| 通用模板 | 来源参考 | 适用场景 | 画布 / 面板 / 主强调 / 第二序列 |
| --- | --- | --- | --- |
| 配色4 · 紫夜玫瑰 | [大屏14](large-screen/S14-crystal.webp) | 晶体光学检测；低照度精密设备 | `#191826` / `#29263A` / `#C8B6FF` / `#F3B2C8` |
| 配色5 · 松绿香槟 | [大屏5](large-screen/S5-regional.webp) | 能源调度；深绿监测界面 | `#061C1B` / `#103531` / `#64E3B9` / `#EDCB80` |
| 配色6 · 麦田暖白 | [大屏9](large-screen/S9-schedule.webp) | 农事作业；暖白绿色操作界面 | `#F2EFE5` / `#FFFDF7` / `#256846` / `#AC4E16` |
| 配色7 · 冰灰靛青 | [大屏13](large-screen/S13-lithography.webp) | 光刻涂显；浅色精密工艺 | `#ECF0FA` / `#FFFFFF` / `#344DB0` / `#9C5205` |
| 配色8 · 瓷灰孔雀蓝 | [大屏15](large-screen/S15-sorting.webp) | 测试分选；浅色设备监测 | `#E7F1F2` / `#FFFFFF` / `#006864` / `#354FAD` |
| 配色9 · 深灰熔橙 | [大屏11](large-screen/S11-machine-energy.webp) | 注塑能耗；深色设备看板 | `#13161D` / `#252C36` / `#FFAA60` / `#8ED6FA` |

在根元素设置 `data-hmi-palette="p4"` 至 `"p9"` 应用新增模板，配色4为紫色，配色5为深绿、配色6为暖白绿色、配色8为浅色青绿。图表第二序列使用 `--theme-series`；组件其余用途沿用下方变量。

[打开样式预览](preview.html)可直接切换主题、查看色块和复制色值。下面每一行对应同一个 CSS 变量，切换主题后用途保持不变。

<!-- hmi-palette:start -->

| 用途 | CSS 变量 | 配色1 · 雾蓝银白 | 配色2 · 海军蓝与琥珀 | 配色3 · 石墨冰蓝 | 配色4 · 紫夜玫瑰 | 配色5 · 松绿香槟 | 配色6 · 麦田暖白 | 配色7 · 冰灰靛青 | 配色8 · 瓷灰孔雀蓝 | 配色9 · 深灰熔橙 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 画布底色 | `--theme-canvas` | ![](swatches/EFF3F7.svg) `#EFF3F7` | ![](swatches/F1F4F8.svg) `#F1F4F8` | ![](swatches/101B29.svg) `#101B29` | ![](swatches/191826.svg) `#191826` | ![](swatches/061C1B.svg) `#061C1B` | ![](swatches/F2EFE5.svg) `#F2EFE5` | ![](swatches/ECF0FA.svg) `#ECF0FA` | ![](swatches/E7F1F2.svg) `#E7F1F2` | ![](swatches/13161D.svg) `#13161D` |
| 面板底色 | `--theme-panel` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/1D2D40.svg) `#1D2D40` | ![](swatches/29263A.svg) `#29263A` | ![](swatches/103531.svg) `#103531` | ![](swatches/FFFDF7.svg) `#FFFDF7` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/252C36.svg) `#252C36` |
| 选中与主操作 | `--theme-primary` | ![](swatches/285EAB.svg) `#285EAB` | ![](swatches/F6B344.svg) `#F6B344` | ![](swatches/77C8FF.svg) `#77C8FF` | ![](swatches/C8B6FF.svg) `#C8B6FF` | ![](swatches/64E3B9.svg) `#64E3B9` | ![](swatches/256846.svg) `#256846` | ![](swatches/344DB0.svg) `#344DB0` | ![](swatches/006864.svg) `#006864` | ![](swatches/FFAA60.svg) `#FFAA60` |
| 图表第二序列 | `--theme-series` | ![](swatches/00786C.svg) `#00786C` | ![](swatches/285EAB.svg) `#285EAB` | ![](swatches/45D9CE.svg) `#45D9CE` | ![](swatches/F3B2C8.svg) `#F3B2C8` | ![](swatches/EDCB80.svg) `#EDCB80` | ![](swatches/AC4E16.svg) `#AC4E16` | ![](swatches/9C5205.svg) `#9C5205` | ![](swatches/354FAD.svg) `#354FAD` | ![](swatches/8ED6FA.svg) `#8ED6FA` |
| 主操作文字 | `--theme-on-primary` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/192A40.svg) `#192A40` | ![](swatches/101B29.svg) `#101B29` | ![](swatches/191826.svg) `#191826` | ![](swatches/061C1B.svg) `#061C1B` | ![](swatches/FFFDF7.svg) `#FFFDF7` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/13161D.svg) `#13161D` |
| 正文与读数 | `--theme-text` | ![](swatches/1C344D.svg) `#1C344D` | ![](swatches/192A40.svg) `#192A40` | ![](swatches/F0F6FC.svg) `#F0F6FC` | ![](swatches/F8F4FF.svg) `#F8F4FF` | ![](swatches/F1FBF5.svg) `#F1FBF5` | ![](swatches/26392D.svg) `#26392D` | ![](swatches/1A284C.svg) `#1A284C` | ![](swatches/1A353F.svg) `#1A353F` | ![](swatches/F8F6F4.svg) `#F8F6F4` |
| 辅助文字 | `--theme-text-secondary` | ![](swatches/52677D.svg) `#52677D` | ![](swatches/4F6178.svg) `#4F6178` | ![](swatches/B4C6D9.svg) `#B4C6D9` | ![](swatches/C9C3DE.svg) `#C9C3DE` | ![](swatches/ACD0C7.svg) `#ACD0C7` | ![](swatches/586558.svg) `#586558` | ![](swatches/4E5F7E.svg) `#4E5F7E` | ![](swatches/44606A.svg) `#44606A` | ![](swatches/C2C9D3.svg) `#C2C9D3` |
| 深色导航底 | `--theme-nav` | ![](swatches/1C344D.svg) `#1C344D` | ![](swatches/1D2D43.svg) `#1D2D43` | ![](swatches/0B1420.svg) `#0B1420` | ![](swatches/191826.svg) `#191826` | ![](swatches/061C1B.svg) `#061C1B` | ![](swatches/26392D.svg) `#26392D` | ![](swatches/1A284C.svg) `#1A284C` | ![](swatches/1A353F.svg) `#1A353F` | ![](swatches/13161D.svg) `#13161D` |
| 导航文字 | `--theme-on-nav` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/F0F6FC.svg) `#F0F6FC` | ![](swatches/F8F4FF.svg) `#F8F4FF` | ![](swatches/F1FBF5.svg) `#F1FBF5` | ![](swatches/FFFDF7.svg) `#FFFDF7` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/FFFFFF.svg) `#FFFFFF` | ![](swatches/F8F6F4.svg) `#F8F6F4` |
| 焦点轮廓 | `--theme-focus` | ![](swatches/285EAB.svg) `#285EAB` | ![](swatches/192A40.svg) `#192A40` | ![](swatches/77C8FF.svg) `#77C8FF` | ![](swatches/C8B6FF.svg) `#C8B6FF` | ![](swatches/64E3B9.svg) `#64E3B9` | ![](swatches/256846.svg) `#256846` | ![](swatches/344DB0.svg) `#344DB0` | ![](swatches/006864.svg) `#006864` | ![](swatches/FFAA60.svg) `#FFAA60` |
| ● 运行 | `--theme-running` | ![](swatches/087456.svg) `#087456` | ![](swatches/087456.svg) `#087456` | ![](swatches/62DBAC.svg) `#62DBAC` | ![](swatches/68DDB5.svg) `#68DDB5` | ![](swatches/74E5A1.svg) `#74E5A1` | ![](swatches/207049.svg) `#207049` | ![](swatches/0B7054.svg) `#0B7054` | ![](swatches/146D40.svg) `#146D40` | ![](swatches/7CE0AC.svg) `#7CE0AC` |
| ▲ 预警 | `--theme-warning` | ![](swatches/985400.svg) `#985400` | ![](swatches/985400.svg) `#985400` | ![](swatches/FFD078.svg) `#FFD078` | ![](swatches/FFD57E.svg) `#FFD57E` | ![](swatches/FFD077.svg) `#FFD077` | ![](swatches/965211.svg) `#965211` | ![](swatches/915510.svg) `#915510` | ![](swatches/8C5204.svg) `#8C5204` | ![](swatches/FFD67F.svg) `#FFD67F` |
| ◆ 故障 | `--theme-fault` | ![](swatches/BA303D.svg) `#BA303D` | ![](swatches/BA303D.svg) `#BA303D` | ![](swatches/FF9199.svg) `#FF9199` | ![](swatches/FF938C.svg) `#FF938C` | ![](swatches/FF938E.svg) `#FF938E` | ![](swatches/B93737.svg) `#B93737` | ![](swatches/B62B47.svg) `#B62B47` | ![](swatches/B72F40.svg) `#B72F40` | ![](swatches/FF939E.svg) `#FF939E` |
| — 离线 | `--theme-offline` | ![](swatches/5A697B.svg) `#5A697B` | ![](swatches/5A697B.svg) `#5A697B` | ![](swatches/B4C6D9.svg) `#B4C6D9` | ![](swatches/C9C3DE.svg) `#C9C3DE` | ![](swatches/ACD0C7.svg) `#ACD0C7` | ![](swatches/586558.svg) `#586558` | ![](swatches/4E5F7E.svg) `#4E5F7E` | ![](swatches/44606A.svg) `#44606A` | ![](swatches/C2C9D3.svg) `#C2C9D3` |

<!-- hmi-palette:end -->

无既有主题或用户指定时优先使用浅色。配色2在浅底上用深蓝画细线，若现场将黄色专用于预警，可改选配色1。从配色3切换为浅色主题时同步替换状态字。状态色用于对应的面板背景，搭配文字和图形，并遵循工程已有语义。设备本色与物料颜色独立于运行状态。

## 按项目看两端

[项目对照表](pairs.md)把大屏1 至大屏16与案例14 至案例29逐一配对。只做触屏时看下表或[独立机台案例](#设备工艺-hmi)。同一项目的两端共用对象编号、单位和统计范围，布局和配色分别选择。用浏览器打开本地的[两端对照页](pairs.html)可一次查看一组原图。

| [设备工艺 · 案例23 至案例29](equipment/README.md#配套工艺总览) | [园区与运营 · 案例14 至案例22](operations/README.md) |
| --- | --- |
| [![供配电、注塑、整篮清洗、光刻、双路取像、测试分选和半导体视觉检测](equipment/paired.webp)](equipment/paired.webp) | [![馈线、停车、照明、雨量、电量、管网和农业工艺](operations/overview.webp)](operations/overview.webp) |
| 例如[大屏12](large-screen/S12-wafer-transfer.webp)配[案例25](equipment/E25-basket.webp)，跟踪同一载篮。 | 例如[大屏8](large-screen/S8-houses.webp)配[案例21](operations/E21-moisture.webp)，对照同一温室的两层测点。 |

## 大屏参考

[大屏索引](large-screen/README.md)列出 16 套效果图和对应的布局与配色图。按任务选择一套即可，图中设备、读数和告警均为示意。可以直接说“参考大屏14画样品流转与取像光路，使用大屏配色13”。大屏配色与九套通用配色独立编号，大屏配色1沿用通用配色3。

| [设备工艺 · 大屏10 至大屏16](large-screen/equipment.md) | [园区与运营 · 大屏1 至大屏9](large-screen/README.md#园区与运营) |
| --- | --- |
| [![供配电能流、注塑工序能耗、晶圆清洗转运、光刻图形转移、晶体光学检测、芯片测试分选与半导体视觉检测](large-screen/equipment-overview.webp)](large-screen/equipment-overview.webp) | [![中央场景、左景右表、地图排行、管网分析、地块总览和任务时间轴](large-screen/overview.webp)](large-screen/overview.webp) |
| [设备工艺色板](large-screen/equipment-palettes.png) · 能流分配、物料剖面、工步对照、光路与双工位成像 | [园区与运营色板](large-screen/palettes.png) · 能碳、商圈、校园、流域、供水与农业 |

## 行业应用示例

按任务查看对应示例。图片中的设备关系、测点、数值和事件均为演示内容，实际项目按工艺资料和接口核对。

- 案例1 · 机组式柔印机采用横向通栏，印刷单元依次排列。看[四色示意](printing/E1-print.png)的测点引线，或看[十色项目原图](printing/E1-ten-unit.webp)的套准靶标、双卷位与趋势区。
- 案例2 · 卫星式柔印机提供两组参考：[独立工艺部件版](printing/E2-components.png)移除背景机架，保留收放卷、色组、纸路和提示；[经典侧栏版](printing/E2-classic.png)将左右收放卷与中间色组底部对齐。选图说明见[印机设备参考](printing/README.md)。
- [案例3 · 供水泵站](E3-water.png)使用布局3 + 配色1。看清水源、两台并联泵和总管的关系，同时查看所选水泵的流量、频率和电流。
- [案例4 · 物流分拣线](E4-sorting.png)使用布局4 + 配色3。上件、识别、分流与集包上下对齐，下方用相同统计周期对比两条线。

### 设备工艺 HMI

机台操作与工艺总览看下表，监控室展示看[大屏参考](#大屏参考)。点选工位、批次或测点时，主图与详情共用同一对象编号。只读匹配的图，跨行业时优先比较工序关系。

[![案例5 至案例13的机台触屏总览](equipment/overview.webp)](equipment/overview.webp)

| 行业 | 效果图 | 操作员任务 | 组合 |
| --- | --- | --- | --- |
| 能源管理 | [案例5 · 储能变流系统](equipment/E5-storage.webp) | 看变流与电池簇分流 | 布局3 + 配色3 |
| 半导体 | [案例6 · 晶圆清洗单元](equipment/E6-wafer.webp) | 查单片晶圆与腔室交接 | 布局2 + 配色2 |
| 晶体检测 | [案例7 · 光学晶体面扫](equipment/E7-crystal.webp) | 核对扫描视场和放大图 | 布局3 + 配色3 |
| 锂电制造 | [案例8 · 极片涂布线](equipment/E8-coating.webp) | 沿箔材对齐涂布、烘干和测量 | 布局1 + 配色1 |
| 灌装包装 | [案例9 · 旋转式灌装机](equipment/E9-filling.webp) | 按阀号查看瓶流和灌装量 | 布局2 + 配色2 |
| 塑料加工 | [案例10 · 管材挤出线](equipment/E10-extrusion.webp) | 对照管材截面与定长进度 | 布局1 + 配色1 |
| 汽车零部件 | [案例11 · 轴承压装单元](equipment/E11-press.webp) | 按工件对比双工位力位移曲线 | 布局4 + 配色2 |
| 食品饮料 | [案例12 · 饮料配料系统](equipment/E12-blending.webp) | 区分原料计量、罐内循环和出料 | 布局3 + 配色1 |
| 电子制造 | [案例13 · 电路板回流焊](equipment/E13-reflow.webp) | 沿板件查看加热与冷却温区 | 布局1 + 配色3 |

各案例的读图方法、工艺关系与数据说明见[设备工艺 HMI 参考](equipment/README.md)。双端项目可直接查[大屏与触屏项目对照](pairs.md)。

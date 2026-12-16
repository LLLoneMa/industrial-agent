# 大屏与触屏 HMI 项目对照

按同一行选取两张参考图。大屏用于远距离看全局，触屏用于定位工位、切换对象和核对记录。两端各自使用原有编号。

[打开本地对照页](pairs.html) · [触屏布局与配色](README.md) · [大屏布局与配色](large-screen/README.md)

## 设备工艺

| 监测大屏 | 触屏工艺总览 | 两端核对项 |
| --- | --- | --- |
| [大屏10 · 供配电能流](large-screen/S10-distribution.webp) | [案例23 · 车间供配电](equipment/E23-distribution.webp) | F02 · 284 kW |
| [大屏11 · 注塑工序能耗](large-screen/S11-machine-energy.webp) | [案例24 · 注塑成型单元](equipment/E24-injection.webp) | 第 1,201 模 · 保压 |
| [大屏12 · 晶圆清洗转运](large-screen/S12-wafer-transfer.webp) | [案例25 · 整篮晶圆清洗](equipment/E25-basket.webp) | C-07 · 二级漂洗 |
| [大屏13 · 光刻图形转移](large-screen/S13-lithography.webp) | [案例26 · 光刻涂显单元](equipment/E26-resist.webp) | W-08 · 显影中 |
| [大屏14 · 晶体光学检测](large-screen/S14-crystal.webp) | [案例27 · 晶体双路取像](equipment/E27-optics.webp) | 样品 024 · 2 / 6 张 |
| [大屏15 · 芯片测试分选](large-screen/S15-sorting.webp) | [案例28 · 芯片测试分选](equipment/E28-retest.webp) | IC-0913 · 待复测 12 颗 |
| [大屏16 · 半导体视觉检测](large-screen/S16-belt-inspection.webp) | [案例29 · 半导体检测环线](equipment/E29-belt-vision.webp) | IC-048 · 焊球 C3 · 直径 420 μm、高度 312 μm |

[查看七张配套触屏的工艺说明](equipment/README.md#配套工艺总览) · [查看七张大屏的流程和配色](large-screen/equipment.md)

在[大屏16与案例29的本地对照页](pairs.html#screen-16)中，两端的工艺图可以独立切换 2D、2.5D 和 3D。默认左侧显示写实近景，右侧显示平面路径。下拉菜单只改变画法，两处相机与同件检测记录保持一致。[直接查看六张图](gallery.md#同一工艺的三种画法)。

## 园区与运营

| 监测大屏 | 触屏工艺总览 | 两端核对项 |
| --- | --- | --- |
| [大屏1 · 园区能碳监测](large-screen/S1-campus.png) | [案例14 · 园区馈线监测](operations/E14-feeders.webp) | L3 · 710 kW |
| [大屏2 · 商圈运营](large-screen/S2-district.webp) | [案例15 · 车库进出与计位](operations/E15-parking.webp) | 912 / 1,200 个 |
| [大屏3 · 校园设施巡检](large-screen/S3-campus-ops.webp) | [案例16 · 场馆照明巡检](operations/E16-lighting.webp) | L-04 · 离线 |
| [大屏4 · 流域雨情](large-screen/S4-basin.webp) | [案例17 · 雨量采集站](operations/E17-rainfall.webp) | 高桥 · 62 mm |
| [大屏5 · 区域能源调度](large-screen/S5-regional.webp) | [案例18 · 分区电量汇集](operations/E18-metering.webp) | 江湾 · 324 MWh |
| [大屏6 · 城市供水调度](large-screen/S6-water.webp) | [案例19 · 滨河供水管网](operations/E19-pipeline.webp) | P-03 · 0.28 MPa |
| [大屏7 · 农场生产总览](large-screen/S7-farm.webp) | [案例20 · 水肥混配单元](operations/E20-fertigation.webp) | EC 1.8 mS/cm · pH 6.2 |
| [大屏8 · 温室环境对比](large-screen/S8-houses.webp) | [案例21 · 温室墒情采集](operations/E21-moisture.webp) | G03 · 22.4% |
| [大屏9 · 农事作业进度](large-screen/S9-schedule.webp) | [案例22 · 轮灌作业跟踪](operations/E22-irrigation.webp) | G06 · 11:00 截止 |

[查看九张现场触屏的取图说明](operations/README.md) · [查看九张大屏的布局与配色](large-screen/README.md#园区与运营)

## 取图方法

- 只做一端时，打开对应列的原图。跨端设计时，先核对对象编号、时间、单位、当前工步和统计范围，再分别确定布局、字号和配色。
- [大屏12与案例25](pairs.html#screen-12)默认展示透明双槽写实版，触屏可切换双槽插画和六工位流程。三张图使用同一载篮号，便于比较当前槽、剩余时间和下一站。[案例6](equipment/E6-wafer.webp)另示单片转运，适用工艺不同。
- 园区与运营大屏覆盖范围较大。配套触屏选取其中一项现场任务，例如由商圈停车数据展开车库计位。新增的局部结构和工艺路径均为示意。
- 在代码托管页面可直接点表格中的图片链接。需要切换项目或放大对照时，将 `references/hmi/` 整个目录保留在本地，用浏览器打开 `pairs.html`。地址末尾可加 `#screen-12` 或 `#case-25` 直达同一组。

图中使用演示数据。设备数量、拓扑、状态与告警逻辑以实际项目资料和接口为准。

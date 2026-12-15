# 园区与运营 HMI 参考

[现场触屏总览](overview.webp) · [大屏与触屏项目对照](../pairs.md) · [布局和配色](../README.md) · [设备工艺参考](../equipment/README.md)

先选现场任务，再找对应画面。大屏按园区或区域汇总，触屏聚焦一条馈线、一段采集流程或一组设备。每个项目共用可核对的对象与读数，新增的计位、采集、计量和水肥管路只作工艺示意。

[![案例14 至案例22，覆盖园区馈线、停车、巡检、雨情、计量、供水和农业](overview.webp)](overview.webp)

| 触屏工艺总览 | 布局与配色 | 配套大屏 | 从大屏追踪到现场 |
| --- | --- | --- | --- |
| [案例14 · 园区馈线监测](E14-feeders.webp) | 布局3 + 配色3 | [大屏1 · 园区能碳监测](../large-screen/S1-campus.png) | 3 号厂房负荷超限 |
| [案例15 · 车库进出与计位](E15-parking.webp) | 布局4 + 配色2 | [大屏2 · 商圈运营](../large-screen/S2-district.webp) | 地下车库占用率 76% |
| [案例16 · 场馆照明巡检](E16-lighting.webp) | 布局3 + 配色3 | [大屏3 · 校园设施巡检](../large-screen/S3-campus-ops.webp) | 工单 WO-0913-042 |
| [案例17 · 雨量采集站](E17-rainfall.webp) | 布局1 + 配色1 | [大屏4 · 流域雨情](../large-screen/S4-basin.webp) | 高桥站近 24 h 累计 62 mm |
| [案例18 · 分区电量汇集](E18-metering.webp) | 布局2 + 配色3 | [大屏5 · 区域能源调度](../large-screen/S5-regional.webp) | 江湾比昨日同期多 22 MWh |
| [案例19 · 滨河供水管网](E19-pipeline.webp) | 布局3 + 配色1 | [大屏6 · 城市供水调度](../large-screen/S6-water.webp) | 滨河区入口 202 m³/h |
| [案例20 · 水肥混配单元](E20-fertigation.webp) | 布局2 + 配色2 | [大屏7 · 农场生产总览](../large-screen/S7-farm.webp) | 水肥房 10:28 采样 |
| [案例21 · 温室墒情采集](E21-moisture.webp) | 布局4 + 配色1 | [大屏8 · 温室环境对比](../large-screen/S8-houses.webp) | G03 较同组中位数低 4.7 个百分点 |
| [案例22 · 轮灌作业跟踪](E22-irrigation.webp) | 布局1 + 配色1 | [大屏9 · 农事作业进度](../large-screen/S9-schedule.webp) | 二组负责 G06 灌溉 |

每张图均按 1280 × 720 触屏设计，输出为 1920 × 1080。工艺图约占主工作区的三分之二，随工位密度调整。按[全局变量样板](../index.css)核对字号及热区。界面为静态参考，图中的运行状态、告警、读数与流向均为演示数据。

## 园区设施

### 案例14 · 园区馈线监测

从负荷查馈线，再从温度预警查储能柜。L3 的告警和 BESS-02 的预警各有独立对象和阈值。

[![园区馈线监测触屏，L3 · 710 kW，告警追踪](E14-feeders.webp)](E14-feeders.webp)

[大屏1 · 园区能碳监测](../large-screen/S1-campus.png) · [大屏布局与配色](../large-screen/S1-guide.png) · [两端对照](../pairs.html#screen-1)

### 案例15 · 车库进出与计位

取商圈停车资源作为现场任务。两条车道分别展示车辆入场、出场后的计数方向，下方用分段色条表示车位占用情况。

[![车库进出与计位触屏，912 / 1,200 个，车位计数](E15-parking.webp)](E15-parking.webp)

[大屏2 · 商圈运营](../large-screen/S2-district.webp) · [大屏布局与配色](../large-screen/S2-guide.webp) · [两端对照](../pairs.html#screen-2)

### 案例16 · 场馆照明巡检

控制器 L-04 在 19:32:16 后失去通信。总览保留最后通信时间和工单进度，灯组状态保持未知。

[![场馆照明巡检触屏，L-04 · 离线，照明巡检](E16-lighting.webp)](E16-lighting.webp)

[大屏3 · 校园设施巡检](../large-screen/S3-campus-ops.webp) · [大屏布局与配色](../large-screen/S3-guide.webp) · [两端对照](../pairs.html#screen-3)

## 采集与调度

### 案例17 · 雨量采集站

现场侧用翻斗计量示意采集过程。每 60 min 采样，图中按 3 h 汇总，横轴标记时段结束时间。

[![雨量采集站触屏，高桥 · 62 mm，雨量采集](E17-rainfall.webp)](E17-rainfall.webp)

[大屏4 · 流域雨情](../large-screen/S4-basin.webp) · [大屏布局与配色](../large-screen/S4-guide.webp) · [两端对照](../pairs.html#screen-4)

### 案例18 · 分区电量汇集

分区地图在各区标注累计电量，右侧列出选中区域的同期值。比较今日与昨日同期用电量时用 MWh，全区当前负荷单列为 68.2 MW。

[![分区电量汇集触屏，江湾 · 324 MWh，分区计量](E18-metering.webp)](E18-metering.webp)

[大屏5 · 区域能源调度](../large-screen/S5-regional.webp) · [大屏布局与配色](../large-screen/S5-guide.webp) · [两端对照](../pairs.html#screen-5)

### 案例19 · 滨河供水管网

在管网上定位 P-03，保留 0.28 MPa 和入口流量两条曲线。切换其他测点时仅展示已提供的对应读数。

[![滨河供水管网触屏，P-03 · 0.28 MPa，管网巡检](E19-pipeline.webp)](E19-pipeline.webp)

[大屏6 · 城市供水调度](../large-screen/S6-water.webp) · [大屏布局与配色](../large-screen/S6-guide.webp) · [两端对照](../pairs.html#screen-6)

## 农业生产

大屏7 至大屏9共用一组农场数据。案例20看水肥房，案例21看温室探头，案例22查班组任务。用水量是全园累计值，不能直接归到某座温室。

### 案例20 · 水肥混配单元

选择混配罐，沿清水和肥液的汇合位置向右追踪到灌溉支路。EC、pH 属于水肥房，全园用水量单列。

[![水肥混配单元触屏，EC 1.8 mS/cm · pH 6.2，水肥输送](E20-fertigation.webp)](E20-fertigation.webp)

[大屏7 · 农场生产总览](../large-screen/S7-farm.webp) · [大屏布局与配色](../large-screen/S7-guide.webp) · [两端对照](../pairs.html#screen-7)

### 案例21 · 温室墒情采集

四座温室的探头按 20 cm、40 cm 对齐。G04 延迟，20 cm 中位数 27.1% 只取其余三个有效测点。

[![温室墒情采集触屏，G03 · 22.4%，墒情比较](E21-moisture.webp)](E21-moisture.webp)

[大屏8 · 温室环境对比](../large-screen/S8-houses.webp) · [大屏布局与配色](../large-screen/S8-guide.webp) · [两端对照](../pairs.html#screen-8)

### 案例22 · 轮灌作业跟踪

用供水和滴灌路径解释当前任务，按班组与计划截止时间组织明细。四个任务入口仅覆盖六项进行中作业的一部分。

[![轮灌作业跟踪触屏，G06 · 11:00 截止，轮灌作业](E22-irrigation.webp)](E22-irrigation.webp)

[大屏9 · 农事作业进度](../large-screen/S9-schedule.webp) · [大屏布局与配色](../large-screen/S9-guide.webp) · [两端对照](../pairs.html#screen-9)

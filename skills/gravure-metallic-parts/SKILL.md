---
name: gravure-metallic-parts
description: 复用 webHMITT 凹版印刷机总览的金属光泽原版 GLB。当用户要做和参考图一模一样的收放卷、卷轴、印刷双辊、走料带或八色整线时使用。
---

# 复用凹印机金属部件

从本技能的 `assets/` 复制对应 GLB 到目标项目的模型目录，直接加载网格。默认姿态是停机、弧形箭头、两端双轴。固定模型版式为放卷 → PU1 至 PU8 → 收卷。页面文字、运行状态、选中框和背景属于宿主界面。

| 需要的对象 | 资产 | 装配位置 |
| --- | --- | --- |
| 八色整线 | [gravure-line.glb](assets/gravure-line.glb) | 含两端卷架、八组双辊与墨槽、完整走料带、原正交参考相机 |
| 放卷架或收卷架 | [dual-shaft-winder.glb](assets/dual-shaft-winder.glb) | 一套双轴、双立柱和底座。两端共用这一造型，均让端面朝 +Z |
| 单个工作卷、备用卷 | [working-reel.glb](assets/working-reel.glb)、[standby-reel.glb](assets/standby-reel.glb) | 原点在轴心。装回卷架时轴心 Y 分别为 2.36、0.85 |
| 一个印刷色组 | [print-unit.glb](assets/print-unit.glb) | 上下双辊、立柱、底座和含青色墨液的墨槽 |
| 单个上辊、下辊 | [upper-print-roller.glb](assets/upper-print-roller.glb)、[lower-print-roller.glb](assets/lower-print-roller.glb) | 原点在轴心。装回色组时轴心 Y 分别为 2.25、1.25 |
| 八组走料带 | [web.glb](assets/web.glb) | 含双侧边和 16 个方向箭头。保留整线坐标，与八组原布局直接对齐 |

各文件自带材质。整线中 `unwinder`、`rewinder`、`PU1` 至 `PU8` 和 `web` 可单独寻址，辊件名形如 `PU1_upper`。复用独立卷架时，单件里的来源 ID 是 `unwinder`；用作收卷端且要接交互时，按目标实例映射为 `rewinder`。只改墨色时，先克隆对应的 `PU1_ink` 材质，避免修改其他实例。原模型比例采用 Y 向上、Z 为辊轴、X 为走料方向；单个工位的 X 原点在底座中心，八色整线工位间距为 2.28。

## Three.js 中复现截图的观感

原版使用 Three.js 0.178.0。将 [metallic-view.mjs](assets/metallic-view.mjs) 一起复制到项目源码。它包含原版室内反射、两块柔光板、阴影、曝光和正交取景。保持 canvas 宽高由宿主布局决定。八色整线可用约 4.5∶1 的浅色设备区。

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setupGravureView } from './metallic-view.mjs';

// canvas 由宿主创建，modelUrl 指向所选 GLB 的实际资源地址。
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
const scene = new THREE.Scene();
const { scene: model } = await new GLTFLoader().loadAsync(modelUrl);
const view = setupGravureView(renderer, scene, model);
function draw() {
  view.fit(canvas.clientWidth, canvas.clientHeight);
  renderer.render(scene, view.camera);
}
draw();
const observer = new ResizeObserver(draw);
observer.observe(canvas);
```

销毁视图时断开 observer，调用 `view.dispose()` 并释放宿主持有的模型和 renderer。已有共享场景要沿用其光照时，可单独调用 `applyGravureMeshSettings(model)` 恢复阴影和透明箭头的绘制顺序。其他查看器的反射环境与色调映射会影响金属亮度。

需要显示运行状态时，从宿主接入状态与运动。辊面方向标节点以 `_marks` 结尾，原点在辊轴上，保留 `userData.direction` 和 `userData.active`。八组料带的箭头为 `flow_1` 至 `flow_16`。默认 GLB 固定为截图时的静态造型。

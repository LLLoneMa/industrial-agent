---
name: registration-monitor-ui
description: 生成凹版印刷机套准监测／套准检测工作台。适用于复用当前偏差色组卡、纵横向十字图、原位微调、历史曲线、偏差统计及检测与锁标往返的布局和操作方式。
---

# 凹版印刷机套准监测工作台

客户要求创建套准检测界面时，使用技能自带的 [Vue 工程模板](assets/starter)。[初始监测界面](references/current-deviation.png) 展示八色设备停止时的布局。[布局与操作约定](references/interaction.md) 用于移植、评审或适配客户自己的 UI 框架。

## 生成独立工程

在客户选定的工程父目录中运行。将第一行的脚本路径替换为已安装技能中生成器的实际路径，第二个参数是要创建的新工程目录。

```sh
node "/path/to/registration-monitor-ui/scripts/create-project.mjs" ./customer-registration
cd ./customer-registration
npm ci
npm run dev
```

打开终端给出的本地地址，默认进入 `/#/registration`。模板使用 Vue 3、Vue Router、Element Plus、ECharts 和 Vite，自带锁文件；推荐 Node 22。交付前执行 `npm run build` 做类型检查和生产构建，`npm run preview` 可查看构建结果。

## 在客户项目里复用

- 原样复现时保留 [RegistrationMonitor.vue](assets/starter/src/components/RegistrationMonitor.vue) 及其子组件，按模板装载主题、Element Plus 样式和路由。已有 HMI 外壳时嵌入监测区，复用客户自己的登录和导航。
- 设备名、独立演示的机型默认值和统计功能开关在 [monitor-config.ts](assets/starter/src/monitor-config.ts)。版式以 1920 × 1080 为基准按比例缩放；设备配置决定可见色组，配方决定参与组和基准组。
- [workbench.ts](assets/starter/src/stores/workbench.ts) 是本地 Mock 适配器。独立示例每 500 ms 更新，演示场景可切换停止、运行、超限和通信中断。版修通过请求状态、累计值与执行读回展示。设备接入时由客户适配器提供采样时间、单位、数据质量、角色权限、控制源、锁标状态与原请求读回。
- 模板内置监测页和检测与锁标页。外围的登录、总览、张力、报警等由客户宿主承接。宿主监听可取消的 `registration-monitor:navigate` 事件，从 `event.detail` 读取 `destination` 和 `origin`，调用 `preventDefault()` 后执行自己的导航；独立示例显示对应入口和返回按钮。
- 中文客户可直接使用默认首屏。配方、工艺色与状态均由数据驱动，客户指定其他机型、公差或权限时替换相应配置和数据。保留纵横坐标映射、卡片顺序、按对象开放的操作以及每个页签各自的选择。

### 宿主发布机型

整机总览和套准监测使用同一个启动接口。宿主将同一份已发布机型写入每个模板所在文档的 `window`，再加载该模板的入口模块。嵌入 iframe 时，把赋值放在子文档的启动代码中。下面的例子表示十四色、单轴放卷、双轴收卷。

```html
<script>
  window.gravureMachineStructure = { units: 14, unwind: 1, rewind: 2 };
</script>
```

三个字段均为必填数字。`units` 只接受 3 至 14 的整数，`unwind` 和 `rewind` 各自只接受 1 或 2。独立使用时省略整个属性，默认八色、双轴放收卷。传入非法值时模板显示配置错误并停止启动。发布新机型后，宿主重新装载两个模板，并在各自入口执行前再次注入新值。仅改写已运行页面上的属性不会切换机型。

当前偏差、历史、检测与锁标和本地模拟采样都按已发布的工位数生成 `PU1` 至 `PU{units}`。编号与机序一致。默认配方以 PU1 为基准，PU2、PU3 为参与跟随组，其余已安装工位显示未参与。切换模拟场景只更新运行反馈。

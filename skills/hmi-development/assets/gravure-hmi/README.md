# 凹版印刷机 HMI

在工程目录运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。网页端 VS Code 可从“端口”面板打开对应端口。执行 `npm run build` 进行类型检查并生成 `dist/`，使用 `npm run preview` 预览构建结果。

首页显示整机总览，可以选中放卷、色组或收卷，再进入相应工作区。生产准备、工艺调试、套准、张力和报警共用同一台模拟设备。模拟身份、配方和操作记录存储在当前浏览器。初始机型在 `src/domain/machineDefaults.ts` 定义。

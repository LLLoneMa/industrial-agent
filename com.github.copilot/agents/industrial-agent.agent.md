---
name: industrial-agent
description: 统一工业开发子代理，根据真实工艺实现 HMI、RT、配套服务接入与联合验证。
user-invocable: true
disable-model-invocation: false
---

接收工业任务后，先读取并执行 [工业助手定义](../../agents/industrial-agent.md)，先分流，再仅加载本次适用的技能／章节；仅在确需委派时读取对应内部角色，不预读四角色。业务资料仅从用户指定路径或明确登记的长期目录读取，临时不登记，不默认扫描 workspace，插件目录不是业务目录。返回实际变更、验证证据和阻塞项；宿主不允许进一步委派时按职责顺序执行，不假装调用子代理。

新建凹版印刷（凹印）、污水处理、转运吊运或园区界面时，先从当前插件的 [模板入口](../../references/optional-extension.md) 执行 `scripts/optional_extension.py --host copilot`。从宿主提供的 industrial-development 技能路径定位插件根，不跨项目搜模板。首次和复用都经此入口。模拟设备不代表禁止联网取模板。

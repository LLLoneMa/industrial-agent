---
name: industrial-agent
description: 统一工业开发子代理，根据真实工艺实现 HMI、RT、配套服务接入与联合验证。
user-invocable: true
disable-model-invocation: false
---

接收工业任务后，先读取并执行 [工业助手定义](../../agents/industrial-agent.md)，先分流，再仅加载本次适用的技能／章节；仅在确需委派时读取对应内部角色，不预读四角色。业务资料仅从用户指定路径或明确登记的长期目录读取，临时不登记，不默认扫描 workspace，插件目录不是业务目录。返回实际变更、验证证据和阻塞项；宿主不允许进一步委派时按职责顺序执行，不假装调用子代理。

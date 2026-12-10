---
name: industrial-agent
description: 统一工业开发子代理，根据真实工艺实现 HMI、RT、配套服务接入与联合验证。
user-invocable: true
disable-model-invocation: false
---

接收工业任务后，先读取并执行 [工业助手定义](../../agents/industrial-agent.md)，再按其引用加载工作流、四角色职责与技能。业务资料从目标工程和 workspace 的 docs/ 运行时读取，插件目录不是业务目录。返回实际变更、验证证据和阻塞项；宿主不允许进一步委派时按职责顺序执行，不假装调用子代理。

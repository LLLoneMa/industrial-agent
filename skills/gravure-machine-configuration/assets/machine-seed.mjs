// 客户首次配置只需修改此对象。示例：6 色、两端单轴时使用
// structure: { units: 6, unwind: 1, rewind: 1 }, bindings: { registration: 'PU6' }。
// revision 为正整数，引用须在 PU1～PUn 内。已有本地运行版本优先。
export const MACHINE_SEED = {
  revision: 1,
  structure: { units: 8, unwind: 2, rewind: 2 },
  bindings: { registration: 'PU8' },
};

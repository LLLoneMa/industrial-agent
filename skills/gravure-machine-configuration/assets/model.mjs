import { MACHINE_SEED } from './machine-seed.mjs';

export function initialRuntime() {
  return { revision: MACHINE_SEED.revision, ...copyConfig(validateRuntime(MACHINE_SEED)) };
}

export function copyConfig({ structure, bindings }) {
  return { structure: { ...structure }, bindings: { ...bindings } };
}

export function validUnitCount(units) {
  return Number.isInteger(units) && units >= 3 && units <= 14;
}

export function unitIds(units) {
  if (!validUnitCount(units)) return [];
  return Array.from({ length: units }, (_, i) => 'PU' + (i + 1));
}

export function structureIssues(config) {
  const issues = [];
  if (!validUnitCount(config?.structure?.units)) issues.push('色组数量须为 3–14 的整数');
  if (![1, 2].includes(config?.structure?.unwind)) issues.push('放卷轴数须为单轴或双轴');
  if (![1, 2].includes(config?.structure?.rewind)) issues.push('收卷轴数须为单轴或双轴');
  return issues;
}

export function referenceIssue(config) {
  const id = config?.bindings?.registration;
  if (!unitIds(config?.structure?.units).includes(id)) {
    return '套准监测对象 ' + (typeof id === 'string' ? id : '（空）') + ' 不在当前结构中，请手动选择已安装的 PU。';
  }
  return '';
}

export function validateRuntime(runtime) {
  if (!Number.isSafeInteger(runtime?.revision) || runtime.revision < 1 ||
      structureIssues(runtime).length || referenceIssue(runtime)) {
    throw new Error('已发布配置无效，请检查本地运行记录。');
  }
  return runtime;
}

export function demoSamples(runtime) {
  return unitIds(runtime.structure.units).map((id, i) => ({
    id,
    longitudinal: (Math.sin(i) * 0.06).toFixed(3),
    lateral: (Math.cos(i) * 0.05).toFixed(3),
  }));
}

export function sameConfig(left, right) {
  return left.structure.units === right.structure.units &&
    left.structure.unwind === right.structure.unwind &&
    left.structure.rewind === right.structure.rewind &&
    left.bindings.registration === right.bindings.registration;
}

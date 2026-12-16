// Local adapter for the portable example. Only the monitor and its detection route consume it.
import { computed, markRaw, reactive, shallowRef } from 'vue';
import { MockMachineAdapter, type Scenario } from '../domain/machine';
import { MockProcessRuntime, type CorrectionDirection, type DetectionWindow } from '../domain/process';
import { processMeasurements, selectedSignalFrames, recipeProcess, type EngineeringCommand } from '../domain/processEngineering';
import { DeviationStatisticsService } from '../services/deviationStatistics';
import { statisticsRules, type StatisticsOptions, type StatisticsPreview } from '../domain/deviationStatistics';
import { monitorConfig } from '../monitor-config';

const structure = { units: monitorConfig.units, unwind: monitorConfig.unwind, rewind: monitorConfig.rewind };
const identity = { id: 'demo-admin', name: '演示管理员', role: 'admin' as const, active: true, generation: 1, source: 'mock' as const };
const machine = new MockMachineAdapter();
const process = markRaw(new MockProcessRuntime());
process.setCapabilities(structure.unwind, structure.rewind);
const state = shallowRef(process.read());
process.subscribe(value => { state.value = value; });
const scenario = shallowRef<Scenario>('stopped');
function sourceFrame() {
  const frame = machine.snapshot(structure);
  if (scenario.value === 'stopped') {
    for (const unit of frame.units) {
      unit.deviation = null;
      unit.horizontalDeviation = null;
    }
  }
  return frame;
}
const raw = shallowRef(sourceFrame());
for (const id of ['PU2', 'PU3']) process.setAutomatic(id, false, raw.value);
const snapshot = computed(() => {
  const s = state.value;
  return s.appliedRecipe ? processMeasurements(raw.value, s.appliedRecipe, s.correctionValues,
    selectedSignalFrames(s), s.windows, s.engineering.qualityOverrides) : raw.value;
});
const rules = () => statisticsRules(state.value, structure.units);
const storagePrefix = 'registration-monitor-demo:';
const storage = {
  getItem: (key: string) => localStorage.getItem(storagePrefix + key),
  setItem: (key: string, value: string) => localStorage.setItem(storagePrefix + key, value),
};
const statistics = new DeviationStatisticsService(storage, monitorConfig.deviceId,
  () => ({ identity, rules: rules(), snapshot: snapshot.value }));
const deviationStatistics = shallowRef(statistics.read());
const statisticsError = shallowRef(statistics.error());
function readStatistics() {
  deviationStatistics.value = statistics.read();
  statisticsError.value = statistics.error();
}
export function tick() {
  machine.advance();
  raw.value = sourceFrame();
  process.advance(raw.value);
  statistics.ingest(snapshot.value, rules(), Date.now(), state.value);
  readStatistics();
}
export function setScenario(next: Scenario) {
  machine.scenario = next;
  scenario.value = next;
  tick();
}
function processDeviation(unitId: string, reference: string, horizontal = false) {
  const s = state.value;
  const recipe = s.appliedRecipe;
  if (!recipe || unitId === reference || ![unitId, reference].every(id => recipe.units.includes(id))) return null;
  const fields = recipeProcess(recipe);
  const units = { ...fields.units, [unitId]: { ...fields.units[unitId], follow: 'custom' as const,
    reference, horizontalReference: reference, overprint: 'normal' as const } };
  const result = processMeasurements(raw.value, { ...recipe, process: { ...fields, units } },
    s.correctionValues, selectedSignalFrames(s), s.windows, s.engineering.qualityOverrides);
  return result.units.find(unit => unit.id === unitId)?.[horizontal ? 'horizontalDeviation' : 'deviation'] ?? null;
}
const store = reactive({
  identity, scenario, snapshot, process, processState: state, deviationStatistics, statisticsError,
  activeConfig: { structure, statistics: monitorConfig.statistics }, runtimeConfig: { structure },
  preview: false, pending: false, unresolved: false, canEngineer: true, processOperationBlockReason: '',
  permissionBlockReason: (_permission: string) => '当前身份没有工艺操作权限',
  settingsState: { effective: { 'source.adjust': 'hmi' }, requests: [] as {status: string}[] },
  demoOutcomes: { correction: 'success' as const },
  startProcessCorrection: (id: string, dir: CorrectionDirection, step: number, outcome: 'success' | 'reject' | 'timeout') =>
    process.startCorrection(id, dir, step, raw.value, outcome),
  processCorrectionBlockReason: (id: string, dir: CorrectionDirection, step: number, jog: boolean) => {
    void state.value;
    return process.correctionBlockReason(id, dir, step, raw.value, jog);
  },
  reconcileProcessCorrection: (id: string) => process.reconcileCorrection(id, raw.value),
  setProcessAutomatic: (id: string, enabled: boolean) => process.setAutomatic(id, enabled, raw.value),
  processAction: (command: EngineeringCommand) => process.execute(command, raw.value, identity),
  processDeviation,
  editProcessWindow: (window: DetectionWindow) => process.setWindowDraft(window),
  applyProcessWindow: (id: string) => process.setWindow(process.draftWindow(id), raw.value),
  cancelProcessWindow: (id: string) => process.cancelWindow(id),
  deleteProcessWindow: (id: string) => process.deleteWindow(id, raw.value),
  freezeProcessWindow: (id: string, frozen: boolean) => process.setWindowFrozen(id, frozen),
  startProcessLockSearch: (id: string) => process.startLockSearch(id, raw.value),
  confirmProcessLock: (id: string) => process.confirmLock(id, raw.value),
  reconcileProcessLock: (id: string) => process.reconcileLock(id, raw.value),
  previewStatistics: (keys: string[]) => statistics.preview(keys),
  resetStatistics: (preview: StatisticsPreview) => { statistics.reset(preview); readStatistics(); },
  configureStatistics: (preview: StatisticsPreview, options: StatisticsOptions) => { statistics.configure(preview, options); readStatistics(); },
  reloadStatistics: () => { statistics.reload(); readStatistics(); },
});
export const useWorkbench = () => store;

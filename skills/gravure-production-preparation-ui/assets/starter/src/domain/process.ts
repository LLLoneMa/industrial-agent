import { firstRecipeUnits } from './machineDefaults';
import { jointSignal, signalY } from './jointSignal';
import { recordId } from './recordId';
import { defaultWorkflow, exportWorkflow, validateWorkflow, phaseRequirementMet, type WorkflowConfig, type WorkflowScenario } from './workflow';
import {
  engineeringDefaults,
  validateQuality,
  selectedSignalFrame,
  selectedSignalFrames,
  recipeProcess,
  validateProcess,
  validateCurve,
  taperTarget,
  processMeasurements,
  range,
  type RecipeProcess,
  type EngineeringState,
  type EngineeringCommand,
  type EyeChannel,
} from './processEngineering';
import type { Snapshot } from './machine';

export type ProcessOutcome = 'success' | 'no-result' | 'timeout' | 'timeout-applied';
export type LockMarkStatus =
  'idle' | 'searching' | 'candidate' | 'locked' | 'no-result' | 'unknown' | 'cancelled';
export type PreRegisterMode = 'A' | 'B';
export type PreRegisterOutcome = 'success' | 'partial' | 'interrupted' | 'timeout';
export type CorrectionDirection =
  'vertical-plus' | 'vertical-minus' | 'horizontal-plus' | 'horizontal-minus';
export type CorrectionOutcome = 'success' | 'reject' | 'timeout';
export type PreparationStatus = 'idle' | 'blocked' | 'preparing' | 'ready' | 'unknown';

export interface Recipe {
  tensions?: Partial<Record<import("./preparation").TensionId, number>>;
  preparation?: import("./preparation").PreparationMetadata;
  confirmed?: boolean;
  id: string;
  name: string;
  material: string;
  units: string[];
  version: number;
  code?: string;
  thickness?: number;
  speed?: number;
  notes?: string;
  group?: string;
  process?: RecipeProcess;
  width?: number;
  circumference?: number;
}
export interface RecipeQuery {
  text?: string;
  group?: string;
  page?: number;
  pageSize?: number;
  exact?: boolean;
  caseSensitive?: boolean;
}
export interface RecipePage {
  items: Recipe[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
}
export interface RecipeDiff {
  id: string;
  fields: Array<{ field: string; before: unknown; after: unknown }>;
  compatible: boolean;
}
export type SignalQuality = 'valid' | 'weak' | 'incomplete' | 'invalid' | 'stale';
export interface SignalFrame {
  acquisitionId?: string;
  jointValid?: boolean;
  jointReason?: string;
  receivedAt?: number;
  recovering?: boolean;
  origin?: 'synthetic' | 'injected';
  marks?: Array<{ position: number; shape: 'line' | 'triangle'; order: number; angle: number }>;
  channel?: EyeChannel;
  fault?: 'eye' | 'zero';
  unitId: string;
  samples: number[];
  quality: SignalQuality;
  startedAt: number;
  sampleIntervalMs: number;
  sequence: number;
}

export interface DetectionWindow {
  unitId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  applied: boolean;
}
export interface WindowResult {
  unitId: string;
  validSamples: number;
  totalSamples: number;
  appliedAt?: number;
  quality: 'valid' | 'empty' | 'frozen';
}

export interface LockMarkState {
  legacySingleEye?: boolean;
  operator?: { id: string; name: string };
  unitId: string;
  status: LockMarkStatus;
  updatedAt: number;
  reason?: string;
  evidence?: 'applied' | 'not-applied' | 'none';
}
export interface PhaseRecord {
  unitId: string;
  rollerId: string;
  recipeId: string;
  recipeVersion?: number;
  source: 'mock-phase';
  unit: 'mm';
  quality: 'valid';
  current: number;
  saved: number;
  compensation: number;
  updatedAt: number;
}
export interface PreRegisterJob {
  operator?: { id: string; name: string };
  id: string;
  mode: PreRegisterMode;
  recipeId: string;
  recipeVersion: number;
  status: 'idle' | 'running' | 'completed' | 'partial' | 'interrupted' | 'unknown' | 'cancelled';
  progress: number;
  targets: string[];
  targetResults: Record<string, 'pending' | 'completed' | 'failed' | 'missing' | 'unknown'>;
  updatedAt: number;
  reason?: string;
}
export interface PhaseRestoreState {
  operator?: { id: string; name: string };
  unitId: string;
  status: 'pending' | 'completed' | 'unknown' | 'failed' | 'cancelled';
  updatedAt: number;
  reason?: string;
}
export interface CorrectionState {
  operator?: { id: string; name: string };
  id: string;
  unitId: string;
  direction: CorrectionDirection;
  step: number;
  status: 'pending' | 'completed' | 'rejected' | 'unknown' | 'cancelled';
  updatedAt: number;
  applied?: number;
  reason?: string;
}
export interface ReelState {
  id: 'unwinder' | 'rewinder';
  axis: 'A' | 'B';
  diameter: number;
  length: number;
  active: boolean;
  taperTension: number;
  updatedAt: number;
}
export interface ReelEvent {
  id: string;
  reelId: ReelState['id'];
  axis: 'A' | 'B';
  action: 'switch' | 'splice' | 'reset' | 'length-warning';
  at: number;
  detail: string;
  operator?: { id: string; name: string };
  previousLength?: number;
  scope?: 'axis' | 'total';
}
export interface PreparationState {
  status: PreparationStatus;
  steps: Record<string, 'pending' | 'completed' | 'blocked' | 'not-required'>;
  updatedAt: number;
  reason?: string;
}
export interface ProductionState {
  status: 'idle' | 'low-speed' | 'linking' | 'running' | 'unknown';
  updatedAt: number;
  reason?: string;
}

export interface CoatingSettings {
  mode: 'print' | 'soft' | 'hard';
  geometry: 'same' | 'different';
  circumference: number;
  coefficient: number;
  trim: number;
}
export interface AutomaticState {
  enabled: boolean;
  status: 'off' | 'tracking' | 'blocked';
  reason?: string;
}
export interface ProcessSnapshot {
  jointSignalVersion?: number;
  workflowScenario?: WorkflowScenario;
  phaseValues: Record<string, number>;
  engineering: EngineeringState;
  appliedRecipe?: Recipe;
  automatic: Record<string, AutomaticState>;
  coating: CoatingSettings & { response: number; status: 'idle' | 'running' | 'blocked' };

  recipes: Recipe[];
  activeRecipeId?: string;
  windows: DetectionWindow[];
  signals: Record<string, number[]>;
  windowResults: WindowResult[];
  windowDrafts: DetectionWindow[];
  frozenWindows: string[];
  locks: LockMarkState[];
  phases: PhaseRecord[];
  preRegister?: PreRegisterJob;
  phaseRestore?: PhaseRestoreState;
  corrections: CorrectionState[];
  reels: ReelState[];
  preparation: PreparationState;
  production: ProductionState;
  correctionValues: Record<string, { vertical: number; horizontal: number }>;
  signalFrames: Record<string, SignalFrame>;
  reelEvents: ReelEvent[];
}

export interface ProcessService {
  execute(command: EngineeringCommand, snapshot: Snapshot, operator?: { id: string; name: string }): void;
  setCapabilities(unwind: number, rewind: number): void;
  setWorkflow(config?: WorkflowConfig): void;
  setWorkflowScenario(scenario: WorkflowScenario, snapshot: Snapshot): void;
  setPhaseCompensation(unitId: string, value: number, snapshot: Snapshot): void;
  setAutomatic(unitId: string, enabled: boolean, snapshot: Snapshot): void;
  setCoating(settings: CoatingSettings, snapshot: Snapshot): void;
  stopProduction(): void;
  read(): ProcessSnapshot;
  subscribe(listener: (value: ProcessSnapshot) => void): () => void;
  saveRecipe(recipe: Omit<Recipe, 'version'>): Recipe;
  deleteRecipe(id: string): void;
  queryRecipes(query?: RecipeQuery): RecipePage;
  diffRecipe(id: string, candidate: Omit<Recipe, 'version'>): RecipeDiff;
  applyRecipe(id: string, snapshot: Snapshot): Recipe;
  reopenRecipe(id: string, snapshot: Snapshot): Recipe;
  isSignalPaused(unitId: string): boolean;
  setSignalPaused(unitId: string, paused: boolean): void;
  deleteWindow(unitId: string, snapshot: Snapshot): void;
  draftWindow(unitId: string): DetectionWindow;
  setWindow(window: DetectionWindow, snapshot: Snapshot): DetectionWindow;
  setWindowDraft(window: DetectionWindow): DetectionWindow;
  cancelWindow(unitId: string): DetectionWindow;
  setWindowFrozen(unitId: string, frozen: boolean): void;
  /** Partial observation/fault injection; normal dual-eye streams use setSignalAcquisition. */
  setSignalFrame(frame: Omit<SignalFrame, 'sequence'>): SignalFrame;
  setSignalAcquisition(upper: Omit<SignalFrame, 'sequence'>, lower: Omit<SignalFrame, 'sequence'>): void;
  readSignalFrame(unitId: string): SignalFrame | undefined;
  startLockSearch(unitId: string, snapshot: Snapshot, outcome?: ProcessOutcome): LockMarkState;
  confirmLock(unitId: string, snapshot: Snapshot): LockMarkState;
  reconcileLock(unitId: string, snapshot: Snapshot): LockMarkState;
  savePhase(unitId: string, snapshot: Snapshot): PhaseRecord;
  restorePhase(unitId: string, snapshot: Snapshot, outcome?: PreRegisterOutcome): PhaseRecord;
  startPreRegister(
    mode: PreRegisterMode,
    snapshot: Snapshot,
    outcome?: PreRegisterOutcome
  ): PreRegisterJob;
  reconcilePreRegister(snapshot: Snapshot): PreRegisterJob | undefined;
  reconcilePhaseRestore(snapshot: Snapshot): PhaseRestoreState | undefined;
  startCorrection(
    unitId: string,
    direction: CorrectionDirection,
    step: number,
    snapshot: Snapshot,
    outcome?: CorrectionOutcome
  ): CorrectionState;
  correctionBlockReason(
    unitId: string,
    direction: CorrectionDirection,
    step: number,
    snapshot: Snapshot,
    jog?: boolean
  ): string;
  reconcileCorrection(id: string, snapshot: Snapshot): CorrectionState;
  setReelDiameter(
    id: ReelState['id'],
    diameter: number,
    snapshot: Snapshot,
    axis?: 'A' | 'B'
  ): ReelState;
  switchReel(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot): ReelState;
  resetReelLength(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot, operator: { id: string; name: string }): ReelState;
  spliceReel(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot): ReelEvent;
  setTaperTension(
    id: ReelState['id'],
    axis: 'A' | 'B',
    value: number,
    snapshot: Snapshot
  ): ReelState;
  advanceReelLength(
    id: ReelState['id'],
    axis: 'A' | 'B',
    amount: number,
    snapshot: Snapshot
  ): ReelState;
  startPreparation(snapshot: Snapshot): PreparationState;
  productionBlockReason(stage: 'low-speed' | 'linking' | 'running', snapshot: Snapshot): string;
  pressBlockReason(engaged: boolean, snapshot: Snapshot): string;
  startProduction(stage: 'low-speed' | 'linking' | 'running', snapshot: Snapshot): ProductionState;
  adjustProductionSpeed(target: number, snapshot: Snapshot): void;
  advance(snapshot: Snapshot): void;
}

const clone = <T>(value: T): T => structuredClone(value);
const stepLabels: Record<string, string> = {
  recipe: '配方与设备匹配',
  phase: '相位恢复／预对版条件',
  mounting: '装版定点读回',
  secondPass: '二次印刷首遍基准',
  preregister: '预对版',
  tension: '张力',
  operations: '待处理操作',
  targets: '目标色组',
  lock: '锁标',
  press: '压辊投入',
};
const describeSteps = (keys: string[]) => keys.map((key) => stepLabels[key] ?? key).join('、');
const validWindow = (window: DetectionWindow) =>
  [window.x, window.y, window.width, window.height].every(Number.isFinite) &&
  window.x >= 0 &&
  window.y >= 0 &&
  window.width > 0 &&
  window.height > 0 &&
  window.x + window.width <= 1 &&
  window.y + window.height <= 1;

export class MockProcessRuntime implements ProcessService {
  private storage?: Pick<Storage, 'getItem' | 'setItem'>;
  private storageKey = 'gravure-workspace-demo:DEMO-001:process:v1';
  private axes = { unwinder: 2, rewinder: 2 };
  private state: ProcessSnapshot = {
    jointSignalVersion: 1,
    phaseValues: {},
    engineering: engineeringDefaults(),
    automatic: {},
    coating: {
      mode: 'print',
      geometry: 'same',
      circumference: 500,
      coefficient: 1,
      trim: 0,
      response: 0,
      status: 'idle',
    },
    recipes: [
      {
        id: 'recipe-standard',
        name: '标准膜料',
        material: 'PET 12μm',
        units: [...firstRecipeUnits],
        version: 1,
      },
      {
        id: 'recipe-paper',
        name: '纸基样张',
        material: '纸张 80g',
        units: ['PU1', 'PU2'],
        version: 1,
      },
    ],
    activeRecipeId: 'recipe-standard',
    windows: ['PU2', 'PU3'].map((unitId) => ({
      unitId,
      x: 0.2,
      y: 0,
      width: 0.6,
      height: 1,
      applied: true,
    })),
    signals: { PU2: [0.012, 0.015, 0.011, 0.014, 0.013, 0.016, 0.012, 0.014] },
    windowResults: [
      { unitId: 'PU2', validSamples: 8, totalSamples: 8, appliedAt: Date.now(), quality: 'valid' },
    ],
    windowDrafts: [{ unitId: 'PU2', x: 0.2, y: 0, width: 0.6, height: 1, applied: true }],
    frozenWindows: [],
    locks: [],
    phases: [],
    corrections: [],
    reels: [
      {
        id: 'unwinder',
        axis: 'A',
        diameter: 800,
        length: 12840,
        taperTension: 0.85,
        active: true,
        updatedAt: Date.now(),
      },
      {
        id: 'unwinder',
        axis: 'B',
        diameter: 760,
        length: 0,
        taperTension: 0.85,
        active: false,
        updatedAt: Date.now(),
      },
      {
        id: 'rewinder',
        axis: 'A',
        diameter: 600,
        length: 12840,
        taperTension: 0.85,
        active: true,
        updatedAt: Date.now(),
      },
      {
        id: 'rewinder',
        axis: 'B',
        diameter: 580,
        length: 0,
        taperTension: 0.85,
        active: false,
        updatedAt: Date.now(),
      },
    ],
    preparation: {
      status: 'idle',
      steps: {
        recipe: 'pending',
        phase: 'pending',
        preregister: 'pending',
        tension: 'pending',
        lock: 'pending',
      },
      updatedAt: Date.now(),
    },
    production: { status: 'idle', updatedAt: Date.now() },
    correctionValues: {},
    signalFrames: {},
    reelEvents: [],
  };
  private jobs = new Map<string, { step: number; outcome: ProcessOutcome }>();
  private preRegisterJob?: {
    step: number;
    mode: PreRegisterMode;
    outcome: PreRegisterOutcome;
    recipeId: string;
    recipeVersion: number;
  };
  private phaseSource: Record<string, number> = { PU2: 0.012, PU3: -0.008, PU4: 0.006 };
  private correctionJobs = new Map<string, { step: number; outcome: CorrectionOutcome }>();
  private lastAdvanceAt = Date.now();
  private listeners = new Set<(value: ProcessSnapshot) => void>();
  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'>, deviceId = 'DEMO-001', private actor?: () => { id: string; name: string }) {
    this.storage = storage;
    this.storageKey = `gravure-workspace-demo:${deviceId}:process:v1`;
    try {
      const raw = storage?.getItem(this.storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ProcessSnapshot>;
        this.state = { ...this.state, ...saved };
        this.state.jointSignalVersion = saved.jointSignalVersion;
      }
      this.state.automatic ??= {};
      this.state.signals ??= { PU2: [0.012, 0.015, 0.011, 0.014] };
      this.state.windowResults ??= [];
      this.state.windowDrafts ??= this.state.windows ?? [];
      this.state.frozenWindows ??= [];
      this.state.corrections ??= [];
      this.state.correctionValues ??= {};
      this.state.signalFrames ??= {};
      this.state.reelEvents ??= [];
      this.state.reels = this.state.reels.map((reel) => ({
        ...reel,
        taperTension: reel.taperTension ?? 0.85,
      }));
      this.state.reels ??= [];
      this.state.preparation ??= { status: 'idle', steps: {}, updatedAt: Date.now() };
      this.state.production ??= { status: 'idle', updatedAt: Date.now() };
    } catch {
      /* damaged Mock process storage is ignored; runtime starts from explicit baseline */
    }
    this.state.engineering = {
      ...engineeringDefaults(),
      ...this.state.engineering,
      jog: undefined,
      webCoasting: false,
    };
    if (this.state.jointSignalVersion !== 1) {
      const drafts = this.state.windowDrafts.filter(w => !w.applied);
      this.state.windowDrafts = [...drafts, ...this.state.windows.filter(w => !drafts.some(d => d.unitId === w.unitId)).map(w => ({ ...w, applied: false }))];
      this.state.windows = [];
      this.state.windowResults = [];
      this.state.engineering.candidates = {};
      this.state.engineering.selectedCandidates = {};
      this.state.locks = this.state.locks.map(l => ({ ...l,
        status: ['searching', 'unknown'].includes(l.status) ? 'unknown' : 'no-result',
        legacySingleEye: true, reason: '旧单路检测已升级，请复核联合检测窗并重新搜索；旧请求不可视为双路完成' }));
      this.state.jointSignalVersion = 1;
    }
    // Retired preparation scenarios must not retain an earlier ready decision.
    if (this.state.workflowScenario && !['new', 'repeat'].includes(this.state.workflowScenario)) {
      this.state.workflowScenario = 'new';
      this.state.preparation = { status: 'idle', steps: {}, updatedAt: Date.now(),
        reason: '旧准备场景已移除，请按新单调机重新核对准备' };
    }
    // Migrate both legacy freeze flags into one shared per-unit view.
    for (const unitId of this.state.frozenWindows) this.updateWindowFreeze(unitId, true);
    this.state.frozenWindows = Object.entries(this.state.engineering.views)
      .filter(([, view]) => view.frozen).map(([id]) => id);
    this.state.appliedRecipe ??= clone(
      this.state.recipes.find((r) => r.id === this.state.activeRecipeId)
    );
    // Browser reload never resumes control operations or treats lost in-flight work as success.
    this.state.locks = this.state.locks.map((l) =>
      l.status === 'searching'
        ? { ...l, status: 'unknown', evidence: 'none', reason: '页面重载，搜索结果待核对' }
        : l
    );
    this.state.corrections = this.state.corrections.map((c) =>
      c.status === 'pending' ? { ...c, status: 'unknown', reason: '页面重载，版修结果待核对' } : c
    );
    if (this.state.preRegister?.status === 'running')
      this.state.preRegister = {
        ...this.state.preRegister,
        status: 'unknown',
        reason: '页面重载，预对版结果待核对',
      };
    if (this.state.production.status !== 'idle') {
      this.state.production.status = 'unknown';
      this.state.preparation.status = 'blocked';
    }
    for (const a of Object.values(this.state.automatic))
      if (a.enabled) {
        a.enabled = false;
        a.status = 'blocked';
        a.reason = '页面重载后需手动核对并启用';
      }
    for (const phase of this.state.phases) this.phaseSource[phase.unitId] = phase.current;
    Object.assign(this.phaseSource, this.state.phaseValues);
  }
  private workflow = defaultWorkflow();
  private restored = new Set<string>();
  setWorkflow(config?: WorkflowConfig) {
    const errors = validateWorkflow(config);
    if (errors.length) throw new Error(errors.join('；'));
    const next = exportWorkflow(config);
    if (JSON.stringify(next) === JSON.stringify(this.workflow)) return;
    this.workflow = next;
    this.state.preparation.status = 'idle';
    this.emit();
  }
  setWorkflowScenario(scenario: WorkflowScenario, snapshot: Snapshot) {
    if (!['new', 'repeat'].includes(scenario)) throw new Error('无效准备场景');
    if (snapshot.quality !== 'valid' || snapshot.running || snapshot.speed !== 0) throw new Error('请在有效停机反馈下切换场景');
    this.state.workflowScenario = scenario;
    this.state.preparation = { status: 'idle', steps: {}, updatedAt: Date.now(), reason: '场景已切换，请重新核对准备条件' };
    this.emit();
  }
  setCapabilities(unwind: number, rewind: number) {
    this.axes = { unwinder: unwind, rewinder: rewind };
    for (const id of ['unwinder', 'rewinder'] as const)
      if (this.axes[id] === 1)
        for (const r of this.state.reels.filter((r) => r.id === id)) r.active = r.axis === 'A';
    this.emit();
  }
  private checkAxis(id: 'unwinder' | 'rewinder', axis: 'A' | 'B') {
    if (axis === 'B' && this.axes[id] !== 2) throw new Error('当前配置为单轴，不支持 B 轴');
  }
  private processRecipe() {
    return (
      this.state.appliedRecipe ??
      this.state.recipes.find((r) => r.id === this.state.activeRecipeId)!
    );
  }
  private pausedSignals = new Set<string>();
  isSignalPaused(unitId: string) {
    return this.pausedSignals.has(unitId);
  }
  setSignalPaused(unitId: string, paused: boolean) {
    if (paused) this.pausedSignals.add(unitId);
    else this.pausedSignals.delete(unitId);
  }
  private recoveryFrames = new Map<string, number>();
  private referenceId() {
    return recipeProcess(this.processRecipe()).reference;
  }
  private frameFor(unitId: string) {
    return selectedSignalFrame(this.state, unitId);
  }
  read() {
    const value = clone(this.state);
    value.phaseValues = { ...this.phaseSource };
    value.phaseValues[this.referenceId()] ??= 0;
    return value;
  }
  subscribe(listener: (value: ProcessSnapshot) => void) {
    this.listeners.add(listener);
    listener(this.read());
    return () => this.listeners.delete(listener);
  }
  private emit() {
    const value = this.read();
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify(value));
      delete this.state.engineering.storageError;
      delete value.engineering.storageError;
    } catch (error) {
      this.state.engineering.storageError = `本地保存失败，刷新可能丢失：${String(error)}`;
      value.engineering.storageError = this.state.engineering.storageError;
    }
    this.listeners.forEach((listener) => listener(value));
  }
  saveRecipe(recipe: Omit<Recipe, 'version'>) {
    if (!recipe.name.trim() || !recipe.material.trim() || !recipe.units.length)
      throw new Error('配方名称、材料和参与色组不能为空');
    if (
      recipe.thickness !== undefined &&
      (!Number.isFinite(recipe.thickness) || recipe.thickness <= 0)
    )
      throw new Error('膜厚必须为正数');
    if (recipe.speed !== undefined && (!Number.isFinite(recipe.speed) || recipe.speed <= 0))
      throw new Error('速度必须为正数');
    const existing = this.state.recipes.find((item) => item.id === recipe.id);
    if (existing?.confirmed) throw new Error('配方已确认，请停机后重新编辑');
    if (
      !recipe.id.trim() ||
      new Set(recipe.units).size !== recipe.units.length ||
      recipe.units.some((id) => !/^PU[1-9]\d*$/.test(id))
    )
      throw new Error('配方编号或参与色组无效');
    for (const field of ['width', 'circumference'] as const)
      if (recipe[field] !== undefined && (!Number.isFinite(recipe[field]) || recipe[field]! <= 0))
        throw new Error('幅宽与版周必须为正数');
    if (this.state.recipes.some((item) => item.id !== recipe.id && item.name === recipe.name))
      throw new Error('配方名称已存在，请选择原配方进行覆盖保存');
    validateProcess(recipe);
    if (recipe.preparation?.pendingMaterial.length) throw new Error("材料变化后，请复核全部四区段张力");
    if (!existing && this.state.recipes.length >= this.state.engineering.capacity)
      throw new Error('配方库容量已满');
    const saved = {
      ...clone(recipe),
      confirmed: false,
      units: [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))),
      process: recipeProcess(recipe),
      version: (existing?.version ?? 0) + 1,
    };
    this.state.recipes = [...this.state.recipes.filter((item) => item.id !== recipe.id), saved];
    this.emit();
    return clone(saved);
  }
  queryRecipes(query: RecipeQuery = {}) {
    const normalize = (value: string) => (query.caseSensitive ? value : value.toLowerCase());
    const text = normalize(query.text?.trim() ?? '');
    if (
      (query.page !== undefined && !Number.isFinite(query.page)) ||
      (query.pageSize !== undefined && !Number.isFinite(query.pageSize))
    )
      throw new Error('分页参数必须是有限数字');
    const pageSize = Math.max(1, Math.min(50, Math.floor(query.pageSize ?? 10)));
    const all = this.state.recipes.filter(
      (recipe) =>
        (!query.group || recipe.group === query.group) &&
        (!text ||
          [recipe.id, recipe.code, recipe.name, recipe.material, recipe.notes].some(
            (value) =>
              value !== undefined &&
              (query.exact ? normalize(value) === text : normalize(value).includes(text))
          ))
    );
    const pages = Math.max(1, Math.ceil(all.length / pageSize));
    const page = Math.max(1, Math.min(pages, Math.floor(query.page ?? 1)));
    return {
      items: clone(all.slice((page - 1) * pageSize, page * pageSize)),
      page,
      pageSize,
      total: all.length,
      pages,
    };
  }
  diffRecipe(id: string, candidate: Omit<Recipe, 'version'>) {
    const current = this.state.recipes.find((recipe) => recipe.id === id);
    if (!current) throw new Error('配方不存在');
    const fields = (
      [
        'name',
        'material',
        'units',
        'code',
        'thickness',
        'speed',
        'notes',
        'width',
        'circumference',
        'group',
        'process',
      ] as const
    )
      .filter((field) => JSON.stringify(current[field]) !== JSON.stringify(candidate[field]))
      .map((field) => ({ field, before: current[field], after: candidate[field] }));
    const compatible =
      candidate.units.length > 0 && candidate.units.every((unit) => /^PU\d+$/.test(unit));
    return { id, fields, compatible };
  }
  deleteRecipe(id: string) {
    if (this.state.recipes.find((item) => item.id === id)?.confirmed)
      throw new Error('配方已确认，请停机后重新编辑');
    if (this.state.activeRecipeId === id) throw new Error('当前配方正在使用，不能删除');
    if (!this.state.recipes.some((item) => item.id === id)) throw new Error('配方不存在');
    this.state.recipes = this.state.recipes.filter((item) => item.id !== id);
    this.emit();
  }
  applyRecipe(id: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid' || snapshot.running || snapshot.speed !== 0)
      throw new Error('仅允许在数据有效且停机时应用配方');
    if (
      this.jobs.size ||
      this.correctionJobs.size ||
      this.state.corrections.some((c) => c.status === 'unknown') ||
      this.state.locks.some((l) => l.status === 'unknown')
    )
      throw new Error('存在运行任务或结果待核对，不能切换配方');
    if (
      this.preRegisterJob ||
      this.state.preRegister?.status === 'unknown' ||
      this.state.phaseRestore?.status === 'unknown'
    )
      throw new Error('存在运行任务或结果待核对，不能切换配方');
    const recipe = this.state.recipes.find((item) => item.id === id);
    if (!recipe) throw new Error('配方不存在');
    if (recipe.units.some((id) => !snapshot.units.some((unit) => unit.id === id)))
      throw new Error('配方包含当前设备不存在的色组');
    validateProcess(recipe, snapshot);
    if (recipe.preparation?.pendingMaterial.length) throw new Error('材料变化后，请复核全部四区段张力');
    if (recipe.tensions) {
      const e = this.state.engineering;
      if (recipe.tensions.T4 !== undefined) {
        const diameter = this.state.reels.find(r => r.id === 'rewinder' && r.active)!.diameter;
        const delta = recipe.tensions.T4 - taperTarget(e.curve, diameter);
        const curve = { ...e.curve, startTension: e.curve.startTension + delta, endTension: e.curve.endTension + delta };
        validateCurve(curve);
        e.curve = curve;
      }
      for (const zone of e.zones) {
        const target = recipe.tensions[zone.id as keyof typeof recipe.tensions];
        if (target !== undefined) zone.target = target;
      }
    }
    recipe.confirmed = true;
    this.restored.clear();
    this.state.preRegister = undefined;
    this.state.phaseRestore = undefined;
    this.state.appliedRecipe = {
      ...clone(recipe),
      units: [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))),
      process: recipeProcess(recipe),
    };
    this.state.engineering.qualityOverrides = {};
    this.state.engineering.pressEngaged = false;
    this.state.engineering.mounting = {};
    // Keep injected frames and their recovery backups together, per optical channel.
    for (const [unitId, channels] of Object.entries(this.state.engineering.channels)) {
      for (const channel of ['upper', 'lower'] as const) {
        if (channels[channel]?.origin === 'injected') continue;
        delete channels[channel];
        delete this.state.engineering.signalBackups[`${unitId}:${channel}`];
        if (channel === 'upper') {
          delete this.state.signalFrames[unitId];
          delete this.state.signals[unitId];
        }
      }
    }
    this.state.engineering.candidates = {};
    this.state.engineering.selectedCandidates = {};
    if (this.state.engineering.resetOnPlate)
      for (const id of recipe.units) this.clearProcessHistory(id, '换版/配方应用');
    this.state.locks = [];
    this.state.automatic = {};
    this.state.preparation.status = 'idle';
    this.state.production.status = 'idle';
    this.state.activeRecipeId = id;
    this.emit();
    return clone(recipe);
  }
  reopenRecipe(id: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid' || snapshot.running || snapshot.speed !== 0)
      throw new Error('仅允许在数据有效且停机时重新编辑配方');
    const recipe = this.state.recipes.find((item) => item.id === id);
    if (!recipe) throw new Error('配方不存在');
    recipe.confirmed = false;
    this.emit();
    return clone(recipe);
  }
  deleteWindow(unitId: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid') throw new Error('数据无效，不能删除检测窗');
    if (
      this.state.locks.some(
        (l) => l.unitId === unitId && ['searching', 'unknown'].includes(l.status)
      )
    )
      throw new Error('先完成或核对搜索');
    this.state.windows = this.state.windows.filter((w) => w.unitId !== unitId);
    this.state.windowDrafts = this.state.windowDrafts.filter((w) => w.unitId !== unitId);
    this.state.windowResults = this.state.windowResults.filter((w) => w.unitId !== unitId);
    this.state.locks = this.state.locks.filter((l) => l.unitId !== unitId);
    delete this.state.engineering.candidates[unitId];
    delete this.state.engineering.selectedCandidates[unitId];
    this.state.automatic[unitId] = { enabled: false, status: 'blocked', reason: '尚无有效检测窗' };
    this.emit();
  }
  draftWindow(unitId: string) {
    return clone(
      this.state.windowDrafts.find((item) => item.unitId === unitId) ??
        this.state.windows.find((item) => item.unitId === unitId) ?? {
          unitId,
          x: 0.1,
          y: 0.1,
          width: 0.8,
          height: 0.6,
          applied: false,
        }
    );
  }
  setWindowDraft(window: DetectionWindow) {
    if (!this.processRecipe().units.includes(window.unitId)) throw new Error('该单元未参与印刷');
    if (!validWindow(window)) throw new Error('检测窗必须位于 0–1 坐标范围内且宽高大于 0');
    this.state.windowDrafts = [
      ...this.state.windowDrafts.filter((item) => item.unitId !== window.unitId),
      { ...window, applied: false },
    ];
    this.emit();
    return clone(window);
  }
  cancelWindow(unitId: string) {
    const applied = this.state.windows.find((item) => item.unitId === unitId) ?? {
      unitId,
      x: 0.1,
      y: 0.1,
      width: 0.8,
      height: 0.6,
      applied: false,
    };
    this.state.windowDrafts = [
      ...this.state.windowDrafts.filter((item) => item.unitId !== unitId),
      ...(applied.applied ? [clone(applied)] : []),
    ];
    this.emit();
    return clone(applied);
  }
  private updateWindowFreeze(unitId: string, frozen: boolean) {
    const view = this.state.engineering.views[unitId] ??= { channel: 'upper', offset: 0, span: 1, frozen: false };
    if (frozen && !view.frozen) {
      view.frozenSamples = clone(this.state.engineering.channels[unitId]?.upper?.samples ?? []);
      view.frozenLowerSamples = clone(this.state.engineering.channels[unitId]?.lower?.samples ?? []);
      view.frozenAt = this.frameFor(unitId)?.startedAt;
    }
    view.frozen = frozen;
    if (!frozen) { delete view.frozenSamples; delete view.frozenLowerSamples; delete view.frozenAt; }
    this.state.frozenWindows = frozen
      ? [...new Set([...this.state.frozenWindows, unitId])]
      : this.state.frozenWindows.filter((id) => id !== unitId);
  }
  setWindowFrozen(unitId: string, frozen: boolean) {
    this.updateWindowFreeze(unitId, frozen);
    this.emit();
  }
  private validateSignalFrame(frame: Omit<SignalFrame, 'sequence'>) {
    if (!frame.unitId || !Array.isArray(frame.samples) || !frame.samples.every(Number.isFinite))
      throw new Error('检测信号帧无效');
    if (
      frame.marks?.some(
        (m) =>
          !Number.isFinite(m.position) ||
          m.position < 0 ||
          m.position > 1 ||
          !Number.isFinite(m.angle) ||
          !Number.isInteger(m.order) ||
          m.order < 1 ||
          m.order > 99 ||
          !['line', 'triangle'].includes(m.shape)
      )
    )
      throw new Error('色标观测描述无效');
    if (!Number.isFinite(frame.sampleIntervalMs) || frame.sampleIntervalMs <= 0)
      throw new Error('采样间隔无效');
  }
  // Acquisition producers submit both observations atomically. Single-eye updates remain
  // available for faults and partial data: they must invalidate missing/mismatched evidence.
  setSignalAcquisition(
    upper: Omit<SignalFrame, 'sequence'>,
    lower: Omit<SignalFrame, 'sequence'>,
    notify = true
  ) {
    this.validateSignalFrame(upper);
    this.validateSignalFrame(lower);
    if (upper.unitId !== lower.unitId || upper.channel !== 'upper' || lower.channel !== 'lower')
      throw new Error('联合采集必须包含同一色组的上下光眼');
    // Do not manufacture matching acquisition IDs. Invalid synchronization is committed
    // as observed and revoked by the same joint predicate as every other consumer.
    this.setSignalFrame(upper, false);
    this.setSignalFrame(lower, false);
    if (notify) {
      this.refreshJointLock(upper.unitId);
      this.emit();
    }
  }
  setSignalFrame(frame: Omit<SignalFrame, 'sequence'>, notify = true) {
    this.validateSignalFrame(frame);
    const channel = frame.channel ?? 'upper';
    const previous = this.state.engineering.channels[frame.unitId]?.[channel];
    const key = `${frame.unitId}:${channel}`;
    if (previous?.recovering && Date.now() - (previous.receivedAt ?? previous.startedAt) > 2000)
      this.recoveryFrames.set(key, 0);
    const recovering =
      this.recoveryFrames.has(key) &&
      frame.quality === 'valid' &&
      !frame.fault &&
      frame.samples.length > 0;
    const count = recovering ? (this.recoveryFrames.get(key) ?? 0) + 1 : 0;
    if (recovering && count >= 2) this.recoveryFrames.delete(key);
    else if (recovering) this.recoveryFrames.set(key, count);
    else if (frame.quality !== 'valid' || frame.fault || !frame.samples.length)
      this.recoveryFrames.set(key, 0);
    const next = {
      ...clone(frame),
      receivedAt: Date.now(),
      recovering: recovering && count < 2,
      quality: recovering && count < 2 ? ('stale' as const) : frame.quality,
      origin: frame.origin ?? ('injected' as const),
      sequence: (previous?.sequence ?? 0) + 1,
    };
    this.state.engineering.channels[frame.unitId] ??= {};
    this.state.engineering.channels[frame.unitId][channel] = next;
    if (channel === 'upper') this.state.signalFrames[frame.unitId] = next;
    if (channel === 'upper') this.state.signals[frame.unitId] = [...frame.samples];
    if (notify) this.refreshJointLock(frame.unitId);
    if (notify) this.emit();
    return clone(next);
  }
  private refreshJointLock(unitId: string) {
    const frame = this.frameFor(unitId);
    const candidates = this.candidatesFor(unitId);
    const selected = this.state.engineering.candidates[unitId]?.find(c => c.id === this.state.engineering.selectedCandidates[unitId]);
    const matches = selected ? candidates.filter(c => Math.abs(c.position - selected.position) <= 0.5 / Math.max(1, (frame?.samples.length ?? 1) - 1) && Math.abs((c.lowerPosition ?? -1) - (selected.lowerPosition ?? -2)) <= 0.5 / Math.max(1, (this.state.engineering.channels[unitId]?.lower?.samples.length ?? 1) - 1)) : [];
    this.state.locks = this.state.locks.map(l => {
      if (l.unitId !== unitId || !['candidate', 'locked'].includes(l.status)) return l;
      if (frame?.jointValid && (matches.length === 1 || (l.status === 'candidate' && !selected && candidates.length))) {
        this.state.engineering.candidates[unitId] = candidates;
        if (matches.length === 1) this.state.engineering.selectedCandidates[unitId] = matches[0].id;
        return l;
      }
      return { ...l, status: 'no-result', reason: frame?.jointReason || '双光眼锁标证据已失效，请重新搜索' };
    });
    if (this.state.locks.some(l => l.unitId === unitId && l.status === 'no-result')) {
      this.state.engineering.candidates[unitId] = [];
      delete this.state.engineering.selectedCandidates[unitId];
      if (this.state.automatic[unitId]?.enabled) this.state.automatic[unitId] = { enabled: false, status: 'blocked', reason: '双光眼联合识别失效，恢复后需重新锁标并手动启用' };
    }
  }
  readSignalFrame(unitId: string) {
    return this.state.signalFrames[unitId] ? clone(this.state.signalFrames[unitId]) : undefined;
  }
  setWindow(window: DetectionWindow, snapshot: Snapshot) {
    if (!this.processRecipe().units.includes(window.unitId)) throw new Error('该单元未参与印刷');
    const currentSignal = this.frameFor(window.unitId);
    if (
      currentSignal &&
      (currentSignal.quality !== 'valid' || currentSignal.fault || !currentSignal.samples.length)
    )
      throw new Error('检测信号无效，恢复实时有效信号后再应用');
    if (snapshot.quality !== 'valid') throw new Error('数据无效时不能应用检测窗');
    if (!snapshot.units.some((unit) => unit.id === window.unitId))
      throw new Error('目标色组不可设置检测窗');
    if (
      this.state.frozenWindows.includes(window.unitId) ||
      this.state.engineering.views[window.unitId]?.frozen
    )
      throw new Error('检测窗已冻结，解除冻结后才能应用');
    if (!validWindow(window)) throw new Error('检测窗必须位于 0–1 坐标范围内且宽高大于 0');
    if (
      this.state.locks.some(
        (l) => l.unitId === window.unitId && ['searching', 'unknown'].includes(l.status)
      )
    )
      throw new Error('搜索正在执行或结果待核对，不能更改检测窗');
    const applied = { ...window, applied: true };
    this.state.windows = [
      ...this.state.windows.filter((item) => item.unitId !== window.unitId),
      applied,
    ];
    this.state.windowDrafts = [
      ...this.state.windowDrafts.filter((item) => item.unitId !== window.unitId),
      applied,
    ];
    const channels = this.state.engineering.channels[window.unitId];
    let validSamples = 0, totalSamples = 0;
    for (const channel of ['upper', 'lower'] as const) {
      const samples = channels?.[channel]?.samples ?? [];
      totalSamples += samples.length;
      validSamples += samples.filter((v, i) => {
        const x = i / Math.max(1, samples.length - 1), y = signalY(v, channel);
        return x >= applied.x && x <= applied.x + applied.width && y >= applied.y && y <= applied.y + applied.height;
      }).length;
    }
    this.state.locks = this.state.locks.map((l) =>
      l.unitId === window.unitId && ['candidate', 'locked'].includes(l.status)
        ? { ...l, status: 'no-result', reason: '检测窗已改变，请重新搜索' }
        : l
    );
    this.state.windowResults = [
      ...this.state.windowResults.filter((item) => item.unitId !== window.unitId),
      {
        unitId: window.unitId,
        validSamples,
        totalSamples,
        appliedAt: Date.now(),
        quality: validSamples ? 'valid' : 'empty',
      },
    ];
    this.refreshJointLock(window.unitId);
    this.emit();
    return clone(applied);
  }
  startLockSearch(unitId: string, snapshot: Snapshot, outcome: ProcessOutcome = 'success') {
    if (snapshot.quality !== 'valid' || !snapshot.running)
      throw new Error('仅允许在数据有效且模拟生产时搜索锁标');
    const unit = this.measurements(snapshot).units.find((item) => item.id === unitId);
    if (!unit || unit.id === this.referenceId() || !this.processRecipe().units.includes(unitId))
      throw new Error('目标色组不可搜索锁标');
    if (!this.state.windows.some((w) => w.unitId === unitId && w.applied))
      throw new Error('尚无有效检测窗，请先创建并应用');
    const frame = this.frameFor(unitId);
    if (frame && (frame.quality !== 'valid' || !frame.samples.length || !!frame.fault))
      throw new Error('检测信号质量无效，请检查光眼和采样');
    const existing = this.state.locks.find((item) => item.unitId === unitId);
    if (existing && ['searching', 'unknown', 'candidate', 'locked'].includes(existing.status))
      throw new Error(
        existing.status === 'unknown'
          ? '上次搜索结果未知，请先核对后再重试'
          : '该色组已有未完成或待确认的锁标结果'
      );
    this.state.engineering.candidates[unitId] = [];
    delete this.state.engineering.selectedCandidates[unitId];
    const state = { unitId, operator: this.actor?.(), status: 'searching' as const, updatedAt: Date.now() };
    this.state.locks = [...this.state.locks.filter((item) => item.unitId !== unitId), state];
    this.jobs.set(unitId, { step: 0, outcome });
    this.emit();
    return clone(state);
  }
  confirmLock(unitId: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid' || !snapshot.running)
      throw new Error('仅允许在数据有效且模拟生产时确认锁标');
    const frame = this.frameFor(unitId);
    if (
      !snapshot.units.some((u) => u.id === unitId && u.id !== this.referenceId()) ||
      (frame && (frame.quality !== 'valid' || !frame.samples.length || !!frame.fault))
    )
      throw new Error('目标或检测信号失效');
    const current = this.state.locks.find((item) => item.unitId === unitId);
    if (!current || current.status !== 'candidate') throw new Error('当前没有待确认的锁标候选');
    const candidates = this.state.engineering.candidates[unitId] ?? [];
    if (!candidates.length) throw new Error('没有有效候选，请重新搜索');
    if (
      candidates.length > 1 &&
      !candidates.some((c) => c.id === this.state.engineering.selectedCandidates[unitId])
    )
      throw new Error('检测到多个候选，请先选择目标色标');
    const selected = this.state.engineering.selectedCandidates[unitId] ?? candidates[0]?.id;
    if (!this.candidatesFor(unitId).some((c) => c.id === selected))
      throw new Error('候选证据已失效，请重新搜索');
    const state = {
      ...current,
      status: 'locked' as const,
      updatedAt: Date.now(),
      reason: '操作员已确认锁标候选',
    };
    this.state.locks = this.state.locks.map((item) => (item.unitId === unitId ? state : item));
    this.emit();
    return clone(state);
  }
  reconcileLock(unitId: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid') throw new Error('数据未恢复，锁标结果仍待核对');
    const current = this.state.locks.find((item) => item.unitId === unitId);
    if (!current) throw new Error('锁标操作不存在');
    if (current.status !== 'unknown') return clone(current);
    if (current.legacySingleEye) return clone(current); // Preserve original evidence without treating it as a paired completion.
    if (current.evidence === 'applied') {
      const candidate = {
        ...current,
        status: 'candidate' as const,
        reason: '已核对到本次搜索已应用证据，请确认候选',
        updatedAt: Date.now(),
      };
      this.state.locks = this.state.locks.map((item) =>
        item.unitId === unitId ? candidate : item
      );
      this.emit();
      return clone(candidate);
    }
    if (current.evidence === 'not-applied') {
      const failed = {
        ...current,
        status: 'no-result' as const,
        reason: '已核对到本次搜索未执行证据，可重新搜索',
        updatedAt: Date.now(),
      };
      this.state.locks = this.state.locks.map((item) => (item.unitId === unitId ? failed : item));
      this.emit();
      return clone(failed);
    }
    const stillUnknown = {
      ...current,
      reason: '已核对当前状态，但没有本次完成证据，仍保持结果未知',
      updatedAt: Date.now(),
    };
    this.state.locks = this.state.locks.map((item) =>
      item.unitId === unitId ? stillUnknown : item
    );
    this.emit();
    return clone(stillUnknown);
  }
  private measurements(snapshot: Snapshot) {
    return processMeasurements(
      snapshot,
      this.processRecipe(),
      this.state.correctionValues,
      selectedSignalFrames(this.state),
      this.state.windows,
      this.state.engineering.qualityOverrides
    );
  }
  private moveUnit(id: string, axis: 'vertical' | 'horizontal', delta: number) {
    const values = this.state.correctionValues[id] ?? { vertical: 0, horizontal: 0 };
    values[axis] += delta;
    this.state.correctionValues[id] = values;
    if (axis === 'vertical') {
      this.phaseSource[id] = (this.phaseSource[id] ?? Number(id.slice(2)) * 0.006) + delta;
      const phase = this.state.phases.find((p) => p.unitId === id);
      if (phase) phase.current = this.phaseSource[id];
    }
  }
  private candidatesFor(unitId: string) {
    if (!this.state.windows.some((w) => w.unitId === unitId && w.applied)) return [];
    const channels = this.state.engineering.channels[unitId];
    return jointSignal(channels?.upper, channels?.lower,
      this.state.windows.find(w => w.unitId === unitId), recipeProcess(this.processRecipe()).units[unitId]).candidates;
  }
  private ensureUnit(unitId: string, snapshot: Snapshot, allowReference = false) {
    if (this.state.corrections.some((c) => ['pending', 'unknown'].includes(c.status)))
      throw new Error('存在版修未完成或待核对');
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且模拟生产停止时执行相位操作');
    const unit = this.measurements(snapshot).units.find((item) => item.id === unitId);
    if (
      !unit ||
      (!allowReference && unit.id === this.referenceId()) ||
      !this.processRecipe().units.includes(unitId)
    )
      throw new Error('目标色组不可执行相位操作');
    if (
      !(allowReference && unit.id === this.referenceId()) &&
      (unit.deviation === null || !Number.isFinite(unit.deviation))
    )
      throw new Error('目标色组没有有效的相位来源数据');
  }
  setPhaseCompensation(unitId: string, value: number, snapshot: Snapshot) {
    this.ensureUnit(unitId, snapshot);
    if (!Number.isFinite(value) || Math.abs(value) > 100) throw new Error('补偿范围为 ±100 mm');
    if (this.preRegisterJob || this.state.phaseRestore?.status === 'unknown')
      throw new Error('存在未完成相位操作');
    const phase = this.state.phases.find(
      (p) => p.unitId === unitId && p.recipeId === this.state.activeRecipeId
    );
    if (!phase) throw new Error('请先保存当前配方相位');
    phase.compensation = value;
    this.state.preparation.status = 'idle';
    this.emit();
  }
  savePhase(unitId: string, snapshot: Snapshot) {
    if (this.preRegisterJob || this.state.preRegister?.status === 'unknown')
      throw new Error('预对版正在执行或结果待核对，不能保存相位');
    this.ensureUnit(unitId, snapshot);
    const recipeId = this.state.activeRecipeId;
    if (!recipeId) throw new Error('尚未应用配方，不能保存相位');
    const current =
      this.phaseSource[unitId] ??
      (this.phaseSource[unitId] = Number((Number(unitId.slice(2)) * 0.006).toFixed(3)));
    if (!Number.isFinite(current)) throw new Error('目标色组没有可用的 Mock 相位来源');
    if (this.preRegisterJob || this.state.phaseRestore?.status === 'unknown')
      throw new Error('存在未完成相位操作');
    const previous = this.state.phases.find((item) => item.unitId === unitId);
    const phase = {
      unitId,
      rollerId: recipeProcess(this.processRecipe()).units[unitId]?.rollerId ?? `ROLLER-${unitId}`,
      recipeId,
      recipeVersion: (this.state.appliedRecipe ?? this.state.recipes.find((r) => r.id === recipeId))
        ?.version,
      source: 'mock-phase' as const,
      unit: 'mm' as const,
      quality: 'valid' as const,
      current,
      saved: current,
      compensation:
        previous?.compensation ??
        recipeProcess(this.processRecipe()).units[unitId]?.compensation ??
        0,
      updatedAt: Date.now(),
    };
    this.state.phases = [...this.state.phases.filter((item) => item.unitId !== unitId), phase];
    this.emit();
    return clone(phase);
  }
  restorePhase(unitId: string, snapshot: Snapshot, outcome: PreRegisterOutcome = 'success') {
    if (!this.workflow.restoreEnabled) throw new Error('当前发布配置未启用相位恢复');
    this.ensureUnit(unitId, snapshot);
    const phase = this.state.phases.find((item) => item.unitId === unitId);
    if (this.state.phaseRestore?.status === 'unknown' || this.preRegisterJob)
      throw new Error('存在未完成或待核对操作，不能重复恢复相位');
    if (!phase) throw new Error('该色组没有已保存相位');
    if (phase.recipeId !== this.state.activeRecipeId)
      throw new Error('保存相位所属配方与当前配方不匹配');
    const recipe =
      this.state.appliedRecipe ??
      this.state.recipes.find((r) => r.id === this.state.activeRecipeId);
    if (phase.recipeVersion !== undefined && phase.recipeVersion !== recipe?.version)
      throw new Error('保存相位所属配方版本不匹配');
    if (
      phase.rollerId !==
      (recipeProcess(this.processRecipe()).units[unitId]?.rollerId ?? `ROLLER-${unitId}`)
    )
      throw new Error('版辊身份不匹配，拒绝恢复相位');
    this.restored.delete(unitId);
    if (outcome !== 'success') {
      this.state.phaseRestore = {
        operator: this.actor?.(),
        unitId,
        status: outcome === 'timeout' ? 'unknown' : 'failed',
        updatedAt: Date.now(),
        reason:
          outcome === 'timeout'
            ? '相位恢复超时，暂无完成证据'
            : outcome === 'partial'
              ? '相位恢复部分失败，请核对目标色组'
              : '相位恢复被中断',
      };
      this.emit();
      throw new Error(this.state.phaseRestore.reason);
    }
    this.moveUnit(
      unitId,
      'vertical',
      phase.saved + phase.compensation - (this.phaseSource[unitId] ?? phase.current)
    );
    const restored = {
      ...phase,
      current: this.phaseSource[unitId],
      compensation: 0,
      updatedAt: Date.now(),
    };
    this.restored.add(unitId);
    this.state.phaseRestore = {
      operator: this.actor?.(),
      unitId,
      status: 'completed',
      updatedAt: Date.now(),
      reason: '已获得模拟恢复完成证据',
    };
    this.state.phases = this.state.phases.map((item) => (item.unitId === unitId ? restored : item));
    this.emit();
    return clone(restored);
  }
  startPreRegister(
    mode: PreRegisterMode,
    snapshot: Snapshot,
    outcome: PreRegisterOutcome = 'success'
  ) {
    if (!this.workflow.modes.includes(mode)) throw new Error('当前发布配置未启用此预对版方式');
    const configuration = recipeProcess(this.processRecipe());
    for (const id of this.processRecipe().units.filter((id) => id !== configuration.reference)) {
      const u = configuration.units[id],
        first = this.state.engineering.firstPass[id];
      if (
        u.secondPass &&
        (!first ||
          first.rollerId !== u.rollerId ||
          first.circumference !== (this.processRecipe().circumference ?? 500))
      )
        throw new Error('二次印刷缺少匹配的首遍基准');
    }
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时执行预对版');
    if (!this.state.activeRecipeId) throw new Error('尚未应用配方，不能执行预对版');
    if (
      this.preRegisterJob ||
      this.state.corrections.some((c) => ['pending', 'unknown'].includes(c.status)) ||
      this.state.phaseRestore?.status === 'unknown' ||
      ['running', 'unknown'].includes(this.state.preRegister?.status ?? '')
    )
      throw new Error(
        this.state.preRegister?.status === 'unknown'
          ? '上次预对版结果待核对，不能重复执行'
          : '已有任务正在执行或结果待核对'
      );
    const recipe =
      this.state.appliedRecipe ??
      this.state.recipes.find((item) => item.id === this.state.activeRecipeId)!;
    const targets = recipe.units.filter((unitId) => !(unitId === this.referenceId()));
    if (!targets.length) throw new Error('没有可参与预对版的色组');
    const missing = targets.filter(
      (unitId) =>
        !snapshot.units.some((unit) => unit.id === unitId && unit.id !== this.referenceId())
    );
    if (missing.length) throw new Error(`当前设备缺少配方目标色组：${missing.join('、')}`);
    const job = {
      id: `preregister-${Date.now()}`,
      operator: this.actor?.(),
      mode,
      recipeId: recipe.id,
      recipeVersion: recipe.version,
      status: 'running' as const,
      progress: 0,
      targets,
      targetResults: Object.fromEntries(targets.map((id) => [id, 'pending' as const])),
      updatedAt: Date.now(),
    };
    this.restored.clear();
    this.state.preRegister = job;
    this.state.preparation = {
      status: 'idle',
      steps: {},
      updatedAt: Date.now(),
      reason: '预对版已重新提交，完成后请重新核对准备条件',
    };
    this.preRegisterJob = {
      step: 0,
      mode,
      outcome,
      recipeId: recipe.id,
      recipeVersion: recipe.version,
    };
    this.emit();
    return clone(job);
  }
  reconcilePreRegister(snapshot: Snapshot) {
    const job = this.state.preRegister;
    if (!job || job.status !== 'unknown') return job ? clone(job) : undefined;
    if (snapshot.quality !== 'valid') throw new Error('数据未恢复，预对版结果仍待核对');
    this.state.preRegister = {
      ...job,
      reason: '已核对当前状态，但没有本次完成证据，仍保持结果未知',
    };
    this.emit();
    return clone(this.state.preRegister);
  }
  reconcilePhaseRestore(snapshot: Snapshot) {
    const restore = this.state.phaseRestore;
    if (!restore || restore.status !== 'unknown') return restore ? clone(restore) : undefined;
    if (snapshot.quality !== 'valid') throw new Error('数据未恢复，相位恢复结果仍待核对');
    this.state.phaseRestore = {
      ...restore,
      reason: '已核对当前状态，但没有本次完成证据，仍保持结果未知',
    };
    this.emit();
    return clone(this.state.phaseRestore);
  }
  correctionBlockReason(
    unitId: string,
    direction: CorrectionDirection,
    step: number,
    snapshot: Snapshot,
    jog = false
  ) {
    if (snapshot.quality !== 'valid' || !snapshot.running)
      return '仅允许在数据有效且模拟生产时执行版修';
    if (!Number.isFinite(step) || step <= 0 || step > 0.2 || (jog && step < 0.001))
      return jog ? '点动步幅必须在 0.001–0.2 mm 范围内' : '版修步幅必须在 0–0.2 mm 范围内';
    const units = this.measurements(snapshot).units;
    const id = unitId;
    const unit = units.find((item) => item.id === id);
    let reason = '';
    if (!unit || id === this.referenceId() || !this.processRecipe().units.includes(id))
      reason = '不是可微调的参与色组，请重新选择';
    else if (!Number.isFinite(direction.startsWith('horizontal') ? unit.horizontalDeviation : unit.deviation))
      reason = '没有有效偏差数据，请检查检测信号';
    else if (!this.state.locks.some((lock) => lock.unitId === id && lock.status === 'locked'))
      reason = '未锁标，请进入该组「检测与锁标」';
    else if (this.state.automatic[id]?.enabled)
      reason = '正在自动套色，请将该组切为手动';
    else {
      const existing = this.state.corrections.find((item) => item.unitId === id && ['pending', 'unknown'].includes(item.status));
      if (existing) reason = existing.status === 'unknown'
        ? '上次版修结果待核对，不能重复执行'
        : '该色组已有版修正在执行';
    }
    return reason ? `${id}：${reason}` : '';
  }

  startCorrection(
    unitId: string,
    direction: CorrectionDirection,
    step: number,
    snapshot: Snapshot,
    outcome: CorrectionOutcome = 'success'
  ) {
    const reason = this.correctionBlockReason(unitId, direction, step, snapshot);
    if (reason) throw new Error(reason);
    const id = `correction-${Date.now()}-${this.state.corrections.length}-${unitId}`;
    const state = {
      id,
      unitId,
      direction,
      step,
      status: 'pending' as const,
      operator: this.actor?.(),
      updatedAt: Date.now(),
    };
    this.state.corrections = [
      ...this.state.corrections.filter(
        (item) => item.unitId !== unitId || item.status === 'completed'
      ),
      state,
    ];
    this.correctionJobs.set(id, { step: 0, outcome });
    this.emit();
    return clone(state);
  }
  reconcileCorrection(id: string, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid') throw new Error('数据未恢复，版修结果仍待核对');
    const current = this.state.corrections.find((item) => item.id === id);
    if (!current) throw new Error('版修操作不存在');
    if (current.status !== 'unknown') return clone(current);
    const next = {
      ...current,
      reason: '已核对当前状态，但没有本次完成证据，仍保持结果未知',
      updatedAt: Date.now(),
    };
    this.state.corrections = this.state.corrections.map((item) => (item.id === id ? next : item));
    this.emit();
    return clone(next);
  }
  setReelDiameter(id: ReelState['id'], diameter: number, snapshot: Snapshot, axis?: 'A' | 'B') {
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时设置卷径');
    if (!Number.isFinite(diameter) || diameter < 50 || diameter > 1500)
      throw new Error('卷径必须在 50–1500 mm 范围内');
    const current = this.state.reels.find(
      (reel) => reel.id === id && (axis ? reel.axis === axis : reel.active)
    );
    if (!current) throw new Error('目标卷轴不存在');
    this.checkAxis(id, current.axis);
    const next = { ...current, diameter, updatedAt: Date.now() };
    this.state.reels = this.state.reels.map((reel) =>
      reel.id === id && reel.axis === current.axis ? next : reel
    );
    this.emit();
    return clone(next);
  }
  switchReel(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot) {
    this.checkAxis(id, axis);
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时切换卷轴');
    const current = this.state.reels.find((reel) => reel.id === id && reel.axis === axis);
    if (!current) throw new Error('目标卷轴不存在或设备不支持该轴');
    if (current.active) throw new Error('该轴已经是活动轴');
    const next = { ...current, active: true, length: 0, updatedAt: Date.now() };
    this.state.engineering.reelCounts[id]++;
    if (this.state.engineering.resetOnReel)
      for (const unitId of this.processRecipe().units) this.clearProcessHistory(unitId, '换卷');
    this.state.reels = this.state.reels.map((reel) =>
      reel.id === id
        ? { ...reel, active: reel.axis === axis, length: reel.axis === axis ? 0 : reel.length }
        : reel
    );
    this.state.reelEvents.push({
      id: `reel-event-${recordId()}`,
      reelId: id,
      axis,
      action: 'switch',
      at: Date.now(),
      detail: `已切换到${axis}轴，新卷从0 m开始；切换前本轴计长 ${current.length.toFixed(2)} m`,
    });
    this.emit();
    return clone(next);
  }
  resetReelLength(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot, operator: { id: string; name: string }) {
    if (!operator?.id?.trim() || !operator?.name?.trim()) throw new Error('清零必须记录操作人员');
    this.checkAxis(id, axis);
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时清零计长');
    const current = this.state.reels.find((reel) => reel.id === id && reel.axis === axis);
    if (!current) throw new Error('目标卷轴不存在或设备不支持该轴');
    const next = { ...current, length: 0, updatedAt: Date.now() };
    this.state.reels = this.state.reels.map((reel) =>
      reel.id === id && reel.axis === axis ? next : reel
    );
    this.state.reelEvents.push({
      id: `reel-event-${recordId()}`,
      reelId: id,
      axis,
      action: 'reset',
      at: Date.now(),
      operator: { id: operator.id, name: operator.name },
      previousLength: current.length,
      scope: 'axis',
      detail: `${operator.name} 将计长 ${current.length.toFixed(2)} m 清零，历史采样保留`,
    });
    this.emit();
    return clone(next);
  }
  spliceReel(id: ReelState['id'], axis: 'A' | 'B', snapshot: Snapshot) {
    this.checkAxis(id, axis);
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时接料');
    const reel = this.state.reels.find((item) => item.id === id && item.axis === axis);
    if (!reel) throw new Error('目标卷轴不存在或设备不支持该轴');
    this.state.engineering.reelPreparation[`${id}:${axis}`] = 'spliced';
    const event = {
      id: `reel-event-${recordId()}`,
      reelId: id,
      axis,
      action: 'splice' as const,
      at: Date.now(),
      detail: `已记录接料事件，位置 ${reel.length.toFixed(2)} m（本地模拟计长）`,
    };
    this.state.reelEvents.push(event);
    this.emit();
    return clone(event);
  }
  setTaperTension(id: ReelState['id'], axis: 'A' | 'B', value: number, snapshot: Snapshot) {
    this.checkAxis(id, axis);
    if (snapshot.quality !== 'valid' || snapshot.running)
      throw new Error('仅允许在数据有效且停机时设置锥度张力');
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new Error('锥度张力必须在 0–1 范围内');
    const current = this.state.reels.find((item) => item.id === id && item.axis === axis);
    if (!current) throw new Error('目标卷轴不存在或设备不支持该轴');
    const next = { ...current, taperTension: value, updatedAt: Date.now() };
    this.state.reels = this.state.reels.map((item) =>
      item.id === id && item.axis === axis ? next : item
    );
    this.emit();
    return clone(next);
  }
  advanceReelLength(id: ReelState['id'], axis: 'A' | 'B', amount: number, snapshot: Snapshot) {
    this.checkAxis(id, axis);
    if (snapshot.quality !== 'valid' || !snapshot.running)
      throw new Error('仅允许在运行中累计计长');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('计长增量必须为正数');
    const current = this.state.reels.find((item) => item.id === id && item.axis === axis);
    if (!current) throw new Error('目标卷轴不存在或设备不支持该轴');
    if (!current.active) throw new Error('仅活动轴可累计计长');
    this.state.engineering.reelTotals[id] += amount;
    const next = { ...current, length: current.length + amount, updatedAt: Date.now() };
    this.state.reels = this.state.reels.map((item) =>
      item.id === id && item.axis === axis ? next : item
    );
    if (
      current.length < (this.state.engineering.reelLimits[`${id}:${axis}`] ?? 20000) &&
      next.length >= (this.state.engineering.reelLimits[`${id}:${axis}`] ?? 20000)
    )
      this.state.reelEvents.push({
        id: `reel-event-${recordId()}`,
        reelId: id,
        axis,
        action: 'length-warning',
        at: Date.now(),
        detail: '达到 Mock 到长提醒阈值',
      });
    this.emit();
    return clone(next);
  }
  private preparationSteps(snapshot: Snapshot, requireLock = false) {
    const recipe =
      this.state.appliedRecipe ??
      this.state.recipes.find((item) => item.id === this.state.activeRecipeId);
    const targets = recipe?.units.filter((id) => id !== this.referenceId()) ?? [];
    const checks = {
      recipe: !!recipe && recipe.units.every((id) => snapshot.units.some((unit) => unit.id === id)),
      phase: phaseRequirementMet(
        this.workflow.scenarios[this.state.workflowScenario ?? 'new'][requireLock ? 'running' : 'low'],
        targets.every(id => this.restored.has(id)),
        !!recipe && this.state.preRegister?.status === 'completed' &&
          this.workflow.modes.includes(this.state.preRegister.mode) &&
          this.state.preRegister.recipeId === recipe.id && this.state.preRegister.recipeVersion === recipe.version
      ),
      tension:
        snapshot.quality === 'valid' &&
        snapshot.fieldQuality?.tension === 'valid' &&
        snapshot.tension.length > 0 &&
        snapshot.tension.every((v) => Number.isFinite(v) && v > 0) &&
        this.state.engineering.zones.every(
          (z) =>
            z.engaged &&
            z.target > 0 &&
            !this.state.engineering.tensionDisturbances[z.id] &&
            (z.actual === null || Math.abs(z.actual - z.target) <= Math.max(5, z.target * 0.1))
        ),
      mounting: (recipe?.units ?? []).every((id) => {
        const u = recipeProcess(this.processRecipe()).units[id],
          m = this.state.engineering.mounting[id];
        return (
          !u.mountStop ||
          (!!m &&
            m.stoppedAtPoint &&
            m.recipeVersion === recipe?.version &&
            m.rollerId === u.rollerId)
        );
      }),
      secondPass: targets.every((id) => {
        const u = recipeProcess(this.processRecipe()).units[id],
          first = this.state.engineering.firstPass[id];
        return (
          !u.secondPass ||
          (!!first &&
            first.rollerId === u.rollerId &&
            first.circumference === (recipe?.circumference ?? 500))
        );
      }),
      operations:
        this.state.production.status !== 'unknown' &&
        !this.preRegisterJob &&
        this.state.preRegister?.status !== 'unknown' &&
        !this.jobs.size &&
        !this.correctionJobs.size &&
        this.state.phaseRestore?.status !== 'unknown' &&
        !this.state.corrections.some((c) => c.status === 'unknown') &&
        !this.state.locks.some((l) => l.status === 'unknown'),
      targets: targets.every((id) => {
        const u = this.measurements(snapshot).units.find((u) => u.id === id);
        const raw = snapshot.units.find((u) => u.id === id);
        return (
          !!u &&
          !(raw?.alarm && !raw.deviationAlarm) &&
          (!requireLock || !u.alarm) &&
          Number.isFinite(u.deviation)
        );
      }),
      press: this.state.engineering.pressEngaged,
      lock: targets.every(
        (id) =>
          this.state.locks.some((l) => l.unitId === id && l.status === 'locked') &&
          !!this.frameFor(id) &&
          this.frameFor(id)!.quality === 'valid' &&
          !this.frameFor(id)!.fault &&
          this.frameFor(id)!.samples.length > 0
      ),
    };
    return Object.fromEntries(
      Object.entries(checks).map(([key, value]) => [
        key,
        key === 'phase' && this.workflow.scenarios[this.state.workflowScenario ?? 'new'][requireLock ? 'running' : 'low'] === 'none'
          ? 'not-required'
          : value
          ? 'completed'
          : !requireLock && ['press', 'lock'].includes(key)
            ? 'pending'
            : 'blocked',
      ])
    ) as PreparationState['steps'];
  }
  startPreparation(snapshot: Snapshot) {
    const steps = this.preparationSteps(snapshot);
    const failed = Object.entries(steps)
      .filter(([, value]) => value === 'blocked')
      .map(([key]) => key);
    this.state.preparation = {
      status: failed.length ? 'blocked' : 'ready',
      steps,
      updatedAt: Date.now(),
      reason: this.state.production.status === 'unknown'
        ? '运行阶段待核对，请完成停机异常恢复后重新核对准备条件'
        : failed.length
        ? `准备条件未满足：${describeSteps(failed)}`
        : snapshot.running
          ? '已覆盖的模拟准备项通过；升速时重新检查适用条件'
          : '已覆盖的模拟准备项通过；请确认启动预警后进入模拟低速',
    };
    this.emit();
    return clone(this.state.preparation);
  }
  /** Pure eligibility query shared by controls and command execution. */
  productionBlockReason(stage: 'low-speed' | 'linking' | 'running', snapshot: Snapshot): string {
    if (snapshot.quality !== 'valid') return '启动联锁阻止：设备数据无效，请等待连接恢复';
    if (this.state.production.status === 'unknown')
      return '运行阶段待核对，请完成停机异常恢复后重新核对准备条件';
    if (snapshot.motion && ['accelerating', 'decelerating'].includes(snapshot.motion.status))
      return '等待速度斜坡完成后再切换阶段';
    if (stage === 'low-speed' && (snapshot.running || snapshot.speed !== 0 || snapshot.targetSpeed !== 0 || this.state.production.status !== 'idle'))
      return '请先停止，再启动低速空转';
    if (stage === 'linking' && this.state.production.status !== 'low-speed')
      return ['linking', 'running'].includes(this.state.production.status)
        ? '已完成联动走料，无需重复启动' : '请先进入模拟低速调机';
    if (stage === 'running' && this.state.production.status !== 'linking')
      return this.state.production.status === 'running'
        ? '已进入生产阶段，请使用运行调速' : '请先完成模拟联动走料';
    if (stage !== 'low-speed' && !snapshot.running) return '运行反馈未建立';
    if (this.state.preparation.status !== 'ready') return '生产准备条件未满足，请先核对准备与启动预警';
    const failed = Object.entries(this.preparationSteps(snapshot, stage === 'running'))
      .filter(([, value]) => value === 'blocked').map(([key]) => key);
    return failed.length ? `启动联锁阻止：${describeSteps(failed)}` : '';
  }
  pressBlockReason(engaged: boolean, snapshot: Snapshot): string {
    if (snapshot.quality !== 'valid') return '设备数据无效，请等待连接恢复';
    // Withdrawal remains available even when the preparation or stage has been invalidated.
    if (!engaged) return '';
    if (this.state.production.status === 'unknown')
      return '运行阶段待核对，请完成停机异常恢复后重新核对准备条件';
    if (!snapshot.running || !['linking', 'running'].includes(this.state.production.status))
      return '先完成准备核对、低速空转与联动走料，再投入压辊。';
    return '';
  }
  startProduction(stage: 'low-speed' | 'linking' | 'running', snapshot: Snapshot) {
    const reason = this.productionBlockReason(stage, snapshot);
    if (reason) {
      // Preserve the failed checklist for direct command clients; eligibility queries stay read-only.
      if (reason.startsWith('启动联锁阻止：')) this.checkProductionConditions(snapshot, stage === 'running');
      throw new Error(reason);
    }
    this.state.production = { status: stage, updatedAt: Date.now(), reason: '阶段请求已受理，请核对运动读回' };
    this.emit();
    return clone(this.state.production);
  }
  private checkProductionConditions(snapshot: Snapshot, requireLock: boolean) {
    const steps = this.preparationSteps(snapshot, requireLock);
    const failed = Object.entries(steps)
      .filter(([, value]) => value === 'blocked')
      .map(([key]) => key);
    if (failed.length) {
      this.state.preparation = {
        status: 'blocked',
        steps,
        updatedAt: Date.now(),
        reason: describeSteps(failed),
      };
      this.emit();
      throw new Error(`启动联锁阻止：${describeSteps(failed)}`);
    }
  }
  adjustProductionSpeed(target: number, snapshot: Snapshot) {
    const stage = this.state.production.status;
    if (
      !['linking', 'running'].includes(stage) ||
      snapshot.quality !== 'valid' ||
      !snapshot.running
    )
      throw new Error('仅允许有效联动或生产阶段调整速度');
    const p = recipeProcess(this.processRecipe());
    if (!Number.isFinite(target) || target < p.linkedSpeed || target > p.maxSpeed)
      throw new Error('目标速度超出联动至最高速度范围');
    if (stage === 'linking' && target > p.linkedSpeed) {
      // Any request above the linking speed enters production through the same interlocks.
      this.startProduction('running', snapshot);
    } else {
      this.checkProductionConditions(snapshot, stage === 'running');
    }
  }
  stopProduction() {
    this.state.engineering.webCoasting ||= ['linking', 'running'].includes(
      this.state.production.status
    );
    for (const lock of this.state.locks)
      if (lock.status === 'searching') {
        lock.status = 'unknown';
        lock.evidence = 'none';
        lock.reason = '停止中断搜索，需核对或结束旧任务';
      }
    for (const correction of this.state.corrections)
      if (correction.status === 'pending') {
        correction.status = 'unknown';
        correction.reason = '停止中断版修，需核对或结束旧任务';
      }
    if (this.state.preRegister?.status === 'running') {
      this.state.preRegister.status = 'unknown';
      this.state.preRegister.reason = '停止中断预对版';
    }
    this.jobs.clear();
    this.correctionJobs.clear();
    this.preRegisterJob = undefined;
    this.state.engineering.jog = undefined;
    this.state.engineering.pressEngaged = false;
    this.state.production = { status: 'idle', updatedAt: Date.now(), reason: '操作员停止模拟生产' };
    this.state.preparation = {
      status: 'idle',
      steps: {},
      updatedAt: Date.now(),
      reason: '已停止；重新运行前请核对准备条件',
    };
    for (const value of Object.values(this.state.automatic)) {
      value.enabled = false;
      value.status = 'off';
    }
    this.state.coating.status = 'idle';
    this.state.coating.response = 0;
    this.emit();
  }
  setAutomatic(unitId: string, enabled: boolean, snapshot: Snapshot) {
    const unit = this.measurements(snapshot).units.find((u) => u.id === unitId);
    const recipe =
      this.state.appliedRecipe ??
      this.state.recipes.find((r) => r.id === this.state.activeRecipeId);
    if (!unit || unit.id === this.referenceId() || !recipe?.units.includes(unitId))
      throw new Error('该色组不支持自动套色');
    if (
      enabled &&
      (snapshot.quality !== 'valid' ||
        !snapshot.running ||
        !Number.isFinite(unit.deviation) ||
        !this.state.locks.some((l) => l.unitId === unitId && l.status === 'locked'))
    )
      throw new Error('启用自动套色需要运行、有效偏差与已确认锁标');
    if (
      enabled &&
      (!this.frameFor(unitId) ||
        this.frameFor(unitId)!.quality !== 'valid' ||
        this.frameFor(unitId)!.fault)
    )
      throw new Error('检测信号失效');
    if (
      enabled &&
      this.state.corrections.some(
        (c) => c.unitId === unitId && ['pending', 'unknown'].includes(c.status)
      )
    )
      throw new Error('版修尚未完成或待核对');
    this.state.automatic[unitId] = { enabled, status: enabled ? 'tracking' : 'off' };
    this.emit();
  }
  setCoating(settings: CoatingSettings, snapshot: Snapshot) {
    if (snapshot.quality !== 'valid') throw new Error('数据无效，不能设置涂布');
    if (
      ![settings.circumference, settings.coefficient, settings.trim].every(Number.isFinite) ||
      settings.circumference < 100 ||
      settings.circumference > 2000 ||
      settings.coefficient < 0.1 ||
      settings.coefficient > 3 ||
      Math.abs(settings.trim) > 0.2
    )
      throw new Error('涂布范围：周长100–2000 mm，系数0.1–3，微调±0.2');
    if (
      !['print', 'soft', 'hard'].includes(settings.mode) ||
      !['same', 'different'].includes(settings.geometry)
    )
      throw new Error('涂布模式无效');
    if (
      snapshot.running &&
      (settings.mode !== this.state.coating.mode ||
        settings.geometry !== this.state.coating.geometry ||
        settings.circumference !== this.state.coating.circumference)
    )
      throw new Error('涂布模式与周长仅允许停机修改');
    this.state.coating = { ...clone(settings), response: 0, status: 'idle' };
    this.emit();
  }
  execute(command: EngineeringCommand, snapshot: Snapshot, operator?: { id: string; name: string }) {
    const e = this.state.engineering;
    if (command.type === 'jog-stop') {
      e.jog = undefined;
      this.emit();
      return;
    }
    try {
      if (snapshot.quality !== 'valid') throw new Error('数据无效，不能执行操作');
      switch (command.type) {
        case 'unit-quality': {
          if (
            !this.state.appliedRecipe?.units.includes(command.unitId) ||
            !snapshot.units.some((u) => u.id === command.unitId)
          )
            throw new Error('请先应用包含该色组的配方');
          validateQuality(command.value);
          e.qualityOverrides[command.unitId] = clone(command.value);
          break;
        }
        case 'signal-fault': {
          const channel = command.channel ?? e.views[command.unitId]?.channel ?? 'upper',
            key = `${command.unitId}:${channel}`;
          const current = e.channels[command.unitId]?.[channel];
          if (!current) throw new Error('等待采样后再注入');
          if (command.fault === 'restore') {
            const backup = e.signalBackups[key];
            if (current.quality !== 'valid' || current.fault || !current.samples.length)
              this.recoveryFrames.set(key, 0);
            if (backup) {
              this.setSignalFrame({ ...backup, channel, startedAt: Date.now() });
            } else if (current.origin !== 'synthetic' || current.quality !== 'valid' || current.fault || !current.samples.length) {
              // Older sessions may retain an injected fault after its backup was lost.
              // Resume the Mock source; only subsequent fresh frames can validate it.
              this.setSignalFrame({ ...current, channel, origin: 'synthetic', quality: 'stale',
                fault: undefined, startedAt: 0 });
            }
            delete e.signalBackups[key];
          } else {
            e.signalBackups[key] ??= clone(current);
            const fault = command.fault;
            this.setSignalFrame({
              ...current,
              origin: 'injected',
              channel,
              quality: ['eye', 'zero', 'empty', 'mismatch'].includes(fault)
                ? 'valid'
                : (fault as 'weak' | 'incomplete' | 'invalid' | 'stale'),
              fault: fault === 'eye' || fault === 'zero' ? fault : undefined,
              samples: fault === 'empty' ? [] : fault === 'mismatch' ? e.signalBackups[key].samples.map((_, i, a) => a[(i + 120) % a.length]) : e.signalBackups[key].samples,
              marks: fault === 'mismatch' ? undefined : current.marks,
            });
          }
          break;
        }
        case 'recover': {
          if (
            snapshot.running ||
            snapshot.speed !== 0 ||
            command.confirmation !== 'stopped-and-reviewed'
          )
            throw new Error('请先停止并核对当前位置');
          const reason =
            '操作员在有效停机读回下结束旧任务；旧执行结果未被判定为成功或未执行，需重新保存相位、预对版和锁标';
          const cancelled: string[] = [
            JSON.stringify({
              locks: this.state.locks,
              corrections: this.state.corrections,
              preRegister: this.state.preRegister,
              phaseRestore: this.state.phaseRestore,
              phaseValues: this.phaseSource,
            }),
          ];
          for (const l of this.state.locks)
            if (['searching', 'unknown', 'candidate', 'locked'].includes(l.status)) {
              cancelled.push(`锁标 ${l.unitId}: ${l.status}`);
              l.status = 'cancelled';
              l.reason = reason;
            }
          for (const c of this.state.corrections)
            if (['pending', 'unknown'].includes(c.status)) {
              cancelled.push(`${c.id}: ${c.status}`);
              c.status = 'cancelled';
              c.reason = reason;
            }
          if (
            this.state.preRegister &&
            ['running', 'unknown'].includes(this.state.preRegister.status)
          ) {
            cancelled.push(this.state.preRegister.id);
            this.state.preRegister.status = 'cancelled';
            this.state.preRegister.reason = reason;
          }
          if (this.state.phaseRestore?.status === 'unknown') {
            cancelled.push(`恢复 ${this.state.phaseRestore.unitId}`);
            this.state.phaseRestore.status = 'cancelled';
            this.state.phaseRestore.reason = reason;
          }
          e.candidates = {};
          e.selectedCandidates = {};
          this.jobs.clear();
          this.correctionJobs.clear();
          this.preRegisterJob = undefined;
          this.restored.clear();
          this.state.phases = [];
          this.state.preRegister = undefined;
          this.stopProduction();
          e.requestEvents.push({
            at: Date.now(),
            action: 'recover',
            status: 'cancelled',
            reason: reason + '；' + cancelled.join('、'),
          });
          break;
        }
        case 'mount': {
          this.ensureUnit(command.unitId, snapshot, true);
          if (
            this.preRegisterJob ||
            this.state.preRegister?.status === 'unknown' ||
            this.state.phaseRestore?.status === 'unknown' ||
            this.state.corrections.some((c) => ['pending', 'unknown'].includes(c.status))
          )
            throw new Error('先核对未完成操作');
          const p = recipeProcess(this.processRecipe()),
            u = p.units[command.unitId];
          const angle = (((u.keyAngle + p.mechanicalZero) % 360) + 360) % 360;
          const target = (angle / 360) * (this.processRecipe().circumference ?? 500);
          this.moveUnit(
            command.unitId,
            'vertical',
            target - (this.phaseSource[command.unitId] ?? 0)
          );
          e.mounting[command.unitId] = {
            recipeVersion: this.processRecipe().version,
            rollerId: u.rollerId,
            angle,
            phase: target,
            stoppedAtPoint: u.mountStop,
          };
          this.state.preparation.status = 'idle';
          break;
        }
        case 'capture-pass': {
          this.ensureUnit(command.unitId, snapshot, true);
          if (
            this.preRegisterJob ||
            this.state.preRegister?.status === 'unknown' ||
            this.state.phaseRestore?.status === 'unknown' ||
            this.state.corrections.some((c) => ['pending', 'unknown'].includes(c.status))
          )
            throw new Error('先核对未完成操作');
          const u = recipeProcess(this.processRecipe()).units[command.unitId];
          if (u.secondPass) throw new Error('首遍基准只能在首遍配方中记录');
          e.firstPass[command.unitId] = {
            rollerId: u.rollerId,
            circumference: this.processRecipe().circumference ?? 500,
            phase: this.phaseSource[command.unitId] ?? 0,
          };
          break;
        }
        case 'tension-disturbance': {
          if (!e.zones.some((z) => z.id === command.id)) throw new Error('张力区段不存在');
          range(command.value, -500, 500, '模拟张力扰动 N');
          e.tensionDisturbances[command.id] = command.value;
          break;
        }
        case 'capacity':
          range(command.value, this.state.recipes.length, 1000, '配方容量');
          if (!Number.isInteger(command.value)) throw new Error('容量须为整数');
          e.capacity = command.value;
          break;
        case 'view': {
          if (!snapshot.units.some((u) => u.id === command.unitId)) throw new Error('目标不存在');
          const current = e.views[command.unitId] ?? {
            channel: 'upper' as const,
            offset: 0,
            span: 1,
            frozen: false,
          };
          const view = { ...current, ...command };
          if (!['upper', 'lower'].includes(view.channel)) throw new Error('通道无效');
          if (command.center) {
            const frame = this.frameFor(command.unitId);
            const i =
              frame?.samples.reduce(
                (best, v, i, a) => (Math.abs(v) > Math.abs(a[best]) ? i : best),
                0
              ) ?? 0;
            view.offset = Math.max(
              0,
              Math.min(
                1 - view.span,
                i / Math.max(1, (frame?.samples.length ?? 1) - 1) - view.span / 2
              )
            );
          }
          range(view.span, 0.1, 1, '视口宽度');
          range(view.offset, 0, 1 - view.span, '视口位置');
          if (view.frozen && !current.frozen) {
            view.frozenSamples = clone(e.channels[command.unitId]?.upper?.samples ?? []);
            view.frozenLowerSamples = clone(e.channels[command.unitId]?.lower?.samples ?? []);
            view.frozenAt = this.frameFor(command.unitId)?.startedAt;
          }
          if (!view.frozen) { delete view.frozenSamples; delete view.frozenLowerSamples; }
          e.views[command.unitId] = view;
          this.updateWindowFreeze(command.unitId, view.frozen);
          break;
        }
        case 'unlock':
          if (
            this.jobs.has(command.unitId) ||
            this.state.locks.some((l) => l.unitId === command.unitId && l.status === 'unknown')
          )
            throw new Error('搜索未完成或结果待核对');
          this.state.locks = this.state.locks.filter((l) => l.unitId !== command.unitId);
          e.candidates[command.unitId] = [];
          delete e.selectedCandidates[command.unitId];
          this.state.automatic[command.unitId] = { enabled: false, status: 'off' };
          break;
        case 'candidate':
          if (!e.candidates[command.unitId]?.some((c) => c.id === command.id))
            throw new Error('候选不存在或已过期');
          if (this.state.locks.find((l) => l.unitId === command.unitId)?.status !== 'candidate')
            throw new Error('没有待确认候选');
          e.selectedCandidates[command.unitId] = command.id;
          break;
        case 'tension': {
          range(command.target, 0, 500, '张力 N');
          const zone = e.zones.find((z) => z.id === command.id);
          if (!zone) throw new Error('张力区段不存在');
          if (snapshot.running && (!zone.engaged || command.engaged !== zone.engaged))
            throw new Error('张力投入与撤出仅停机修改');
          if (snapshot.running && (zone.quality !== 'valid' || command.target < 1))
            throw new Error('运行张力调整需要有效反馈与正数设定');
          if (command.id === 'T4' && command.target !== zone.target) {
            const diameter = this.state.reels.find(
              (r) => r.id === 'rewinder' && r.active
            )!.diameter;
            const delta = command.target - taperTarget(e.curve, diameter);
            e.curve = {
              ...e.curve,
              startTension: Math.max(1, Math.min(500, e.curve.startTension + delta)),
              endTension: Math.max(1, Math.min(500, e.curve.endTension + delta)),
            };
          }
          zone.target = command.target;
          zone.engaged = command.engaged;
          if (!snapshot.running) this.state.preparation.status = 'idle';
          break;
        }
        case 'curve':
          if (snapshot.running) throw new Error('张力曲线仅停机修改');
          validateCurve(command.curve);
          e.curve = clone(command.curve);
          break;
        case 'reel-prepare': {
          this.checkAxis(command.id, command.axis);
          if (snapshot.running) throw new Error('预备接料仅停机操作');
          e.reelPreparation[`${command.id}:${command.axis}`] = command.prepared
            ? 'prepared'
            : 'idle';
          break;
        }
        case 'reel-limit':
          this.checkAxis(command.id, command.axis);
          if (snapshot.running) throw new Error('报警长度仅停机设置');
          range(command.length, 1, 1000000, '报警长度 m');
          e.reelLimits[`${command.id}:${command.axis}`] = command.length;
          break;
        case 'reset-total': {
          if (!operator?.id?.trim() || !operator?.name?.trim()) throw new Error('清零必须记录操作人员');
          if (snapshot.running) throw new Error('总计长仅停机清零');
          const previousLength = e.reelTotals[command.id];
          e.reelTotals[command.id] = 0;
          this.state.reelEvents.push({
            id: `total-${Date.now()}`,
            reelId: command.id,
            axis: this.state.reels.find((r) => r.id === command.id && r.active)!.axis,
            action: 'reset',
            at: Date.now(),
            operator: { id: operator.id, name: operator.name },
            previousLength,
            scope: 'total',
            detail: `${operator.name} 将本侧总计长 ${previousLength.toFixed(2)} m 清零，各轴计长与历史不变`,
          });
          break;
        }
        case 'phase-all': {
          e.phaseBatch = {};
          for (const id of this.processRecipe().units.filter((id) => id !== this.referenceId())) {
            try {
              command.action === 'save'
                ? this.savePhase(id, snapshot)
                : this.restorePhase(id, snapshot);
              e.phaseBatch[id] = '已完成';
            } catch (error) {
              e.phaseBatch[id] = (error as Error).message;
            }
          }
          break;
        }
        case 'jog': {
          if (!command.targets.length || new Set(command.targets).size !== command.targets.length)
            throw new Error('点动目标无效');
          range(command.step, 0.001, 0.2, '点动步幅');
          for (const id of command.targets) this.checkJog(id, snapshot, command.direction);
          e.jog = {
            targets: [...command.targets],
            direction: command.direction,
            step: command.step,
            expiresAt: Date.now() + 1500,
          };
          break;
        }
        case 'history-policy':
          e.resetOnReel = command.reel;
          e.resetOnPlate = command.plate;
          break;
        case 'press': {
          const reason = this.pressBlockReason(command.engaged, snapshot);
          if (reason) throw new Error(reason);
          e.pressEngaged = command.engaged;
          break;
        }
        default:
          throw new Error('不支持的工艺操作');
      }
      e.requestEvents.push({
        at: Date.now(),
        action: command.type,
        status:
          command.type === 'phase-all' && Object.values(e.phaseBatch).some((v) => v !== '已完成')
            ? 'partial'
            : 'completed',
      });
    } catch (error) {
      e.requestEvents.push({
        at: Date.now(),
        action: command.type,
        status: 'rejected',
        reason: (error as Error).message,
      });
      this.emit();
      throw error;
    }
    e.requestEvents = e.requestEvents.slice(-200);
    this.emit();
  }
  private clearProcessHistory(unitId: string, reason: string) {
    const e = this.state.engineering;
    const count = e.history.filter((s) => s.unitId === unitId).length;
    e.historyResets.push({ at: Date.now(), unitId, count, reason });
    e.history = e.history.filter((s) => s.unitId !== unitId);
  }
  private checkJog(id: string, snapshot: Snapshot, direction: CorrectionDirection) {
    const reason = this.correctionBlockReason(id, direction, 0.001, snapshot, true);
    if (reason) throw new Error(reason);
  }

  private advanceEngineering(snapshot: Snapshot, now: number) {
    const e = this.state.engineering;
    const valid = snapshot.quality === 'valid' && snapshot.fieldQuality?.tension === 'valid';
    const reel = this.state.reels.find((r) => r.id === 'rewinder' && r.active)!;
    for (const [i, zone] of e.zones.entries()) {
      const target = i === 3 ? taperTarget(e.curve, reel.diameter) : zone.target;
      if (i === 3) zone.target = target;
      zone.quality = valid
        ? 'valid'
        : snapshot.quality !== 'valid'
          ? snapshot.quality
          : (snapshot.fieldQuality?.tension ?? 'invalid');
      const desired = zone.engaged
        ? Math.max(0, target + (e.tensionDisturbances[zone.id] ?? 0))
        : 0;
      zone.actual = valid
        ? zone.actual === null ||
          !zone.engaged ||
          e.tensionDisturbances[zone.id] === undefined ||
          (!e.tensionDisturbances[zone.id] && Math.abs(zone.actual - target) < 0.1)
          ? desired
          : zone.actual + (desired - zone.actual) * 0.5
        : null;
      zone.dancerPercent = valid ? (zone.engaged ? 50 + Math.sin(now / 2000 + i) * 2 : 0) : null;
      zone.dancerRaw = zone.dancerPercent === null ? null : Math.round(zone.dancerPercent * 40.95);
    }
    e.tensionHistory.push({ at: now, values: e.zones.map((z) => z.actual) });
    e.tensionHistory = e.tensionHistory.slice(-600);
    if (e.jog) {
      try {
        if (now > e.jog.expiresAt || snapshot.quality !== 'valid')
          throw new Error('点动看门狗或数据失效');
        for (const id of e.jog.targets) this.checkJog(id, snapshot, e.jog.direction);
        for (const id of e.jog.targets) {
          const axis = e.jog.direction.startsWith('vertical') ? 'vertical' : 'horizontal';
          const polarity =
            axis === 'vertical' &&
            recipeProcess(this.processRecipe()).units[id].pressure === 'negative'
              ? -1
              : 1;
          this.moveUnit(
            id,
            axis,
            (e.jog.direction.endsWith('plus') ? 1 : -1) * e.jog.step * polarity
          );
        }
      } catch (error) {
        e.requestEvents.push({
          at: now,
          action: 'jog',
          status: 'stopped',
          reason: (error as Error).message,
        });
        e.jog = undefined;
      }
    }
    for (const unit of this.measurements(snapshot).units) {
      e.history.push({
        at: now,
        unitId: unit.id,
        vertical:
          snapshot.quality === 'valid' && Number.isFinite(unit.deviation) ? unit.deviation! : null,
        horizontal:
          snapshot.quality === 'valid' && Number.isFinite(unit.horizontalDeviation)
            ? unit.horizontalDeviation!
            : null,
        speed: snapshot.speed,
      });
    }
    e.history = e.history.slice(-8400);
    const p = recipeProcess(this.processRecipe());
    if (
      p.autoPhase &&
      snapshot.running &&
      snapshot.quality === 'valid' &&
      snapshot.speed >= p.autoPhaseMinSpeed &&
      now - (e.autoPhaseAt ?? 0) >= 5000 &&
      !this.preRegisterJob &&
      !this.state.corrections.some((c) => ['pending', 'unknown'].includes(c.status)) &&
      this.state.phaseRestore?.status !== 'unknown'
    ) {
      for (const id of this.processRecipe().units.filter((id) => id !== p.reference)) {
        const unit = this.measurements(snapshot).units.find((u) => u.id === id);
        if (!unit || !Number.isFinite(unit.deviation)) continue;
        const current = this.phaseSource[id] ?? 0;
        const record = {
          unitId: id,
          rollerId: p.units[id].rollerId,
          recipeId: this.processRecipe().id,
          recipeVersion: this.processRecipe().version,
          source: 'mock-phase' as const,
          unit: 'mm' as const,
          quality: 'valid' as const,
          current,
          saved: current,
          compensation: p.units[id].compensation,
          updatedAt: now,
        };
        this.state.phases = [...this.state.phases.filter((s) => s.unitId !== id), record];
      }
      e.autoPhaseAt = now;
    }
  }

  advance(snapshot: Snapshot) {
    const now = Date.now();
    if (snapshot.quality === 'valid' && !snapshot.running)
      this.state.engineering.webCoasting = false;
    if (snapshot.quality !== 'valid') {
      for (const lock of this.state.locks)
        if (['locked', 'candidate'].includes(lock.status)) {
          lock.status = 'no-result';
          lock.reason = '连接或数据质量失效，恢复后需重新搜索锁标';
        }
      this.state.engineering.jog = undefined;
    }
    for (const unit of snapshot.units)
      this.phaseSource[unit.id] ??=
        unit.id === this.referenceId() ? 0 : Number((Number(unit.id.slice(2)) * 0.006).toFixed(3));
    // Stream freshness is independent of viewport/manual freeze and machine motion.
    for (const [id, channels] of Object.entries(this.state.engineering.channels)) {
      for (const channel of ['upper', 'lower'] as const) {
        const frame = channels[channel];
        if (
          frame &&
          (frame.origin !== 'synthetic' ||
            this.pausedSignals.has(id) ||
            snapshot.quality !== 'valid') &&
          now - (frame.receivedAt ?? frame.startedAt) > 2000 &&
          (frame.quality === 'valid' || frame.recovering)
        ) {
          this.setSignalFrame({ ...frame, channel, quality: 'stale' }, false);
          this.recoveryFrames.set(`${id}:${channel}`, 0);
        }
      }
    }
    for (const unit of snapshot.units) {
      const acquisition: Array<Omit<SignalFrame, 'sequence'>> = [];
      for (const channel of ['upper', 'lower'] as const) {
        const current = this.state.engineering.channels[unit.id]?.[channel];
        if (
          this.pausedSignals.has(unit.id) ||
          snapshot.quality !== 'valid' ||
          (current && current.origin !== 'synthetic') ||
          (current && now - current.startedAt < 500) ||
          this.state.engineering.signalBackups[`${unit.id}:${channel}`]
        )
          continue;
        const rule = recipeProcess(this.processRecipe()).units[unit.id];
        const shift = (((((((rule?.markAngle ?? 0) + 180) % 360) + 360) % 360) - 180) / 360) * 300;
        const centers = rule?.singleMark === false ? [Math.round(385 + shift), Math.round(928 + shift)] : [Math.round(385 + shift)];
        const pulse = (x: number, width: number) =>
          rule?.markShape === 'triangle'
            ? Math.max(0, 1 - Math.abs(x) / (width * 2))
            : Math.exp(-Math.pow(x / width, 2));
        let samples = Array.from({ length: 1200 }, (_, i) =>
          Number((pulse(i - centers[0], 15) + (centers[1] !== undefined ? 0.7 * pulse(i - centers[1], 22) : 0)).toFixed(6))
        );
        if (channel === 'lower') samples = samples.map(v => -v);
        acquisition.push(
          {
            unitId: unit.id,
            channel,
            origin: 'synthetic',
            acquisitionId: `mock:${Math.floor(now / 500)}`,
            samples,
            marks: centers.map((i) => ({
              position: i / 1199,
              shape: rule?.markShape ?? 'line',
              order: rule?.markOrder ?? Number(unit.id.slice(2)),
              angle: rule?.markAngle ?? 0,
            })),
            quality: 'valid',
            startedAt: now,
            sampleIntervalMs: 500 / 1200,
          }
        );
      }
      if (acquisition.length === 2)
        this.setSignalAcquisition(acquisition[0], acquisition[1], false);
      else for (const frame of acquisition) this.setSignalFrame(frame, false);
    }
    for (const unit of snapshot.units) this.refreshJointLock(unit.id);
    const elapsed = Math.max(0, Math.min(2, (now - this.lastAdvanceAt) / 1000));
    this.lastAdvanceAt = now;
    if (
      snapshot.quality === 'valid' &&
      snapshot.running &&
      (['linking', 'running'].includes(this.state.production.status) ||
        this.state.engineering.webCoasting)
    ) {
      for (const reel of this.state.reels.filter((r) => r.active)) {
        const previous = reel.length;
        const amount = (Math.max(0, snapshot.speed) * elapsed) / 60;
        reel.length += amount;
        this.state.engineering.reelTotals[reel.id] += amount;
        const thickness = (this.processRecipe().thickness ?? 12) / 1000;
        const area = (4 * amount * 1000 * thickness) / Math.PI;
        reel.diameter = Math.sqrt(
          Math.max(50 * 50, reel.diameter * reel.diameter + (reel.id === 'rewinder' ? area : -area))
        );
        const limit = this.state.engineering.reelLimits[`${reel.id}:${reel.axis}`] ?? 20000;
        if (previous < limit && reel.length >= limit)
          this.state.reelEvents.push({
            id: `length-${now}-${reel.id}`,
            reelId: reel.id,
            axis: reel.axis,
            action: 'length-warning',
            at: now,
            detail: '达到 Mock 到长提醒阈值',
          });
      }
    }
    this.advanceEngineering(snapshot, now);
    for (const [id, automatic] of Object.entries(this.state.automatic)) {
      if (!automatic.enabled) continue;
      const unit = this.measurements(snapshot).units.find((u) => u.id === id);
      const frame = this.frameFor(id);
      if (
        snapshot.quality !== 'valid' ||
        !snapshot.running ||
        !unit ||
        !Number.isFinite(unit.deviation) ||
        (frame && (frame.quality !== 'valid' || !frame.samples.length || !!frame.fault)) ||
        !this.state.locks.some((l) => l.unitId === id && l.status === 'locked')
      ) {
        automatic.enabled = false;
        automatic.status = 'blocked';
        automatic.reason = '运行、信号或锁标条件失效，请处理后手动启用';
        continue;
      }
      this.moveUnit(id, 'vertical', -unit.deviation! * 0.5);
      if (Number.isFinite(unit.horizontalDeviation))
        this.moveUnit(id, 'horizontal', -unit.horizontalDeviation! * 0.5);
    }
    const coating = this.state.coating;
    const recipe = this.state.appliedRecipe;
    coating.status =
      snapshot.quality !== 'valid'
        ? 'blocked'
        : snapshot.running && coating.mode !== 'print'
          ? 'running'
          : 'idle';
    coating.response =
      coating.status === 'running'
        ? snapshot.speed *
          coating.coefficient *
          (1 + coating.trim) *
          (coating.geometry === 'different'
            ? (recipe?.circumference ?? 500) / coating.circumference
            : 1)
        : 0;
    if (
      ['low-speed', 'linking', 'running'].includes(this.state.production.status) &&
      (snapshot.quality !== 'valid' ||
        snapshot.fieldQuality?.tension !== 'valid' ||
        snapshot.units.some(
          (u) => u.alarm && !u.deviationAlarm && this.processRecipe().units.includes(u.id)
        ) ||
        !snapshot.running ||
        Object.entries(
          this.preparationSteps(snapshot, this.state.production.status === 'running')
        ).some(
          ([key, value]) =>
            ['recipe', 'tension', 'lock', 'press'].includes(key) && value === 'blocked'
        ))
    ) {
      this.stopProduction();
      this.state.production = {
        status: 'unknown',
        updatedAt: Date.now(),
        reason: '运行条件失效；处理异常后停止并重新核对准备条件',
      };
      this.state.preparation.status = 'blocked';
      this.state.preparation.reason = this.state.production.reason;
    }
    for (const [unitId, job] of this.jobs) {
      if (job.step++ === 0) continue;
      const unit = this.measurements(snapshot).units.find((item) => item.id === unitId);
      const validForCompletion =
        snapshot.quality === 'valid' &&
        snapshot.running &&
        !!unit &&
        unit.id !== this.referenceId() &&
        !!this.frameFor(unitId) &&
        this.frameFor(unitId)!.quality === 'valid' &&
        !this.frameFor(unitId)!.fault &&
        this.frameFor(unitId)!.samples.length > 0;
      let status: LockMarkStatus = !validForCompletion
        ? 'unknown'
        : job.outcome === 'success'
          ? 'candidate'
          : job.outcome === 'no-result'
            ? 'no-result'
            : 'unknown';
      if (status === 'candidate' || (validForCompletion && job.outcome === 'timeout-applied')) {
        const candidates = this.candidatesFor(unitId);
        this.state.engineering.candidates[unitId] = candidates;
        if (candidates.length === 1)
          this.state.engineering.selectedCandidates[unitId] = candidates[0].id;
        else delete this.state.engineering.selectedCandidates[unitId];
        if (!candidates.length) status = 'no-result';
      }
      const evidence =
        status === 'unknown'
          ? job.outcome === 'timeout-applied'
            ? 'applied'
            : job.outcome === 'timeout'
              ? 'none'
              : 'not-applied'
          : undefined;
      this.state.locks = this.state.locks.map((item) =>
        item.unitId === unitId
          ? {
              ...item,
              status,
              evidence,
              updatedAt: Date.now(),
              reason: !validForCompletion
                ? '搜索期间数据或运行条件失效，请核对后再试'
                : status === 'candidate'
                  ? '发现锁标候选，请确认后锁定'
                  : status === 'no-result'
                    ? (this.frameFor(unitId)?.jointReason || '本次采样未发现联合候选锁标')
                    : '响应超时，请核对锁标状态',
            }
          : item
      );
      this.jobs.delete(unitId);
    }
    for (const [id, job] of this.correctionJobs) {
      if (job.step++ === 0) continue;
      const current = this.state.corrections.find((item) => item.id === id);
      if (!current) {
        this.correctionJobs.delete(id);
        continue;
      }
      const outcome = job.outcome;
      const target = this.measurements(snapshot).units.find((unit) => unit.id === current.unitId);
      const valid =
        snapshot.quality === 'valid' &&
        snapshot.running &&
        !!target &&
        target.id !== this.referenceId() &&
        Number.isFinite(
          current.direction.startsWith('horizontal') ? target.horizontalDeviation : target.deviation
        ) &&
        this.state.locks.some((lock) => lock.unitId === current.unitId && lock.status === 'locked');
      const polarity =
        recipeProcess(this.processRecipe()).units[current.unitId]?.pressure === 'negative' ? -1 : 1;
      const applied =
        (current.direction.endsWith('plus') ? current.step : -current.step) *
        (current.direction.startsWith('vertical') ? polarity : 1);
      const next =
        outcome === 'success' && valid
          ? {
              ...current,
              status: 'completed' as const,
              applied,
              reason: '已获得模拟版修完成反馈',
              updatedAt: Date.now(),
            }
          : {
              ...current,
              status: outcome === 'reject' ? ('rejected' as const) : ('unknown' as const),
              reason:
                outcome === 'reject'
                  ? '模拟控制器拒绝版修请求'
                  : outcome === 'timeout'
                    ? '版修响应超时，结果待核对'
                    : '版修完成前数据、运行条件或锁标状态失效，结果待核对',
              updatedAt: Date.now(),
            };
      this.state.corrections = this.state.corrections.map((item) => (item.id === id ? next : item));
      if (next.status === 'completed') {
        this.moveUnit(
          current.unitId,
          current.direction.startsWith('vertical') ? 'vertical' : 'horizontal',
          applied
        );
      }
      this.correctionJobs.delete(id);
    }
    if (this.preRegisterJob) {
      const job = this.state.preRegister!;
      if (this.preRegisterJob.step++ === 0)
        this.state.preRegister = { ...job, progress: 50, updatedAt: Date.now() };
      else {
        const currentRecipe =
          this.state.appliedRecipe ??
          this.state.recipes.find((recipe) => recipe.id === this.preRegisterJob!.recipeId);
        const valid =
          snapshot.quality === 'valid' &&
          !snapshot.running &&
          this.state.activeRecipeId === this.preRegisterJob.recipeId &&
          currentRecipe?.version === this.preRegisterJob.recipeVersion;
        const outcome = valid ? this.preRegisterJob.outcome : 'interrupted';
        const targetResults = Object.fromEntries(
          job.targets.map((unitId) => {
            const target = this.measurements(snapshot).units.find((unit) => unit.id === unitId);
            const present = !!target && target.id !== this.referenceId();
            const targetValid =
              present && target.deviation !== null && Number.isFinite(target.deviation);
            return [
              unitId,
              !present
                ? 'missing'
                : !valid || !targetValid
                  ? 'failed'
                  : outcome === 'timeout'
                    ? 'unknown'
                    : outcome === 'partial' && unitId === job.targets.at(-1)
                      ? 'failed'
                      : outcome === 'success' || outcome === 'partial'
                        ? 'completed'
                        : 'failed',
            ];
          })
        ) as PreRegisterJob['targetResults'];
        const allCompleted = Object.values(targetResults).every((result) => result === 'completed');
        const hasMissing = Object.values(targetResults).some((result) => result === 'missing');
        const status =
          !valid || outcome === 'interrupted'
            ? 'interrupted'
            : outcome === 'timeout'
              ? 'unknown'
              : allCompleted
                ? 'completed'
                : 'partial';
        this.state.preRegister = {
          ...job,
          targetResults,
          status,
          progress: allCompleted
            ? 100
            : Math.round(
                (Object.values(targetResults).filter((result) => result === 'completed').length /
                  job.targets.length) *
                  100
              ),
          updatedAt: Date.now(),
          reason:
            status === 'completed'
              ? '预对版完成，已核对全部目标'
              : status === 'partial'
                ? `${hasMissing ? '目标色组缺失；' : ''}部分色组未完成，不能报告整体成功`
                : status === 'unknown'
                  ? '响应超时，结果待核对'
                  : '执行条件失效或任务被中断',
        };
        for (const id of job.targets)
          if (targetResults[id] === 'completed') {
            const phase = this.state.phases.find((p) => p.unitId === id);
            const p = recipeProcess(this.processRecipe());
            const sign = p.webPath === 'direct' ? 1 : -1;
            const circumference = this.processRecipe().circumference ?? 500;
            const baseline = p.units[id]?.secondPass
              ? (this.state.engineering.firstPass[id]?.phase ?? 0)
              : 0;
            const targetPhase =
              baseline +
              (job.mode === 'A'
                ? sign * (p.webLength % circumference) + (p.mechanicalZero / 360) * circumference
                : (phase?.compensation ?? p.units[id]?.compensation ?? 0) +
                  (p.units[id]?.setDifference ?? 0));
            this.moveUnit(id, 'vertical', targetPhase - (this.phaseSource[id] ?? 0));
          }
        this.preRegisterJob = undefined;
      }
    }
    this.state.preparation.steps = this.preparationSteps(
      snapshot,
      this.state.production.status === 'running'
    );
    this.emit();
  }
}

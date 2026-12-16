import { requestPending, type DiagnosticScenario } from '../domain/diagnostics';
import { statisticsRules, type StatisticsOptions, type StatisticsPreview } from '../domain/deviationStatistics';
import { recordId } from '../domain/recordId';
import {
  processMeasurements,
  selectedSignalFrames,
  engineeringCommandPermissions,
  recipeProcess,
  type EngineeringCommand,
} from '../domain/processEngineering';
import { presentationFor } from '../domain/presentation';
import { featureEnabled } from '../domain/features';
import { bindingError } from '../domain/pages';
import { computed, ref, shallowRef, onScopeDispose, readonly, watch, markRaw, toRaw } from 'vue';
import { defineStore } from 'pinia';
import {
  clone,
  parseUnitCount,
  defaultConfig,
  validateConfig,
  type HmiConfig,
  type Release,
} from '../domain/config';
import { publishBlockers, type Scenario } from '../domain/machine';

import type { ConfigurationState } from '../services/configuration';
import { createMockServices } from '../services/mockRuntime';
import { permissionReason } from '../services/identity';
import type { Permission } from '../domain/services';
import type { ProcessService } from '../domain/process';
import {
  capabilityErrors,
  type CommandRequest,
  type Role,
  type WorkbenchServices,
} from '../domain/services';
export function defineWorkbench(
  factory: () => WorkbenchServices = createMockServices,
  id = 'workbench'
) {
  return defineStore(id, () => {
    const services = factory();
    const device = readonly(services.device);
    const auditError = shallowRef(services.audit.error());
    const configurations = services.configuration;
    const identity = shallowRef(services.identity.current());
    const authMessage = shallowRef('');
    function permissionBlockReason(permission: Permission) {
      void identity.value;
      return permissionReason(services.identity.current(), permission) ||
        (services.identity.can(permission) ? '' : '当前身份没有此操作权限，请重新核对授权');
    }
    const canConfigure = computed(() => !permissionBlockReason('configure'));
    const sessionNotice = computed(() => !identity.value.active
      ? permissionBlockReason('operate')
      : identity.value.role !== 'operator' ? permissionBlockReason('engineering') : '');
    const role = computed({
      get: () => identity.value.role,
      set: (value: Role) => services.demo.setRole(value),
    });
    services.process.setCapabilities(
      services.state.read().units.length ? defaultConfig().structure.unwind : 1,
      defaultConfig().structure.rewind
    );
    const liveSnapshot = shallowRef(services.state.read());
    const tensionTargets = ref(services.state.tensionTargets());
    type RecipeSession = { draft: import('../domain/process').Recipe; original: string; step?: number; guided?: boolean; structure?: string };
    const recipeEditorSession = ref<RecipeSession>();
    const recipeSessions = new Map<string, RecipeSession>();
    const windowSessions = new Map<string, import('../domain/process').DetectionWindow[]>();
    let switchingIdentity = false;
    const preparationDirty = computed(() => !!recipeEditorSession.value && JSON.stringify(recipeEditorSession.value.draft) !== recipeEditorSession.value.original);
    const preparationStorageError = ref('');
    const preparationRestored = ref(false);
    const preparationKey = `gravure-workspace-demo:${device.id.toLowerCase()}:preparation:v1`;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(preparationKey);
        if (raw) {
          const data = JSON.parse(raw);
          if (data.schema !== 1) throw new Error('草稿格式无效');
          const sessions = data.sessions ?? (data.session ? { [data.ownerId ?? 'mock-admin']: data.session } : {});
          for (const [owner, value] of Object.entries(sessions)) {
            const session = value as RecipeSession;
            if (!session?.draft?.id || !Array.isArray(session.draft.units) || typeof session.original !== 'string') throw new Error('草稿格式无效');
            for (const candidate of [session.draft, JSON.parse(session.original)]) {
              if (!candidate || typeof candidate.name !== 'string' || typeof candidate.material !== 'string' || typeof candidate.id !== 'string' || !Array.isArray(candidate.units) || !candidate.units.every((id: unknown) => typeof id === 'string')) throw new Error('草稿内容无效');
              recipeProcess(candidate);
              if (candidate.preparation && (!Array.isArray(candidate.preparation.protectedFields) || !Array.isArray(candidate.preparation.pendingMaterial))) throw new Error('草稿复核信息无效');
            }
            if (![0, 1, 2, 3].includes(session.step ?? 0)) session.step = 0;
            recipeSessions.set(owner, session);
          }
          recipeEditorSession.value = recipeSessions.get(identity.value.id);
          preparationRestored.value = !!recipeEditorSession.value;
        }
      }
    } catch { recipeSessions.clear(); preparationStorageError.value = '无法恢复准备草稿，请重新载入配方'; }
    watch(recipeEditorSession, (session) => {
      try {
        if (session && services.identity.can('engineering') && typeof localStorage !== 'undefined') {
          recipeSessions.set(identity.value.id, structuredClone(toRaw(session)));
          localStorage.setItem(preparationKey, JSON.stringify({ schema: 1, ownerId: identity.value.id, session, sessions: Object.fromEntries(recipeSessions) }));
        }
        preparationStorageError.value = '';
      } catch { preparationStorageError.value = '准备草稿未能保存到浏览器，请勿刷新或关闭'; }
    }, { deep: true, flush: 'sync' });
    function setWorkflowScenario(scenario: import('../domain/workflow').WorkflowScenario) {
      preparationGuard();
      processGuard();
      services.process.setWorkflowScenario(scenario, liveSnapshot.value);
    }
    const demoOutcomes = ref<{
      search: import('../domain/process').ProcessOutcome;
      phase: import('../domain/process').PreRegisterOutcome;
      correction: import('../domain/process').CorrectionOutcome;
    }>({ search: 'success', phase: 'success', correction: 'success' });
    const processState = shallowRef(services.process.read());
    const deviationStatistics = shallowRef(services.deviationStatistics.read());
    const statisticsError = shallowRef(services.deviationStatistics.error());
    function reloadStatistics() {
      services.deviationStatistics.reload();
      deviationStatistics.value = services.deviationStatistics.read();
      statisticsError.value = services.deviationStatistics.error();
    }
    function syncStatistics() {
      const process = services.process.read();
      const snapshot = services.state.read();
      if (process.appliedRecipe) {
        const measured = processMeasurements(snapshot, process.appliedRecipe, process.correctionValues,
          selectedSignalFrames(process), process.windows, process.engineering.qualityOverrides);
        services.deviationStatistics.ingest(measured, statisticsRules(process, runtimeConfig.value.structure.units), Date.now(), process);
      }
      deviationStatistics.value = services.deviationStatistics.read();
      statisticsError.value = services.deviationStatistics.error();
    }
    function previewStatistics(keys: string[]) {
      if (!featureEnabled(runtimeConfig.value, 'statistics')) throw new Error('本机未启用偏差统计');
      processGuard();
      syncStatistics();
      return services.deviationStatistics.preview(keys);
    }
    function resetStatistics(preview: StatisticsPreview) {
      if (!featureEnabled(runtimeConfig.value, 'statistics')) throw new Error('本机未启用偏差统计');
      processGuard();
      syncStatistics();
      try { services.deviationStatistics.reset(preview); }
      finally { deviationStatistics.value = services.deviationStatistics.read(); statisticsError.value = services.deviationStatistics.error(); }
    }
    function configureStatistics(preview: StatisticsPreview, options: StatisticsOptions) {
      if (!featureEnabled(runtimeConfig.value, 'statistics')) throw new Error('本机未启用偏差统计');
      engineeringGuard();
      syncStatistics();
      try { services.deviationStatistics.configure(preview, options); }
      finally { deviationStatistics.value = services.deviationStatistics.read(); statisticsError.value = services.deviationStatistics.error(); }
    }
    const windowStorageKey = `gravure-workspace-demo:${device.id.toLowerCase()}:window-drafts:v1`;
    function restoreWindows(owner: string) {
      for (const window of services.process.read().windowDrafts) services.process.cancelWindow(window.unitId);
      for (const window of (windowSessions.get(owner) ?? []).filter(w => !w.applied)) {
        try { services.process.setWindowDraft(window); }
        catch { preparationStorageError.value = '部分检测窗草稿与当前配方不兼容，请重新核对'; }
      }
    }
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(windowStorageKey);
      if (raw) {
        const data = JSON.parse(raw);
        for (const [owner, windows] of Object.entries(data.sessions ?? {})) {
          if (!Array.isArray(windows)) throw new Error('检测窗草稿格式无效');
          windowSessions.set(owner, windows);
        }
        restoreWindows(identity.value.id);
      }
    } catch { preparationStorageError.value = '检测窗草稿缓存损坏，请重新核对'; }
    let persistedWindows = '';
    const unsubscribeProcess = services.process.subscribe((value) => {
      processState.value = value;
      if (!switchingIdentity) {
        windowSessions.set(identity.value.id, value.windowDrafts);
        const payload = JSON.stringify({ sessions: Object.fromEntries(windowSessions) });
        if (payload !== persistedWindows) {
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(windowStorageKey, payload);
            persistedWindows = payload;
          } catch { preparationStorageError.value = '检测窗草稿未能保存，请勿刷新或关闭'; }
        }
      }
    });
    const alarmRecords = shallowRef(services.history.alarms());
    const operations = shallowRef(services.history.operations());
    const serviceError = ref(services.history.error());
    const scenario = computed({
      get: () => {
        // Runtime emits for scenario and production-speed changes alike.
        void liveSnapshot.value;
        return services.demo.scenario();
      },
      set: (value: Scenario) => {
        services.demo.setScenario(value);
      },
    });
    const unsubscribeIdentity = services.identity.subscribe((value) => {
      const previous = identity.value;
      if (previous.id !== value.id) {
        if (recipeEditorSession.value) recipeSessions.set(previous.id, structuredClone(toRaw(recipeEditorSession.value)));
        windowSessions.set(previous.id, services.process.read().windowDrafts);
        switchingIdentity = true;
        restoreWindows(value.id);
        switchingIdentity = false;
        identity.value = value;
        recipeEditorSession.value = recipeSessions.get(value.id);
        preparationRestored.value = !!recipeEditorSession.value;
      }
      identity.value = value;
      // Revocation ends only the locally renewed jog lease, never machine production.
      if ((previous.id !== value.id || !services.identity.can('engineering')) && services.process.read().engineering.jog)
        services.process.execute({ type: 'jog-stop' }, liveSnapshot.value);
    });
    const reflectedTension = new Set<string>();
    let rereadingHistory = false;
    function reloadHistory() {
      rereadingHistory = true;
      try { services.history.reload(); } finally { rereadingHistory = false; }
    }
    const unsubscribeState = services.state.subscribe((value) => {
      liveSnapshot.value = value;
      auditError.value = services.audit.error();
      tensionTargets.value = services.state.tensionTargets();
      alarmRecords.value = services.history.alarms();
      operations.value = services.history.operations();
      serviceError.value = services.history.error();
      for (const o of operations.value)
        if (o.action === 'set-tension' && o.status === 'completed' && !reflectedTension.has(o.id)) {
          reflectedTension.add(o.id);
          if (rereadingHistory) continue;
          const zone = processState.value.engineering.zones.find((z) => z.id === o.target);
          if (zone && typeof o.readback === 'number' && o.readback >= 0)
            services.process.execute(
              { type: 'tension', id: zone.id, target: o.readback, engaged: zone.engaged },
              value
            );
        }
    });
    function dispose() {
      unsubscribeIdentity();
      unsubscribeState();
      unsubscribeProcess();
      services.state.dispose();
    }
    onScopeDispose(dispose);
    const draft = ref(defaultConfig());
    const unitInput = ref(String(draft.value.structure.units));
    watch(
      () => draft.value.structure.units,
      (value) => {
        unitInput.value = String(value);
      },
      { flush: 'sync' }
    );
    const unitInputError = computed(() => {
      try {
        parseUnitCount(unitInput.value, device.capabilities.units);
        return '';
      } catch (error) {
        return (error as Error).message;
      }
    });
    function commitUnitInput() {
      if (!services.identity.can('configure') || pending.value) return false;
      if (unitInputError.value) return false;
      const next = clone(draft.value);
      next.structure.units = parseUnitCount(unitInput.value, device.capabilities.units);
      edit(next);
      unitInput.value = String(next.structure.units);
      return true;
    }
    const published = ref<Release | null>(null);
    const history = ref<Release[]>([]);
    const revision = ref(0);
    const storageError = ref('');
    const saved = ref(JSON.stringify(draft.value));
    const undoStack = ref<HmiConfig[]>([]);
    const redoStack = ref<HmiConfig[]>([]);
    const editSource = ref<string>();
    const undoSources: (string | undefined)[] = [];
    const redoSources: (string | undefined)[] = [];
    const pending = ref(false);
    const unresolved = ref(false);
    const publishResult = ref('');
    const preview = ref(false);
    const runtimeConfig = computed(() => published.value?.config ?? defaultConfig());
    const activeConfig = computed(() => (preview.value ? draft.value : runtimeConfig.value));
    // Preview selects a view of the runtime; editing structure never reconfigures the device source.
    const snapshot = computed(() => ({
      ...liveSnapshot.value,
      length:
        processState.value.reels.find((r) => r.id === 'rewinder' && r.active)?.length ??
        liveSnapshot.value.length,
      tension: processState.value.engineering.zones.map((z) => z.actual ?? Number.NaN),
      units: (processState.value.appliedRecipe
        ? processMeasurements(
            liveSnapshot.value,
            processState.value.appliedRecipe,
            processState.value.correctionValues,
            selectedSignalFrames(processState.value),
            processState.value.windows,
            processState.value.engineering.qualityOverrides
          )
        : liveSnapshot.value
      ).units.filter((u) => Number(u.id.slice(2)) <= activeConfig.value.structure.units).map(u => ({
        ...u,
        // Display the shared warning on its object; demo warnings do not add device interlocks.
        alarm: u.alarm || alarmRecords.value.some(a => a.conditionSource === 'demo' && a.active && ['unit', 'signal'].includes(a.scope) && a.sourceId === u.id),
      })),
    }));
    const unpublishedChanges = computed(
      () =>
        !published.value || JSON.stringify(draft.value) !== JSON.stringify(published.value.config)
    );
    const dirty = computed(
      () =>
        JSON.stringify(draft.value) !== saved.value ||
        unitInput.value !== String(draft.value.structure.units)
    );
    const errors = computed(() => [
      ...(unitInputError.value ? [unitInputError.value] : []),
      ...validateConfig(draft.value),
      ...capabilityErrors(services.device, draft.value.structure, draft.value.modules, draft.value.features),
    ]);
    const blockers = computed(() => [
      ...(permissionBlockReason('publish') ? [permissionBlockReason('publish')] : []),
      ...errors.value,
      ...publishBlockers(liveSnapshot.value, role.value, pending.value),
      ...(!services.identity.can('publish') ? ['当前身份无发布权限或会话已失效'] : []),
      ...(operations.value.some((o) =>
        ['requested', 'accepted', 'readback', 'unknown'].includes(o.status)
      )
        ? ['存在未完成控制操作，请先核对结果']
        : []),
      ...(diagnostics.value.requests.some(requestPending) ? ['存在未完成轴确认，请先核对原请求'] : []),
      ...(diagnosticsError.value && !diagnosticHistoryWarning.value ? [diagnosticsError.value] : []),
      ...(settingsState.value.requests.some(r => ['accepted','requested','unknown'].includes(r.status)) ? ['设置操作待核对'] : []),
      ...(serviceError.value ? [serviceError.value] : []),
      ...(unresolved.value ? ['上次发布结果待核对，请先查询运行版本'] : []),
    ]);
    function acceptState(data: ConfigurationState) {
      const changed =
        JSON.stringify(published.value?.config.structure) !==
        JSON.stringify(data.published?.config.structure);
      published.value = data.published;
      services.process.setWorkflow(data.published?.config.workflow);
      if (changed && data.published)
        services.demo.activateStructure(data.published.config.structure);
      if (data.published)
        services.process.setCapabilities(
          data.published.config.structure.unwind,
          data.published.config.structure.rewind
        );
      history.value = data.history;
      revision.value = data.revision;
      saved.value = JSON.stringify(data.draft);
      unresolved.value = !!data.publication;
    }
    try {
      const data = configurations.load();
      if (data) {
        draft.value = data.draft;
        acceptState(data);
        if (unresolved.value) publishResult.value = '结果待核对：未自动重试，请核对运行版本';
      }
    } catch (e) {
      storageError.value = String(e);
    }
    const configSessions = new Map<
      string,
      { draft: HmiConfig; unitInput: string; undo: HmiConfig[]; redo: HmiConfig[] }
    >();
    watch(
      () => identity.value,
      (value, previous) => {
        if (previous.active && (!value.active || previous.id !== value.id))
          configSessions.set(previous.id, {
            draft: clone(draft.value),
            unitInput: unitInput.value,
            undo: clone(undoStack.value),
            redo: clone(redoStack.value),
          });
        if (value.active && (previous.id !== value.id || !previous.active)) {
          const personal = configSessions.get(value.id);
          draft.value = personal ? clone(personal.draft) : JSON.parse(saved.value);
          unitInput.value = personal?.unitInput ?? String(draft.value.structure.units);
          undoStack.value = personal ? clone(personal.undo) : [];
          redoStack.value = personal ? clone(personal.redo) : [];
          undoSources.length = 0;
          redoSources.length = 0;
        }
      },
      { flush: 'sync' }
    );
    const settings = markRaw(services.settings);
    const accounts = markRaw(services.accounts);
    settings.setGuard((kind, target) => preview.value ? '配置预览禁止写入 / Preview is read-only'
      : pending.value || unresolved.value ? '配置待核对 / Configuration pending'
      : kind === 'maintenance' && !featureEnabled(runtimeConfig.value, 'maintenance') ? '本机未启用维护保养'
      : (kind === 'parameters' || kind === 'enable' || (kind === 'restore' && target !== 'system')) && !featureEnabled(runtimeConfig.value, 'control-parameters') ? '本机未启用控制参数'
      : storageError.value || (diagnostics.value.requests.some(requestPending) ? '轴确认待核对 / Drive confirmation pending' : ''));
    accounts.setGuard(() => preview.value ? '配置预览禁止账号管理 / Account management unavailable in preview' : '');
    const settingsState = shallowRef(settings.read());
    const settingsError = ref(settings.error());
    function refreshSettings() {settingsState.value=settings.read();settingsError.value=settings.error();}
    services.diagnostics.setGuard(() => !featureEnabled(runtimeConfig.value, 'diagnostics') ? '本机未启用设备诊断' : preview.value ? '当前为预览，禁止设备操作' : pending.value || unresolved.value ? '配置发布或核对期间禁止设备操作' : storageError.value ? '配置存储不可用' : '');
    const diagnostics = shallowRef(services.diagnostics.read());
    const diagnosticAxes = shallowRef(services.diagnostics.axes());
    const diagnosticsError = shallowRef(services.diagnostics.error());
    // A damaged local Mock history cannot be used for drive actions, but it is not
    // evidence that a configuration load failed or that an axis command is pending.
    const diagnosticHistoryWarning = computed(() =>
      diagnosticsError.value.startsWith('诊断历史不可用') ? diagnosticsError.value : ''
    );
    function refreshDiagnostics() {
      diagnostics.value=services.diagnostics.read();diagnosticAxes.value=services.diagnostics.axes();diagnosticsError.value=services.diagnostics.error();
    }
    function diagnosticAction<T>(action:()=>T) { try{return action();}finally{refreshDiagnostics();} }
    const diagnosticFeedback=ref<import('../domain/services').CommandOutcome>('success');
    const diagnosticScenarios=ref<Record<string,DiagnosticScenario>>({});
    function setDiagnosticScenario(target:string, scenario:DiagnosticScenario) {
      diagnosticAction(()=>services.diagnostics.setScenario(target,scenario));diagnosticScenarios.value[target]=scenario;
    }
    function confirmDrive(target:string, code:string, id:string, faultGeneration:number) { return diagnosticAction(()=>services.diagnostics.request(target,code,id,faultGeneration)); }
    function reconcileDrive(id:string) { return diagnosticAction(()=>services.diagnostics.reconcile(id)); }
    function reloadDiagnostics() { diagnosticAction(()=>services.diagnostics.reload()); }
    function recoverMockDiagnosticHistory() {
      if (!services.identity.can('configure')) throw new Error(permissionBlockReason('configure'));
      if (pending.value || unresolved.value) throw new Error('配置发布或核对期间不能重建诊断模拟记录');
      if (!services.diagnostics.recoverMockHistory) throw new Error('当前诊断服务不支持模拟记录重建');
      return diagnosticAction(() => {
        const backupKey = services.diagnostics.recoverMockHistory!();
        diagnosticScenarios.value = {};
        diagnosticFeedback.value = 'success';
        services.diagnostics.advance();
        auditError.value = services.audit.error();
        return backupKey;
      });
    }
    function tick() {
      services.identity.checkTimeouts?.();
      services.demo.advance();
      services.process.advance(liveSnapshot.value);
      services.diagnostics.advance();refreshDiagnostics();
      settings.advance();refreshSettings();
      // Always sample the applied runtime, including while an unrelated draft is previewed.
      const process = processState.value;
      if (process.appliedRecipe) {
        const measured = processMeasurements(liveSnapshot.value, process.appliedRecipe,
          process.correctionValues, selectedSignalFrames(process), process.windows, process.engineering.qualityOverrides);
        services.deviationStatistics.ingest(measured, statisticsRules(process, runtimeConfig.value.structure.units), Date.now(), process);
        deviationStatistics.value = services.deviationStatistics.read();
        statisticsError.value = services.deviationStatistics.error();
      }
      if (
        processState.value.production.status === 'unknown' &&
        // Only control motion started by the production workflow. Selecting a
        // demo scenario releases that motion; historical uncertainty remains.
        liveSnapshot.value.motion &&
        liveSnapshot.value.quality === 'valid' &&
        liveSnapshot.value.targetSpeed !== 0
      )
        services.demo.setProductionSpeed(
          0,
          recipeProcess(processState.value.appliedRecipe!).emergencyTime
        );
    }
    function edit(next: HmiConfig, source = editSource.value) {
      if (!services.identity.can('configure') || pending.value) return;
      if (JSON.stringify(next) === JSON.stringify(draft.value)) return;
      undoStack.value.push(clone(draft.value));
      undoSources.push(source);
      redoStack.value = [];
      redoSources.length = 0;
      draft.value = clone(next);
    }
    const undoFocus = ref<{
      area: 'pages' | 'overview' | 'structure' | 'details' | 'shortcuts';
      page?: string;
      component?: string;
      source?: string;
    }>();
    function locateChange(before: HmiConfig, after: HmiConfig) {
      if (JSON.stringify(before.pages) !== JSON.stringify(after.pages)) {
        const changed =
          after.pages?.find(
            (p) =>
              JSON.stringify(p) !== JSON.stringify(before.pages?.find((old) => old.id === p.id))
          ) ??
          after.pages?.find((p, i) => p.id !== before.pages?.[i]?.id) ??
          after.pages?.[0];
        const old = before.pages?.find((p) => p.id === changed?.id);
        const component = changed?.components.find(
          (c) =>
            JSON.stringify(c) !== JSON.stringify(old?.components.find((other) => other.id === c.id))
        );
        undoFocus.value = { area: 'pages', page: changed?.id, component: component?.id };
      } else if (
        JSON.stringify(before.structure) !== JSON.stringify(after.structure) ||
        JSON.stringify(before.modules) !== JSON.stringify(after.modules) ||
        before.name !== after.name
      ) {
        undoFocus.value = { area: 'structure' };
      } else {
        const previous = presentationFor(before),
          restored = presentationFor(after);
        const area = (['details', 'shortcuts'] as const).find(
          (key) => JSON.stringify(previous[key]) !== JSON.stringify(restored[key])
        );
        undoFocus.value = { area: area ?? 'overview' };
      }
    }
    function undo() {
      if (!services.identity.can('configure') || pending.value) return;
      const prev = undoStack.value.pop();
      if (prev) {
        unitInput.value = String(prev.structure.units);
        redoStack.value.push(clone(draft.value));
        const source = undoSources.pop();
        redoSources.push(source);
        locateChange(draft.value, prev);
        if (source) undoFocus.value = { ...undoFocus.value!, source };
        draft.value = prev;
      }
    }
    function redo() {
      if (!services.identity.can('configure') || pending.value) return;
      const next = redoStack.value.pop();
      if (next) {
        unitInput.value = String(next.structure.units);
        undoStack.value.push(clone(draft.value));
        const source = redoSources.pop();
        undoSources.push(source);
        locateChange(draft.value, next);
        if (source) undoFocus.value = { ...undoFocus.value!, source };
        draft.value = next;
      }
    }
    function loadDraft(config: HmiConfig): boolean {
      if (!services.identity.can('configure') || pending.value) return false;
      unitInput.value = String(config.structure.units);
      draft.value = clone(config);
      undoStack.value = [];
      undoSources.length = 0;
      redoStack.value = [];
      redoSources.length = 0;
      return true;
    }
    function historyRestorePreview(index: number) {
      const release = history.value[index];
      if (!release) return undefined;
      const baseline = published.value?.config.structure ?? defaultConfig().structure;
      const changes: string[] = [];
      const current = draft.value;
      if (current.name !== release.config.name)
        changes.push(`配置名称：${current.name || '（空）'} → ${release.config.name || '（空）'}`);
      if (JSON.stringify(current.structure) !== JSON.stringify(release.config.structure))
        changes.push(
          `设备结构：${current.structure.units} 色/${current.structure.unwind}+${current.structure.rewind} 轴 → ${release.config.structure.units} 色/${release.config.structure.unwind}+${release.config.structure.rewind} 轴`
        );
      if (JSON.stringify(current.modules) !== JSON.stringify(release.config.modules))
        changes.push(
          `功能模块：${current.modules.join('、')} → ${release.config.modules.join('、')}`
        );
      if (
        JSON.stringify(presentationFor(current)) !== JSON.stringify(presentationFor(release.config))
      )
        changes.push('页面内容');
      if (
        JSON.stringify(current.presentationBindings) !==
        JSON.stringify(release.config.presentationBindings)
      )
        changes.push('预设对象绑定');
      if (JSON.stringify(current.canvasLayout) !== JSON.stringify(release.config.canvasLayout))
        changes.push('总览布局');
      if (JSON.stringify(current.moduleHeights) !== JSON.stringify(release.config.moduleHeights))
        changes.push('模块尺寸');
      if (JSON.stringify(current.widgets) !== JSON.stringify(release.config.widgets))
        changes.push('旧版布局组件');
      if (JSON.stringify(current.pages) !== JSON.stringify(release.config.pages))
        changes.push('自定义页面');
      const compatibilityErrors = [
        ...capabilityErrors(services.device, release.config.structure, release.config.modules),
        ...validateConfig(release.config),
      ];
      const compatible =
        JSON.stringify(baseline) === JSON.stringify(release.config.structure) &&
        compatibilityErrors.length === 0;
      return {
        index,
        version: release.version,
        release: clone(release),
        changes,
        baseline,
        compatible,
        compatibilityReason: compatible
          ? ''
          : `${compatibilityErrors.join('；') || '与本机 Mock 结构不兼容'}（本机基线 ${baseline.units} 色、${baseline.unwind}+${baseline.rewind} 轴）`,
      };
    }
    function restoreHistory(index: number, expectedVersion?: number): boolean {
      const release = history.value[index];
      if (!release || !services.identity.can('configure') || pending.value) return false;
      if (expectedVersion !== undefined && release.version !== expectedVersion)
        throw new Error('所选历史版本已变化，请重新打开版本差异预览');
      const preview = historyRestorePreview(index);
      if (!preview?.compatible)
        throw new Error(preview?.compatibilityReason || '历史版本与本机结构不兼容');
      const errors = validateConfig(release.config);
      if (errors.length) throw new Error(errors.join('；'));
      const loaded = loadDraft(release.config);
      if (loaded) configurations.recordRestore?.(release.version);
      return loaded;
    }
    function save() {
      if (!services.identity.can('configure') || pending.value) throw new Error('当前不可保存');
      if (storageError.value) throw new Error(storageError.value);
      if (!commitUnitInput()) throw new Error(unitInputError.value || '当前不可修改结构');
      acceptState(configurations.save(draft.value, revision.value));
    }
    async function publish(outcome: 'success' | 'failure' | 'timeout' | 'timeout-loaded') {
      const publicationIdentity = services.identity.current();
      if (!commitUnitInput())
        throw new Error(unitInputError.value || '当前身份无发布权限或会话已失效');
      // Quality is time-dependent even when no subscription callback arrives.
      liveSnapshot.value = services.state.read();
      serviceError.value = services.history.error();
      if (blockers.value.length) throw new Error(blockers.value.join('；'));
      if (storageError.value) throw new Error(storageError.value);
      // Persist intent before starting the simulated load so refresh cannot discard uncertainty.
      acceptState(configurations.begin(draft.value, revision.value, identity.value.id));
      pending.value = true;
      publishResult.value = '正在模拟校验与运行版加载…';
      let runtimeObserved = false;
      try {
        await new Promise((resolve) => setTimeout(resolve, 800));
        const currentIdentity = services.identity.current();
        if (currentIdentity.id !== publicationIdentity.id || currentIdentity.generation !== publicationIdentity.generation)
          throw new Error('发布确认期间身份或授权已变化，请重新核对后主动发布');
        liveSnapshot.value = services.state.read();
        const changedConditions = publishBlockers(
          liveSnapshot.value,
          services.identity.can('publish') ? role.value : 'unauthorized',
          false
        );
        if (services.commands.pending().length || services.diagnostics.read().requests.some(requestPending)) changedConditions.push('存在未完成控制操作');
        if (services.history.error()) changedConditions.push(services.history.error());
        if (changedConditions.length) throw new Error(changedConditions.join('；'));
        if (outcome === 'failure') throw new Error('模拟加载失败，原运行版和草稿均已保留');
        acceptState(
          configurations.observeRuntime(
            revision.value,
            outcome === 'success' || outcome === 'timeout-loaded'
          )
        );
        runtimeObserved = true;
        if (outcome === 'timeout' || outcome === 'timeout-loaded') {
          configurations.markUnknown?.();
          publishResult.value = '结果待核对：未自动重试，请核对运行版本';
          return;
        }
        acceptState(configurations.complete(revision.value));
        undoStack.value = [];
        undoSources.length = 0;
        redoStack.value = [];
        redoSources.length = 0;
        publishResult.value = `模拟运行端已加载 v${published.value!.version}`;
        preview.value = false;
      } catch (e) {
        if (!runtimeObserved) {
          try {
            acceptState(configurations.cancel(revision.value));
          } catch {
            // Storage errors or another tab may prevent confirming the outcome.
            unresolved.value = true;
          }
        }
        publishResult.value = `${unresolved.value ? '结果待核对：' : ''}${String(e)}`;
        throw e;
      } finally {
        pending.value = false;
      }
    }
    function reconcile() {
      if (pending.value || !services.identity.can('configure')) return;
      try {
        const previousVersion = published.value?.version;
        acceptState(configurations.complete(revision.value));
        if (published.value?.version !== previousVersion) {
          undoStack.value = [];
          undoSources.length = 0;
          redoStack.value = [];
          redoSources.length = 0;
          preview.value = false;
        }
        publishResult.value =
          '核对完成：模拟运行端' +
          (published.value?.version !== previousVersion ? '已加载 ' : '仍为 ') +
          (published.value ? 'v' + published.value.version : '未配置');
      } catch (e) {
        publishResult.value = `结果待核对：${String(e)}`;
      }
    }
    function submitCommand(request: CommandRequest) {
      if (preview.value || pending.value || unresolved.value)
        throw new Error('预览或配置发布核对期间不能提交设备操作');
      return services.commands.submit(request);
    }
    function processDeviation(unitId: string, reference: string, horizontal = false) {
      const r = processState.value.appliedRecipe;
      if (!r || unitId === reference || !r.units.includes(unitId) || !r.units.includes(reference))
        return null;
      const p = recipeProcess(r);
      const configured = {
        ...r,
        process: {
          ...p,
          units: {
            ...p.units,
            [unitId]: {
              ...p.units[unitId],
              follow: 'custom' as const,
              reference,
              horizontalReference: reference,
              overprint: 'normal' as const,
            },
          },
        },
      };
      const result = processMeasurements(
        liveSnapshot.value,
        configured,
        processState.value.correctionValues,
        selectedSignalFrames(processState.value),
        processState.value.windows,
        processState.value.engineering.qualityOverrides
      ).units.find((u) => u.id === unitId);
      return result?.[horizontal ? 'horizontalDeviation' : 'deviation'] ?? null;
    }
    function getProcessOperationBlockReason() {
      void identity.value;
      if (preview.value) return '配置预览不执行设备操作';
      if (pending.value) return '配置发布进行中，暂不能执行设备操作';
      if (unresolved.value) return '上次发布结果待核对，暂不能执行设备操作';
      if (settingsState.value.requests.some(r=>['requested','accepted','unknown'].includes(r.status))) return '设置操作待核对 / Settings operation pending';
      if (!services.identity.can('operate')) return permissionBlockReason('operate');
      return '';
    }
    const processOperationBlockReason = computed(getProcessOperationBlockReason);
    function processGuard() {
      const reason = getProcessOperationBlockReason();
      if (reason) throw new Error(reason);
    }
    function preparationGuard() {
      if (!featureEnabled(runtimeConfig.value, 'preparation')) throw new Error('本机未启用生产准备，禁止依赖配方的启动或提速');
    }
    const canEngineer = computed(() => {
      void identity.value;
      return services.identity.can('engineering');
    });
    function engineeringGuard() {
      processGuard();
      if (!services.identity.can('engineering')) throw new Error(permissionBlockReason('engineering'));
    }
    function deleteProcessWindow(unitId: string) {
      processGuard();
      services.process.deleteWindow(unitId, liveSnapshot.value);
    }
    function processAction(command: EngineeringCommand) {
      if (command.type !== 'jog-stop') processGuard();
      if (engineeringCommandPermissions[command.type] === 'engineering') engineeringGuard();
      if (
        engineeringCommandPermissions[command.type] === 'configure' &&
        !services.identity.can('configure')
      )
        throw new Error('只有管理人员可修改配方容量');
      if (command.type === 'press') {
        const reason = processPressBlockReason(command.engaged);
        if (reason) throw new Error(reason);
      }
      const source = command.type === 'jog' ? 'source.adjust' : command.type === 'press' ? 'source.roller' : undefined;
      if (source && settingsState.value.effective[source] === 'physical') throw new Error('当前由实体键控制 / Physical key controls this action');
      services.process.execute(clone(command), liveSnapshot.value, services.identity.current());
    }
    function applyProcessRecipe(id: string) {
      preparationGuard();
      engineeringGuard();
      return services.process.applyRecipe(id, liveSnapshot.value);
    }
    function reopenProcessRecipe(id: string) {
      preparationGuard();
      engineeringGuard();
      return services.process.reopenRecipe(id, liveSnapshot.value);
    }
    function saveProcessRecipe(recipe: Omit<import('../domain/process').Recipe, 'version'>) {
      preparationGuard();
      engineeringGuard();
      if (
        liveSnapshot.value.quality !== 'valid' ||
        liveSnapshot.value.running ||
        liveSnapshot.value.speed !== 0
      )
        throw new Error('仅数据有效且停止时允许保存工艺配方与参与单元');
      const current = services.process.read().recipes.find(r => r.id === recipe.id);
      const version = (recipe as import('../domain/process').Recipe).version;
      if (current && version !== undefined && current.version !== version) throw new Error('配方版本已变化，请另存或重新载入');
      return services.process.saveRecipe(JSON.parse(JSON.stringify(recipe)));
    }
    function deleteProcessRecipe(id: string) {
      preparationGuard();
      engineeringGuard();
      return services.process.deleteRecipe(id);
    }
    function applyProcessWindow(unitId: string) {
      processGuard();
      return services.process.setWindow(services.process.draftWindow(unitId), liveSnapshot.value);
    }
    function editProcessWindow(window: import('../domain/process').DetectionWindow) {
      processGuard();
      return services.process.setWindowDraft(window);
    }
    function cancelProcessWindow(unitId: string) {
      // Discard only local draft state; it must remain available after session expiry.
      return services.process.cancelWindow(unitId);
    }
    function freezeProcessWindow(unitId: string, frozen: boolean) {
      processGuard();
      return services.process.setWindowFrozen(unitId, frozen);
    }
    function startProcessLockSearch(
      unitId: string,
      outcome: 'success' | 'no-result' | 'timeout' | 'timeout-applied' = demoOutcomes.value.search
    ) {
      processGuard();
      return services.process.startLockSearch(unitId, liveSnapshot.value, outcome);
    }
    function confirmProcessLock(unitId: string) {
      processGuard();
      return services.process.confirmLock(unitId, liveSnapshot.value);
    }
    function reconcileProcessLock(unitId: string) {
      processGuard();
      return services.process.reconcileLock(unitId, liveSnapshot.value);
    }
    function setProcessPhaseCompensation(unitId: string, value: number) {
      engineeringGuard();
      return services.process.setPhaseCompensation(unitId, value, liveSnapshot.value);
    }
    function saveProcessPhase(unitId: string) {
      engineeringGuard();
      return services.process.savePhase(unitId, liveSnapshot.value);
    }
    function restoreProcessPhase(
      unitId: string,
      outcome: 'success' | 'partial' | 'interrupted' | 'timeout' = demoOutcomes.value.phase
    ) {
      engineeringGuard();
      return services.process.restorePhase(unitId, liveSnapshot.value, outcome);
    }
    function startProcessPreRegister(
      mode: 'A' | 'B',
      outcome: 'success' | 'partial' | 'interrupted' | 'timeout' = demoOutcomes.value.phase
    ) {
      engineeringGuard();
      return services.process.startPreRegister(mode, liveSnapshot.value, outcome);
    }
    function reconcileProcessPreRegister() {
      engineeringGuard();
      return services.process.reconcilePreRegister(liveSnapshot.value);
    }
    function reconcileProcessPhaseRestore() {
      engineeringGuard();
      return services.process.reconcilePhaseRestore(liveSnapshot.value);
    }
    function startProcessCorrection(
      unitId: string,
      direction: 'vertical-plus' | 'vertical-minus' | 'horizontal-plus' | 'horizontal-minus',
      step: number,
      outcome: 'success' | 'reject' | 'timeout' = demoOutcomes.value.correction
    ) {
      engineeringGuard();
      if (settingsState.value.effective['source.adjust'] === 'physical') throw new Error('当前由实体键控制 / Physical key controls correction');
      return services.process.startCorrection(unitId, direction, step, liveSnapshot.value, outcome);
    }
    function processCorrectionBlockReason(
      unitId: string, direction: import('../domain/process').CorrectionDirection, step: number, jog = false
    ) {
      // Subscribe callers' computed feedback to service readbacks as well as live measurements.
      void processState.value;
      return services.process.correctionBlockReason(unitId, direction, step, liveSnapshot.value, jog);
    }
    function reconcileProcessCorrection(id: string) {
      engineeringGuard();
      return services.process.reconcileCorrection(id, liveSnapshot.value);
    }
    function setProcessReelDiameter(
      id: 'unwinder' | 'rewinder',
      diameter: number,
      axis?: 'A' | 'B'
    ) {
      processGuard();
      checkReelAxis(id, axis ?? 'A');
      return services.process.setReelDiameter(id, diameter, liveSnapshot.value, axis);
    }
    function switchProcessReel(id: 'unwinder' | 'rewinder', axis: 'A' | 'B') {
      processGuard();
      const supported =
        id === 'unwinder'
          ? activeConfig.value.structure.unwind
          : activeConfig.value.structure.rewind;
      if (axis === 'B' && supported !== 2) throw new Error('当前配置为单轴，不支持 B 轴');
      return services.process.switchReel(id, axis, liveSnapshot.value);
    }
    function resetProcessReelLength(id: 'unwinder' | 'rewinder', axis: 'A' | 'B') {
      processGuard();
      const supported =
        id === 'unwinder'
          ? activeConfig.value.structure.unwind
          : activeConfig.value.structure.rewind;
      if (axis === 'B' && supported !== 2) throw new Error('当前配置为单轴，不支持 B 轴');
      return services.process.resetReelLength(id, axis, liveSnapshot.value, services.identity.current());
    }
    function startProcessPreparation() {
      preparationGuard();
      processGuard();
      if (
        operations.value.some((o) =>
          ['requested', 'accepted', 'readback', 'unknown'].includes(o.status)
        )
      )
        throw new Error('设备操作尚未完成或待核对');
      return services.process.startPreparation(liveSnapshot.value);
    }
    function processProductionBlockReason(stage: 'low-speed' | 'linking' | 'running') {
      void processState.value;
      if (!featureEnabled(runtimeConfig.value, 'preparation')) return '本机未启用生产准备，禁止启动和提速；可监测并停机';
      const reason = getProcessOperationBlockReason();
      if (reason) return reason;
      if (operations.value.some(o => ['requested', 'accepted', 'readback', 'unknown'].includes(o.status)))
        return '设备操作尚未完成或待核对';
      if (stage === 'low-speed' && settingsState.value.effective['source.jog'] === 'physical') return '当前由实体键控制单运行 / Physical key controls low-speed running';
      if (stage === 'linking' && settingsState.value.effective['source.coupling'] === 'physical') return '当前由实体键控制联动 / Physical key controls coupling';
      return services.process.productionBlockReason(stage, liveSnapshot.value);
    }
    function processPressBlockReason(engaged: boolean) {
      void processState.value;
      if (engaged && !featureEnabled(runtimeConfig.value, 'preparation')) return '本机未启用生产准备，禁止启动和提速；可监测并停机';
      const reason = getProcessOperationBlockReason();
      if (reason) return reason;
      if (settingsState.value.effective['source.roller'] === 'physical') return '当前由实体键控制 / Physical key controls this action';
      return services.process.pressBlockReason(engaged, liveSnapshot.value);
    }
    function startProcessProduction(stage: 'low-speed' | 'linking' | 'running') {
      const reason = processProductionBlockReason(stage);
      if (reason) throw new Error(reason);
      const result = services.process.startProduction(stage, liveSnapshot.value);
      const recipe = processState.value.appliedRecipe!,
        p = recipeProcess(recipe);
      const target =
        stage === 'low-speed'
          ? p.idleSpeed
          : stage === 'linking'
            ? p.linkedSpeed
            : (recipe.speed ?? 120);
      services.demo.setProductionSpeed(
        target,
        target >= liveSnapshot.value.speed ? p.acceleration : p.deceleration
      );
      return result;
    }
    function stopProcessProduction(emergency = false) {
      processGuard();
      const managed = !!liveSnapshot.value.motion;
      const p = recipeProcess(processState.value.appliedRecipe!);
      services.process.stopProduction();
      services.demo.setProductionSpeed(0, managed ? (emergency ? p.emergencyTime : p.stopTime) : 0);
    }
    function adjustProcessSpeed(target: number) {
      if (target > liveSnapshot.value.speed) preparationGuard();
      processGuard();
      if (
        operations.value.some((o) =>
          ['requested', 'accepted', 'readback', 'unknown'].includes(o.status)
        )
      )
        throw new Error('设备操作尚未完成或待核对');
      services.process.adjustProductionSpeed(target, liveSnapshot.value);
      const p = recipeProcess(processState.value.appliedRecipe!);
      services.demo.setProductionSpeed(
        target,
        target >= liveSnapshot.value.speed ? p.acceleration : p.deceleration
      );
    }
    function setProcessAutomatic(unitId: string, enabled: boolean) {
      engineeringGuard();
      services.process.setAutomatic(unitId, enabled, liveSnapshot.value);
    }
    function setProcessCoating(settings: import('../domain/process').CoatingSettings) {
      engineeringGuard();
      services.process.setCoating(toRaw(settings), liveSnapshot.value);
    }
    function checkReelAxis(id: 'unwinder' | 'rewinder', axis: 'A' | 'B') {
      if (
        axis === 'B' &&
        (id === 'unwinder'
          ? runtimeConfig.value.structure.unwind
          : runtimeConfig.value.structure.rewind) !== 2
      )
        throw new Error('当前配置为单轴，不支持 B 轴');
    }
    function spliceProcessReel(id: 'unwinder' | 'rewinder', axis: 'A' | 'B') {
      processGuard();
      checkReelAxis(id, axis);
      return services.process.spliceReel(id, axis, liveSnapshot.value);
    }
    function setProcessTaper(id: 'unwinder' | 'rewinder', axis: 'A' | 'B', value: number) {
      processGuard();
      checkReelAxis(id, axis);
      return services.process.setTaperTension(id, axis, value, liveSnapshot.value);
    }
    const parameterDrafts = ref<Record<string, string>>({});
    function submitPageParameter(pageId: string, componentId: string, value: number) {
      const component = runtimeConfig.value.pages
        ?.find((page) => page.id === pageId)
        ?.components.find((c) => c.id === componentId);
      if (!component || !['parameter', 'tension-panel'].includes(component.kind))
        throw new Error('运行配置中没有此参数组件');
      const error = bindingError(runtimeConfig.value, component);
      if (error) throw new Error(error);
      return submitCommand({
        id: `page-${recordId()}`,
        action: 'set-tension',
        target: component.target,
        value,
      });
    }
    function reconcileCommand(id: string) {
      if (preview.value || pending.value || unresolved.value) throw new Error('预览或配置发布核对期间不能核对设备操作');
      return services.commands.reconcile(id);
    }
    const alarmDemoFeedback = shallowRef<import('../domain/services').CommandOutcome | 'partial'>('success');
    const demoAlarmOutcome = computed({ get: () => alarmDemoFeedback.value, set: value => { services.demo.setAlarmOutcome(value); alarmDemoFeedback.value = value; } });
    const alarmActionDisabledReason = computed(() =>
      permissionReason(identity.value, 'acknowledge') ? '身份无报警确认权限或会话已失效' :
      preview.value ? '当前为草稿编辑或预览，请前往运行页面处理' :
      pending.value || unresolved.value ? '配置发布或结果核对期间不能处理报警' :
      serviceError.value ? '历史记录不可用，请先恢复并重新读取' : '');
    function acknowledgeAlarmBatch(id: string, ids: string[]) {
      if (preview.value || pending.value || unresolved.value) throw new Error('预览或配置发布核对期间不能提交设备操作');
      return services.commands.acknowledgeBatch(id, ids);
    }
    let alarmRequest = 0;
    function alarmAction(id: string, action: 'acknowledge-alarm' | 'reset-alarm') {
      // Existing alarm UI remains available in the runtime; preview cannot issue controls.
      return submitCommand({
        id: `alarm-${Date.now()}-${++alarmRequest}`,
        target: id,
        action,
      });
    }
    // The UI never receives the unguarded runtime. Even direct calls use the same
    // action wrappers and current snapshot; caller-provided identities are ignored.
    const processAccess: ProcessService = {
      read: services.process.read.bind(services.process),
      subscribe: services.process.subscribe.bind(services.process),
      queryRecipes: services.process.queryRecipes.bind(services.process),
      diffRecipe: services.process.diffRecipe.bind(services.process),
      draftWindow: services.process.draftWindow.bind(services.process),
      isSignalPaused: services.process.isSignalPaused.bind(services.process),
      readSignalFrame: services.process.readSignalFrame.bind(services.process),
      execute: command => processAction(command),
      saveRecipe: saveProcessRecipe,
      deleteRecipe: deleteProcessRecipe,
      applyRecipe: applyProcessRecipe,
      reopenRecipe: reopenProcessRecipe,
      setWorkflowScenario,
      setPhaseCompensation: setProcessPhaseCompensation,
      setAutomatic: setProcessAutomatic,
      setCoating: setProcessCoating,
      stopProduction: stopProcessProduction,
      deleteWindow: deleteProcessWindow,
      setWindow: window => { processGuard(); return services.process.setWindow(window, liveSnapshot.value); },
      setWindowDraft: editProcessWindow,
      cancelWindow: cancelProcessWindow,
      setWindowFrozen: freezeProcessWindow,
      setSignalPaused: (unit, paused) => { processGuard(); services.process.setSignalPaused(unit, paused); },
      setSignalFrame: frame => { engineeringGuard(); return services.process.setSignalFrame(frame); },
      setSignalAcquisition: (upper, lower) => { engineeringGuard(); services.process.setSignalAcquisition(upper, lower); },
      startLockSearch: (unit, _snapshot, outcome) => startProcessLockSearch(unit, outcome),
      confirmLock: confirmProcessLock,
      reconcileLock: reconcileProcessLock,
      savePhase: saveProcessPhase,
      restorePhase: (unit, _snapshot, outcome) => restoreProcessPhase(unit, outcome),
      startPreRegister: (mode, _snapshot, outcome) => startProcessPreRegister(mode, outcome),
      reconcilePreRegister: reconcileProcessPreRegister,
      reconcilePhaseRestore: reconcileProcessPhaseRestore,
      startCorrection: (unit, direction, step, _snapshot, outcome) => startProcessCorrection(unit, direction, step, outcome),
      correctionBlockReason: (unitId, direction, step, _snapshot, jog) => processCorrectionBlockReason(unitId, direction, step, jog),
      reconcileCorrection: reconcileProcessCorrection,
      setReelDiameter: (id, diameter, _snapshot, axis) => setProcessReelDiameter(id, diameter, axis),
      switchReel: switchProcessReel,
      resetReelLength: resetProcessReelLength,
      spliceReel: spliceProcessReel,
      setTaperTension: setProcessTaper,
      startPreparation: startProcessPreparation,
      startProduction: startProcessProduction,
      productionBlockReason: stage => processProductionBlockReason(stage),
      pressBlockReason: engaged => processPressBlockReason(engaged),
      adjustProductionSpeed: adjustProcessSpeed,
      // Simulation/configuration lifecycle is private to the store, not a UI command.
      setCapabilities: () => { throw new Error('设备能力只能通过配置发布更新'); },
      setWorkflow: () => { throw new Error('准备规则只能通过配置发布更新'); },
      advanceReelLength: () => { throw new Error('计长由设备反馈更新'); },
      advance: () => { throw new Error('状态推进由模拟时钟管理'); },
    };
    return {
      diagnostics, diagnosticAxes, diagnosticsError, diagnosticHistoryWarning, diagnosticScenarios, diagnosticFeedback,
      setDiagnosticScenario, confirmDrive, reconcileDrive, reloadDiagnostics, recoverMockDiagnosticHistory,
      setDiagnosticOutcome: (value:import('../domain/services').CommandOutcome) => { services.diagnostics.setOutcome(value);diagnosticFeedback.value=value; },
      deviationStatistics, statisticsError, reloadStatistics, previewStatistics, resetStatistics, configureStatistics,
      canConfigure,
      permissionBlockReason,
      sessionNotice,
      authMessage,
      checkSession: () => services.identity.checkTimeouts?.(),
      liveSnapshot,
      beginBrowserSession: (storage: Pick<Storage, 'getItem' | 'setItem'>, resume: boolean) =>
        services.identity.beginBrowserSession?.(storage, resume),
      idleTimeoutMinutes: () => services.identity.idleTimeoutMinutes?.() ?? 60,
      setIdleTimeoutMinutes: (minutes: number) => {
        if (preview.value) throw new Error('配置预览禁止修改锁定时长');
        services.identity.setIdleTimeoutMinutes?.(minutes);
      },
      recordUserActivity: (privileged: boolean) => services.identity.recordActivity?.(privileged),
      expireDemoPrivileges: () => services.demo.expirePrivileges?.(),
      reauthenticateDemoIdentity: () => services.demo.reauthenticate?.(),
      expireDemoIdentity: () => services.demo.expireIdentity(),
      demoOutcomes,
      recipeEditorSession,
      preparationDirty,
      preparationStorageError,
      preparationRestored,
      setWorkflowScenario,
      device,
      identity,
      processOperationBlockReason,
      serviceError,
      reloadHistory,
      alarmRecords,
      alarmActionDisabledReason,
      acknowledgeAlarmBatch,
      demoAlarmOutcome,
      injectDemoAlarm: services.demo.injectAlarm,
      recoverDemoAlarm: services.demo.recoverAlarm,
      seedDemoAlarmHistory: services.demo.seedAlarmHistory,
      audit: markRaw(services.audit), auditError,
      settings, accounts, settingsState, settingsError, refreshSettings,
      recheckRuntimeConfiguration: () => {
        try {
          const data = configurations.load();
          if (data) acceptState(data);
          else { published.value = null; history.value = []; revision.value = 0; }
          storageError.value = '';
        } catch (error) { storageError.value = String(error); }
      },
      reloadConfiguration: () => {
        try {
          const data = configurations.load();
          if (data) {
            draft.value = data.draft;
            acceptState(data);
          }
          storageError.value = '';
        } catch (e) {
          storageError.value = String(e);
        }
      },
      operations,
      submitCommand,
      processAction,
      canEngineer,
      processDeviation,
      deleteProcessWindow,
      applyProcessRecipe,
      reopenProcessRecipe,
      saveProcessRecipe,
      deleteProcessRecipe,
      applyProcessWindow,
      editProcessWindow,
      cancelProcessWindow,
      freezeProcessWindow,
      startProcessLockSearch,
      confirmProcessLock,
      reconcileProcessLock,
      saveProcessPhase,
      setProcessPhaseCompensation,
      restoreProcessPhase,
      startProcessPreRegister,
      reconcileProcessPreRegister,
      reconcileProcessPhaseRestore,
      startProcessCorrection,
      processCorrectionBlockReason,
      reconcileProcessCorrection,
      setProcessReelDiameter,
      switchProcessReel,
      resetProcessReelLength,
      startProcessPreparation,
      startProcessProduction,
      processProductionBlockReason,
      processPressBlockReason,
      adjustProcessSpeed,
      stopProcessProduction,
      setProcessAutomatic,
      setProcessCoating,
      spliceProcessReel,
      setProcessTaper,
      submitPageParameter,
      parameterDrafts,
      reconcileCommand,
      acknowledgeAlarm: (id: string) => alarmAction(id, 'acknowledge-alarm'),
      resetAlarm: (id: string) => alarmAction(id, 'reset-alarm'),
      alarmHistoryRevision: services.history.revision.bind(services.history),
      queryHistory: services.history.operations.bind(services.history),
      querySamples: services.history.samples.bind(services.history),
      refreshData: services.state.refresh.bind(services.state),
      dispose,
      draft,
      unitInput,
      unitInputError,
      commitUnitInput,
      discardUnsaved: () => loadDraft(JSON.parse(saved.value) as HmiConfig),
      published,
      history,
      revision,
      role,
      storageError,
      unresolved,
      preview,
      activeConfig,
      runtimeConfig,
      snapshot,
      tensionTargets,
      process: markRaw(processAccess),
      processState,
      reconcile,
      dirty,
      unpublishedChanges,
      errors,
      blockers,
      pending,
      publishResult,
      scenario,
      undoFocus,
      editSource,
      undoStack,
      redoStack,
      tick,
      edit,
      loadDraft,
      historyRestorePreview,
      restoreHistory,
      undo,
      redo,
      save,
      publish,
    };
  });
}
export const useWorkbench = defineWorkbench();

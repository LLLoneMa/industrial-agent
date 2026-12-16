import type { Identity } from '../domain/services';
import type { ProcessService, ProcessSnapshot } from '../domain/process';
import type { AuditRecord, AuditStatus, AuditValue } from '../domain/audit';
import type { ConfigurationService, ConfigurationState } from './configuration';
import { AuditJournal } from './audit';
import { actorSnapshot, changes, observedStatus, updateProcessRecords } from './auditSources';
import { recipeProcess } from '../domain/processEngineering';
import type { Snapshot } from '../domain/machine';
import { recordId } from '../domain/recordId';
const mutations = new Set([
  'saveRecipe',
  'deleteRecipe',
  'applyRecipe',
  'reopenRecipe',
  'deleteWindow',
  'setWindow',
  'startLockSearch',
  'confirmLock',
  'savePhase',
  'restorePhase',
  'startPreRegister',
  'startCorrection',
  'setReelDiameter',
  'switchReel',
  'resetReelLength',
  'spliceReel',
  'setTaperTension',
  'startPreparation',
  'startProduction',
  'stopProduction',
  'adjustProductionSpeed',
  'setPhaseCompensation',
  'setAutomatic',
  'setCoating',
  'execute',
]);
const displayOnly = new Set(['view', 'signal-fault', 'tension-disturbance', 'capacity']);
function flatten(value: unknown, path = '', result: Record<string, AuditValue> = {}) {
  if (value === null || ['number', 'string', 'boolean'].includes(typeof value))
    result[path] = value as AuditValue;
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      if (['updatedAt', 'at', 'time', 'storageError', 'operator', 'reason', 'status'].includes(k))
        continue;
      flatten(v, path ? `${path}.${k}` : k, result);
    }
  return result;
}
function fields(s: ProcessSnapshot) {
  const recipe = (r: ProcessSnapshot['appliedRecipe']) =>
    r
      ? {
          id: r.id,
          name: r.name,
          version: r.version,
          units: r.units.join(','),
          speed: r.speed,
          thickness: r.thickness,
          width: r.width,
          circumference: r.circumference,
          tensions: r.tensions,
          process: recipeProcess(r),
        }
      : null;
  return flatten({
    recipes: Object.fromEntries(s.recipes.map((r) => [r.id, recipe(r)])),
    appliedRecipe: recipe(s.appliedRecipe),
    windows: s.windows,
    phases: s.phases,
    phase: s.phaseValues,
    corrections: s.correctionValues,
    automatic: s.automatic,
    coating: s.coating,
    reels: s.reels,
    zones: s.engineering.zones,
    curve: s.engineering.curve,
    reelLimits: s.engineering.reelLimits,
    reelTotals: s.engineering.reelTotals,
    quality: s.engineering.qualityOverrides,
    mounting: s.engineering.mounting,
    press: s.engineering.pressEngaged,
    resetOnReel: s.engineering.resetOnReel,
    resetOnPlate: s.engineering.resetOnPlate,
    production: s.production.status,
  });
}
export function auditedProcess(
  process: ProcessService,
  journal: AuditJournal,
  deviceId: string,
  identity: () => Identity
): ProcessService {
  const cache = new Map<PropertyKey, unknown>();
  return new Proxy(process, {
    get(target, key) {
      const original = Reflect.get(target, key);
      if (typeof original !== 'function') return original;
      if (cache.has(key)) return cache.get(key);
      const name = String(key);
      const wrapped = (...args: unknown[]) => {
        const command = args[0] as
          { type?: string; unitId?: string; id?: string; targets?: string[] } | undefined;
        if (
          !mutations.has(name) ||
          (name === 'execute' &&
            (displayOnly.has(command?.type ?? '') ||
              (command?.type === 'tension' && args[2] === undefined)))
        )
          return original.apply(target, args);
        const automatic = name === 'execute' && args[2] === undefined;
        const actor = identity(),
          before = process.read(),
          at = Date.now(),
          id = recordId();
        const object =
          typeof args[0] === 'string'
            ? args[0]
            : (command?.unitId ?? command?.id ?? command?.targets?.join(', ') ?? deviceId);
        const action = name === 'execute' ? `process-${command?.type}` : name;
        const record: AuditRecord = {
          id: `process:${id}`,
          requestId: id,
          deviceId,
          category: /Recipe|Coating|PhaseCompensation|Automatic/.test(name)
            ? 'parameters'
            : 'device',
          action,
          target: object,
          source: automatic ? 'automatic' : actor.active ? 'person' : 'unidentified',
          actor: !automatic && actor.active ? actorSnapshot(actor) : undefined,
          at,
          updatedAt: at,
          status: 'requested',
          changes: [],
          timeline: [{ at, status: 'requested' }],
        };
        journal.capture(record);
        try {
          const result = original.apply(target, args),
            after = process.read();
          record.changes = changes(fields(before), fields(after));
          if (name === 'adjustProductionSpeed')
            record.changes.push({ field: 'targetSpeed', after: args[0] as number });
          record.status = 'completed';
          record.updatedAt = Date.now();
          if (name === 'startPreparation')
            record.status = after.preparation.status === 'ready' ? 'completed' : 'rejected';
          if (['startProduction', 'stopProduction', 'adjustProductionSpeed'].includes(name)) {
            const recipe = after.appliedRecipe,
              config = recipe ? recipeProcess(recipe) : undefined;
            const speed =
              name === 'stopProduction'
                ? 0
                : name === 'adjustProductionSpeed'
                  ? Number(args[0])
                  : args[0] === 'low-speed'
                    ? config?.idleSpeed
                    : args[0] === 'linking'
                      ? config?.linkedSpeed
                      : (recipe?.speed ?? 120);
            record.binding = { kind: 'motion', target: String(speed) };
            record.changes.push({ field: 'targetSpeed', after: speed });
          }
          if (name === 'startLockSearch') record.binding = { kind: 'lock', target: object };
          if (name === 'startCorrection')
            record.binding = {
              kind: 'correction',
              target: object,
              nativeId: (result as { id: string }).id,
            };
          if (name === 'restorePhase') record.binding = { kind: 'phase', target: object };
          if (name === 'startPreRegister')
            record.binding = {
              kind: 'preregister',
              target: object,
              nativeId: after.preRegister?.id,
            };
          if (record.binding) record.status = 'accepted';
          if (
            name === 'execute' &&
            command?.type === 'phase-all' &&
            Object.values(after.engineering.phaseBatch).some((v) => v !== '已完成')
          ) {
            record.status = 'partial';
            record.changes.push({
              field: 'phaseBatch',
              after: JSON.stringify(after.engineering.phaseBatch),
            });
          }
          if (after.engineering.storageError) {
            record.reason = after.engineering.storageError;
          }
          record.timeline.push({
            at: record.updatedAt,
            status: record.status,
            detail: record.reason,
          });
          journal.capture(record);
          updateProcessRecords(journal, after);
          return result;
        } catch (error) {
          record.status = 'rejected';
          record.updatedAt = Date.now();
          record.reason = String(error);
          record.timeline.push({ at: record.updatedAt, status: 'rejected', detail: record.reason });
          journal.capture(record);
          throw error;
        }
      };
      const fn = mutations.has(name) ? wrapped : original.bind(target);
      cache.set(key, fn);
      return fn;
    },
  });
}
export function auditedConfiguration(
  service: ConfigurationService,
  journal: AuditJournal,
  deviceId: string,
  identity: () => Identity
): ConfigurationService {
  let current: AuditRecord | undefined;
  const saved = journal
    .captured()
    .filter(
      (r) =>
        r.action === 'configuration-publish' &&
        ['requested', 'accepted', 'readback', 'unknown'].includes(r.status)
    )
    .at(-1);
  if (saved) {
    current = saved;
    current.status = 'unknown';
    current.timeline.push({ at: Date.now(), status: 'unknown', detail: 'reopened' });
    journal.capture(current);
  }
  function update(status: AuditStatus, state?: ConfigurationState, reason?: string) {
    if (!current) return;
    current.status = status;
    current.updatedAt = Date.now();
    current.reason = reason;
    current.changes = [
      {
        field: 'configurationVersion',
        before: current.changes[0]?.before,
        after: state?.publication?.candidate.version ?? state?.published?.version,
        actual: state?.publication?.runtime?.version ?? state?.published?.version,
      },
      ...current.changes.slice(1),
    ];
    current.timeline.push({ at: current.updatedAt, status, detail: reason });
    journal.capture(current);
    if (['completed', 'not-applied', 'cancelled', 'rejected'].includes(status)) current = undefined;
  }
  return {
    markUnknown() {
      update('unknown', service.load() ?? undefined, 'Awaiting explicit runtime reconciliation');
    },
    recordRestore(version) {
      const actor = identity();
      if (!actor.active || !actor.privilegedActive || actor.role !== 'admin')
        throw Error('需要有效管理员授权 / Active administrator required');
      const at = Date.now();
      journal.capture({
        id: `restore:${recordId()}`,
        deviceId,
        category: 'configuration',
        action: 'configuration-restore-draft',
        target: deviceId,
        source: 'person',
        actor: actorSnapshot(actor),
        at,
        updatedAt: at,
        status: 'completed',
        changes: [{ field: 'restoredDraftVersion', after: version }],
        timeline: [{ at, status: 'completed', detail: 'Loaded into draft only; not published' }],
      });
    },
    load: () => service.load(),
    save(draft, revision) {
      const actor = identity(),
        at = Date.now(),
        id = recordId();
      const record: AuditRecord = {
        id: `configuration:${id}`,
        requestId: id,
        deviceId,
        category: 'configuration',
        action: 'configuration-save-draft',
        target: deviceId,
        source: actor.active ? 'person' : 'unidentified',
        actor: actor.active ? actorSnapshot(actor) : undefined,
        at,
        updatedAt: at,
        status: 'requested',
        changes: [],
        timeline: [{ at, status: 'requested' }],
      };
      journal.capture(record);
      try {
        const prior = service.load();
        const state = service.save(draft, revision);
        record.status = 'completed';
        record.changes = [
          {
            field: 'draftRevision',
            before: prior?.revision ?? 0,
            after: state.revision,
            actual: state.revision,
          },
          {
            field: 'configurationName',
            before: prior?.draft.name,
            after: draft.name,
            actual: state.draft.name,
          },
          {
            field: 'installedUnits',
            before: prior?.draft.structure.units,
            after: draft.structure.units,
            actual: state.draft.structure.units,
          },
          {
            field: 'changedSections',
            after: Object.keys(draft)
              .filter(
                (k) =>
                  JSON.stringify(draft[k as keyof typeof draft]) !==
                  JSON.stringify(prior?.draft[k as keyof typeof draft])
              )
              .join(', '),
          },
        ];
        return state;
      } catch (e) {
        record.status = 'rejected';
        record.reason = String(e);
        throw e;
      } finally {
        record.updatedAt = Date.now();
        record.timeline.push({
          at: record.updatedAt,
          status: record.status,
          detail: record.reason,
        });
        journal.capture(record);
      }
    },
    begin(draft, revision, _actor) {
      const actor = identity(),
        at = Date.now(),
        id = recordId();
      const prior = service.load()?.published?.config;
      const changedSections = Object.keys(draft).filter(
        (k) =>
          JSON.stringify(draft[k as keyof typeof draft]) !==
          JSON.stringify(prior?.[k as keyof typeof draft])
      );
      current = {
        id: `configuration:${id}`,
        requestId: id,
        deviceId,
        category: 'configuration',
        action: 'configuration-publish',
        target: deviceId,
        source: actor.active ? 'person' : 'unidentified',
        actor: actor.active ? actorSnapshot(actor) : undefined,
        at,
        updatedAt: at,
        status: 'requested',
        changes: [
          { field: 'configurationVersion', before: service.load()?.published?.version ?? null },
          { field: 'changedSections', after: changedSections.join(', ') },
          { field: 'installedUnits', before: prior?.structure.units, after: draft.structure.units },
        ],
        timeline: [{ at, status: 'requested' }],
      };
      journal.capture(current);
      try {
        const s = service.begin(draft, revision, actor.id);
        update('accepted', s);
        return s;
      } catch (e) {
        update('rejected', undefined, String(e));
        throw e;
      }
    },
    observeRuntime(revision, loaded) {
      const s = service.observeRuntime(revision, loaded);
      update(loaded ? 'readback' : 'unknown', s);
      return s;
    },
    complete(revision) {
      const old = service.load();
      const s = service.complete(revision);
      update(
        s.published?.version === old?.publication?.candidate.version ? 'completed' : 'not-applied',
        s
      );
      return s;
    },
    cancel(revision) {
      const s = service.cancel(revision);
      update('cancelled', s);
      return s;
    },
  };
}

export function updateMotionRecords(journal: AuditJournal, snapshot: Snapshot) {
  const pending = journal
    .captured()
    .filter((r) => r.binding?.kind === 'motion' && r.status === 'accepted')
    .sort((a, b) => a.at - b.at);
  for (const [index, record] of pending.entries()) {
    let status: AuditStatus | undefined;
    if (index < pending.length - 1) status = 'cancelled';
    else if (snapshot.quality !== 'valid') status = 'unknown';
    else if (
      snapshot.motion &&
      ['steady', 'stopped'].includes(snapshot.motion.status) &&
      snapshot.targetSpeed === Number(record.binding!.target) &&
      Math.abs(snapshot.speed - snapshot.targetSpeed) < 0.01
    )
      status = 'completed';
    if (!status) continue;
    record.status = status;
    record.updatedAt = snapshot.updatedAt;
    record.reason =
      status === 'cancelled'
        ? 'Superseded by a later motion request'
        : status === 'unknown'
          ? 'Motion feedback unavailable; completion is unproven'
          : undefined;
    record.changes.push({
      field: 'speed',
      actual: snapshot.quality === 'valid' ? snapshot.speed : undefined,
    });
    record.timeline.push({ at: snapshot.updatedAt, status, detail: record.reason });
    journal.capture(record);
  }
}

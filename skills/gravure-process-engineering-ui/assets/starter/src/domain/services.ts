import type { Structure, ModuleId } from "./config";
import { featuresFor, type SelectableFeature } from './features';
import type { Snapshot, Scenario } from "./machine";
import type { AlarmRecord } from "./alarms";
import type { ConfigurationService } from "../services/configuration";
import type { ProcessService } from "./process";

export type Role = "admin" | "operator" | "technician";
export type Permission = "configure" | "publish" | "operate" | "acknowledge" | "engineering";
export interface Identity {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  privilegedActive?: boolean;
  locked?: boolean;
  generation?: number;
  source: "mock" | "service";
}
export interface IdentityService {
  current(): Identity;
  can(permission: Permission): boolean;
  subscribe(listener: (identity: Identity) => void): () => void;
  checkTimeouts?(): void;
  beginBrowserSession?(storage: Pick<Storage, 'getItem' | 'setItem'>, resume: boolean): void;
  idleTimeoutMinutes?(): number;
  setIdleTimeoutMinutes?(minutes: number): void;
  recordActivity?(privileged: boolean): void;
}
export interface DeviceProfile {
  id: string;
  name: string;
  connection: string;
  source: "mock" | "device";
  capabilities: { units: number[]; axes: number[]; modules: ModuleId[]; features?: SelectableFeature[] };
}
export interface BusinessObject {
  id: string;
  type: "machine" | "unit" | "reel" | "tension";
  deviceId: string;
}
export interface StateService {
  read(): Snapshot;
  /** Current Mock/device tension setpoints, separate from measured feedback. */
  tensionTargets(): number[];
  refresh(): Promise<Snapshot>;
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  objects(): BusinessObject[];
  dispose(): void;
}
export type CommandStatus =
  | "requested"
  | "accepted"
  | "readback"
  | "completed"
  | "rejected"
  | "unknown"
  | "not-applied";
export interface CommandRequest {
  id: string;
  target: string;
  action: "set-tension" | "acknowledge-alarm" | "reset-alarm";
  value?: number;
  batchId?: string;
  batchTotal?: number;
  batchTargets?: string[];
}
export interface Operation extends CommandRequest {
  deviceId: string;
  actor: string;
  actorSnapshot?: { id: string; name: string; role: Role };
  alarmSnapshot?: { sourceId: string; title: string; faultCode?: string };
  before?: { acknowledged: boolean; active: boolean; resetRequired: boolean };
  after?: { acknowledged: boolean; active: boolean; resetRequired: boolean };
  transitions?: { at: number; status: CommandStatus; reason?: string }[];
  source: "mock" | "device";
  status: CommandStatus;
  requestedAt: number;
  updatedAt: number;
  reason?: string;
  readback?: number;
  beforeValue?: number;
}
export interface CommandService {
  submit(request: CommandRequest): Operation;
  query(id: string): Operation | undefined;
  reconcile(id: string): Operation;
  pending(): Operation[];
  acknowledgeBatch(id: string, alarmIds: string[]): Operation[];
}
export interface HistoryQuery {
  from?: number;
  to?: number;
  target?: string;
}
export interface Sample {
  time: number;
  sampledAt: number;
  source: "mock" | "device";
  quality: Snapshot["quality"];
  /** Field-level quality is optional for compatibility with older Mock history. */
  tensionQuality?: Snapshot["quality"];
  deviationQuality?: Snapshot["quality"];
  tension: number[] | null;
  deviation: Record<string, number | null> | null;
}
export interface HistoryService {
  operations(query?: HistoryQuery): Operation[];
  alarms(): AlarmRecord[];
  revision(): number;
  samples(query?: HistoryQuery): Sample[];
  /** Diagnostic only; unavailable storage is not an empty successful history. */
  error(): string;
  /** Explicitly reread durable history without resending commands. */
  reload(): void;
}
export type CommandOutcome =
  "success" | "reject" | "timeout" | "timeout-applied";
export interface DemoControls {
  scenario(): Scenario;
  setScenario(scenario: Scenario): void;
  setProductionSpeed(speed: number, seconds?: number): void;
  advance(): void;
  setRole(role: Role): void;
  expireIdentity(): void;
  expirePrivileges?(): void;
  reauthenticate?(): void;
  setOutcome(outcome: CommandOutcome): void;
  setAlarmOutcome(outcome: CommandOutcome | 'partial'): void;
  injectAlarm(scope: AlarmRecord['scope'], sourceId: string, faultCode: string, resetRequired?: boolean): void;
  recoverAlarm(id: string): void;
  seedAlarmHistory(): void;
  reset(): void;
  /** Mock commissioning at publish; never called by draft edits. */
  activateStructure(structure: Structure): void;
}
export interface WorkbenchServices {
  audit: import("./audit").AuditPort;
  settings: import("../services/settings").MockSettings;
  accounts: import("../services/accounts").MockAccounts;
  diagnostics: import("./diagnostics").DiagnosticsPort;
  deviationStatistics: import("./deviationStatistics").DeviationStatisticsPort;
  device: DeviceProfile;
  configuration: ConfigurationService;
  identity: IdentityService;
  state: StateService;
  commands: CommandService;
  history: HistoryService;
  demo: DemoControls;
  process: ProcessService;
}
export function capabilityErrors(
  profile: DeviceProfile,
  structure: Structure,
  modules: ModuleId[],
  features?: SelectableFeature[],
): string[] {
  return [
    ...(!profile.capabilities.units.includes(structure.units)
      ? ["目标设备不支持此色组数量"]
      : []),
    ...(!profile.capabilities.axes.includes(structure.unwind) ||
    !profile.capabilities.axes.includes(structure.rewind)
      ? ["目标设备不支持此卷轴结构"]
      : []),
    ...(modules.some((m) => !profile.capabilities.modules.includes(m))
      ? ["目标设备不支持所选功能"]
      : []),
    ...(profile.capabilities.features && featuresFor({ features }).some((id) => !profile.capabilities.features!.includes(id))
      ? ["目标设备不支持所选业务功能"]
      : []),
  ];
}

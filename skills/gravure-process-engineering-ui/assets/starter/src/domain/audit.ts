import type { Identity } from './services';
export type AuditCategory = 'device' | 'parameters' | 'configuration' | 'accounts';
export type AuditStatus =
  | 'requested'
  | 'accepted'
  | 'readback'
  | 'completed'
  | 'rejected'
  | 'unknown'
  | 'partial'
  | 'not-applied'
  | 'cancelled';
export type AuditValue = string | number | boolean | null;
export interface AuditRecord {
  id: string;
  deviceId: string;
  category: AuditCategory;
  action: string;
  target: string;
  source: 'person' | 'automatic' | 'physical' | 'unidentified';
  actor?: Pick<Identity, 'id' | 'name' | 'role'>;
  at: number;
  updatedAt: number;
  status: AuditStatus;
  requestId?: string;
  changes: { field: string; before?: AuditValue; after?: AuditValue; actual?: AuditValue }[];
  timeline: { at?: number; status: string; detail?: string }[];
  reason?: string;
  related?: { alarmId?: string; code?: string; axis?: string };
  // Service-only correlation metadata; excluded from exports and editable UI.
  binding?: { kind: string; target: string; nativeId?: string };
}
export interface AuditFilter {
  category?: AuditCategory;
  from?: number;
  to?: number;
  actor?: string;
  target?: string;
  action?: string;
  status?: AuditStatus;
  requestId?: string;
}
export interface AuditPage {
  rows: AuditRecord[];
  total: number;
  page: number;
  pageSize: number;
  revision: number;
  startedAt?: number;
  actors: { id: string; name: string }[];
  actions: string[];
}
export interface AuditExport {
  token: string;
  deviceId: string;
  at: number;
  filter: AuditFilter;
  count: number;
}
export interface AuditPort {
  query(filter?: AuditFilter, page?: number, pageSize?: number): AuditPage;
  detail(id: string): AuditRecord | undefined;
  prepareExport(filter: AuditFilter): AuditExport;
  confirmExport(token: string): {
    deviceId: string;
    exportedAt: number;
    filter: AuditFilter;
    records: Omit<AuditRecord, 'binding'>[];
  };
  error(): string;
  reload(): void;
}

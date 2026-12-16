import type { Identity } from '../domain/services';
import type { AuditCategory } from '../domain/audit';
import { AuditJournal } from './audit';
import { actorSnapshot } from './auditSources';
import { recordId } from '../domain/recordId';
/** Capture rejected service attempts that fail before a native request can be created. */
export function auditedFailures<T extends object>(
  service: T,
  journal: AuditJournal,
  deviceId: string,
  identity: () => Identity,
  category: AuditCategory,
  prefix: string,
  methods: string[]
): T {
  const cache = new Map<PropertyKey, unknown>();
  return new Proxy(service, {
    get(target, key) {
      const original = Reflect.get(target, key);
      if (typeof original !== 'function') return original;
      if (cache.has(key)) return cache.get(key);
      const wrapped = (...args: unknown[]) => {
        const actor = identity(),
          at = Date.now();
        const reject = (error: unknown) => {
          journal.capture({
            id: `rejection:${recordId()}`,
            deviceId,
            category,
            action: `${prefix}-${String(key)}-rejected`,
            target: deviceId,
            source: actor.active ? 'person' : 'unidentified',
            actor: actor.active ? actorSnapshot(actor) : undefined,
            at,
            updatedAt: Date.now(),
            status: 'rejected',
            changes: [],
            timeline: [{ at: Date.now(), status: 'rejected', detail: String(error) }],
            reason: String(error),
          });
          throw error;
        };
        try {
          const result = original.apply(target, args);
          return result instanceof Promise ? result.catch(reject) : result;
        } catch (e) {
          return reject(e);
        }
      };
      const value = methods.includes(String(key)) ? wrapped : original.bind(target);
      cache.set(key, value);
      return value;
    },
  });
}

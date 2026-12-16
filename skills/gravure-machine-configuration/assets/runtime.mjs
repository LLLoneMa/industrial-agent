import { initialRuntime, validateRuntime } from './model.mjs';

export const STORAGE_KEY = 'gravure-config-demo:state';

/**
 * Read the published configuration for this origin. Storage needs getItem(key).
 * The machine-seed.mjs snapshot is used only when no record exists.
 * Failures to access or decode a stored runtime are reported to the caller.
 * Reads never write storage. Every call returns an independent snapshot.
 */
export function readRuntime(storage = globalThis.localStorage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return initialRuntime();
  return validateRuntime(JSON.parse(raw)?.runtime);
}

import type { Structure } from './domain/config';

declare global {
  interface Window {
    gravureMachineStructure?: Structure;
  }
}

function readPublishedStructure(): Structure | undefined {
  if (typeof window === 'undefined' || !('gravureMachineStructure' in window)) return undefined;
  const value = window.gravureMachineStructure;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const { units, unwind, rewind } = value;
    if (Number.isInteger(units) && units >= 3 && units <= 14 &&
        (unwind === 1 || unwind === 2) && (rewind === 1 || rewind === 2)) {
      return Object.freeze({ units, unwind, rewind });
    }
  }

  const message = 'window.gravureMachineStructure 无效。units 须为 3–14 的整数，unwind 和 rewind 须分别为数字 1 或 2。';
  const root = document.getElementById('app');
  if (root) {
    root.setAttribute('role', 'alert');
    root.textContent = message;
  }
  throw new TypeError(message);
}

// Each template instance uses one published snapshot for its entire lifetime.
export const publishedMachineStructure = readPublishedStructure();

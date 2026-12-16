import type { Directive } from 'vue';

/** Cancel a release click after scrolling/dragging, including a pointer cancelled by the browser. */
export function installTouchGuard(element: HTMLElement) {
  let start: { id: number; x: number; y: number } | undefined;
  let moved = false;
  let suppressUntil = 0;
  const down = (event: PointerEvent) => {
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    moved = false;
  };
  const move = (event: PointerEvent) => {
    if (
      start?.id === event.pointerId &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 12
    ) {
      moved = true;
      suppressUntil = Date.now() + 700;
    }
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== start?.id) return;
    if (moved || event.type === 'pointercancel') suppressUntil = Date.now() + 700;
    start = undefined;
  };
  const scroll = () => {
    suppressUntil = Date.now() + 250;
  };
  const click = (event: MouseEvent) => {
    // Keyboard/assistive activation is not a pointer release.
    if (event.detail === 0) return;
    if (moved || Date.now() < suppressUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    moved = false;
  };
  element.addEventListener('pointerdown', down, { capture: true });
  element.addEventListener('pointermove', move, { capture: true });
  element.addEventListener('pointerup', end, { capture: true });
  element.addEventListener('pointercancel', end, { capture: true });
  element.addEventListener('scroll', scroll, { capture: true });
  element.addEventListener('click', click, { capture: true });
  return () => {
    element.removeEventListener('pointerdown', down, { capture: true });
    element.removeEventListener('pointermove', move, { capture: true });
    element.removeEventListener('pointerup', end, { capture: true });
    element.removeEventListener('pointercancel', end, { capture: true });
    element.removeEventListener('scroll', scroll, { capture: true });
    element.removeEventListener('click', click, { capture: true });
  };
}
const cleanups = new WeakMap<HTMLElement, () => void>();
export const vTouchGuard: Directive<HTMLElement> = {
  mounted: (element) => {
    cleanups.set(element, installTouchGuard(element));
  },
  unmounted: (element) => {
    cleanups.get(element)?.();
    cleanups.delete(element);
  },
};

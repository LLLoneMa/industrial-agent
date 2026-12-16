import type { DetectionWindow } from '../../domain/process';

export type Point = { x: number; y: number };
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** All coordinates are normalized data coordinates, independent of the viewport. */
export function gestureWindow(unitId: string, mode: string, start: Point, current: Point, origin?: DetectionWindow): DetectionWindow {
  if (mode === 'create') {
    const a = { x: clamp(start.x, 0, 1), y: clamp(start.y, 0, 1) };
    const b = { x: clamp(current.x, 0, 1), y: clamp(current.y, 0, 1) };
    return { unitId, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), applied: false };
  }
  const w = origin!;
  const dx = current.x - start.x, dy = current.y - start.y;
  if (mode === 'move') return { ...w, x: clamp(w.x + dx, 0, 1 - w.width), y: clamp(w.y + dy, 0, 1 - w.height), applied: false };
  let left = w.x, right = w.x + w.width, top = w.y, bottom = w.y + w.height;
  if (mode.includes('w')) left = clamp(left + dx, 0, right - Math.min(w.width, 1 / 1200));
  if (mode.includes('e')) right = clamp(right + dx, left + Math.min(w.width, 1 / 1200), 1);
  if (mode.includes('n')) top = clamp(top + dy, 0, bottom - Math.min(w.height, 0.01));
  if (mode.includes('s')) bottom = clamp(bottom + dy, top + Math.min(w.height, 0.01), 1);
  return { ...w, x: left, y: top, width: right - left, height: bottom - top, applied: false };
}

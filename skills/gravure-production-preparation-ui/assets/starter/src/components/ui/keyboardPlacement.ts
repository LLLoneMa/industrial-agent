type Rect = { left: number; right: number; top: number; bottom: number };

/** Float below the whole card without changing its layout or covering its actions. */
export function authKeyboardPlacement(card: Rect, viewport: Rect) {
  const canvasScale = (card.right - card.left) / 470;
  const gap = 12 * canvasScale;
  const available = viewport.bottom - card.bottom - gap * 2;
  if (canvasScale <= 0 || available <= 0) return null;
  // Scale the whole keyboard so the library's minimum key sizes cannot overflow.
  const scale = Math.min(canvasScale, available / 260, (viewport.right - viewport.left - gap * 2) / 620);
  const width = 620 * scale;
  return {
    placement: 'bottom',
    left: Math.max(viewport.left + gap, Math.min(card.right - 36 * canvasScale - width, viewport.right - width - gap)),
    top: card.bottom + gap,
    width,
    height: 260 * scale,
    scale,
  };
}

/** Only horizontally separated fields with substantially overlapping heights share a row. */
export function keyboardRowBounds(field: Rect, neighbours: Rect[]) {
  const row = neighbours.filter(other => {
    const overlap = Math.min(field.bottom, other.bottom) - Math.max(field.top, other.top);
    const height = Math.min(field.bottom - field.top, other.bottom - other.top);
    return height > 0 && overlap >= height * 0.6
      && (other.left >= field.right - 1 || other.right <= field.left + 1);
  });
  return {
    hasPeers: row.length > 0,
    top: Math.min(field.top, ...row.map(other => other.top)),
    bottom: Math.max(field.bottom, ...row.map(other => other.bottom)),
  };
}

/** A row of fields uses below/above; isolated fields use right/below/above. */
export function keyboardPlacement(field: Rect, viewport: Rect, numeric: boolean, preferVertical = false, neighbours: Rect[] = []) {
  const gap = 12;
  const width = Math.min(numeric ? 360 : 620, viewport.right - viewport.left - gap * 2);
  let height = Math.min(numeric ? 260 : 320, viewport.bottom - viewport.top - gap * 2);
  const below = Math.max(0, viewport.bottom - field.bottom - gap * 2);
  const above = Math.max(0, field.top - viewport.top - gap * 2);
  let placement: 'right' | 'bottom' | 'top' | 'left';
  if (!preferVertical && viewport.right - field.right >= width + gap * 2) placement = 'right';
  else if (below >= height) placement = 'bottom';
  else if (above >= height) placement = 'top';
  else {
    placement = above >= below ? 'top' : 'bottom';
    height = Math.min(height, Math.max(above, below));
  }
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  let left = placement === 'right' ? field.right + gap
    : clamp(field.left, viewport.left + gap, viewport.right - width - gap);
  let top = placement === 'bottom' ? field.bottom + gap
    : placement === 'top' ? field.top - height - gap
    : clamp(field.top, viewport.top + gap, viewport.bottom - height - gap);
  const overlaps = (x: number, y: number) => neighbours.some(other =>
    x < other.right && x + width > other.left && y < other.bottom && y + height > other.top);
  if (overlaps(left, top)) {
    const sideTop = clamp(field.top, viewport.top + gap, viewport.bottom - height - gap);
    const candidates = [
      { placement: 'left' as const, left: field.left - width - gap, top: sideTop },
      { placement: 'right' as const, left: field.right + gap, top: sideTop },
    ];
    const clear = candidates.find(candidate => candidate.left >= viewport.left + gap
      && candidate.left + width <= viewport.right - gap && !overlaps(candidate.left, candidate.top));
    if (clear) { placement = clear.placement; left = clear.left; top = clear.top; }
  }
  return { placement, left, top, width, height };
}

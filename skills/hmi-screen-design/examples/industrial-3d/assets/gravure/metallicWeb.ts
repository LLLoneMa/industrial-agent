/** Upper reel tangencies and the printing nip, in the same units as the 3D assembly. */
export function metallicWebPath(units: number) {
  const first = -((units - 1) * 2.28) / 2;
  const reelX = -first + 3;
  const radius = 0.88;
  const centreY = 2.36;
  const nipY = 1.72;
  const joinX = first - 0.55;
  const dx = joinX + reelX;
  const dy = nipY - centreY;
  const angle = Math.atan2(dy, dx) + Math.acos(radius / Math.hypot(dx, dy));
  const tangentX = -reelX + radius * Math.cos(angle);
  const tangentY = centreY + radius * Math.sin(angle);
  const slope = (nipY - tangentY) / (joinX - tangentX);
  const min = -reelX - radius * 0.7;
  const max = -min;
  function sample(x: number): { y: number; slope: number } {
    if (x > 0) {
      const left = sample(-x);
      return { y: left.y, slope: -left.slope };
    }
    if (x < tangentX) {
      const offset = x + reelX;
      const height = Math.sqrt(Math.max(0.00001, radius ** 2 - offset ** 2));
      return { y: centreY + height, slope: -offset / height };
    }
    if (x < joinX) return { y: tangentY + slope * (x - tangentX), slope };
    return { y: nipY, slope: 0 };
  }
  return { min, max, sample, tangentX, joinX };
}

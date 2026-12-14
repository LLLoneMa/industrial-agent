export interface Structure {
  units: number;
  unwind: 1 | 2;
  rewind: 1 | 2;
}

export interface UnitState {
  id: string;
  color: string;
  colorName?: string;
  reference: boolean;
  participating?: boolean;
  deviation: number | null;
  horizontalDeviation?: number | null;
  alarm: boolean;
  signalReason?: string;
}

export interface Snapshot {
  quality: "pending" | "valid" | "stale" | "invalid";
  running: boolean;
  /** Measured line speed in metres per minute. */
  speed: number;
  units: UnitState[];
}

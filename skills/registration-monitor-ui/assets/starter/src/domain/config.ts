export interface Structure { units: number; unwind: 1 | 2; rewind: 1 | 2 }
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

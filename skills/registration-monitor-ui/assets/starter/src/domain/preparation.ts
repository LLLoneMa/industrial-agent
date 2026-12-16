export type TensionId = 'T1' | 'T2' | 'T3' | 'T4';
export interface PreparationMetadata {
  protectedFields: string[];
  pendingMaterial: TensionId[];
  materialSource?: string;
}

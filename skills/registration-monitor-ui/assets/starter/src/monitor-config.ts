import { publishedMachineStructure } from './machineStructure';

// Standalone defaults. The host publishes the complete structure before loading the template.
export const monitorConfig = {
  deviceId: 'DEMO-001',
  units: 8,
  unwind: 2 as const,
  rewind: 2 as const,
  ...publishedMachineStructure,
  statistics: true,
};
export const monitorTabs = [
  { id: 'current', label: '当前偏差' },
  { id: 'history', label: '历史曲线' },
  { id: 'statistics', label: '偏差统计' },
];

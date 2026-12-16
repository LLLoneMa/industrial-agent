import { inject, type InjectionKey, type Ref } from 'vue';


export interface HelpContext {
  origin: string;
  topic: string;
  object?: string;
  axis?: string;
  code?: string;
  vendor?: string;
  model?: string;
  firmware?: string;
  alarmId?: string;
}
export type OpenHelp = (topic?: string, alarm?: unknown) => void;
export const helpKey: InjectionKey<OpenHelp> = Symbol('help');
export const helpAvailabilityKey: InjectionKey<Ref<boolean>> = Symbol('help-availability');
export function useHelp() {
  return inject(helpKey, undefined);
}

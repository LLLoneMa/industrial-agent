import { inject, type InjectionKey, type Ref } from 'vue';
import type { AlarmRecord } from '../../domain/alarms';
import type { LocationQuery } from 'vue-router';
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
export type OpenHelp = (topic?: string, alarm?: AlarmRecord) => void;
export const helpKey: InjectionKey<OpenHelp> = Symbol('help');
export const helpAvailabilityKey: InjectionKey<Ref<boolean>> = Symbol('help-availability');
export function useHelp() {
  return inject(helpKey, undefined);
}
export function safeHelpOrigin(value: unknown) {
  return typeof value === 'string' &&
    /^\/(?:overview|registration|tension|preparation|engineering|lock|diagnostics|settings|records|config|editor|versions|custom|alarms)(?:\?[^#]*)?$/.test(
      value
    )
    ? value
    : '/overview';
}
export function helpContext(
  origin: string,
  query: LocationQuery,
  topic: string,
  alarm?: AlarmRecord
): HelpContext {
  const pick = (key: string) =>
    typeof query[key] === 'string' ? (query[key] as string) : undefined;
  return {
    origin: safeHelpOrigin(origin),
    topic,
    object: alarm ? (/^PU\d+$/.test(alarm.sourceId) ? alarm.sourceId : undefined) : pick('object'),
    axis: alarm?.diagnosticAxis ?? pick('axis'),
    code: alarm?.faultCode ?? pick('code'),
    vendor: alarm?.diagnosticIdentity?.vendor ?? pick('vendor'),
    model: alarm?.diagnosticIdentity?.model ?? pick('model'),
    firmware: alarm?.diagnosticIdentity?.firmware ?? pick('firmware'),
    alarmId: alarm?.id ?? pick('alarmId'),
  };
}
export function helpDestination(destination: string, context: HelpContext) {
  const [path, search] = destination.split('?');
  const query: Record<string, string> = Object.fromEntries(new URLSearchParams(search));
  query.returnTo = safeHelpOrigin(context.origin);
  query.helpReturn = safeHelpOrigin(context.origin);
  if (context.object && /^PU\d+$/.test(context.object)) query.object = context.object;
  if (path === '/diagnostics') {
    if (context.axis) query.axis = context.axis;
    else if (context.object) query.axis = context.object;
    for (const key of ['code', 'vendor', 'model', 'firmware'] as const)
      if (context[key]) query[key] = context[key]!;
  }
  return { path, query };
}

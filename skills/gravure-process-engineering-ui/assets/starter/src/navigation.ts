import { validateMenus } from './domain/menuConfiguration';
import { safeHelpOrigin } from './components/help/context';
import { validateWorkflow } from './domain/workflow';
import { validateCanvas } from './domain/canvasLayout';
import { UNIT_COUNTS } from './domain/config';
import { featureEnabled, validateFeatures } from './domain/features';
import { pageIssues, validatePages } from './domain/pages';
import type { LocationQuery, RouteLocationRaw, RouteLocationNormalized, Router } from 'vue-router';
import type { useWorkbench } from './stores/workbench';

export function inEditingFlow(route: { path: string; query: LocationQuery }): boolean {
  return ['/config', '/editor', '/versions'].includes(route.path) || route.query.preview === '1';
}
export function draftErrorDestination(store: ReturnType<typeof useWorkbench>) {
  const { name, structure, modules } = store.draft;
  if (
    store.unitInputError ||
    !name.trim() ||
    name.length > 80 ||
    !UNIT_COUNTS.includes(structure.units) ||
    ![1, 2].includes(structure.unwind) ||
    ![1, 2].includes(structure.rewind) ||
    !store.device.capabilities.units.includes(structure.units) ||
    !store.device.capabilities.axes.includes(structure.unwind) ||
    !store.device.capabilities.axes.includes(structure.rewind)
  )
    return { path: '/config', query: { section: 'structure' } };
  if (
    !modules.includes('alarms') ||
    new Set(modules).size !== modules.length ||
    modules.some((module) => !store.device.capabilities.modules.includes(module)) ||
    validateFeatures(store.draft).length ||
    store.draft.features?.some((feature) => store.device.capabilities.features && !store.device.capabilities.features.includes(feature))
  )
    return { path: '/config', query: { section: 'modules', panel: 'features' } };
  if (validateMenus(store.draft).length) return { path: '/config', query: { section: 'modules', panel: 'menus' } };
  if (validateWorkflow(store.draft.workflow).length) return { path: '/config', query: { section: 'modules', panel: 'rules' } };
  const issue = pageIssues(store.draft)[0];
  if (issue)
    return {
      path: '/editor',
      query: { area: 'pages', page: issue.pageId, component: issue.componentId },
    };
  if (validatePages(store.draft).length) return { path: '/editor', query: { area: 'pages' } };
  if (validateCanvas(store.draft).length) return { path: '/editor', query: { area: 'overview' } };
  return { path: '/config', query: { section: 'presentation' } };
}

// Return only along explicit business flows, never incidental navigation history.
export function pageClosePath(route: { path: string; query: LocationQuery }): string {
  if (['/preparation', '/engineering'].includes(route.path)) {
    const internal = route.query.workbenchReturn;
    if (typeof internal === 'string' && internal !== route.path && /^\/(?:preparation|engineering)(?:\?[^#]*)?$/.test(internal)) return internal;
  }
  if (typeof route.query.helpReturn === 'string') return safeHelpOrigin(route.query.helpReturn);
  if (route.path === '/help') return safeHelpOrigin(route.query.returnTo);
  if (route.query.alarmId) return alarmSourceReturn(route.query);
  if (['/preparation', '/engineering'].includes(route.path)) return alarmReturnPath(route.query);
  if (route.path === '/lock') {
    const from = route.query.returnTo;
    if (typeof from === 'string' && /^\/(?:overview|engineering|preparation|registration)(?:\?[^#]*)?$/.test(from)) return from;
    const object = route.query.object;
    return typeof object === 'string' && /^PU\d+$/.test(object)
      ? '/overview?object=' + encodeURIComponent(object)
      : '/overview';
  }
  if (route.path === '/records') return alarmReturnPath(route.query);
  if (route.path === '/settings') return alarmReturnPath(route.query);
  if (route.path === '/diagnostics') return alarmReturnPath(route.query);
  if (route.path === '/alarms') return alarmReturnPath(route.query);
  if (route.path === '/editor') {
    const from = route.query.from;
    return typeof from === 'string' && /^\/config(?:\?[^#]*)?$/.test(from) ? from : '/config?section=pages';
  }
  if (['/overview', '/registration', '/tension'].includes(route.path)) {
    const source = route.query.returnTo;
    if (typeof source === 'string' && /^\/custom(?:\?[^#]*)?$/.test(source)) return source;
  }
  if (['/registration', '/tension', '/lock'].includes(route.path)) {
    const from = route.query.returnTo;
    if (typeof from === 'string' && /^\/overview(?:\?[^#]*)?$/.test(from)) return from;
  }
  if (route.query.preview === '1') return previewReturnPath(route.query);
  return '/overview';
}

export function closeCurrentPage(router: Router) {
  return router.replace(pageClosePath(router.currentRoute.value));
}

// Management pages retain their overview return; workbench entry captures its actual source in the guard.
export function moreMenuDestination(id: string): RouteLocationRaw {
  if (id.startsWith('custom:')) return { path: '/custom', query: { page: id.slice(7) } };
  if (['alarms', 'records', 'settings', 'diagnostics'].includes(id))
    return { path: `/${id}`, query: { returnTo: '/overview' } };
  return { path: `/${id}` };
}

// All entry points (including browser history and direct URLs) share these rules.
export function installNavigation(router: Router, store: ReturnType<typeof useWorkbench>) {
  const removeGuard = router.beforeEach((to, from) => {
    if (!store.identity.active) {
      if (!router.currentRoute.value.matched.length)
        return store.identity.locked || to.path === '/overview' ? undefined : '/overview';
      return false;
    }
    const redirect = authenticatedDestination(to, store);
    if (redirect) return redirect;
    // Capture the actual entry once; section changes and refresh retain that source.
    if (['/preparation', '/engineering'].includes(to.path) && from.matched.length && from.path !== to.path && pageClosePath(from) !== to.fullPath && !to.query.returnTo && !to.query.helpReturn && !to.query.alarmId)
      return { path: to.path, query: { ...to.query, returnTo: from.fullPath }, replace: true };
    return undefined;
  });
  // A later guard can still cancel navigation. Only apply the committed route.
  const removeAfter = router.afterEach((to, _from, failure) => {
    if (failure) return;
    if (['config', 'editor', 'versions'].includes(String(to.params.view)))
      store.editSource = to.fullPath;
    store.preview =
      ['config', 'editor', 'versions'].includes(String(to.params.view)) || to.query.preview === '1';
  });
  return () => {
    removeGuard();
    removeAfter();
  };
}

// Only local editing destinations are accepted, including on a refreshed preview URL.
export function previewReturnPath(query: LocationQuery): string {
  const from = query.from;
  return typeof from === 'string' && /^\/(?:config|editor|versions)(?:\?[^#]*)?$/.test(from)
    ? from
    : '/config';
}

export function alarmReturnPath(query: LocationQuery): string {
  const from = query.returnTo;
  return typeof from === 'string' &&
    /^\/(?:overview|registration|tension|preparation|engineering|lock|diagnostics|settings|records|config|editor|versions|help|custom)(?:\?[^#]*)?$/.test(
      from
    )
    ? from
    : '/overview';
}

/** Only existing runtime destinations; missing objects never fall through to another unit. */
export function alarmDestination(
  alarm: import('./domain/alarms').AlarmRecord,
  config: import('./domain/config').HmiConfig
) {
  if (alarm.diagnosticAxis) {
    if (
      ![
        'IN',
        'OUT',
        ...Array.from({ length: config.structure.units }, (_, i) => `PU${i + 1}`),
      ].includes(alarm.diagnosticAxis)
    )
      throw new Error('当前结构中没有此驱动轴，保留原历史记录');
    if (!featureEnabled(config, 'diagnostics'))
      return { path: '/alarms', query: { alarmId: alarm.id } };
    return {
      path: '/diagnostics',
      query: {
        axis: alarm.diagnosticAxis,
        tab: 'drive',
        code: alarm.faultCode ?? '',
        at: String(alarm.occurredAt),
        ...(alarm.diagnosticIdentity ?? {}),
      },
    };
  }
  if (alarm.scope === 'machine' && alarm.sourceId === 'machine')
    return { path: '/overview', query: {} };
  if (alarm.scope === 'tension') {
    if (!/^T[1-4]$/.test(alarm.sourceId)) throw new Error('报警张力区段不存在');
    return { path: '/overview', query: { tension: alarm.sourceId } };
  }
  if (alarm.scope === 'unit' && ['unwinder', 'rewinder'].includes(alarm.sourceId))
    return { path: '/overview', query: { object: alarm.sourceId } };
  if (
    !/^PU\d+$/.test(alarm.sourceId) ||
    Number(alarm.sourceId.slice(2)) < 1 ||
    Number(alarm.sourceId.slice(2)) > config.structure.units
  )
    throw new Error('当前设备结构中没有此报警来源；保留原历史记录');
  return { path: '/overview', query: { object: alarm.sourceId } };
}
export function alarmSourceReturn(query: LocationQuery) {
  const value = query.alarmReturn;
  return typeof value === 'string' &&
    /^\/(?:alarms|overview|registration|tension|preparation|engineering|lock|diagnostics|settings|config|editor|help|custom)(?:\?[^#]*)?$/.test(
      value
    )
    ? value
    : '/alarms';
}

export function authenticatedDestination(
  to: RouteLocationNormalized,
  store: ReturnType<typeof useWorkbench>
) {
  const view = String(to.params.view || 'overview');
    if (view === 'printing-dashboard' && to.query.version === '2') {
      const { version, ...query } = to.query;
      return { path: '/printing-dashboard-v2', query, replace: true };
    }
    const management = ['config', 'editor', 'versions', 'records'].includes(view);
    const preview = to.query.preview === '1';
    if (
      ![
        'overview',
        'printing-dashboard',
        'printing-dashboard-v2',
        'printing-dashboard-v3',
        'printing-dashboard-v4',
        'printing-dashboard-v5',
        'lock',
        'preparation',
        'engineering',
        'registration',
        'tension',
        'alarms',
        'diagnostics',
        'settings',
        'records',
        'config',
        'editor',
        'versions',
        'help',
        'custom',
      ].includes(view)
    )
      return '/overview';
    if (view === 'engineering' && !store.canEngineer) return '/overview';
    if (!store.canConfigure && (management || preview)) return '/overview';
    if (view === 'versions')
      return { path: '/config', query: { ...to.query, section: 'versions' } };
    if (view === 'config' && to.query.section === 'presentation' && to.query.area === 'pages') {
      const { section, ...query } = to.query;
      return { path: '/editor', query };
    }
    if (view === 'config' && to.query.area === 'shortcuts' && to.query.section !== 'modules')
      return { path: '/config', query: { ...to.query, section: 'modules', panel: 'menus' } };
    if (view === 'config' && to.query.section !== 'presentation' && ['overview', 'details'].includes(String(to.query.area)))
      return { path: '/config', query: { ...to.query, section: 'presentation' } };
    const editing = ['config', 'editor', 'versions'].includes(view);
    const config = preview || editing ? store.draft : store.runtimeConfig;
    if (['diagnostics', 'help'].includes(view) &&
        !featureEnabled(config, view as 'diagnostics' | 'help'))
      return { path: '/overview', query: preview ? { preview: '1', from: previewReturnPath(to.query) } : {} ,
    };
    if (
      (view === 'registration' || view === 'tension' || view === 'lock') &&
      !config?.modules.includes(view === 'lock' ? 'registration' : view)
    )
      return {
        path: '/overview',
        query: preview ? { preview: '1', from: previewReturnPath(to.query) } : {},
      };
    if (preview && store.errors.length) return draftErrorDestination(store);
    if (view === 'custom' && !config.pages?.some((page) => page.id === to.query.page))
      return {
        path: '/overview',
        query: preview ? { preview: '1', from: previewReturnPath(to.query) } : {},
      };
    const object = to.query.object;
    if (
      object &&
      (typeof object !== 'string' ||
        !config ||
        ![
          'unwinder',
          'rewinder',
          ...Array.from({ length: config.structure.units }, (_, i) => `PU${i + 1}`),
        ].includes(object))
    ) {
      const query = { ...to.query };
      delete query.object;
      return { path: to.path, query };
    }
  }

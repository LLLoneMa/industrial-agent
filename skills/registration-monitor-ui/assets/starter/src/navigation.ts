import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';

export function pageClosePath(route: RouteLocationNormalizedLoaded) {
  const origin = route.query.returnTo;
  if (typeof origin === 'string' && /^\/(registration|overview)(?:\?[^#]*)?$/.test(origin)) return origin;
  return route.path === '/lock' ? '/registration' : '/overview';
}
export function closeCurrentPage(router: Router) {
  return router.replace(pageClosePath(router.currentRoute.value));
}

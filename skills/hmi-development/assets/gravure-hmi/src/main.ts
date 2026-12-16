import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './App.vue';
import PressOverview from './components/PressOverview.vue';
import ProcessWorkbench from './components/ProcessWorkbench.vue';
import RegistrationMonitor from './components/RegistrationMonitor.vue';
import LockMarkPage from './components/LockMarkPage.vue';
import TensionProcessPanel from './components/TensionProcessPanel.vue';
import PressAlarms from './components/PressAlarms.vue';
import { useWorkbench } from './stores/workbench';
import { installNavigation } from './navigation';
import { installButtonFeedback } from './buttonFeedback';
import './palette.css';
import './frame.css';
import './readability.css';
import './dialogs.css';
import './i18n/layout.css';
import 'element-plus/dist/index.css';
import './elementPlusTheme.css';

const pinia = createPinia();
const app = createApp(App).use(pinia);
const store = useWorkbench(pinia);

// The shared navigation guard reads params.view for permission and module checks.
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/overview' },
    { path: '/:view(overview)', component: PressOverview },
    { path: '/:view(preparation|engineering)', component: ProcessWorkbench,
      props: route => ({ mode: route.params.view, readOnly: route.query.preview === '1' }) },
    { path: '/:view(registration)', component: RegistrationMonitor },
    { path: '/:view(lock)', component: LockMarkPage, props: route => ({ readOnly: route.query.preview === '1' }) },
    { path: '/:view(tension)', component: TensionProcessPanel },
    { path: '/:view(alarms)', component: PressAlarms },
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
});
router.addRoute({
  path: '/more',
  redirect: () => {
    const from = router.currentRoute.value;
    return { path: from.matched.length ? from.path : '/overview', query: { ...from.query, menu: 'more' } };
  },
});

installNavigation(router, store);
const disposeFeedback = installButtonFeedback();
app.use(router);
void router.isReady().then(() => app.mount('#app'));
if (import.meta.hot) import.meta.hot.dispose(disposeFeedback);

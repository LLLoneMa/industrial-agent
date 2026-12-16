import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import 'element-plus/dist/index.css';
import './palette.css';
import './frame.css';
import './dialogs.css';
import './elementPlusTheme.css';
import App from './App.vue';

const router = createRouter({ history: createWebHashHistory(), routes: [
  { path: '/', redirect: '/registration' },
  { path: '/:view', component: App },
] });
// A host can claim external destinations and handle its own session and navigation.
router.beforeEach((to, from) => {
  if (['/registration', '/lock'].includes(to.path)) return;
  const event = new CustomEvent('registration-monitor:navigate', {
    cancelable: true, detail: { destination: to.fullPath, origin: from.fullPath },
  });
  if (!window.dispatchEvent(event)) return false;
});
createApp(App).use(router).mount('#app');

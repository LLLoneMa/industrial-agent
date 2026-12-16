import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHashHistory } from 'vue-router';
import { installButtonFeedback } from './buttonFeedback';
import App from './App.vue';
import { useWorkbench } from './stores/workbench';
import { installNavigation } from './navigation';
import { entry, landing } from './entry';
import { recipeProcess } from './domain/processEngineering';
import './palette.css';
import './frame.css';
import './readability.css';
import './dialogs.css';
import './i18n/layout.css';
import 'element-plus/dist/index.css';
import './elementPlusTheme.css';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/', redirect: landing }, { path: '/:view', component: App }],
});
const pinia = createPinia();
const app = createApp(App).use(pinia);
const fresh = localStorage.getItem('gravure-workspace-demo:DEMO-001:process:v1') === null;
const store = useWorkbench(pinia);
// Seed the initial sample state only on the first visit.
if (fresh && store.canEngineer) {
  const applied = store.processState.appliedRecipe;
  if (entry === 'engineering') {
    store.processAction({ type: 'phase-all', action: 'save' });
  } else if (applied && !store.recipeEditorSession) {
    const original = JSON.parse(JSON.stringify(applied)) as typeof applied;
    original.process = recipeProcess(original);
    const draft = JSON.parse(JSON.stringify(original)) as typeof original;
    draft.process!.units.PU2.inkTemperature = 65;
    store.recipeEditorSession = { draft, original: JSON.stringify(original), step: 2,
      guided: false, structure: JSON.stringify(store.runtimeConfig.structure) };
    store.preparationRestored = true;
  }
}
installNavigation(router, store);
router.beforeEach((to, from) => {
  if (['/engineering','/preparation','/registration','/lock'].includes(to.path)) return;
  const event = new CustomEvent('gravure-workbench:navigate', {
    cancelable: true, detail: { destination: to.fullPath, origin: from.fullPath },
  });
  if (!window.dispatchEvent(event)) return false;
});
installButtonFeedback();
app.use(router).mount('#app');

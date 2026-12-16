import { copyConfig, referenceIssue, sameConfig } from './model.mjs';
import { readRuntime, STORAGE_KEY } from './runtime.mjs';
import { createEditorStore } from './store.mjs';
import { changePanel, editor, escapeHtml, historyPanel, linePanel, problems, registrationView, structureSummary, targetOptions } from './views.mjs';

const $ = id => document.getElementById(id);
const pages = new Map([
  ['config', '本机配置'], ['preview', '只读预览'],
  ['overview', '运行总览'], ['registration', '套准监测'],
]);
let store;
let snapshot;
let runtime;
let config;
let dirty = false;
let conflict = false;
let busy = false;
let simulation = 'ok';

function page() {
  const hash = location.hash.slice(1);
  return pages.has(hash) ? hash : 'config';
}

function adopt(state) {
  snapshot = state;
  config = copyConfig(state.draft ?? state.runtime);
  dirty = false;
  conflict = false;
}

function message(id, text = '') {
  $(id).textContent = text;
  $(id).hidden = !text;
}

function clearMessages() {
  message('error');
  message('notice');
}

function sourceText() {
  const base = '基于运行版本 R' + snapshot.runtime.revision;
  if (dirty) return base + ' · 有未保存修改';
  if (snapshot.draft) return base + ' · 草稿已保存，待发布';
  return base + ' · 与运行配置一致';
}

function updateEditorStatus() {
  $('source').textContent = sourceText();
  $('publish').disabled = busy || sameConfig(config, runtime);
  $('issues').textContent = problems(config).join('。');
  $('units').setAttribute('aria-invalid', String(!$('units').checkValidity() || $('units').value === ''));
  $('registration').setAttribute('aria-invalid', String(Boolean(referenceIssue(config))));
}

function render() {
  const current = page();
  $('main').dataset.view = current;
  const title = pages.get(current);
  $('title').textContent = title;
  document.title = title + ' · 凹版印刷 Demo';
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('conflict').hidden = true;
  try {
    runtime = readRuntime();
    $('runtime-revision').textContent = 'R' + runtime.revision;
    if (current === 'config' || current === 'preview') {
      store ??= createEditorStore();
      if (!snapshot) adopt(store.load());
      $('conflict').hidden = !conflict || current !== 'config';
      if (current === 'config') {
        $('view').innerHTML = editor(config, runtime, simulation);
        updateEditorStatus();
      } else {
        const issues = problems(config);
        $('source').textContent = '草稿预览 · ' + sourceText();
        $('view').innerHTML = linePanel(config) + structureSummary(config) + changePanel(config, runtime) +
          (issues.length ? '<p class="notice warning">' + escapeHtml(issues.join('。')) + '</p>' : '');
      }
    } else {
      $('source').textContent = '已加载运行版本 R' + runtime.revision +
        (current === 'registration' ? ' · 本地模拟读数' : ' · 本机已发布结构');
      $('view').innerHTML = current === 'registration'
        ? registrationView(runtime) : linePanel(runtime) + structureSummary(runtime) + historyPanel((store ??= createEditorStore()).load().history);
    }
  } catch (error) {
    $('view').replaceChildren();
    $('source').textContent = '';
    message('error', '配置读取失败。' + error.message);
  }
}

function editField(event) {
  const element = event.target;
  if (!['units', 'unwind', 'rewind', 'registration', 'simulate'].includes(element.id)) return;
  clearMessages();
  if (element.id === 'simulate') {
    simulation = element.value;
    return;
  }
  if (element.id === 'registration') config.bindings.registration = element.value;
  else {
    config.structure[element.id] = element.value === '' ? null : Number(element.value);
    $('line').innerHTML = linePanel(config);
    if (element.id === 'units') $('registration').innerHTML = targetOptions(config);
  }
  $('diff').innerHTML = changePanel(config, runtime);
  dirty = !sameConfig(config, snapshot.draft ?? snapshot.runtime);
  updateEditorStatus();
}

async function commit(publish) {
  if (busy || !snapshot) return;
  busy = true;
  const form = $('config-form');
  Array.from(form.elements).forEach(control => { control.disabled = true; });
  clearMessages();
  try {
    const result = await store.commit(snapshot, config, { publish, simulateFailure: simulation === 'fail' });
    adopt(result.state);
    if (result.error) message('error', result.error);
    else if (result.unchanged) message('notice', '内容与运行版本一致。');
    else message('notice', publish ? '已发布运行版本 R' + snapshot.runtime.revision + '。' : '草稿已保存。');
  } catch (error) {
    message('error', error.message);
    try { conflict = store.load().generation !== snapshot.generation; }
    catch { /* Keep the user's form if local storage cannot be accessed. */ }
  } finally {
    busy = false;
    render();
  }
}

$('view').addEventListener('input', editField);
$('view').addEventListener('change', editField);
$('view').addEventListener('submit', event => {
  event.preventDefault();
  void commit(false);
});
$('view').addEventListener('click', event => {
  if (event.target.id === 'publish') void commit(true);
});
$('reload').addEventListener('click', () => {
  try {
    adopt(store.load());
    clearMessages();
    render();
  } catch (error) { message('error', error.message); }
});
window.addEventListener('hashchange', () => { clearMessages(); render(); });
window.addEventListener('beforeunload', event => {
  if (dirty) { event.preventDefault(); event.returnValue = ''; }
});
function refreshFromStorage() {
  try {
    if (snapshot) conflict = store.load().generation !== snapshot.generation;
  } catch (error) {
    message('error', error.message);
  }
  if (page() === 'config' && snapshot) {
    // Preserve focus, input and unsaved edits while another tab saves or publishes.
    try {
      runtime = readRuntime();
      $('runtime-revision').textContent = 'R' + runtime.revision;
      if ($('diff')) {
        $('diff').innerHTML = changePanel(config, runtime);
        updateEditorStatus();
      }
    }
    catch (error) { message('error', error.message); }
    $('conflict').hidden = !conflict;
  } else render();
}
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) refreshFromStorage();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshFromStorage();
});
render();

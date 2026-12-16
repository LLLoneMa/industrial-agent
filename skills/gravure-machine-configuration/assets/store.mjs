import { copyConfig, demoSamples, initialRuntime, referenceIssue, sameConfig, structureIssues, validateRuntime } from './model.mjs';
import { STORAGE_KEY } from './runtime.mjs';

// A readwrite transaction on one object store serializes cooperating tabs, also on
// plain HTTP origins. All localStorage reads, checks and writes run synchronously
// in its request handler. IndexedDB contains no configuration or second copy.
function withWriterLock(action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(STORAGE_KEY + ':writers', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('writer');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      let result;
      let failure;
      try {
        const tx = db.transaction('writer', 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onabort = () => { db.close(); reject(failure ?? tx.error); };
        tx.objectStore('writer').get(0).onsuccess = () => {
          try { result = action(); }
          catch (error) { failure = error; tx.abort(); }
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

function validDraft(draft, revision) {
  return draft?.baseRevision === revision && !structureIssues(draft).length &&
    /^PU(?:[1-9]|1[0-4])$/.test(draft.bindings?.registration);
}

export function createEditorStore(storage = globalThis.localStorage, withLock = withWriterLock) {
  function load() {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return { schemaVersion: 1, generation: 0, runtime: initialRuntime(), draft: null, history: [] };
    const state = JSON.parse(raw);
    validateRuntime(state?.runtime);
    if (state.schemaVersion !== 1 || !Number.isSafeInteger(state.generation) || state.generation < 0 ||
        !(state.draft === null || validDraft(state.draft, state.runtime.revision))) {
      throw new Error('本地草稿记录无效，请核对保存的数据。');
    }
    // Early demo records predate the optional archive.
    state.history ??= [];
    if (!Array.isArray(state.history)) throw new Error('本地历史记录格式无效。');
    return state;
  }

  function write(state) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  }

  // Both tokens come from the snapshot on which the editor was opened.
  function commit(snapshot, config, { publish = false, simulateFailure = false, role = 'admin', stopped = true } = {}) {
    const candidate = copyConfig(config);
    return withLock(() => {
      const state = load();
      // Idempotent even when a successful response was lost and an old request
      // retries. A different tab may already have saved another draft.
      if (publish && sameConfig(candidate, state.runtime)) return { state, error: '', unchanged: true };
      if (state.generation !== snapshot.generation || state.runtime.revision !== snapshot.runtime.revision) {
        throw new Error('配置已在其他窗口更新，本页修改仍保留。请核对后重新载入配置。');
      }
      const draft = { ...candidate, baseRevision: state.runtime.revision };
      const issues = structureIssues(draft);
      if (issues.length) throw new Error(issues.join('。'));
      if (!validDraft(draft, state.runtime.revision)) throw new Error('套准监测对象须使用 PU1 至 PU14 的稳定编号。');

      const saved = write({ ...state, generation: state.generation + 1, draft });
      if (!publish) return { state: saved, error: '' };
      if (role !== 'admin') return { state: saved, error: '发布需要管理员身份，草稿已保留。' };
      if (stopped !== true) return { state: saved, error: '发布需要停机，草稿已保留。' };
      const issue = referenceIssue(draft);
      if (issue || simulateFailure) {
        return { state: saved, error: issue || '模拟加载失败，已保留草稿与原运行版本。' };
      }

      // Mock load succeeded. Switch the authoritative runtime and clear its draft
      // in one localStorage write. A quota error leaves the staged draft intact.
      const runtime = { revision: state.runtime.revision + 1, ...candidate };
      try {
        const archive = { runtime: state.runtime, samples: demoSamples(state.runtime) };
        const next = write({
          ...saved, generation: saved.generation + 1, runtime, draft: null,
          history: [...state.history, archive],
        });
        return { state: next, error: '' };
      } catch (error) {
        return { state: saved, error: '运行版本写入失败，草稿已保存。' + error.message };
      }
    });
  }

  return { load, commit };
}

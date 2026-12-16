import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copyConfig, demoSamples, unitIds } from '../assets/model.mjs';
import { readRuntime, STORAGE_KEY } from '../assets/runtime.mjs';
import { createEditorStore } from '../assets/store.mjs';

function fixture() {
  const records = new Map();
  const storage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
  let queue = Promise.resolve();
  const lock = action => {
    const request = queue.then(action);
    queue = request.catch(() => {});
    return request;
  };
  return { storage, store: createEditorStore(storage, lock), reopen: () => createEditorStore(storage, lock) };
}

function changed(snapshot, units, target = 'PU' + units) {
  const config = copyConfig(snapshot.runtime);
  config.structure.units = units;
  config.bindings.registration = target;
  return config;
}

const publish = { publish: true };

test('readRuntime is synchronous, detached and read-only, including before the first save', () => {
  const { storage } = fixture();
  assert.equal(STORAGE_KEY, 'gravure-config-demo:state');
  const initial = readRuntime(storage);
  assert.deepEqual(initial, {
    revision: 1, structure: { units: 8, unwind: 2, rewind: 2 }, bindings: { registration: 'PU8' },
  });
  initial.structure.units = 5;
  assert.equal(readRuntime(storage).structure.units, 8);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  // A damaged record must not masquerade as the built-in runtime.
  storage.setItem(STORAGE_KEY, '');
  assert.throws(() => readRuntime(storage));
  storage.setItem(STORAGE_KEY, '{"runtime":{"revision":2}}');
  assert.throws(() => readRuntime(storage), /运行记录/);
});

test('the published record takes priority, independently of draft data', () => {
  const { storage } = fixture();
  const runtime = readRuntime(storage);
  runtime.revision = 7;
  runtime.structure.units = 11;
  storage.setItem(STORAGE_KEY, JSON.stringify({ runtime, draft: { structure: { units: 6 } } }));
  assert.deepEqual(readRuntime(storage), runtime);
});

test('shrink, reopen, repair binding, fail loading, retry and read both archived and live PUs', async () => {
  const { store, storage, reopen } = fixture();
  const initial = store.load();
  const config = changed(initial, 5, 'PU8');
  config.structure.unwind = 1;
  await store.commit(initial, config);
  const saved = reopen().load();
  assert.equal(saved.draft.bindings.registration, 'PU8');
  assert.deepEqual(readRuntime(storage), initial.runtime);

  const invalid = await store.commit(saved, config, publish);
  assert.match(invalid.error, /PU8/);
  assert.deepEqual(reopen().load().draft, saved.draft);
  config.bindings.registration = 'PU5';
  const failure = await store.commit(invalid.state, config, { ...publish, simulateFailure: true });
  assert.match(failure.error, /加载失败/);
  assert.equal(reopen().load().draft.bindings.registration, 'PU5');
  assert.deepEqual(readRuntime(storage), initial.runtime);
  assert.equal(reopen().load().history.length, 0);

  const success = await reopen().commit(failure.state, config, publish);
  assert.equal(success.error, '');
  const after = reopen().load();
  assert.equal(after.draft, null);
  assert.deepEqual(readRuntime(storage), { revision: 2, ...config });
  assert.deepEqual(unitIds(after.runtime.structure.units), ['PU1', 'PU2', 'PU3', 'PU4', 'PU5']);
  assert.deepEqual(after.history, [{ runtime: initial.runtime, samples: demoSamples(initial.runtime) }]);
  assert.equal(after.history[0].samples.at(-1).id, 'PU8');
});

test('every integer in 3–14 and both independent axis counts can be read back', async () => {
  const { store, storage } = fixture();
  for (let units = 3; units <= 14; units++) {
    for (const unwind of [1, 2]) for (const rewind of [1, 2]) {
      const snapshot = store.load();
      const config = changed(snapshot, units);
      config.structure = { units, unwind, rewind };
      assert.equal((await store.commit(snapshot, config, publish)).error, '');
      assert.deepEqual(readRuntime(storage).structure, config.structure);
      assert.equal(unitIds(units).length, units);
    }
  }
});

test('bad counts and axes preserve the last saved draft and published runtime', async () => {
  const { store, storage } = fixture();
  await store.commit(store.load(), changed(store.load(), 5));
  const snapshot = store.load();
  const raw = storage.getItem(STORAGE_KEY);
  const invalid = { units: [2, 15, 3.5, null, '5', NaN], unwind: [0, 3, '2'], rewind: [-1, 1.5, false] };
  for (const [field, values] of Object.entries(invalid)) for (const value of values) {
    const candidate = copyConfig(snapshot.draft);
    candidate.structure[field] = value;
    await assert.rejects(store.commit(snapshot, candidate, publish), /色组数量|轴数/);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test('published version remains unchanged when role, stopped feedback or final persistence fails', async () => {
  const { store, storage } = fixture();
  const config = changed(store.load(), 10);
  for (const options of [{ role: 'operator' }, { stopped: false }]) {
    const result = await store.commit(store.load(), config, { ...publish, ...options });
    assert.ok(result.error);
    assert.equal(readRuntime(storage).revision, 1);
    assert.deepEqual(copyConfig(store.load().draft), config);
  }
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (JSON.parse(value).runtime.revision === 2) throw new Error('quota');
    write(key, value);
  };
  assert.match((await store.commit(store.load(), config, publish)).error, /写入失败/);
  assert.deepEqual(copyConfig(store.load().draft), config);
  assert.equal(readRuntime(storage).revision, 1);
  assert.deepEqual(store.load().history, []);
});

test('two writers with the same baseline cannot overwrite a newer saved draft or publish', async () => {
  const { store, storage, reopen } = fixture();
  const first = store.load();
  const second = reopen().load();
  const [a, b] = await Promise.allSettled([
    store.commit(first, changed(first, 10), publish), reopen().commit(second, changed(second, 5), publish),
  ]);
  assert.equal(a.status, 'fulfilled');
  assert.equal(b.status, 'rejected');
  assert.match(b.reason.message, /其他窗口/);
  const now = store.load();
  await store.commit(now, changed(now, 6));
  await assert.rejects(reopen().commit(now, changed(now, 4)), /其他窗口/);
  assert.equal(store.load().draft.structure.units, 6);
  assert.equal(readRuntime(storage).structure.units, 10);
});

test('same-content retries keep the exact record, including a newer unpublished draft', async () => {
  const { store, storage } = fixture();
  const first = store.load();
  const config = changed(first, 5);
  const noop = await store.commit(first, first.runtime, publish);
  assert.equal(noop.unchanged, true);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  await store.commit(first, config, publish);
  await store.commit(store.load(), changed(store.load(), 6));
  const raw = storage.getItem(STORAGE_KEY);
  for (const snapshot of [first, store.load()]) {
    assert.equal((await store.commit(snapshot, config, publish)).unchanged, true);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test('copying assets and changing only MACHINE_SEED drives a six-unit cold start in editor and host', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gravure-seed-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(new URL('../assets/', import.meta.url), dir, { recursive: true });
  const seed = {
    revision: 4, structure: { units: 6, unwind: 1, rewind: 1 }, bindings: { registration: 'PU6' },
  };
  await writeFile(join(dir, 'machine-seed.mjs'), 'export const MACHINE_SEED = ' + JSON.stringify(seed));
  const { readRuntime: readCustomer } = await import(pathToFileURL(join(dir, 'runtime.mjs')));
  const { createEditorStore: customerStore } = await import(pathToFileURL(join(dir, 'store.mjs')));
  const { storage } = fixture();
  const editor = customerStore(storage, async action => action());
  assert.deepEqual(readCustomer(storage), seed);
  assert.deepEqual(editor.load().runtime, seed);
  assert.equal(editor.load().draft, null);
  const update = changed(editor.load(), 5);
  await editor.commit(editor.load(), update, publish);
  assert.deepEqual(readCustomer(storage), { revision: 5, ...update });
  assert.deepEqual(customerStore(storage).load().runtime, readCustomer(storage));
});

import { ref, toRaw, watch, type Ref } from 'vue';
import { useWorkbench } from '../stores/workbench';
const sessions = new WeakMap<object, Map<string, unknown>>();
export function usePersonalDraft<T>(key: string, initial: () => T): Ref<T> {
  const store = useWorkbench();
  let cache = sessions.get(store);
  if (!cache) {
    cache = new Map();
    sessions.set(store, cache);
  }
  const owner = store.identity.id,
    id = owner + ':' + key;
  const clone = (value: T): T => structuredClone(toRaw(value));
  const state = ref(cache.has(id) ? clone(cache.get(id) as T) : initial()) as Ref<T>;
  watch(
    state,
    (value) => {
      if (store.identity.id === owner) cache!.set(id, clone(value));
    },
    { deep: true, flush: 'sync' }
  );
  return state;
}

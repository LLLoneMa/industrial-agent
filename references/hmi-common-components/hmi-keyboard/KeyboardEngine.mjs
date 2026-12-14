import { computed, ref, shallowRef, watch } from 'vue';
import { loadDictionaries } from './keyboardDictionary.mjs';
import { pinyinCandidates } from './keyboardPinyin.mjs';

export function useKeyboardEngine(props, open, numeric) {
  const dictionaries = shallowRef(null);
  const dictStatus = ref('idle');
  const dictReady = computed(() => dictStatus.value === 'success');
  const language = ref('en');
  const upper = ref(false);
  const letters = ref('');
  const result = computed(() => dictionaries.value && letters.value
    ? pinyinCandidates(letters.value, dictionaries.value)
    : null);
  const pinyin = computed(() => result.value?.spelling || '');
  const candidates = computed(() => result.value ? [...result.value.choices.keys()] : []);
  const pageStart = ref(0);
  const pageSize = ref(4);
  const visibleCandidates = computed(() => candidates.value.slice(pageStart.value, pageStart.value + pageSize.value));
  const history = [];

  function compose(value) {
    letters.value = value;
    pageStart.value = 0;
    history.length = 0;
  }

  // Ignore a response from a closed panel or a previous dictionary selection.
  // Other input fields may still need that same network request.
  watch([open, numeric, () => props.type, () => props.dictionary, () => props.phraseDictionary],
    async ([opened, numberMode, type, baseUrl, phraseUrl], _, onCleanup) => {
      compose('');
      dictionaries.value = null;
      language.value = 'en';
      upper.value = false;
      dictStatus.value = 'idle';
      if (!opened || numberMode || type === 'password') return;

      let active = true;
      onCleanup(() => { active = false; });
      dictStatus.value = 'loading';
      try {
        const data = await loadDictionaries(baseUrl, phraseUrl);
        if (!active) return;
        dictionaries.value = data;
        dictStatus.value = 'success';
        if (!upper.value) language.value = 'cn';
      } catch (error) {
        if (!active) return;
        dictStatus.value = 'fail';
        console.warn('中文词库不可用，使用英文键盘', error);
      }
    }, { flush: 'sync' });

  function changeLanguage() {
    if (!dictReady.value) return;
    compose('');
    upper.value = false;
    language.value = language.value === 'cn' ? 'en' : 'cn';
  }

  function changeCase() {
    compose('');
    language.value = 'en';
    upper.value = !upper.value;
  }

  function nextPage() {
    if (pageStart.value + pageSize.value >= candidates.value.length) return;
    history.push(pageStart.value);
    pageStart.value += pageSize.value;
  }

  function previousPage() {
    pageStart.value = history.pop() ?? 0;
  }

  return {
    language, upper, dictReady, dictStatus, changeLanguage, changeCase,
    pinyin, candidates, pageStart, pageSize, visibleCandidates, nextPage, previousPage,
    append: key => compose(letters.value + key.toLowerCase()),
    backspace: () => compose(letters.value.slice(0, -1)),
    select: word => compose(result.value?.choices.get(word) || ''),
    reset: () => compose(''),
  };
}

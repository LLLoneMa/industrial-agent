// Vite rewrites these relative URLs to hashed assets. Only opening a text panel fetches the JSON.
const defaultBaseUrl = new URL('./dicts/baseDict.json', import.meta.url).href;
const defaultPhraseUrl = new URL('./dicts/phrases.json', import.meta.url).href;
export const dictionaryNoticeUrl = new URL('./dicts/NOTICE.md?no-inline', import.meta.url).href;

// Share validated data and in-flight requests, never a keyboard's input state.
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isWord = value => typeof value === 'string' && value.trim().length > 0;

function validTable(data, validValue) {
  if (!isRecord(data)) return false;
  const keys = Object.keys(data);
  return keys.length > 0 && keys.every(key => validValue(data[key]));
}

async function fetchDictionary(url, validValue) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('词库请求失败，HTTP ' + response.status);
    const data = await response.json();
    if (!validTable(data, validValue)) throw new Error('词库数据格式错误');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function cachedDictionary(validValue) {
  const requests = new Map();
  return url => {
    if (!requests.has(url)) {
      const request = fetchDictionary(url, validValue).catch(error => {
        requests.delete(url);
        throw error;
      });
      requests.set(url, request);
    }
    return requests.get(url);
  };
}

const loadBase = cachedDictionary(isWord);
const loadPhrases = cachedDictionary(group => validTable(group, isWord));

export async function loadDictionaries(baseUrl = defaultBaseUrl, phraseUrl = defaultPhraseUrl) {
  if (!baseUrl) throw new Error('缺少基础词库地址');
  const [base, phrases] = await Promise.all([
    loadBase(baseUrl),
    phraseUrl ? loadPhrases(phraseUrl) : {},
  ]);
  return { base, phrases };
}

import { readonly, shallowRef } from 'vue';
import messages from './en.json';
export type Locale = 'zh' | 'en';
const current = shallowRef<Locale>('zh');
export const locale = readonly(current);
export function setLocale(value: Locale) {
  current.value = value === 'en' ? 'en' : 'zh';
}
const catalog: Record<string, string> = messages;
const chinese = /[\u3400-\u9fff]/;
const phrases = Object.keys(catalog)
  .filter((key) => key.length >= 2)
  .sort((a, b) => b.length - a.length);
const fragmentPattern = new RegExp(
  phrases.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
  'g'
);
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
/** Translate presentation strings only. IDs, input values and persisted evidence stay unchanged. */
export function translate(value: string, language: Locale = current.value): string {
  if (language === 'zh' || !chinese.test(value)) return value;
  const key = normalize(value);
  if (catalog[key]) return value.replace(value.trim(), catalog[key]);
  // Existing service errors carry an authored English alternative; preserve its identifiers.
  const bilingual = value.match(/^.*[\u3400-\u9fff].*? \/ ([A-Za-z][\s\S]*)$/);
  if (bilingual && !chinese.test(bilingual[1]!)) return bilingual[1]!;
  // Compose only fully covered presentation fragments (e.g. labels with live numbers).
  // Unknown content stays verbatim instead of guessing a translation or hiding evidence.
  const composed = key.replace(fragmentPattern, (fragment) => ` ${catalog[fragment]} `);
  if (!chinese.test(composed)) return composed.replace(/ +/g, ' ').trim();
  return value;
}
export function uiText<T>(value: T): T | string {
  return typeof value === 'string' ? translate(value) : value;
}
export function bilingual(zh: string, en: string) {
  return current.value === 'en' ? en : zh;
}
export function dateLocale() {
  return current.value === 'en' ? 'en-GB' : 'zh-CN';
}

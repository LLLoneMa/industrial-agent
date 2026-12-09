export function editText(value, start, end, key, numeric = false, maxlength = Infinity) {
  let text = String(value), caret = start;
  if (key === 'clear') return { value: '', caret: 0 };
  if (key === 'sign') {
    text = text.startsWith('-') ? text.slice(1) : `-${text}`;
    caret = Math.max(0, start + (text.startsWith('-') ? 1 : -1));
  } else {
    if (key === 'backspace') { if (start === end) start = Math.max(0, start - 1); key = ''; }
    if (key === 'delete') { if (start === end) end = Math.min(text.length, end + 1); key = ''; }
    text = text.slice(0, start) + key + text.slice(end);
    caret = start + key.length;
  }
  if (text.length > maxlength || (numeric && !/^-?\d*(\.\d*)?$/.test(text))) return { value: String(value), caret: end };
  return { value: text, caret };
}
export function numberError(value, { min, max, step, required } = {}) {
  if (!value.trim()) return required ? '请输入数值' : '';
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value))) return '请输入有效数值';
  const n = Number(value);
  if (min != null && n < Number(min)) return `不能小于 ${min}`;
  if (max != null && n > Number(max)) return `不能大于 ${max}`;
  if (step != null && step !== 'any' && Number(step) > 0) {
    const count = (n - Number(min ?? 0)) / Number(step);
    if (Math.abs(count - Math.round(count)) > 1e-7) return `请按 ${step} 的步长输入`;
  }
  return '';
}

export function isAllowedNumericDraft(value, {min, step} = {}) {
  if (!/^-?\d*(\.\d*)?$/.test(value)) return false;
  if (value.startsWith('-') && min != null && Number(min) >= 0) return false;
  const integerOnly = step != null && step !== 'any' && Number(step) > 0 && Number.isInteger(Number(step)) && Number.isInteger(Number(min ?? 0));
  return !integerOnly || !value.includes('.');
}

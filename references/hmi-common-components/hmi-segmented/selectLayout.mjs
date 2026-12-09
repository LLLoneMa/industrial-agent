export function normalizeSelectOptions(options) {
  return options.map(option => typeof option === 'object' && option !== null
    ? { ...option, source: option, label: option.label ?? String(option.value), value: option.value }
    : { label: String(option), value: option, source: option });
}

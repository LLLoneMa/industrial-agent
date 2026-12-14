// Index only the initial being typed. The two indexes follow the lifetime of the
// cached dictionaries, so opening a new keyboard does not rebuild them.
const syllableIndexes = new WeakMap();
const phraseIndexes = new WeakMap();

function syllableIndex(base) {
  if (!syllableIndexes.has(base)) {
    const prefixes = new Map();
    for (const syllable of Object.keys(base).sort()) {
      for (let end = 1; end <= syllable.length; end++) {
        const prefix = syllable.slice(0, end);
        if (!prefixes.has(prefix)) prefixes.set(prefix, []);
        prefixes.get(prefix).push(syllable);
      }
    }
    syllableIndexes.set(base, prefixes);
  }
  return syllableIndexes.get(base);
}

function phraseIndex(group) {
  if (!phraseIndexes.has(group)) {
    const exact = new Map();
    const entries = [];
    for (const [key, words] of Object.entries(group)) {
      const parts = key.split("'");
      const letters = parts.join('');
      const entry = { parts, words: words.split(',') };
      if (!exact.has(letters)) exact.set(letters, []);
      exact.get(letters).push(entry);
      entries.push(entry);
    }
    phraseIndexes.set(group, { exact, entries });
  }
  return phraseIndexes.get(group);
}

// Accept incomplete syllables while typing, including initials such as n'h.
function splitPinyin(input, prefixes) {
  const parts = [];
  let part = '';
  for (const letter of input) {
    if (part && !prefixes.has(part + letter)) {
      parts.push(part);
      part = '';
    }
    part += letter;
  }
  if (part) parts.push(part);
  return parts;
}

export function pinyinCandidates(input, { base, phrases }) {
  // Values hold the unconsumed letters after selecting a particular candidate.
  const choices = new Map();
  if (!input) return { spelling: '', choices };
  if (/^[uvi]/.test(input)) {
    choices.set(input, '');
    return { spelling: input, choices };
  }

  const prefixes = syllableIndex(base);
  let parts = splitPinyin(input, prefixes);
  const group = phrases[input[0]];
  if (input.length > 1 && group) {
    const { exact, entries } = phraseIndex(group);
    const matches = exact.get(input) || [];
    // Keep single syllables like "tian" available alongside "ti'an".
    if (Object.hasOwn(base, input)) {
      for (const word of base[input]) choices.set(word, '');
    } else if (matches.length) {
      parts = matches[0].parts;
    }
    for (const entry of matches) {
      for (const word of entry.words) choices.set(word, '');
    }
    if (parts.length > 1) {
      for (const entry of entries) {
        if (entry.parts.length !== parts.length || !entry.parts.every((part, i) => part.startsWith(parts[i]))) continue;
        for (const word of entry.words) choices.set(word, '');
      }
    }
  }

  // Keep individual characters available for phrases absent from the dictionary.
  for (const part of new Set(parts)) {
    const matches = Object.hasOwn(base, part) && part.length > 1 ? [part] : prefixes.get(part) || [];
    const remaining = parts.filter(syllable => syllable !== part).join('');
    for (const key of matches) {
      for (const word of base[key]) {
        if (!choices.has(word)) choices.set(word, remaining);
      }
    }
  }
  return { spelling: parts.join("'"), choices };
}

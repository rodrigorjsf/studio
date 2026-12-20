export function parseOptions(words, booleanFlags = []) {
  const options = {};
  for (let i = 0; i < words.length; i += 1) {
    const key = words[i].replace(/^--/, '');
    options[key] = booleanFlags.includes(key) ? true : words[(i += 1)];
  }
  return options;
}

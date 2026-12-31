import fs from 'node:fs';
import path from 'node:path';
import { pinnedGroup, readManifest, templatePins } from './lib/pacotes-fixos.mjs';

const DEPENDENCY_SECTIONS = ['dependencies', 'devDependencies'];
const JSON_TOKEN_PATTERN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s"{}[\],:]+/g;

const ANNOUNCEMENTS = {
  remotion: (pin) => `Remotion: as versões do Remotion deste Estúdio agora são as do plugin (${pin}).`,
  typescript: (pin) => `TypeScript: a versão do TypeScript deste Estúdio agora é a do plugin (${pin}).`,
};

function dependencyVersionSpans(text) {
  const spans = [];
  const stack = [];
  for (const match of text.matchAll(JSON_TOKEN_PATTERN)) {
    const [token] = match;
    const top = stack.at(-1);
    if (token === '{' || token === '[') {
      stack.push({ isObject: token === '{', key: null, expectKey: token === '{' });
    } else if (token === '}' || token === ']') {
      stack.pop();
    } else if (token === ':') {
      top.expectKey = false;
    } else if (token === ',') {
      top.expectKey = top.isObject;
    } else if (token.startsWith('"') && top.isObject && top.expectKey) {
      top.key = JSON.parse(token);
    } else if (token.startsWith('"') && stack.length === 2 && DEPENDENCY_SECTIONS.includes(stack[0].key)) {
      spans.push({ name: top.key, start: match.index, end: match.index + token.length });
    }
  }
  return spans;
}

function outdatedSpans(text, pins) {
  return dependencyVersionSpans(text)
    .map((span) => ({ ...span, group: pinnedGroup(span.name) }))
    .filter(({ group, start, end }) => group && text.slice(start, end) !== JSON.stringify(pins[group]));
}

function alignedText(text, spans, pins) {
  return spans.reduceRight((aligned, { group, start, end }) => `${aligned.slice(0, start)}${JSON.stringify(pins[group])}${aligned.slice(end)}`, text);
}

try {
  const [estudioFolder, templatePackage] = process.argv.slice(2);
  const pins = templatePins(templatePackage);
  const estudioPackage = path.join(estudioFolder, 'package.json');
  const { text } = readManifest(estudioPackage);
  const spans = outdatedSpans(text, pins);
  if (spans.length > 0) {
    fs.writeFileSync(estudioPackage, alignedText(text, spans, pins));
    for (const group of Object.keys(ANNOUNCEMENTS)) {
      if (spans.some((span) => span.group === group)) process.stdout.write(`${ANNOUNCEMENTS[group](pins[group])}\n`);
    }
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

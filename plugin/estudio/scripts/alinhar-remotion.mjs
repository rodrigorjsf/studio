import fs from 'node:fs';
import path from 'node:path';

const DEPENDENCY_SECTIONS = ['dependencies', 'devDependencies'];
const JSON_TOKEN_PATTERN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s"{}[\],:]+/g;

const isRemotionPackage = (name) => name === 'remotion' || name.startsWith('@remotion/');

function readManifest(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return { text, manifest: JSON.parse(text.replace(/^﻿/, '')) };
  } catch {
    throw new Error(`${file} is not valid JSON`);
  }
}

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

function alignedText(text, pin) {
  const quotedPin = JSON.stringify(pin);
  return dependencyVersionSpans(text)
    .filter(({ name, start, end }) => isRemotionPackage(name) && text.slice(start, end) !== quotedPin)
    .reduceRight((aligned, { start, end }) => `${aligned.slice(0, start)}${quotedPin}${aligned.slice(end)}`, text);
}

try {
  const [estudioFolder, templatePackage] = process.argv.slice(2);
  const pin = readManifest(templatePackage).manifest.dependencies.remotion;
  const estudioPackage = path.join(estudioFolder, 'package.json');
  const { text } = readManifest(estudioPackage);
  const aligned = alignedText(text, pin);
  if (aligned !== text) {
    fs.writeFileSync(estudioPackage, aligned);
    process.stdout.write(`Remotion: as versões do Remotion deste Estúdio agora são as do plugin (${pin}).\n`);
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

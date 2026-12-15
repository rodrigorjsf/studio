#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RESOURCE_CLASSES = ['render', 'fala-gpu', 'fala-cpu', 'voz'];

const DECLARATION = /^export const resourceClasses = \[([^\]\r\n]*)\];$/m;
const QUOTED_TEXT = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

const REAL_TOOLS = [
  {
    name: 'the Remotion render',
    classes: ['render'],
    reachedBy: [/\bneedsRender\b/, /\bremotionCli\b/],
  },
  {
    name: 'the speech model, the free voice or Vosk',
    classes: ['fala-gpu', 'fala-cpu', 'voz'],
    reachedBy: [/\bprocess\.env\.ESTUDIO_MODELOS\b/, /\bprocess\.env\.ESTUDIO_VOSK_PYTHON\b/],
  },
];

export function declaredResourceClasses(source) {
  const list = DECLARATION.exec(source)?.[1] ?? '';
  return [...list.matchAll(/'([^']*)'/g)].map(([, name]) => name);
}

const codeOf = (source) => source
  .split(/\r?\n/)
  .filter((line) => !COMMENT_LINE.test(line))
  .map((line) => line.replace(QUOTED_TEXT, "''"))
  .join('\n');

function problemsOf(file, source) {
  const declared = declaredResourceClasses(source);
  const code = codeOf(source);
  const reached = REAL_TOOLS.filter(({ reachedBy }) => reachedBy.some((marker) => marker.test(code)));
  const classesReached = reached.flatMap(({ classes }) => classes);
  return [
    ...declared
      .filter((name) => !RESOURCE_CLASSES.includes(name))
      .map((name) => `${file}: declares "${name}", which is not one of ${RESOURCE_CLASSES.join(', ')}`),
    ...reached
      .filter(({ classes }) => !classes.some((name) => declared.includes(name)))
      .map(({ name, classes }) => `${file}: reaches ${name} but ${declared.length === 0 ? 'declares no resource class' : `declares none of ${classes.join(', ')}`}`),
    ...declared
      .filter((name) => RESOURCE_CLASSES.includes(name) && !classesReached.includes(name))
      .map((name) => `${file}: declares ${name} but reaches no tool that uses it`),
  ];
}

export function checkTestClasses(root) {
  const files = fs.globSync('tests/**/*.test.mjs', { cwd: root }).map((file) => file.split(path.sep).join('/')).sort();
  const errors = files.flatMap((file) => problemsOf(file, fs.readFileSync(path.join(root, file), 'utf8')));
  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkTestClasses(path.resolve(process.argv[2] ?? '.'));
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

import assert from 'node:assert/strict';
import { shipped } from './shipped.mjs';

export const between = (text, from, to) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + 1);
  assert.ok(start !== -1 && end !== -1, `the edicao skill has no section from "${from}" to "${to}"`);
  return text.slice(start, end);
};

export const edicao = shipped('plugin', 'estudio', 'skills', 'edicao', 'SKILL.md');
export const narradoBuild = between(edicao, '### A Narrado Vídeo is built on its Narração', '\n## 2. A version is built');

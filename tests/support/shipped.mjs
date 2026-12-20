import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const shipped = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8').replace(/\r\n/g, '\n');

export const pluginText = (...parts) => shipped('plugin', 'estudio', ...parts);

export const personaBodyOf = (personaText) => personaText.replace(/^---\n[\s\S]*?\n---\n/, '').trim();

export const wikiLogHasEntry = (pattern) => shipped('wiki', 'log.md').split('\n').some((line) => line.startsWith('## [') && pattern.test(line));

export const sectionOf = (text, heading) => text.split(`### ${heading}\n`)[1]?.split('\n### ')[0] ?? '';

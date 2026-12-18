// The verify-estudio recipe (.claude/skills/verify-estudio/) against the plugin it drives: every
// name the recipe cites exists in the plugin, every persona, skill and services tool of the plugin
// is in the map or listed as not in it, and the recipe keeps no copy of a count or a version that
// drifts on the next release.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tools } from '../plugin/estudio/mcp/tools.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = path.join(repoRoot, 'plugin', 'estudio');
const recipe = path.join(repoRoot, '.claude', 'skills', 'verify-estudio');
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const RECIPE_FILES = ['SKILL.md', ...fs.readdirSync(path.join(recipe, 'features')).filter((name) => name.endsWith('.md')).map((name) => `features/${name}`)];
const recipeText = Object.fromEntries(RECIPE_FILES.map((file) => [file, read(path.join(recipe, file))]));
const NOT_IN_THE_MAP = 'Not in the map';

function commandsOfTheCli() {
  const source = read(path.join(plugin, 'scripts', 'estudio.mjs'));
  const table = source.slice(source.indexOf('const COMMANDS = {'), source.indexOf('\n};', source.indexOf('const COMMANDS = {')));
  return new Set([...table.matchAll(/^\s+'?([a-z-]+)'?: \{ load:/gm)].map(([, name]) => name));
}

const commands = commandsOfTheCli();
const personas = new Set(fs.readdirSync(path.join(plugin, 'agents')).map((name) => name.replace(/\.md$/, '')));
const skills = new Set(fs.readdirSync(path.join(plugin, 'skills')));
const serviceTools = new Set(tools.map(({ name }) => name));

const sectionOf = (text, heading) => text.split(/^## /m).find((section) => section.startsWith(`${heading}\n`)) ?? '';
const backticked = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map(([, inside]) => inside);

const subFeatures = new Set(Object.values(recipeText)
  .flatMap((text) => [...sectionOf(text, 'Sub-features').matchAll(/^- `([^`]+)`/gm)].map(([, id]) => id)));

const pluginSources = (() => {
  const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full);
    return /\.(mjs|md|sh|ps1|py|json)$/.test(entry.name) ? [full] : [];
  });
  return walk(plugin).map(read).join('\n');
})();

// Names of the maintainer's machine and of Claude Code that the recipe cites and the plugin never does.
const HARNESS_NAMES = new Set(['with-claude-token', 'xdg-open']);
// Evidence runs (`t124-gravado-b`, `verify-final-5`) live in the maintainer's .git, not in the repo.
const RUN_ID = /^(t\d+|verify-final)(-[a-z0-9]+)*$/;

function findings(check) {
  return Object.entries(recipeText).flatMap(([file, text]) => check(text).map((finding) => `${file}: ${finding}`));
}

test('every estudio.mjs command, slash command and persona the recipe cites exists in the plugin', () => {
  const missing = findings((text) => [
    ...[...text.matchAll(/estudio\.mjs"? ([a-z][a-z-]*)/g)].map(([, name]) => name).filter((name) => !commands.has(name)).map((name) => `estudio.mjs ${name}`),
    ...[...text.matchAll(/\/estudio:([a-z-]+)/g)].map(([, name]) => name).filter((name) => !skills.has(name)).map((name) => `/estudio:${name}`),
    ...[...text.matchAll(/(?<![/\w])estudio:([a-z-]+)/g)].map(([, name]) => name).filter((name) => !personas.has(name) && !skills.has(name)).map((name) => `estudio:${name}`),
  ]);
  assert.deepEqual(missing, []);
});

test('every services tool the recipe cites is declared by the services server', () => {
  const missing = findings((text) => [...text.matchAll(/mcp__plugin_estudio_services__([a-z_]+)/g)]
    .map(([, name]) => name).filter((name) => !serviceTools.has(name)));
  assert.deepEqual(missing, []);
});

test('every kebab-case name the recipe puts in backticks is a command, persona, skill, sub-feature or a word of the plugin', () => {
  const unknown = findings((text) => backticked(text)
    .filter((inside) => /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(inside))
    .filter((name) => !commands.has(name) && !personas.has(name) && !skills.has(name) && !subFeatures.has(name))
    .filter((name) => !HARNESS_NAMES.has(name) && !RUN_ID.test(name))
    .filter((name) => !fs.existsSync(path.join(repoRoot, 'scripts', `${name}.mjs`)))
    .filter((name) => !pluginSources.includes(name)));
  assert.deepEqual(unknown, []);
});

test('every repo path the recipe cites exists', () => {
  const missing = findings((text) => backticked(text)
    .filter((inside) => /^(scripts|plugin|tests|docs|wiki|\.claude)\//.test(inside) && !/[<>*$]/.test(inside))
    .map((inside) => inside.split(/[\s:]/)[0])
    .filter((file) => !fs.existsSync(path.join(repoRoot, file))));
  assert.deepEqual(missing, []);
});

test('the recipe keeps no plugin version, tool count or userConfig count, which drift on the next release', () => {
  const copies = findings((text) => [
    ...[...text.matchAll(/estudio\/\d+\.\d+\.\d+/g)].map(([found]) => `a plugin version: ${found}`),
    ...[...text.matchAll(/<\d+ tools>/g)].map(([found]) => `a tool count: ${found}`),
    ...[...text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) `?userConfig`?/gi)].map(([found]) => `a userConfig count: ${found}`),
  ]);
  assert.deepEqual(copies, []);
});

test('every persona, skill and services tool of the plugin is driven by a feature file or listed under "Not in the map"', () => {
  const index = recipeText['features/README.md'];
  const listedOut = new Set([...sectionOf(index, NOT_IN_THE_MAP).matchAll(/^- `([^`]+)`/gm)].map(([, name]) => name));
  const elsewhere = Object.entries(recipeText).map(([file, text]) => (file === 'features/README.md' ? text.replace(sectionOf(index, NOT_IN_THE_MAP), '') : text)).join('\n');
  // A persona or skill counts by its name or by the words it is written in (`assistente-de-edicao`,
  // the Assistente de edição); a services tool only by its own name.
  const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[-_]/g, ' ');
  const elsewherePlain = plain(elsewhere);
  const named = (name) => new RegExp(`(^|[^a-z0-9_-])${name}([^a-z0-9_-]|$)`).test(elsewhere)
    || (!serviceTools.has(name) && new RegExp(`(^|[^a-z0-9])${plain(name)}([^a-z0-9]|$)`).test(elsewherePlain));

  const absent = [
    ...[...personas].map((name) => `persona ${name}`),
    ...[...skills].map((name) => `skill ${name}`),
    ...[...serviceTools].map((name) => `services tool ${name}`),
  ].filter((entry) => {
    const name = entry.split(' ').at(-1);
    return !named(name) && !listedOut.has(name);
  });
  assert.deepEqual(absent, [], `name each in the feature file that drives it, or list it under "## ${NOT_IN_THE_MAP}" in features/README.md`);

  const stale = [...listedOut].filter((name) => !personas.has(name) && !skills.has(name) && !serviceTools.has(name));
  assert.deepEqual(stale, [], `"## ${NOT_IN_THE_MAP}" lists names the plugin no longer has`);
  const driven = [...listedOut].filter(named);
  assert.deepEqual(driven, [], `"## ${NOT_IN_THE_MAP}" lists names a feature file already drives`);
});

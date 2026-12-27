// What the personas and the skills say of the 3D shots, held against the code that enforces it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { edicao, narradoBuild } from './support/edicao-skill.mjs';
import { cli, pluginRoot } from './support/narrado.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { conferenceRefusal } from '../plugin/estudio/scripts/lib/animacao-conferencia.mjs';
import { NIVEIS } from '../plugin/estudio/scripts/lib/animacao-plano.mjs';
import { CODES_OF_LOOK } from '../plugin/estudio/scripts/lib/animacao-rodadas.mjs';

const read = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');
const manual = read('skills', 'estudio', 'references', 'animacao-local.md');
const rounds = read('skills', 'estudio', 'references', 'animacao-rodadas.md');
const animator = read('agents', 'animador-3d.md');
const critic = read('agents', 'critico-de-3d.md');
const sectionOf = (text, title) => text.split(`\n## ${title}\n`)[1]?.split('\n## ')[0] ?? assert.fail(`no section "${title}"`);
const namedIn = (text, words, where) => words.forEach((word) => assert.ok(text.includes(`\`${word}\``), `${where} never names ${word}`));
const uniqueIn = (text, pattern) => [...new Set([...text.matchAll(pattern)].map(([, word]) => word))];

test('the Crítico de 3D is given every look and every code the studio accepts, and no other', () => {
  const looks = sectionOf(critic, 'The three looks');
  assert.deepEqual(uniqueIn(looks, /^\| `([a-z]+)` \|/gm).sort(), Object.values(CODES_OF_LOOK).flat().sort());
  for (const [look, codes] of Object.entries(CODES_OF_LOOK)) {
    const table = looks.split(`**\`${look}\`**`)[1]?.split('\n**`')[0] ?? assert.fail(`no look ${look}`);
    namedIn(table, codes, `the look ${look}`);
  }
});

test('the manual and the rounds of the Diretor name every step the studio can answer', () => {
  const sources = ['animacao-rodadas.mjs', 'animacao-andamento.mjs'].map((file) => read('scripts', 'lib', file)).join('\n');
  const steps = uniqueIn(sources, /proximoPasso: '([a-z-]+)'/g);
  assert.ok(steps.includes('pronta') && steps.length >= 8, steps.join(', '));
  namedIn(sectionOf(manual, 'The rounds'), steps, 'the manual');
  namedIn(sectionOf(rounds, 'The loop'), steps, 'the rounds');
});

test('the manual names every reason for which the order of the rounds refuses a drawing', () => {
  const refusals = read('scripts', 'lib', 'animacao-rodadas.mjs').split('const REFUSALS = {')[1].split('\n};')[0];
  namedIn(sectionOf(manual, 'Drawing'), uniqueIn(refusals, /^ {2}'([a-z-]+)':/gm), 'the manual');
});

test('the judgement the Crítico de 3D is shown how to write has the fields the studio takes', () => {
  const fields = uniqueIn(read('scripts', 'lib', 'animacao-critica.mjs').split('const FIELDS = [')[1].split(']')[0], /'([a-zA-Z]+)'/g);
  const example = JSON.parse(critic.split('```json\n')[1].split('\n```')[0]);
  assert.deepEqual(Object.keys(example), fields.filter((field) => field !== 'custo'));
  const recorded = rounds.split(' registrar-critica-3d ')[1].split('\n```')[0];
  assert.deepEqual(uniqueIn(recorded, /"([a-zA-Z]+)": /g).filter((name) => !['tokens', 'segundos'].includes(name)), fields);
  namedIn(sectionOf(rounds, 'The loop'), ['not-the-last-file', 'already-judged', 'invalid-animacoes'], 'the rounds');
});

test('the conference the manual shows is one the studio accepts', () => {
  const dir = newTemporaryFolder('estudio conferencia ');
  const example = sectionOf(manual, 'The model against the Dossiê').split('```json\n')[1].split('\n```')[0];
  const claims = [['a12', 'O barco tinha 24 metros.'], ['a28', 'A sala de máquinas tinha paredes de aço.'], ['a78', 'O fundo do casco era branco.']];
  const files = {
    'dossie.json': JSON.stringify({ afirmacoes: claims.map(([id, frase]) => ({ id, frase })) }),
    'animacoes/barco/modelo.py': `BRANCO = '${example.match(/#[0-9A-F]{6}/)[0]}'\n`,
    'animacoes/barco/conferencia.json': example,
  };
  fs.mkdirSync(path.join(dir, 'animacoes', 'barco'), { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);

  assert.equal(conferenceRefusal(dir, { modelo: 'barco' }, {}), null);
});

const STAGE = ['palco.py', 'natureza.py', 'kit_mar.py', 'kit_borrifo.py', 'kit_molhado.py'];

test('the pieces of rough water are called in the manual with the arguments they take', () => {
  const stage = STAGE.map((file) => read('scripts', 'blender', file)).join('\n');
  const section = sectionOf(manual, 'Rough water and wet wood');
  const argumentsOf = (name) => stage.match(new RegExp(`^ {4}def ${name}\\(self, ([^\\n]*)\\):$`, 'm'))?.[1].replace(/=\([^)]*\)/g, '').split(', ').map((part) => part.split('=')[0]) ?? assert.fail(`the stage has no ${name}`);
  const rows = [...section.matchAll(/^\| `([a-z]+)\(([^)]*)\)` \|/gm)];
  assert.equal(rows.length, 7);
  for (const [, name, given] of rows) {
    const taken = argumentsOf(name);
    if (name === 'ride') taken[0] = 'boat';
    assert.deepEqual(given.split(', '), taken, name);
  }
  const example = section.split('```python\n')[1].split('\n```')[0];
  for (const [, name, given] of example.matchAll(/palco\.([a-z]+)\((.*)\)/g)) {
    for (const [, keyword] of given.matchAll(/[(,] ?([a-z_]+)=(?!=)/g)) assert.ok([keyword, '**changes'].some((one) => argumentsOf(name).includes(one)), `${name} takes no ${keyword}`);
  }
});

test('no file of the studio takes the name a Vídeo would give to one of its own', () => {
  const files = fs.readdirSync(path.join(pluginRoot, 'scripts', 'blender')).filter((file) => file.startsWith('kit'));
  assert.deepEqual(files.sort(), STAGE.filter((file) => file.startsWith('kit')).sort());
});

test('what the manual says the stage makes is what the stage has', () => {
  const stage = STAGE.map((file) => read('scripts', 'blender', file)).join('\n');
  const calls = sectionOf(manual, 'The stage').split('\n').filter((line) => line.startsWith('| `')).map((line) => line.split(' | ')[0]).join(' ');
  const names = uniqueIn(calls, /`([a-z]+)\(/g).concat(['move', 'turn', 'resize', 'grow']);
  assert.ok(names.length > 20, names.join(', '));
  for (const name of names) assert.match(stage, new RegExp(`^ {4}def ${name}\\(`, 'm'), `the stage has no ${name}`);
});

test('both levels are told to who writes the shot, who draws it and who judges it', () => {
  for (const persona of ['roteirista-estrategista', 'animador-3d', 'critico-de-3d']) namedIn(read('agents', `${persona}.md`), NIVEIS, persona);
  assert.match(animator, /never judge your own work/);
  assert.match(critic, /^tools: Bash, Read$/m);
});

test('the commands the instructions run exist', () => {
  const known = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
  for (const command of ['animacao-local', 'animar', 'andamento-das-animacoes', 'registrar-critica-3d', 'registrar-animador-3d', 'numeros-da-cena']) {
    assert.ok(known.includes(command), `${command} is not a command`);
    assert.ok(`${manual}${rounds}`.includes(command), `no manual names ${command}`);
  }
});

test('the build draws the 3D shots beside the rest and starts the Motion designer only when all are ready', () => {
  assert.ok(narradoBuild.includes('animacao-rodadas.md'));
  assert.ok(narradoBuild.includes('`prontas: true`'), 'the build never waits for the 3D shots');
  assert.ok(edicao.includes('`relato`'), 'her review never hears what stayed weak');
});

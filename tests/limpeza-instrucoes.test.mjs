import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, edicao } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText } from './support/shipped.mjs';

const estudio = pluginText('skills', 'estudio', 'SKILL.md');
const autonomia = pluginText('skills', 'estudio', 'references', 'autonomia.md');
const perfil = pluginText('skills', 'perfil', 'SKILL.md');
const novoVideo = pluginText('skills', 'novo-video', 'SKILL.md');
const cleanup = between(edicao, '## 9. Freeing the disk after a publication', '\n## Rules\n');
const code = ['limpeza.mjs', 'limpeza-etapas.mjs', 'limpeza-arquivos.mjs'].map((name) => pluginText('scripts', 'lib', name)).join('\n');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;

const matchesOf = (text, pattern) => new Set([...text.matchAll(pattern)].map(([, name]) => name));

test('step 9 of the edicao skill says what to do with every refusal of the cleanup', () => {
  const refusals = new Set([
    ...matchesOf(code, /reason: '([a-z0-9-]+)'/g),
    ...matchesOf(code, /refuse\('([a-z0-9-]+)'/g),
    ...matchesOf(code, /return '([a-z0-9]+(?:-[a-z0-9]+)+)'/g),
    'final-needs-her-word',
  ]);
  assert.ok(refusals.size > 12, `too few refusals were found in the code: ${[...refusals]}`);
  assert.deepEqual([...refusals].filter((reason) => !cleanup.includes(`\`${reason}\``)), []);
});

test('step 9 names every reason a file of a released stage stays', () => {
  const holds = matchesOf(between(code, 'function holdOf', 'const holdsOf'), /motivo: '([a-z-]+)'/g);
  assert.equal(holds.size, 4);
  assert.deepEqual([...holds].filter((motivo) => !cleanup.includes(`\`${motivo}\``)), []);
});

test('the commands the skills name for the cleanup are commands of the CLI', () => {
  for (const command of ['limpar-publicado', 'registrar-limpeza']) {
    assert.ok(cleanup.includes(command), `step 9 does not name ${command}`);
    assert.ok(commandsOfTheCli.includes(command), `${command} is not a command of the CLI`);
  }
});

test('the skills send every cleanup to step 9, and the published file is always asked for', () => {
  const whole = (text) => text.replace(/\s+/g, ' ');
  assert.match(whole(cleanup), /The `final` stage is asked \*\*every time, whatever her Perfil says\*\*/);
  assert.match(whole(autonomia), /does not follow her Autonomia/);
  assert.match(whole(estudio), /when `limpezasLiberadas` is not empty, free the disk \*\*after\*\* what she came to do/);
  assert.match(whole(perfil), /Keep the `painel` and `limpeza` keys as they are/);
  assert.match(whole(novoVideo), /`reason: "media-cleaned"`/);
});

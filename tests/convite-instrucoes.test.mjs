import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { between } from './support/edicao-skill.mjs';
import { cli, pluginRoot } from './support/narrado.mjs';

const read = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');
const numbers = JSON.parse(read('template', 'src', '_shared', 'convite.json'));
const brief = between(read('agents', 'motion-designer.md'), '**The Convite:', '0. Bring the Estúdio\'s template up to date');

test('the Motion designer is told the command, the numbers of the template and an example of the field', () => {
  const commands = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
  assert.ok(commands.includes('momentos-do-convite') && brief.includes('estudio.mjs" momentos-do-convite'));
  assert.ok(brief.includes(`for ${numbers.duracaoSeg} seconds`));
  assert.ok(brief.includes(`between ${numbers.janela[0] * 100}% and ${numbers.janela[1] * 100}% of the Vídeo`));
  const { convite } = JSON.parse(brief.match(/```json\n([\s\S]*?)```/)[1]);
  assert.deepEqual(Object.keys(convite), ['gatilho', 'lado']);
  assert.deepEqual(Object.keys(convite.gatilho), ['indice', 'palavra']);
});

test('the Motion designer reads what no command can: the words over the dead, and when a Vídeo has none', () => {
  for (const rule of ['the first calm stretch after the climax', 'Never over death, victims, a rescue, mourning or a survivor\'s account', '`"convite": false`', '`stale-mix`']) {
    assert.ok(brief.includes(rule), `the brief never says ${rule}`);
  }
});

test('the Críticos know it is the studio\'s, and which of them rejects one in the wrong place', () => {
  const [guardiao, revisor, espectador] = ['guardiao-da-marca', 'revisor-de-plataforma', 'critico-do-espectador'].map((name) => read('agents', `${name}.md`));
  assert.match(guardiao, /reject with `fazer-evitar` a Convite over death, victims/);
  assert.match(revisor, /never `isca-de-engajamento`/);
  assert.match(espectador, /asks for the like, the subscription and the bell/);
  assert.match(read('skills', 'estudio', 'references', 'platform-rules.md'), /support\.google\.com\/youtube\/answer\/3399767/);
});

test('only the subscription is clicked, wherever the Convite is told', () => {
  assert.ok(brief.includes('A pointer comes for one thing alone, "Inscreva-se"'));
  for (const file of [['agents', 'motion-designer.md'], ['agents', 'guardiao-da-marca.md'], ['skills', 'edicao', 'SKILL.md']]) {
    assert.doesNotMatch(read(...file), /three clicks|presses like/, file.join('/'));
  }
});

test('the Motion designer looks at every shot it covers, and never makes one calm to fit it', () => {
  for (const field of ['`cenas`', '`lados`', '`semConvite` `"no-moment"`', 'no moment follows it']) assert.ok(brief.includes(field), field);
  assert.match(brief, /one in each other shot of `cenas`/);
  assert.match(brief, /Never call a shot calm only to make room/);
  assert.match(read('agents', 'guardiao-da-marca.md'), /in every other shot it runs into/);
});

test('whoever gives the second opinion is told the panel is there on purpose', () => {
  const watch = between(read('skills', 'edicao', 'SKILL.md'), '3. **Watch it.**', '4. **A Claude Crítico instead.**');
  assert.ok(watch.includes('`momentos-do-convite "."'));
  assert.match(watch, /in a Vídeo with a \*\*Convite\*\*[^\n]*on purpose and while the narration goes on/);
  assert.match(read('agents', 'qc-tecnico.md'), /the studio puts it there on purpose[^\n]*here or in the second opinion below/);
});

test('the Kit names the switch, she can turn it later, and the Diretor tells her the moment', () => {
  assert.match(read('skills', 'novo-projeto', 'references', 'kit-schema.md'), /\| `canal\.convite` \| optional/);
  assert.match(read('skills', 'editar-projeto', 'SKILL.md'), /the Convite \(`canal\.convite`/);
  const edicao = read('skills', 'edicao', 'SKILL.md');
  assert.ok(edicao.includes('`missing-convite`') && edicao.includes('`semConvite`') && edicao.includes('the minute and second the **Convite** comes in on'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { between, narradoBuild } from './support/edicao-skill.mjs';
import { cli, pluginRoot } from './support/narrado.mjs';
import { framingProblems } from '../plugin/estudio/scripts/lib/enquadramento.mjs';
import { LOOKS_OF_PURPOSE, PICTURE_LOOKS } from '../plugin/estudio/scripts/lib/visuais.mjs';

const read = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
const depthStep = between(narradoBuild, '   **The depth of the living photos, asked for once.**', '   Then end your turn at once');

test('the Roteirista is told every purpose and every look of a picture that the rule knows', () => {
  const persona = read('agents', 'roteirista-estrategista.md');
  for (const word of [...Object.keys(LOOKS_OF_PURPOSE), ...PICTURE_LOOKS]) assert.ok(persona.includes(`\`${word}\``) || persona.includes(`"${word}"`), `the persona never names ${word}`);
});

test('the edicao skill asks once for the depth of the photos, in words she knows, and never waits for the answer', () => {
  assert.ok(commandsOfTheCli.includes('profundidade "<folder>"'), 'profundidade is a command of the CLI');
  assert.ok(depthStep.includes('estudio.mjs" profundidade'));
  assert.ok(depthStep.includes('instalar.sh" profundidade') && depthStep.includes('-Step profundidade'), 'both installers are named');
  for (const sentence of ['in one question with two options', 'unless a Caderno says that she already said no', 'write it in the Estúdio\'s Caderno', 'The build never waits for her answer']) {
    assert.ok(depthStep.includes(sentence), `the step never says "${sentence}"`);
  }
  const question = depthStep.match(/"(Algumas fotos[^"]+)"/)?.[1] ?? '';
  assert.doesNotMatch(question, /modelo|MiDaS|onnx|mapa de profundidade|parallax/i, 'her question names nothing technical');
});

test('the pictures are measured once they are in, and a missing model stops nothing', () => {
  assert.ok(narradoBuild.includes('first run `profundidade` again'));
  assert.ok(narradoBuild.includes('`depth-model-missing` or `depth-failed` stops nothing'));
  assert.ok(narradoBuild.includes('Run it again after any picture of such a shot is replaced'));
});

test('the Motion designer is told of the marks, the moving region and the depth', () => {
  const persona = read('agents', 'motion-designer.md');
  for (const word of ['"marcas"', '`vivo`', '`profundidade`', '`invalid-enquadramento`']) assert.ok(persona.includes(word), `the persona never names ${word}`);
});

test('the Motion designer is told every field of a collage, with an example the studio can draw, and that its points are of the picture', () => {
  const persona = read('agents', 'motion-designer.md');
  const collage = between(persona, '- **A collage**', '- **A drawing or a maquette**');
  for (const field of ['nome', 'recorte', 'foco', 'zoom', 'grifo', 'grossura', 'marcas', 'rotulo', 'aviso', 'entrada', 'clima']) assert.ok(collage.includes(`\`${field}\``), `the persona never names ${field}`);
  assert.ok(collage.includes('measured on the picture itself'));
  const framing = JSON.parse(collage.match(/```json\n([\s\S]*?)```/)[1]);
  const palavras = Array.from({ length: 420 }, (_, indice) => ({ w: { 402: 'fumaça', 418: 'proibia' }[indice] ?? 'palavra', s: indice / 2, e: indice / 2 + 0.4 }));
  const cenas = Array.from({ length: 33 }, (_, index) => ({
    tipo: 'arquivo', funcao: 'explicar', ...(index >= 30 ? { tratamento: 'colagem' } : {}), ativo: 'ativos/foto.jpg', inicio: index * 7 - 9, fim: index * 7 - 2,
  }));
  assert.deepEqual(framingProblems({ framing, cenas, palavras }), []);
});

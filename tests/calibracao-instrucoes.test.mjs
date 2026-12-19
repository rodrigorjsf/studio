import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pluginText, shipped } from './support/shipped.mjs';

const persona = () => pluginText('agents', 'analista-do-canal.md');
const edicao = () => pluginText('skills', 'edicao', 'SKILL.md');

test('the persona reports the calibration in one line, says it is a count and never a verdict, and names the three reasons the check adds', () => {
  const text = persona();
  for (const token of ['calibracao', 'cedoParaJulgar', 'proximas', 'semQueda', 'naoNomeadas', 'semAssistir', 'minimoParaJulgar', 'deFora', 'calibration-missing', 'no-calibration', 'calibration-early-mark']) {
    assert.ok(text.includes(token), `the persona never says ${token}`);
  }
  assert.match(text, /The calibration is a count, never a verdict/);
  assert.match(text, /No code, limit or instruction of the studio changes because of it, and you propose none/);
});

test('the edicao skill shows the line as the Analista wrote it, marks it too early to judge below the limit and proposes no change because of it', () => {
  const skill = edicao();
  for (const token of ['calibracao', 'cedoParaJulgar', 'calibration-missing', 'no-calibration', 'calibration-early-mark', 'minimoParaJulgar', 'sem-curva', 'sem-notas', 'comprimento-diferente']) {
    assert.ok(skill.includes(token), `the edicao skill never says ${token}`);
  }
  assert.match(skill, /It is a count and never a verdict: no code, limit or instruction of the Crítico changes because of it, and you propose none/);
});

test('the README, the glossary, the developer guide, ADR 0012 and the wiki say that the notes are set against the real drops and that nothing changes because of the count', () => {
  const readme = shipped('README.md');
  assert.match(readme, /\*\*Calibração do Crítico do espectador\.\*\*/);
  assert.match(readme, /nenhum código, limite ou instrução do Crítico muda por causa dela/);
  assert.ok(shipped('CONTEXT.md').includes('**Calibração do Crítico do espectador**:'));
  const guide = shipped('docs', 'developer-guide.md');
  for (const token of ['calibracao-do-espectador.mjs', 'CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS', 'VIDEOS_MEDIDOS_PARA_PESAR', 'deFora', 'calibration-early-mark']) {
    assert.ok(guide.includes(token), `the developer guide never says ${token}`);
  }
  const adr = shipped('docs', 'adr', '0012-every-render-is-watched-and-heard-before-ready.md');
  assert.ok(adr.includes('ticket #243'), 'ADR 0012 holds no amendment for ticket #243');
  assert.ok(shipped('wiki', 'concepts', 'plugin-architecture.md').includes('ticket #243, spec #225'));
  const updates = shipped('wiki', 'log.md').split('\n').filter((line) => line.startsWith('## ['));
  const calibrationEntry = /^## \[\d{4}-\d{2}-\d{2}\] update \| .*Crítico do espectador's notes are compared with where viewers really left/;
  assert.ok(updates.some((line) => calibrationEntry.test(line)), 'the log holds no update that names the calibration of the Crítico do espectador');
});

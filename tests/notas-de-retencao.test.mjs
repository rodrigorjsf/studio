import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { PESOS_DAS_NOTAS, marksProblem, weighedMarks } from '../plugin/estudio/scripts/lib/notas-de-retencao.mjs';
import { cleanup } from './support/narrado.mjs';
import {
  SEM_GANCHO, VIDEO, registrarVeredito, turno, turnoDoCritico, turnosDe, videoComDossie,
} from './support/roteiro.mjs';
import { registrarDoEspectador, turnoDoEspectador, videoComPlano } from './support/espectador.mjs';

after(cleanup);

const NOTAS = {
  gancho: 4, entenderSozinho: 9, emocao: 7, valor: 8, desfecho: 5,
};

test('the five marks weigh 0.30, 0.25, 0.20, 0.15 and 0.10, and the one that costs the most is what to improve first', () => {
  assert.deepEqual(PESOS_DAS_NOTAS, {
    gancho: 0.3, entenderSozinho: 0.25, emocao: 0.2, valor: 0.15, desfecho: 0.1,
  });
  assert.deepEqual(weighedMarks(NOTAS), { ...NOTAS, total: 6.6, melhorarPrimeiro: 'gancho' });
  const best = Object.fromEntries(Object.keys(NOTAS).map((criterion) => [criterion, 10]));
  assert.deepEqual([weighedMarks(best).total, weighedMarks(best).melhorarPrimeiro], [10, null]);
});

test('a mark that is missing, unknown or out of range is named', () => {
  assert.equal(marksProblem(NOTAS), null);
  assert.match(marksProblem({ ...NOTAS, valor: undefined }), /notas\.valor must be a number from 0 to 10/);
  assert.match(marksProblem({ ...NOTAS, gancho: 11 }), /notas\.gancho must be/);
  assert.match(marksProblem({ ...NOTAS, ritmo: 5 }), /notas\.ritmo is not one of the five marks/);
  assert.match(marksProblem([4]), /notas must be \{gancho, entenderSozinho, emocao, valor, desfecho\}/);
});

test('the Crítico de roteiro marks the script, and the next verdict answers the total before it', () => {
  const dir = videoComDossie();
  const first = registrarVeredito(dir, turnoDoCritico('reprovado', [SEM_GANCHO], { notas: NOTAS }));
  assert.deepEqual([first.recorded, first.proximo, first.notas.total, first.notas.melhorarPrimeiro, first.totalAnterior], [true, 'corrigir', 6.6, 'gancho', null]);
  assert.equal(turnosDe(dir)[0].notas.total, 6.6);

  registrarVeredito(dir, turno('aprovado'));
  const second = registrarVeredito(dir, turnoDoCritico('aprovado', [], { notas: { ...NOTAS, gancho: 9 } }));
  assert.deepEqual([second.proximo, second.notas.total, second.notas.melhorarPrimeiro, second.totalAnterior], ['aprovar', 8.1, 'emocao', 6.6]);
});

test('low marks never reject by themselves, and a verdict without marks is recorded as before', () => {
  const zeros = Object.fromEntries(Object.keys(NOTAS).map((criterion) => [criterion, 0]));
  assert.equal(registrarVeredito(videoComDossie(), turnoDoCritico('aprovado', [], { notas: zeros })).proximo, 'aprovar');
  const plain = registrarVeredito(videoComDossie(), turnoDoCritico('aprovado'));
  assert.deepEqual([plain.recorded, 'notas' in plain, 'totalAnterior' in plain], [true, false, false]);
});

test('marks from who gives none, or that cannot be read, are refused', () => {
  const dir = videoComDossie();
  assert.match(registrarVeredito(dir, turno('aprovado', [], { notas: NOTAS })).message, /verificador-de-fatos gives no notas/);
  assert.match(registrarVeredito(dir, turnoDoCritico('aprovado', [], { notas: { gancho: 5 } })).message, /notas\.entenderSozinho must be/);
  const plano = videoComPlano();
  assert.match(registrarDoEspectador(plano.dir, turnoDoEspectador('aprovado', [], { notas: NOTAS }), VIDEO).message, /etapa plano has no notas/);
});

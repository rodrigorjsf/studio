import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanup, run } from './support/narrado.mjs';
import {
  PROJETO, VIDEO, hasShell, heardWords, narracaoFile, narrar, speechStandIn, videoNarrando,
} from './support/narracao.mjs';

const needsShell = hasShell ? {} : { skip: 'needs /bin/sh to stand in for the computer\'s Python' };
const speech = speechStandIn();

after(() => {
  cleanup();
  speech.remove();
});

const SECONDS_PER_WORD = 0.4;

const SCRIPT_WITH_EVERY_FORM = 'Na madrugada de 15/04/1912, às 2h20, o Titanic afundou no Atlântico Norte. Dos 2.224 passageiros, 3,5% eram crianças. O bilhete mais barato custava R$ 15,90, e a viagem toda custou R$ 1,2 milhão. Foi o 1º grande desastre do século XX, e a 2ª investigação terminou às 14:30 de um dia frio de 1913.';

const HEARD_BY_THE_SPEECH_MODEL = 'Na madrugada de 15 de abril de 1912, às 2 horas e 20 minutos, o Titanic afundou no Atlântico Norte. Dos 2 .224 passageiros, 3 ,5 % eram crianças. O bilhete mais barato custava R $ 15 ,90 e a viagem toda custou R $ 1 ,2 milhão. Foi o primeiro grande desastre do século XX e a segunda investigação terminou às 14 horas e 30 minutos de um dia frio de 1913.';

function aligned(script, heard) {
  const dir = videoNarrando({ roteiro: `# Capítulo\n\n${script}\n` });
  const spoken = heard.split(/\s+/);
  narrar(dir, 1, Math.ceil(spoken.length * SECONDS_PER_WORD) + 2);
  assert.equal(run('montar-narracao', dir, PROJETO, VIDEO).out.assembled, true);
  speech.forgetCalls();
  const out = speech.align(dir, heardWords(spoken, SECONDS_PER_WORD));
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  return { out, palavras };
}

test('a script with every number form, as the speech model wrote it when the free voice read it, is aligned to the script with no problem', needsShell, () => {
  const { out } = aligned(SCRIPT_WITH_EVERY_FORM, HEARD_BY_THE_SPEECH_MODEL);

  assert.deepEqual(out.problemas, []);
  assert.equal(out.pronto, true);
  assert.deepEqual(out.diferencas, []);
});

test('a word the voice says in several words takes its time from the first of them to the last', needsShell, () => {
  const { out, palavras } = aligned('Eram 1912 pessoas.', 'Eram mil novecentos e doze pessoas.');

  assert.equal(out.pronto, true);
  assert.deepEqual(palavras[1], { w: '1912', s: 0.4, e: 1.75 });
});

test('the digits of a date written with slashes are timed on the words the voice says for them', needsShell, () => {
  const { out, palavras } = aligned('A data 15/04/1912 chegou.', 'A data 15 de abril de 1912 chegou.');

  assert.equal(out.pronto, true);
  assert.equal(out.taxaDeErro, 0);
  assert.equal(out.palavrasEstimadas, 0);
  assert.deepEqual(palavras.slice(2, 5), [
    { w: '15', s: 0.8, e: 0.95 },
    { w: '04', s: 1.2, e: 2.15 },
    { w: '1912', s: 2.4, e: 2.55 },
  ]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clipRefusal, draftRefusal, looksOf, progressOf, reportOf,
} from '../plugin/estudio/scripts/lib/animacao-rodadas.mjs';

const REALISTIC = { cena: 12, modelo: 'barragem', nivel: 'realista' };
const EXPLANATORY = { cena: 30, modelo: 'vale', nivel: 'explicativa' };
const LOOKS = ['movimento', 'fatos', 'luz'];

// What the shot went through, written as the registry keeps it.
function historyOf(shot) {
  const registro = { rascunhos: [], criticas: [], animacoes: [], ensaios: [] };
  const add = (key, execucao, amostras) => {
    const sha256 = `${key}-${registro[key].length + 1}`;
    registro[key].push({ ...shot, arquivo: `${sha256}.mp4`, sha256, execucao, amostras });
    return history;
  };
  const history = {
    registro,
    draft: (execucao) => add('rascunhos', execucao, 24),
    clip: (execucao, amostras = 96) => add('animacoes', execucao, amostras),
    rehearsal(execucao) {
      registro.ensaios.push({ ...shot, execucao });
      return history;
    },
    // `found` has, for each look, the codes of what it calls grave; a look left out found nothing.
    judged(etapa, found = {}, looks = looksOf(shot.nivel)) {
      const { sha256, execucao } = registro[etapa === 'rascunho' ? 'rascunhos' : 'animacoes'].at(-1);
      looks.forEach((olhar) => registro.criticas.push({
        etapa,
        olhar,
        cenas: [{ cena: shot.cena, sha256, execucao }],
        pontos: [...(found[olhar] ?? []).map((codigo) => ({ cena: shot.cena, codigo, peso: 'impede', ponto: codigo })), { cena: shot.cena, codigo: 'cor', peso: 'enfraquece', segundo: 1, ponto: `${olhar} fraco` }],
        naoConferido: [`${olhar} sem referência`, 'o som'],
      }));
      return history;
    },
    step: () => progressOf(registro, shot).passo,
    clipRefused: (execucao) => clipRefusal(registro, shot, execucao)?.reason ?? null,
    draftRefused: (execucao) => draftRefusal(registro, shot, execucao)?.reason ?? null,
  };
  return history;
}

test('a realista shot goes through two approved drafts before its clip, and the clip is judged too', () => {
  const shot = historyOf(REALISTIC);
  assert.deepEqual(shot.step(), { proximoPasso: 'desenhar-rascunho' });
  assert.equal(shot.clipRefused('a'), 'draft-not-judged');

  shot.draft('a');
  assert.deepEqual(shot.step(), { proximoPasso: 'criticar-rascunho', arquivo: 'rascunhos-1.mp4', olhares: LOOKS });
  shot.judged('rascunho');
  assert.deepEqual(shot.step(), { proximoPasso: 'nova-execucao', desenhar: 'rascunho' }, 'the first version is never the last');
  assert.equal(shot.clipRefused('a'), 'one-draft-only');
  assert.equal(shot.draftRefused('a'), 'same-as-draft');

  shot.draft('b').judged('rascunho');
  assert.deepEqual(shot.step(), { proximoPasso: 'desenhar-clipe' });
  assert.equal(shot.clipRefused('c'), 'not-the-judged-draft');
  assert.equal(shot.clipRefused('b'), null);

  shot.clip('b');
  assert.deepEqual(shot.step(), { proximoPasso: 'criticar-clipe', arquivo: 'animacoes-1.mp4', olhares: LOOKS });
  shot.judged('clipe');
  assert.deepEqual(shot.step(), { proximoPasso: 'receber', arquivo: 'animacoes-1.mp4' });
});

test('a grave point sends the shot back, and only the looks that found one watch the next draft', () => {
  const shot = historyOf(REALISTIC).draft('a').judged('rascunho', { luz: ['material'], fatos: ['escala'] });
  assert.equal(shot.step().proximoPasso, 'nova-execucao');
  assert.equal(shot.clipRefused('a'), 'draft-not-approved');

  shot.draft('b');
  assert.deepEqual(shot.step().olhares, ['fatos', 'luz']);
  shot.judged('rascunho', {}, ['luz']);
  assert.deepEqual(shot.step().olhares, ['fatos'], 'a look that did not answer yet is still owed');
  assert.equal(shot.clipRefused('b'), 'draft-not-judged');
  shot.judged('rascunho', {}, ['fatos']);
  assert.equal(shot.step().proximoPasso, 'desenhar-clipe');

  shot.clip('b');
  assert.deepEqual(shot.step().olhares, LOOKS, 'every look watches the clip');
});

test('a look that never watched the shot is owed even after another one rejected it', () => {
  const shot = historyOf(REALISTIC).draft('a').judged('rascunho', { luz: ['luz'] }, ['luz']).draft('b');
  assert.deepEqual(shot.step().olhares, LOOKS);
});

test('a clip rejected only for its noise is drawn again with more samples, any other goes back to a draft', () => {
  const approved = () => historyOf(REALISTIC).draft('a').judged('rascunho').draft('b').judged('rascunho').clip('b');

  const noisy = approved().judged('clipe', { movimento: ['ruido'] });
  assert.deepEqual(noisy.step(), { proximoPasso: 'desenhar-clipe', amostras: 192 });
  assert.equal(noisy.clipRefused('b'), null);
  noisy.clip('b', 192);
  assert.deepEqual(noisy.step().olhares, ['movimento']);
  noisy.judged('clipe', { movimento: ['ruido'] }, ['movimento']);
  assert.deepEqual(noisy.step(), { proximoPasso: 'nova-execucao', desenhar: 'rascunho' }, 'no more samples to give');

  const wrong = approved().judged('clipe', { luz: ['luz'] });
  assert.equal(wrong.step().proximoPasso, 'nova-execucao');
  assert.equal(wrong.clipRefused('b'), 'clip-rejected');
});

function rejectedRounds(count, codes) {
  const shot = historyOf(REALISTIC);
  for (let round = 1; round <= count; round += 1) shot.draft(`r${round}`).judged('rascunho', { luz: codes, fatos: codes.filter((code) => code === 'fatos') });
  return shot;
}

test('two rounds with no fewer grave points ask for another approach', () => {
  assert.equal(rejectedRounds(2, ['luz']).step().outraAbordagem, undefined);
  assert.equal(rejectedRounds(3, ['luz']).step().outraAbordagem, true);
  const gaining = historyOf(REALISTIC).draft('a').judged('rascunho', { luz: ['luz', 'cor', 'material'] }).draft('b').judged('rascunho', { luz: ['luz', 'cor'] }).draft('c').judged('rascunho', { luz: ['luz', 'cor'] });
  assert.equal(gaining.step().outraAbordagem, undefined);
});

test('after six rounds a defect of finish goes on with it said, and a false one takes the shot out', () => {
  const unfinished = rejectedRounds(6, ['luz']);
  const { proximoPasso, ressalvas } = unfinished.step();
  assert.deepEqual([proximoPasso, ressalvas.map(({ codigo }) => codigo)], ['desenhar-clipe', ['luz']]);
  assert.equal(unfinished.clipRefused('r6'), null);
  unfinished.clip('r6').judged('clipe', { luz: ['luz'] });
  assert.deepEqual([unfinished.step().proximoPasso, unfinished.step().ressalvas.length], ['receber', 1]);

  const untrue = rejectedRounds(6, ['luz', 'fatos']);
  assert.deepEqual(untrue.step(), { proximoPasso: 'trocar-cena' });
  assert.equal(untrue.clipRefused('r6'), 'rounds-spent');
  assert.equal(untrue.draftRefused('r7'), 'rounds-spent');
});

test('an explicativa shot has one draft and one look, then a new execution drawn as its clip', () => {
  const shot = historyOf(EXPLANATORY);
  shot.draft('a');
  assert.deepEqual(shot.step().olhares, ['fatos']);
  shot.judged('rascunho');
  assert.deepEqual(shot.step(), { proximoPasso: 'nova-execucao', desenhar: 'clipe' }, 'an approved draft is still a draft');
  assert.equal(shot.clipRefused('a'), 'same-as-draft');
  assert.equal(shot.clipRefused('b'), 'draft-first', 'a clip takes many times longer than the draft that shows what is wrong');
  assert.equal(shot.draftRefused('b'), null);
  shot.draft('b');
  assert.deepEqual(shot.step(), { proximoPasso: 'nova-execucao', desenhar: 'clipe' }, 'nobody judges the draft its Animador looks at');
  assert.equal(shot.clipRefused('b'), null);

  shot.clip('b');
  assert.deepEqual(shot.step(), { proximoPasso: 'criticar-clipe', arquivo: 'animacoes-1.mp4', olhares: ['fatos'] });
  shot.judged('clipe', { fatos: ['escala'] });
  assert.deepEqual(shot.step(), { proximoPasso: 'nova-execucao', desenhar: 'clipe' }, 'a wrong size rejects a maquette too');
  assert.equal(shot.clipRefused('b'), 'clip-rejected');
  assert.equal(shot.clipRefused('c'), 'draft-first');
  shot.draft('c').clip('c').judged('clipe');
  assert.deepEqual(shot.step(), { proximoPasso: 'receber', arquivo: 'animacoes-2.mp4' });
});

test('after a whole draft nobody judged, a realista shot shows the stretch that changed before another whole one', () => {
  const shot = historyOf(REALISTIC).draft('a').judged('rascunho', { luz: ['luz'] });
  assert.equal(shot.draftRefused('b'), null, 'the draft before it was judged');
  shot.draft('b');
  assert.equal(shot.draftRefused('b'), null, 'the same draft is answered from the disk');
  assert.equal(shot.draftRefused('c'), 'rehearse-first');
  assert.equal(shot.rehearsal('b').draftRefused('c'), 'rehearse-first', 'the rehearsal of other scripts shows nothing of these');
  assert.equal(shot.rehearsal('c').draftRefused('c'), null);

  assert.equal(historyOf(EXPLANATORY).draft('a').draftRefused('b'), null, 'the whole draft of a maquette takes seconds');
});

test('an explicativa shot still wrong after six rounds is given another look', () => {
  const shot = historyOf(EXPLANATORY).draft('r1').judged('rascunho', { fatos: ['fatos'] });
  for (let round = 2; round <= 6; round += 1) shot.clip(`r${round}`).judged('clipe', { fatos: ['fatos'] });
  assert.deepEqual(shot.step(), { proximoPasso: 'trocar-cena' });
});

test('a note of hers on a finished shot starts its rounds again', () => {
  const realistic = rejectedRounds(5, ['luz']).draft('ok').judged('rascunho').clip('ok').judged('clipe');
  assert.equal(realistic.step().proximoPasso, 'receber');
  realistic.draft('note').judged('rascunho', { fatos: ['fatos'] });
  assert.deepEqual(realistic.step(), { proximoPasso: 'nova-execucao', desenhar: 'rascunho' });
  realistic.draft('note 2').judged('rascunho');
  assert.equal(realistic.step().proximoPasso, 'desenhar-clipe', 'the shot had its two drafts long ago');

  const weak = rejectedRounds(6, ['luz']).clip('r6').judged('clipe', { luz: ['luz'] });
  assert.equal(weak.step().proximoPasso, 'receber');
  assert.equal(weak.draft('note').judged('rascunho', { luz: ['luz'] }).step().proximoPasso, 'nova-execucao', 'a clip that went on weak was finished too');

  const maquette = historyOf(EXPLANATORY).draft('r1').judged('rascunho', { fatos: ['fatos'] });
  for (let round = 2; round <= 5; round += 1) maquette.clip(`r${round}`).judged('clipe', { fatos: ['fatos'] });
  maquette.clip('ok').judged('clipe').clip('note').judged('clipe', { fatos: ['escala'] });
  assert.deepEqual(maquette.step(), { proximoPasso: 'nova-execucao', desenhar: 'clipe' });
});

test('a clip taken back before every look watched it does not start the rounds again', () => {
  const shot = rejectedRounds(5, ['fatos']).draft('ok').judged('rascunho').clip('ok').judged('clipe', {}, ['movimento']);
  shot.draft('r7').judged('rascunho', { fatos: ['fatos'] });
  assert.deepEqual(shot.step(), { proximoPasso: 'trocar-cena' });
});

test('every look watches the clip of each execution, whatever they said of an earlier one', () => {
  const shot = historyOf(REALISTIC).draft('a').judged('rascunho').draft('b').judged('rascunho').clip('b').judged('clipe', { luz: ['luz'] });
  for (const execucao of ['c', 'd', 'e', 'f']) shot.draft(execucao).judged('rascunho', { luz: ['luz'] }, ['luz']);
  assert.equal(shot.step().proximoPasso, 'desenhar-clipe', 'six rounds, and only the finish is wrong');
  assert.deepEqual(shot.clip('f').step().olhares, LOOKS);
});

test('a shot that takes another model starts again', () => {
  const { registro } = historyOf(REALISTIC).draft('a').judged('rascunho');
  assert.deepEqual(progressOf(registro, { ...REALISTIC, modelo: 'dique' }).passo, { proximoPasso: 'desenhar-rascunho' });
  assert.deepEqual(progressOf(registro, { ...REALISTIC, nivel: 'explicativa' }).passo, { proximoPasso: 'desenhar-rascunho' });
});

test('the report of a clip has its weak points and, once each, what nobody could check', () => {
  const { registro } = historyOf(EXPLANATORY).draft('a').judged('rascunho').clip('b').judged('clipe');
  assert.deepEqual(reportOf(progressOf(registro, EXPLANATORY), registro.animacoes[0]), {
    pontosFracos: [{ segundo: 1, ponto: 'fatos fraco' }], naoConferido: ['fatos sem referência', 'o som'],
  });
});

test('a clip drawn again for its noise keeps in its report what the other looks said of the first', () => {
  const shot = historyOf(REALISTIC).draft('a').judged('rascunho').draft('b').judged('rascunho').clip('b').judged('clipe', { movimento: ['ruido'] });
  shot.clip('b', 192).judged('clipe', {}, ['movimento']);
  assert.deepEqual(shot.step(), { proximoPasso: 'receber', arquivo: 'animacoes-2.mp4' });

  const { pontosFracos, naoConferido } = reportOf(progressOf(shot.registro, REALISTIC), shot.registro.animacoes[1]);

  assert.deepEqual(pontosFracos.map(({ ponto }) => ponto).sort(), ['fatos fraco', 'luz fraco', 'movimento fraco']);
  assert.deepEqual(naoConferido.sort(), ['fatos sem referência', 'luz sem referência', 'movimento sem referência', 'o som']);
});

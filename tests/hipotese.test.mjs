import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT } from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';
import { comAutonomiaDe } from './support/roteiro.mjs';
import { historyOf, json, publishedVideo } from './support/publicado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const WHY = 'O gancho abre com a data da erupção e a miniatura mostra o vulcão.';
const HER_WORDS = 'Foi o título: "Pompeia parou" — não o gancho, que é igual ao dos outros.';

const record = (dir, video, input) => run('registrar-hipotese', dir, NARRADO, video, json(input)).out;
const hypothesisOf = (dir, video) => historyOf(dir).videos.find((entry) => entry.video === video).hipotese;
const videoDoc = (dir, video) => path.join(projetoDir(dir, NARRADO), 'videos', video, 'video.md');

function channelWithMeasured(...videos) {
  const dir = canalAprovado(NARRADO);
  for (const video of videos) publishedVideo(dir, video, { visualizacoes28dias: 58000, retencao: 41.5 });
  return dir;
}

test('a hypothesis she confirmed is kept on the Vídeo, and the history returns it with her answer', () => {
  const dir = channelWithMeasured('Pompeia');
  assert.deepEqual(record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' }), {
    recorded: true, projeto: NARRADO, video: 'Pompeia', hipotese: { texto: WHY, resposta: 'confirmada', correcao: null },
  });
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: WHY, resposta: 'confirmada', correcao: null });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a Vídeo nobody proposed a hypothesis for has none in the history', () => {
  const dir = channelWithMeasured('Pompeia');
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
});

test('a correction keeps her words, and the Diretor line stays beside them', () => {
  const dir = channelWithMeasured('Pompeia');
  const { hipotese } = record(dir, 'Pompeia', { hipotese: WHY, resposta: 'corrigida', correcao: HER_WORDS });
  assert.deepEqual(hipotese, { texto: WHY, resposta: 'corrigida', correcao: HER_WORDS });
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: WHY, resposta: 'corrigida', correcao: HER_WORDS });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('confirmed, corrected and rejected are kept apart, each on its own Vídeo', () => {
  const dir = channelWithMeasured('Pompeia', 'Vesúvio', 'Herculano');
  record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  record(dir, 'Vesúvio', { hipotese: WHY, resposta: 'corrigida', correcao: HER_WORDS });
  record(dir, 'Herculano', { hipotese: WHY, resposta: 'rejeitada' });
  assert.deepEqual(historyOf(dir).videos.map((entry) => [entry.video, entry.hipotese.resposta, entry.hipotese.correcao]), [
    ['Pompeia', 'confirmada', null],
    ['Vesúvio', 'corrigida', HER_WORDS],
    ['Herculano', 'rejeitada', null],
  ]);
});

test('a rejected hypothesis stays in the history, marked as rejected', () => {
  const dir = channelWithMeasured('Pompeia');
  record(dir, 'Pompeia', { hipotese: WHY, resposta: 'rejeitada' });
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: WHY, resposta: 'rejeitada', correcao: null });
});

test('recording again replaces the hypothesis of the Vídeo, as when the numbers at 28 days change the picture', () => {
  const dir = channelWithMeasured('Pompeia');
  record(dir, 'Pompeia', { hipotese: WHY, resposta: 'corrigida', correcao: HER_WORDS });
  record(dir, 'Pompeia', { hipotese: 'A retenção caiu depois do primeiro minuto.', resposta: 'confirmada' });
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: 'A retenção caiu depois do primeiro minuto.', resposta: 'confirmada', correcao: null });
});

function publishedWithout(numbers) {
  const dir = canalAprovado(NARRADO);
  publishedVideo(dir, 'Pompeia', numbers);
  return dir;
}

const NO_NUMBERS = [
  ['a published Vídeo whose numbers were never pasted', {}],
  ['a Vídeo with only its retention and click-through rate', { retencao: 41.5, ctr: 5.2 }],
];

for (const [name, numbers] of NO_NUMBERS) {
  test(`a hypothesis is refused for ${name}, and nothing is recorded`, () => {
    const dir = publishedWithout(numbers);
    assert.deepEqual(record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' }), {
      recorded: false, reason: 'no-numbers', projeto: NARRADO, video: 'Pompeia',
    });
    assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  });
}

test('a hypothesis is refused for a Vídeo that is not published, whatever the answer', () => {
  const dir = canalAprovado(NARRADO);
  assert.equal(run('novo-video', dir, NARRADO, 'Pompeia').out.created, true);
  assert.equal(record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' }).reason, 'no-numbers');
});

for (const [name, answer] of [['left out', {}], ['null', { resposta: null }], ['empty', { resposta: '' }], ['blank', { resposta: '  ' }]]) {
  test(`a hypothesis is refused without her answer (${name}), and nothing is recorded`, () => {
    const dir = channelWithMeasured('Pompeia');
    const out = record(dir, 'Pompeia', { hipotese: WHY, ...answer });
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'no-answer');
    assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  });
}

for (const answer of ['talvez', 'Confirmada', 'confirmado', 'sim', 7, true, ['confirmada']]) {
  test(`a hypothesis is refused with the unknown answer ${JSON.stringify(answer)}, and nothing is recorded`, () => {
    const dir = channelWithMeasured('Pompeia');
    const out = record(dir, 'Pompeia', { hipotese: WHY, resposta: answer });
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'unknown-answer');
    assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  });
}

test('a refused hypothesis leaves the one already recorded as it was', () => {
  const dir = channelWithMeasured('Pompeia');
  record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  assert.equal(record(dir, 'Pompeia', { hipotese: 'Outra ideia', resposta: 'talvez' }).recorded, false);
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: WHY, resposta: 'confirmada', correcao: null });
});

test('a correction needs her words, and her words belong only to a correction', () => {
  const dir = channelWithMeasured('Pompeia');
  for (const correcao of [undefined, null, '', '  ']) {
    const input = { hipotese: WHY, resposta: 'corrigida', ...(correcao !== undefined && { correcao }) };
    assert.equal(record(dir, 'Pompeia', input).reason, 'no-correction', JSON.stringify(input));
  }
  for (const resposta of ['confirmada', 'rejeitada']) {
    const out = record(dir, 'Pompeia', { hipotese: WHY, resposta, correcao: HER_WORDS });
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-input'], resposta);
  }
  assert.equal(record(dir, 'Pompeia', { hipotese: WHY, resposta: 'corrigida', correcao: 'Primeira linha.\nSegunda linha.' }).reason, 'invalid-input');
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
});

const BAD_INPUT = [
  ['a hypothesis that is not text', { hipotese: 7, resposta: 'confirmada' }],
  ['an empty hypothesis', { hipotese: '', resposta: 'confirmada' }],
  ['a hypothesis on two lines', { hipotese: 'O gancho.\nA miniatura.', resposta: 'confirmada' }],
  ['no hypothesis', { resposta: 'confirmada' }],
  ['a field that is not hers to record here', { hipotese: WHY, resposta: 'confirmada', status: 'Arquivado' }],
];

for (const [name, input] of BAD_INPUT) {
  test(`a hypothesis is refused with ${name}`, () => {
    const dir = channelWithMeasured('Pompeia');
    const out = record(dir, 'Pompeia', input);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-input']);
    assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  });
}

test('a hypothesis is refused when the input is not a JSON object', () => {
  const dir = channelWithMeasured('Pompeia');
  for (const text of ['{não é json', '[]', '"confirmada"', 'null']) {
    const out = run('registrar-hipotese', dir, NARRADO, 'Pompeia', text).out;
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-input'], text);
  }
});

test('a hypothesis names an unknown Projeto and an unknown Vídeo', () => {
  const dir = channelWithMeasured('Pompeia');
  assert.deepEqual(run('registrar-hipotese', dir, 'Outro canal', 'Pompeia', json({ hipotese: WHY, resposta: 'confirmada' })).out, { recorded: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('registrar-hipotese', dir, NARRADO, 'Vesúvio', json({ hipotese: WHY, resposta: 'confirmada' })).out, { recorded: false, reason: 'unknown-video', projeto: NARRADO });
});

test('a hypothesis is refused for a Vídeo document it cannot read, and the document is left as it was', () => {
  const dir = channelWithMeasured('Pompeia');
  fs.writeFileSync(videoDoc(dir, 'Pompeia'), 'sem frontmatter\n');
  const out = record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  assert.deepEqual([out.recorded, out.reason], [false, 'invalid-document']);
  assert.equal(fs.readFileSync(videoDoc(dir, 'Pompeia'), 'utf8'), 'sem frontmatter\n');
});

test('no Autonomia records a hypothesis for her: the automatic approval refuses its gate, and the decision gate records none', () => {
  const dir = comAutonomiaDe(channelWithMeasured('Pompeia'), 'alta');
  const input = json({ decisao: 'Confirmei a hipótese: o gancho abre com a data.', escolha: { hipotese: WHY, resposta: 'confirmada' } });
  assert.deepEqual(run('aprovar-automatico', dir, NARRADO, 'Pompeia', 'hipotese', input).out, { approved: false, reason: 'never-automatic', gate: 'hipotese' });
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  assert.equal(fs.existsSync(path.join(projetoDir(dir, NARRADO), 'videos', 'Pompeia', 'aprovacoes-automaticas.json')), false);
  const decision = run('aprovar-automatico', dir, NARRADO, 'Pompeia', 'decisao', json({ decisao: 'Confirmei a hipótese do Vídeo.' })).out;
  assert.equal(decision.approved, true);
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
});

test('the commands that record other fields of the Vídeo cannot record a hypothesis', () => {
  const dir = channelWithMeasured('Pompeia');
  for (const field of ['hipotese', 'hipoteseResposta', 'hipoteseCorrecao']) {
    const video = run('registrar-video', dir, NARRADO, 'Pompeia', json({ [field]: 'confirmada' })).out;
    assert.deepEqual([video.recorded, video.reason], [false, 'invalid-record'], field);
    const performance = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ [field]: 'confirmada' })).out;
    assert.deepEqual([performance.recorded, performance.reason], [false, 'invalid-input'], field);
  }
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
});

test('a hypothesis whose Vídeo lost its numbers is not returned, and comes back with them', () => {
  const dir = channelWithMeasured('Pompeia');
  record(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  assert.equal(run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes28dias: null })).out.recorded, true);
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  assert.equal(run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes28dias: 61000 })).out.recorded, true);
  assert.deepEqual(hypothesisOf(dir, 'Pompeia'), { texto: WHY, resposta: 'confirmada', correcao: null });
});

test('a hypothesis written by hand with an answer that is not hers is left out of the history and estado reports it', () => {
  const dir = channelWithMeasured('Pompeia');
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('\n---\n#', `\nhipotese: ${WHY}\nhipoteseResposta: talvez\n---\n#`));
  assert.equal(hypothesisOf(dir, 'Pompeia'), null);
  const { errors } = run('estado', dir).out;
  assert.deepEqual(errors.map((error) => error.message.split(' ')[0]), ['hipoteseResposta']);
});

test('the limit of Vídeos a pattern needs for the Kit is named beside the limit of 5, and the history reports both', () => {
  assert.equal(VIDEOS_MEDIDOS_PARA_PESAR, 5);
  assert.equal(VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT, 3);
  const { medicao } = historyOf(canalAprovado(NARRADO));
  assert.deepEqual([medicao.minimoParaPesar, medicao.minimoParaPropor], [5, 3]);
});

const textOf = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');

test('the edicao skill asks the one question after the numbers and takes a pattern to the Kit only through the Kit learnings', () => {
  const skill = textOf('skills', 'edicao', 'SKILL.md');
  for (const name of ['registrar-hipotese', 'confirmada', 'corrigida', 'rejeitada', 'correcao', 'never-automatic', 'minimoParaPropor', 'aprendizados', 'medicao']) {
    assert.match(skill, new RegExp(name), name);
  }
});

test('the edicao skill never lets a line say that something funcionou in an earlier Vídeo', () => {
  assert.match(textOf('skills', 'edicao', 'SKILL.md'), /never that something "funcionou"/);
});

test('the Ideia stage of the novo-video skill reads the hypotheses she confirmed or corrected, and leaves the rejected ones out', () => {
  const skill = textOf('skills', 'novo-video', 'SKILL.md');
  for (const name of ['hipotese', 'confirmada', 'corrigida', 'correcao', 'rejeitada', 'podemPesar']) assert.match(skill, new RegExp(name), name);
});

test('the autonomia reference names the answer to a hypothesis among what stays hers', () => {
  assert.match(textOf('skills', 'estudio', 'references', 'autonomia.md'), /`hipotese`/);
});

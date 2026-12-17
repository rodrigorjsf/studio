import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT } from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';
import { historyOf, json, URL_DO_VIDEO } from './support/publicado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const MEASURE_RULES = ['comparavel', 'medida', 'formato', 'mediana', 'baseadoEm', 'razao'];

const videoDoc = (dir, video) => path.join(projetoDir(dir, NARRADO), 'videos', video, 'video.md');
const comparisonOf = (dir, video) => historyOf(dir).videos.find((entry) => entry.video === video).comparacao;

function addVideo(dir, video, { status = 'Publicado', longVideo, ...fields } = {}) {
  assert.equal(run('novo-video', dir, NARRADO, video).out.created, true);
  const published = status === 'Publicado' || status === 'Arquivado';
  const lines = Object.entries({
    ...(published && { url: URL_DO_VIDEO, publicadoEm: '2026-12-01' }),
    ...(longVideo && { videoLongo: longVideo }),
    ...fields,
  }).map(([key, value]) => `${key}: ${value}`);
  const doc = videoDoc(dir, video);
  const text = fs.readFileSync(doc, 'utf8').replace('status: Ideia\n', `status: ${status}\n`);
  fs.writeFileSync(doc, text.replace('\n---\n#', `\n${lines.join('\n')}\n---\n#`));
}

function channelWith(videos) {
  const dir = canalAprovado(NARRADO);
  for (const [video, fields] of Object.entries(videos)) addVideo(dir, video, fields);
  return dir;
}

const views28 = (...numbers) => Object.fromEntries(numbers.map((views, index) => [`Vídeo ${index + 1}`, { visualizacoes28dias: views }]));

const comparison = (medida, formato, mediana, baseadoEm, razao) => ({
  comparavel: true, medida, formato, mediana, baseadoEm, razao,
});

test('the median of one other Vídeo is its views, and the ratio says how many times the Vídeo is above it', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 300 }, Vesúvio: { visualizacoes28dias: 100 } });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 100, 1, 3));
  assert.deepEqual(comparisonOf(dir, 'Vesúvio'), comparison('28dias', 'longo', 300, 1, 0.33));
});

test('the median of an odd number of other Vídeos is the middle one, never the mean', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 1000 }, A: { visualizacoes28dias: 400 }, B: { visualizacoes28dias: 100 }, C: { visualizacoes28dias: 200 },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 200, 3, 5));
});

test('the median of an even number of other Vídeos is the mean of the two in the middle', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 900 },
    A: { visualizacoes28dias: 10000 },
    B: { visualizacoes28dias: 200 },
    C: { visualizacoes28dias: 100 },
    D: { visualizacoes28dias: 400 },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 300, 4, 3));
});

test('a median that falls between two whole numbers of views is kept as it is', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 100 }, A: { visualizacoes28dias: 101 }, B: { visualizacoes28dias: 200 } });
  assert.equal(comparisonOf(dir, 'Pompeia').mediana, 150.5);
});

test('the median leaves out the Vídeo being compared, and each Vídeo is compared with all the others', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 5000 }, A: { visualizacoes28dias: 100 }, B: { visualizacoes28dias: 200 }, C: { visualizacoes28dias: 300 },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 200, 3, 25));
  assert.deepEqual(comparisonOf(dir, 'A'), comparison('28dias', 'longo', 300, 3, 0.33));
  assert.deepEqual(comparisonOf(dir, 'C'), comparison('28dias', 'longo', 200, 3, 1.5));
});

test('the ratio is rounded to two decimals and is 0 for a Vídeo with no views', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 2000 }, A: { visualizacoes28dias: 300 }, Zero: { visualizacoes28dias: 0 } });
  assert.equal(comparisonOf(dir, 'Pompeia').razao, 13.33);
  assert.deepEqual(comparisonOf(dir, 'Zero'), comparison('28dias', 'longo', 1150, 2, 0));
});

test('with a median of zero there is no ratio, and the comparison still says what it rests on', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 500 }, A: { visualizacoes28dias: 0 }, B: { visualizacoes28dias: 0 } });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 0, 2, null));
});

test('a Vídeo with views at 28 days is compared by them, and views at 7 days are the measure only when there are none at 28', () => {
  const dir = channelWith({
    Both: { visualizacoes7dias: 10, visualizacoes28dias: 500 },
    OnlySeven: { visualizacoes7dias: 40 },
    Another: { visualizacoes28dias: 300 },
  });
  assert.equal(comparisonOf(dir, 'Both').medida, '28dias');
  assert.equal(comparisonOf(dir, 'OnlySeven').medida, '7dias');
  assert.equal(comparisonOf(dir, 'Another').medida, '28dias');
});

test('views at 7 days are never compared with views at 28 days', () => {
  const dir = channelWith({
    Both: { visualizacoes7dias: 50, visualizacoes28dias: 500 },
    OnlyTwentyEight: { visualizacoes28dias: 300 },
    SevenA: { visualizacoes7dias: 40 },
    SevenB: { visualizacoes7dias: 60 },
  });
  assert.deepEqual(comparisonOf(dir, 'Both'), comparison('28dias', 'longo', 300, 1, 1.67));
  assert.deepEqual(comparisonOf(dir, 'OnlyTwentyEight'), comparison('28dias', 'longo', 500, 1, 0.6));
  assert.deepEqual(comparisonOf(dir, 'SevenA'), comparison('7dias', 'longo', 55, 2, 0.73));
  assert.deepEqual(comparisonOf(dir, 'SevenB'), comparison('7dias', 'longo', 45, 2, 1.33));
});

test('a Vídeo measured at 28 days has no comparison when the others have only views at 7 days', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 900 }, A: { visualizacoes7dias: 100 }, B: { visualizacoes7dias: 200 } });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), {
    comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'longo',
  });
});

test('a Short is compared only with other Shorts, and a long Vídeo only with other long Vídeos', () => {
  const dir = channelWith({
    LongA: { visualizacoes28dias: 1000 },
    LongB: { visualizacoes28dias: 3000 },
    ShortA: { visualizacoes28dias: 50, longVideo: 'LongA' },
    ShortB: { visualizacoes28dias: 70, longVideo: 'LongA' },
    ShortC: { visualizacoes28dias: 90, longVideo: 'LongB' },
  });
  assert.deepEqual(comparisonOf(dir, 'LongA'), comparison('28dias', 'longo', 3000, 1, 0.33));
  assert.deepEqual(comparisonOf(dir, 'LongB'), comparison('28dias', 'longo', 1000, 1, 3));
  assert.deepEqual(comparisonOf(dir, 'ShortA'), comparison('28dias', 'curto', 80, 2, 0.63));
  assert.deepEqual(comparisonOf(dir, 'ShortC'), comparison('28dias', 'curto', 60, 2, 1.5));
});

test('a long Vídeo whose only other measured Vídeos are Shorts has no comparison, and neither does a lone Short', () => {
  const dir = channelWith({
    Long: { visualizacoes28dias: 1000 },
    ShortA: { visualizacoes28dias: 50, longVideo: 'Long' },
    ShortB: { visualizacoes7dias: 20, longVideo: 'Long' },
  });
  assert.deepEqual(comparisonOf(dir, 'Long'), {
    comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'longo',
  });
  assert.deepEqual(comparisonOf(dir, 'ShortA'), {
    comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'curto',
  });
});

test('the only measured Vídeo has no comparison and the answer gives the reason, however many Vídeos the channel has', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 900 },
    Published: {},
    Idea: { status: 'Ideia' },
    Delivered: { status: 'Entregue' },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), {
    comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'longo',
  });
});

test('a Vídeo with no numbers has no comparison, whatever the others hold', () => {
  const dir = channelWith({ Pompeia: {}, A: { visualizacoes28dias: 100 }, B: { visualizacoes28dias: 200 }, Idea: { status: 'Ideia' } });
  const expected = {
    comparavel: false, motivo: 'not-measured', medida: null, formato: 'longo',
  };
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), expected);
  assert.deepEqual(comparisonOf(dir, 'Idea'), expected);
});

test('an archived Vídeo with numbers counts in the median like a published one', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 600 }, Old: { status: 'Arquivado', visualizacoes28dias: 200 }, Other: { visualizacoes28dias: 100 },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 150, 2, 4));
});

test('retention and click-through rate stay beside the comparison, and the comparison holds no combined score', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 600, retencao: 41.5, ctr: 5.2 }, A: { visualizacoes28dias: 200, retencao: 30, ctr: 3 },
  });
  const entry = historyOf(dir).videos.find((video) => video.video === 'Pompeia');
  assert.equal(entry.desempenho.retencao, 41.5);
  assert.equal(entry.desempenho.ctr, 5.2);
  assert.deepEqual(Object.keys(entry.comparacao), MEASURE_RULES);
});

test('every Vídeo of the history carries its comparison, an Estúdio with no numbers at all included', () => {
  const dir = channelWith({ Pompeia: {}, Idea: { status: 'Ideia' } });
  const { videos, medicao } = historyOf(dir);
  assert.ok(videos.every((entry) => entry.comparacao.comparavel === false));
  assert.deepEqual(medicao, {
    minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
    minimoParaPropor: VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT,
    longo: { medidos: 0, podemPesar: false },
    curto: { medidos: 0, podemPesar: false },
  });
});

test('the limit of measured Vídeos is named in one module and the history reports and follows it', () => {
  assert.equal(VIDEOS_MEDIDOS_PARA_PESAR, 5);
  const dir = canalAprovado(NARRADO);
  const answers = [];
  for (let measured = 1; measured <= VIDEOS_MEDIDOS_PARA_PESAR; measured += 1) {
    addVideo(dir, `Vídeo ${measured}`, { visualizacoes28dias: measured * 100 });
    const { medicao } = historyOf(dir);
    answers.push([medicao.minimoParaPesar, medicao.longo.medidos, medicao.longo.podemPesar]);
  }
  assert.deepEqual(answers, [
    ...Array.from({ length: VIDEOS_MEDIDOS_PARA_PESAR - 1 }, (_, index) => [VIDEOS_MEDIDOS_PARA_PESAR, index + 1, false]),
    [VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PESAR, true],
  ]);
});

test('at 4 measured Vídeos of a format the numbers are hypotheses only, and at 5 they may weigh', () => {
  const four = channelWith(views28(100, 200, 300, 400));
  assert.deepEqual(historyOf(four).medicao.longo, { medidos: 4, podemPesar: false });
  addVideo(four, 'Quinto', { visualizacoes28dias: 500 });
  assert.deepEqual(historyOf(four).medicao.longo, { medidos: 5, podemPesar: true });
});

test('the count is per format: Shorts never count for the long Vídeos, nor the reverse', () => {
  const dir = channelWith({
    ...views28(100, 200, 300, 400),
    ShortA: { visualizacoes28dias: 10, longVideo: 'Vídeo 1' },
    ShortB: { visualizacoes28dias: 20, longVideo: 'Vídeo 1' },
  });
  assert.deepEqual(historyOf(dir).medicao, {
    minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
    minimoParaPropor: VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT,
    longo: { medidos: 4, podemPesar: false },
    curto: { medidos: 2, podemPesar: false },
  });
  for (const short of ['ShortC', 'ShortD', 'ShortE']) addVideo(dir, short, { visualizacoes7dias: 5, longVideo: 'Vídeo 1' });
  assert.deepEqual(historyOf(dir).medicao.curto, { medidos: 5, podemPesar: true });
  assert.deepEqual(historyOf(dir).medicao.longo, { medidos: 4, podemPesar: false });
});

test('a Vídeo counts as measured with views at either mark, and one with no numbers does not count', () => {
  const dir = channelWith({
    Seven: { visualizacoes7dias: 10 },
    TwentyEight: { visualizacoes28dias: 100 },
    Both: { visualizacoes7dias: 5, visualizacoes28dias: 60 },
    Zero: { visualizacoes7dias: 0 },
    OnlyRetention: { retencao: 40, ctr: 4 },
    Published: {},
    Idea: { status: 'Ideia' },
  });
  assert.deepEqual(historyOf(dir).medicao.longo, { medidos: 4, podemPesar: false });
});

test('a Vídeo published before this change counts as soon as its numbers are pasted, through the commands that already existed', () => {
  const dir = canalAprovado(NARRADO);
  for (const video of ['Pompeia', 'Vesúvio']) {
    assert.equal(run('novo-video', dir, NARRADO, video).out.created, true);
    assert.equal(run('registrar-video', dir, NARRADO, video, json({ status: 'Entregue' })).out.recorded, true);
    assert.equal(run('publicar', dir, NARRADO, video, json({ url: URL_DO_VIDEO, publicadoEm: '2026-11-01' })).out.published, true);
  }
  assert.equal(historyOf(dir).medicao.longo.medidos, 0);
  assert.equal(comparisonOf(dir, 'Pompeia').motivo, 'not-measured');

  assert.equal(run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 12400, visualizacoes28dias: 58000 })).out.recorded, true);
  assert.equal(historyOf(dir).medicao.longo.medidos, 1);
  assert.equal(comparisonOf(dir, 'Pompeia').motivo, 'no-other-measured-video');

  assert.equal(run('registrar-desempenho', dir, NARRADO, 'Vesúvio', json({ visualizacoes28dias: 29000 })).out.recorded, true);
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 29000, 1, 2));
  assert.deepEqual(comparisonOf(dir, 'Vesúvio'), comparison('28dias', 'longo', 58000, 1, 0.5));
  assert.equal(historyOf(dir).medicao.longo.medidos, 2);
});

test('views that are not a whole number of views, written by hand in a document, are left out and estado reports them', () => {
  const dir = channelWith({
    Pompeia: { visualizacoes28dias: 600 },
    A: { visualizacoes28dias: 200 },
    Damaged: { visualizacoes28dias: 'muitas' },
    Negative: { visualizacoes28dias: -5 },
  });
  assert.deepEqual(comparisonOf(dir, 'Pompeia'), comparison('28dias', 'longo', 200, 1, 3));
  assert.equal(comparisonOf(dir, 'Damaged').motivo, 'not-measured');
  assert.equal(historyOf(dir).medicao.longo.medidos, 2);
  assert.equal(run('estado', dir).out.errors.length, 2);
});

test('clearing the views of a Vídeo takes it out of the medians again', () => {
  const dir = channelWith({ Pompeia: { visualizacoes28dias: 600 }, A: { visualizacoes28dias: 200 } });
  assert.equal(comparisonOf(dir, 'Pompeia').comparavel, true);
  assert.equal(run('registrar-desempenho', dir, NARRADO, 'A', json({ visualizacoes28dias: null })).out.recorded, true);
  assert.equal(comparisonOf(dir, 'Pompeia').comparavel, false);
  assert.equal(historyOf(dir).medicao.longo.medidos, 1);
});

const textOf = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');

test('the Ideia stage of the novo-video skill names what the history answers about the channel numbers', () => {
  const skill = textOf('skills', 'novo-video', 'SKILL.md');
  for (const name of ['comparacao', 'medicao', 'podemPesar', 'baseadoEm', 'razao']) assert.match(skill, new RegExp(name), name);
});

test('the skills tell her the comparison as the mediana and never as the média', () => {
  for (const name of ['novo-video', 'edicao']) {
    const skill = textOf('skills', name, 'SKILL.md');
    assert.match(skill, /`mediana`/, `the ${name} skill never names the mediana`);
    assert.match(skill, /never (call it )?the `média`/, `the ${name} skill never forbids the média`);
  }
});

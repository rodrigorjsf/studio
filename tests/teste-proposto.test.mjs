import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import {
  URL_DO_VIDEO, gravadoComVideo, historyOf, json, publishedVideo,
} from './support/publicado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const WHY = 'O gancho abre com a data da erupção e a miniatura mostra o vulcão.';
const HER_WORDS = 'Foi o título, não o gancho.';
const TEST = 'Abrir o próximo Vídeo com a data da erupção na primeira frase.';
const OTHER_TEST = 'Trocar a miniatura por um mapa da baía.';

const hypothesis = (dir, video, input) => run('registrar-hipotese', dir, NARRADO, video, json(input)).out;
const attempt = (dir, video, input) => run('registrar-tentativa', dir, NARRADO, video, json(input)).out;
const entryOf = (dir, video) => historyOf(dir).videos.find((entry) => entry.video === video);

function channelWith(...videos) {
  const dir = canalAprovado(NARRADO);
  for (const video of videos) publishedVideo(dir, video, { visualizacoes28dias: 58000, retencao: 41.5 });
  return dir;
}

test('the one test is kept with the hypothesis she confirmed, and the history returns it as not tried', () => {
  const dir = channelWith('Pompeia');
  assert.deepEqual(hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST }), {
    recorded: true,
    projeto: NARRADO,
    video: 'Pompeia',
    hipotese: { texto: WHY, resposta: 'confirmada', correcao: null, teste: { texto: TEST } },
  });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese, {
    texto: WHY, resposta: 'confirmada', correcao: null, teste: { texto: TEST, situacao: 'nao-tentado', tentadoPor: [] },
  });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('the test is kept with a hypothesis she corrected, beside her words', () => {
  const dir = channelWith('Pompeia');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'corrigida', correcao: HER_WORDS, teste: TEST });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese, {
    texto: WHY, resposta: 'corrigida', correcao: HER_WORDS, teste: { texto: TEST, situacao: 'nao-tentado', tentadoPor: [] },
  });
});

test('a hypothesis recorded with no test has none, and recording again replaces the test with the hypothesis', () => {
  const dir = channelWith('Pompeia');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  assert.equal(entryOf(dir, 'Pompeia').hipotese.teste, null);
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  assert.equal(entryOf(dir, 'Pompeia').hipotese.teste.texto, TEST);
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: OTHER_TEST });
  assert.equal(entryOf(dir, 'Pompeia').hipotese.teste.texto, OTHER_TEST);
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  assert.equal(entryOf(dir, 'Pompeia').hipotese.teste, null);
});

test('a hypothesis she rejected keeps no test, and the refusal leaves the one recorded as it was', () => {
  const dir = channelWith('Pompeia');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  const refused = hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'rejeitada', teste: TEST });
  assert.deepEqual([refused.recorded, refused.reason], [false, 'test-of-rejected']);
  assert.equal(entryOf(dir, 'Pompeia').hipotese.resposta, 'confirmada');
  assert.equal(hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'rejeitada' }).recorded, true);
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese, { texto: WHY, resposta: 'rejeitada', correcao: null, teste: null });
});

for (const [name, teste] of [['not text', 7], ['empty', ''], ['on two lines', 'Abrir com a data.\nTrocar a miniatura.'], ['null', null]]) {
  test(`a test that is ${name} is refused with the hypothesis, or left out when null`, () => {
    const dir = channelWith('Pompeia');
    const out = hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste });
    if (teste === null) {
      assert.equal(out.recorded, true);
      assert.equal(entryOf(dir, 'Pompeia').hipotese.teste, null);
      return;
    }
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-input']);
    assert.equal(entryOf(dir, 'Pompeia').hipotese, null);
  });
}

test('a Vídeo that tries the test says so: the test is tried, by which Vídeo, and the trying Vídeo names what it tries', () => {
  const dir = channelWith('Pompeia', 'Vesúvio');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  assert.deepEqual(attempt(dir, 'Vesúvio', { de: 'Pompeia' }), {
    recorded: true, projeto: NARRADO, video: 'Vesúvio', testaTeste: { de: 'Pompeia', texto: TEST },
  });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese.teste, { texto: TEST, situacao: 'tentado', tentadoPor: ['Vesúvio'] });
  assert.deepEqual(entryOf(dir, 'Vesúvio').testaTeste, { de: 'Pompeia', texto: TEST });
  assert.equal(entryOf(dir, 'Pompeia').testaTeste, null);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('two Vídeos can try the same test, and taking the attempt back makes it not tried again', () => {
  const dir = channelWith('Pompeia', 'Vesúvio', 'Herculano');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  attempt(dir, 'Vesúvio', { de: 'Pompeia' });
  attempt(dir, 'Herculano', { de: 'Pompeia' });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese.teste.tentadoPor, ['Vesúvio', 'Herculano']);
  assert.deepEqual(attempt(dir, 'Vesúvio', { de: 'Pompeia', remover: true }), { recorded: true, projeto: NARRADO, video: 'Vesúvio', testaTeste: null });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese.teste.tentadoPor, ['Herculano']);
  attempt(dir, 'Herculano', { de: 'Pompeia', remover: true });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese.teste, { texto: TEST, situacao: 'nao-tentado', tentadoPor: [] });
  assert.equal(entryOf(dir, 'Vesúvio').testaTeste, null);
});

test('a test changed after it was tried is not tried, and the Vídeo that tried the old one keeps what it tried', () => {
  const dir = channelWith('Pompeia', 'Vesúvio');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  attempt(dir, 'Vesúvio', { de: 'Pompeia' });
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: OTHER_TEST });
  assert.deepEqual(entryOf(dir, 'Pompeia').hipotese.teste, { texto: OTHER_TEST, situacao: 'nao-tentado', tentadoPor: [] });
  assert.deepEqual(entryOf(dir, 'Vesúvio').testaTeste, { de: 'Pompeia', texto: TEST });
});

test('a Vídeo cannot try a test that does not exist, its own test, or one of a Vídeo that is not in the Projeto', () => {
  const dir = channelWith('Pompeia', 'Vesúvio');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada' });
  hypothesis(dir, 'Vesúvio', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  const refusal = (video, input) => {
    const out = attempt(dir, video, input);
    assert.equal(out.recorded, false);
    return out.reason;
  };
  assert.equal(refusal('Vesúvio', { de: 'Pompeia' }), 'no-proposed-test');
  assert.equal(refusal('Vesúvio', { de: 'Vesúvio' }), 'own-test');
  assert.equal(refusal('Pompeia', { de: 'Herculano' }), 'unknown-source');
  assert.equal(entryOf(dir, 'Pompeia').testaTeste, null);
  assert.equal(entryOf(dir, 'Vesúvio').testaTeste, null);
});

test('taking back an attempt the Vídeo never made is refused, and nothing changes', () => {
  const dir = channelWith('Pompeia', 'Vesúvio');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  const out = attempt(dir, 'Vesúvio', { de: 'Pompeia', remover: true });
  assert.deepEqual([out.recorded, out.reason], [false, 'not-trying']);
});

const BAD_ATTEMPTS = [
  ['no source', {}],
  ['a source that is not a line', { de: 7 }],
  ['an empty source', { de: '' }],
  ['a field that is not hers to record here', { de: 'Pompeia', status: 'Arquivado' }],
  ['a remover that is not true', { de: 'Pompeia', remover: 'sim' }],
];

for (const [name, input] of BAD_ATTEMPTS) {
  test(`an attempt is refused with ${name}`, () => {
    const dir = channelWith('Pompeia', 'Vesúvio');
    hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
    const out = attempt(dir, 'Vesúvio', input);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-input']);
    assert.equal(entryOf(dir, 'Vesúvio').testaTeste, null);
  });
}

test('an attempt names an unknown Projeto and an unknown Vídeo', () => {
  const dir = channelWith('Pompeia');
  assert.deepEqual(run('registrar-tentativa', dir, 'Outro canal', 'Pompeia', json({ de: 'Pompeia' })).out, { recorded: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('registrar-tentativa', dir, NARRADO, 'Vesúvio', json({ de: 'Pompeia' })).out, { recorded: false, reason: 'unknown-video', projeto: NARRADO });
  assert.equal(run('registrar-tentativa', dir, NARRADO, 'Pompeia', '{não é json').out.reason, 'invalid-input');
});

test('the commands that record other fields of the Vídeo cannot record a test or an attempt', () => {
  const dir = channelWith('Pompeia');
  for (const field of ['hipoteseTeste', 'testaTesteTexto', 'testaTesteDe']) {
    const video = run('registrar-video', dir, NARRADO, 'Pompeia', json({ [field]: TEST })).out;
    assert.deepEqual([video.recorded, video.reason], [false, 'invalid-record'], field);
    const performance = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ [field]: TEST })).out;
    assert.deepEqual([performance.recorded, performance.reason], [false, 'invalid-input'], field);
  }
});

test('a test whose hypothesis lost its numbers is not returned, and a Vídeo cannot try it', () => {
  const dir = channelWith('Pompeia', 'Vesúvio');
  hypothesis(dir, 'Pompeia', { hipotese: WHY, resposta: 'confirmada', teste: TEST });
  assert.equal(run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes28dias: null })).out.recorded, true);
  assert.equal(entryOf(dir, 'Pompeia').hipotese, null);
  assert.equal(attempt(dir, 'Vesúvio', { de: 'Pompeia' }).reason, 'no-proposed-test');
});

test('an attempt is refused for a Vídeo of a Projeto of recordings: tests are proposed for Narrado Vídeos', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO })).out.published, true);
  const out = run('registrar-tentativa', dir, 'Minha Empresa', 'Dica rápida', json({ de: 'Outra dica' })).out;
  assert.deepEqual([out.recorded, out.reason], [false, 'not-narrado']);
});

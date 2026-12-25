import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FILMED, NO_SOURCE_ENTRY, PHOTO_ENTRY } from './support/archive-search.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoFolderOf, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { cleanup, projetoDir, run } from './support/narrado.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const CARD_TEXT = 'Pompeia, 79 d.C.';

const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const registroFile = (dir) => path.join(projetoDir(dir, PROJETO), 'licencas.json');
const registroOf = (dir) => JSON.parse(fs.readFileSync(registroFile(dir), 'utf8'));
const planoFile = (video) => path.join(video, 'plano.json');
const planoOf = (video) => JSON.parse(fs.readFileSync(planoFile(video), 'utf8'));
const textOf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

function videoComPlano() {
  const prepared = videoPlanejando();
  const plano = { ...planoNarrado(prepared), aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT };
  writePlano(prepared.video, plano);
  return { ...prepared, plano };
}

function ativo(video, name, content = `conteúdo de ${name}`) {
  const file = path.join(video, 'ativos', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

const foundEntry = (cena, changes = {}) => ({
  ...PHOTO_ENTRY,
  cena,
  arquivo: `ativos/cena-${cena}.jpg`,
  ...changes,
});

const noSourceEntry = (cena) => ({ ...NO_SOURCE_ENTRY, cena });

function receberTexto(prepared, listaText, textosText, video = VIDEO) {
  const listaFile = path.join(path.dirname(prepared.dir), 'lista.json');
  fs.writeFileSync(listaFile, listaText);
  return run('receber-lista-de-arquivo', prepared.dir, PROJETO, video, listaFile, textosText);
}

const receber = (prepared, lista, textos = {}) => receberTexto(prepared, JSON.stringify({ lista }), JSON.stringify(textos));

const stateOf = ({ dir, video }) => ({ registro: textOf(registroFile(dir)), plano: textOf(planoFile(video)) });

const EXPECTED_ENTRY = {
  tipo: 'imagem',
  fonte: 'wikimedia-commons',
  urls: PHOTO_ENTRY.urls,
  licenca: 'PDM-1.0',
  urlDaLicenca: null,
  textoDaLicenca: PHOTO_ENTRY.textoDaLicenca,
  credito: PHOTO_ENTRY.credito,
  usoComercial: true,
  modificado: false,
};

test('receber-lista-de-arquivo records every found file once, writes the shots it found and turns the nenhum shot into a card', () => {
  const prepared = videoComPlano();
  const photo = ativo(prepared.video, 'cena-1.jpg');
  const clip = ativo(prepared.video, 'cena-2.mp4');
  const lista = [
    foundEntry(1, { busca: 'Vesuvius 1822 engraving' }),
    foundEntry(2, {
      tipo: 'video',
      arquivo: 'ativos/cena-2.mp4',
      fonte: 'internet-archive',
      urls: { pagina: 'https://archive.org/details/ash-cloud', arquivo: 'https://ia800000.us.archive.org/ash-cloud.mp4' },
      modificado: true,
    }),
    noSourceEntry(3),
  ];

  const { code, out } = receber(prepared, lista, { 3: CARD_TEXT });

  assert.equal(code, 0);
  assert.deepEqual(out, {
    received: true,
    projeto: PROJETO,
    video: VIDEO,
    registradas: [
      { cena: 1, id: 'L001', arquivo: `videos/${VIDEO}/ativos/cena-1.jpg`, updated: false },
      { cena: 2, id: 'L002', arquivo: `videos/${VIDEO}/ativos/cena-2.mp4`, updated: false },
    ],
    escritas: [
      { cena: 1, ativo: 'ativos/cena-1.jpg', fonte: 'wikimedia-commons', busca: 'Vesuvius 1822 engraving' },
      { cena: 2, ativo: 'ativos/cena-2.mp4', fonte: 'internet-archive', busca: 'vesuvio 1944' },
    ],
    cartoes: [{ cena: 3, texto: CARD_TEXT, motivo: NO_SOURCE_ENTRY.motivo }],
  });

  const { schemaVersion, entradas } = registroOf(prepared.dir);
  assert.equal(schemaVersion, 1);
  assert.deepEqual(entradas.map(({ registradoEm, ...entrada }) => entrada), [
    {
      id: 'L001',
      hash: sha256(fs.readFileSync(photo)),
      arquivo: `videos/${VIDEO}/ativos/cena-1.jpg`,
      ...EXPECTED_ENTRY,
      colocacoes: [{ video: VIDEO, onde: 'cena 1' }],
    },
    {
      id: 'L002',
      hash: sha256(fs.readFileSync(clip)),
      arquivo: `videos/${VIDEO}/ativos/cena-2.mp4`,
      ...EXPECTED_ENTRY,
      tipo: 'video',
      fonte: 'internet-archive',
      urls: { pagina: 'https://archive.org/details/ash-cloud', arquivo: 'https://ia800000.us.archive.org/ash-cloud.mp4' },
      modificado: true,
      colocacoes: [{ video: VIDEO, onde: 'cena 2' }],
    },
  ]);

  const expected = structuredClone(prepared.plano);
  Object.assign(expected.cenas[0], { ativo: 'ativos/cena-1.jpg', fonte: 'wikimedia-commons', busca: 'Vesuvius 1822 engraving' });
  Object.assign(expected.cenas[1], { ativo: 'ativos/cena-2.mp4', fonte: 'internet-archive' });
  Object.assign(expected.cenas[2], { tipo: 'cartao', texto: CARD_TEXT });
  assert.deepEqual(planoOf(prepared.video), expected);
});

test('a shot searched again that ends with no source becomes a card without the file of its old photo, which the Prova would reject', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-3.jpg');
  assert.equal(receber(prepared, [foundEntry(3)]).out.received, true);
  assert.equal(planoOf(prepared.video).cenas[2].ativo, 'ativos/cena-3.jpg');
  assert.equal(receber(prepared, [noSourceEntry(3)], { 3: CARD_TEXT }).out.received, true);
  const card = planoOf(prepared.video).cenas[2];
  assert.deepEqual([card.tipo, card.texto, 'ativo' in card], ['cartao', CARD_TEXT, false]);

  // A card written by hand that kept the old file loses it when the same answer is received again.
  const plano = planoOf(prepared.video);
  plano.cenas[2].ativo = 'ativos/cena-3.jpg';
  writePlano(prepared.video, plano);
  assert.equal(receber(prepared, [noSourceEntry(3)], { 3: CARD_TEXT }).out.received, true);
  assert.equal('ativo' in planoOf(prepared.video).cenas[2], false);
});

const CLIP = {
  tipo: 'video',
  autor: FILMED.filmadoPor,
  arquivo: 'ativos/cena-2.mp4',
  fonte: 'internet-archive',
  urls: { pagina: 'https://archive.org/details/ash-cloud', arquivo: null },
  modificado: true,
  filmagem: { ...FILMED, registro: 'acontecimento', gravadoEm: 'março de 1944', comprova: 'Vesuvius, March 1944' },
};

function videoComPedidoDeClipe(shot = {}) {
  const prepared = videoComPlano();
  const plano = structuredClone(prepared.plano);
  Object.assign(plano.cenas[1], { midia: 'video', registro: 'ilustracao', pagina: 'https://archive.org/details/planned', ...shot });
  writePlano(prepared.video, plano);
  return { ...prepared, plano };
}

test('a found clip writes what it is and when it was filmed into its shot, and the Registro keeps who filmed it', () => {
  const prepared = videoComPedidoDeClipe();
  ativo(prepared.video, 'cena-2.mp4');

  const { out } = receber(prepared, [foundEntry(2, CLIP)]);

  assert.equal(out.received, true, JSON.stringify(out));
  const { pagina, ...shot } = prepared.plano.cenas[1];
  assert.deepEqual(planoOf(prepared.video).cenas[1], {
    ...shot, ativo: 'ativos/cena-2.mp4', fonte: 'internet-archive', midia: 'video', registro: 'acontecimento', gravadoEm: 'março de 1944',
  });
  const { revisaoPendente, ...kept } = CLIP.filmagem;
  assert.deepEqual(registroOf(prepared.dir).entradas[0].filmagem, kept);
  assert.deepEqual(receber(prepared, [foundEntry(2, CLIP)]).out.escritas, [], 'receiving it again changes nothing');
});

test('a photograph found for a shot that asked for a clip leaves an ordinary photograph shot, and nenhum an ordinary card', () => {
  const prepared = videoComPedidoDeClipe();
  ativo(prepared.video, 'cena-2.jpg');
  receber(prepared, [foundEntry(2)]);
  const { midia, registro, pagina, ...shot } = prepared.plano.cenas[1];
  assert.deepEqual(planoOf(prepared.video).cenas[1], { ...shot, ativo: 'ativos/cena-2.jpg', busca: shot.busca });

  const unfound = videoComPedidoDeClipe();
  assert.equal(receber(unfound, [noSourceEntry(2)], { 2: CARD_TEXT }).out.received, true);
  assert.deepEqual(planoOf(unfound.video).cenas[1], { ...shot, tipo: 'cartao', texto: CARD_TEXT });
});

test('a clip whose description is broken is refused and changes nothing', () => {
  const prepared = videoComPedidoDeClipe();
  ativo(prepared.video, 'cena-2.mp4');
  const before = stateOf(prepared);

  const { out } = receber(prepared, [foundEntry(2, { ...CLIP, filmagem: { ...CLIP.filmagem, filmadoPor: '' } })]);

  assert.deepEqual([out.received, out.reason], [false, 'footage-not-described']);
  assert.match(out.message, /filmadoPor/);
  assert.deepEqual(stateOf(prepared), before);
});

test('a clip somebody else filmed, or whose licence nobody confirmed, is refused though its Lista was concluded', () => {
  for (const [filmagem, reason] of [[{ filmadoPor: 'MPF-MG' }, 'footage-owner-unproven'], [{ revisaoPendente: true }, 'licence-review-pending']]) {
    const prepared = videoComPedidoDeClipe();
    ativo(prepared.video, 'cena-2.mp4');
    const before = stateOf(prepared);

    const { out } = receber(prepared, [foundEntry(2, { ...CLIP, filmagem: { ...CLIP.filmagem, ...filmagem } })]);

    assert.deepEqual([out.received, out.reason], [false, reason]);
    assert.deepEqual(stateOf(prepared), before);
  }
});

test('two ranges concluded side by side never show the same illustration twice: the second one received is refused', () => {
  const prepared = videoComPedidoDeClipe();
  const illustration = { ...CLIP, filmagem: FILMED };
  ativo(prepared.video, 'cena-2.mp4');
  ativo(prepared.video, 'cena-3.mp4', 'another cut of the same footage');
  assert.equal(receber(prepared, [foundEntry(2, illustration)]).out.received, true);

  const { out } = receber(prepared, [foundEntry(3, { ...illustration, arquivo: 'ativos/cena-3.mp4' })]);

  assert.deepEqual([out.received, out.reason], [false, 'clip-already-shown']);
  assert.match(out.message, /cena 2/);
});

test('receiving the same Lista again changes nothing and adds no entry or placement', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-1.jpg');
  const lista = [foundEntry(1), noSourceEntry(3)];
  assert.equal(receber(prepared, lista, { 3: CARD_TEXT }).out.received, true);
  const before = stateOf(prepared);

  const { code, out } = receber(prepared, lista, { 3: CARD_TEXT });

  assert.equal(code, 0);
  assert.deepEqual(out, {
    received: true, projeto: PROJETO, video: VIDEO, registradas: [], escritas: [], cartoes: [],
  });
  assert.deepEqual(stateOf(prepared), before);
  assert.equal(registroOf(prepared.dir).entradas.length, 1);
  assert.deepEqual(registroOf(prepared.dir).entradas[0].colocacoes, [{ video: VIDEO, onde: 'cena 1' }]);
});

test('a file already recorded gets the placement of its shot and no second entry', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-1.jpg');
  const recorded = run('registrar-licenca', prepared.dir, PROJETO, JSON.stringify({
    ...EXPECTED_ENTRY,
    arquivo: `videos/${VIDEO}/ativos/cena-1.jpg`,
    somenteHotlink: false,
    colocacoes: [{ video: VIDEO, onde: 'abertura' }],
  })).out;
  assert.equal(recorded.recorded, true, JSON.stringify(recorded));

  const { out } = receber(prepared, [foundEntry(1)]);

  assert.deepEqual(out.registradas, [{ cena: 1, id: 'L001', arquivo: `videos/${VIDEO}/ativos/cena-1.jpg`, updated: true }]);
  const { entradas } = registroOf(prepared.dir);
  assert.equal(entradas.length, 1);
  assert.deepEqual(entradas[0].colocacoes, [{ video: VIDEO, onde: 'abertura' }, { video: VIDEO, onde: 'cena 1' }]);
});

test('the same file chosen again for another shot of the Vídeo is a placement of its first entry, and the shot points at the first path', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-1.jpg', 'a mesma fotografia');
  ativo(prepared.video, 'cena-2.jpg', 'a mesma fotografia');
  assert.equal(receber(prepared, [foundEntry(1)]).out.received, true);

  const { out } = receber(prepared, [foundEntry(2)]);

  assert.deepEqual(out.registradas, [{ cena: 2, id: 'L001', arquivo: `videos/${VIDEO}/ativos/cena-1.jpg`, updated: true }]);
  assert.deepEqual(out.escritas, [{ cena: 2, ativo: 'ativos/cena-1.jpg', fonte: 'wikimedia-commons', busca: 'vesuvio 1944' }]);
  const { entradas } = registroOf(prepared.dir);
  assert.equal(entradas.length, 1);
  assert.deepEqual(entradas[0].colocacoes, [{ video: VIDEO, onde: 'cena 1' }, { video: VIDEO, onde: 'cena 2' }]);
  assert.equal(planoOf(prepared.video).cenas[1].ativo, 'ativos/cena-1.jpg');
});

test('a file already recorded for another Vídeo under another path is refused, because the shot would have no entry of its own path', () => {
  const prepared = videoComPlano();
  assert.equal(run('novo-video', prepared.dir, PROJETO, 'Herculano').out.created, true);
  const herculano = path.join(projetoDir(prepared.dir, PROJETO), 'videos', 'Herculano');
  ativo(herculano, 'forum.jpg', 'a mesma fotografia');
  const recorded = run('registrar-licenca', prepared.dir, PROJETO, JSON.stringify({
    ...EXPECTED_ENTRY,
    arquivo: 'videos/Herculano/ativos/forum.jpg',
    somenteHotlink: false,
    colocacoes: [{ video: 'Herculano', onde: 'abertura' }],
  })).out;
  assert.equal(recorded.recorded, true, JSON.stringify(recorded));
  ativo(prepared.video, 'cena-1.jpg', 'a mesma fotografia');
  const before = stateOf(prepared);

  const { out } = receber(prepared, [foundEntry(1)]);

  assert.equal(out.received, false);
  assert.equal(out.reason, 'record-differs');
  assert.equal(out.campo, 'arquivo');
  assert.equal(out.cena, 1);
  assert.deepEqual(stateOf(prepared), before);
});

const FOUND_CLEAN = () => foundEntry(1);

const REFUSALS = [
  ['a licence outside the allowed list', () => [FOUND_CLEAN(), foundEntry(2, { licenca: 'Licença própria da galeria' })], {}, 'licence-not-allowed'],
  ['a licence that forbids commercial use', () => [FOUND_CLEAN(), foundEntry(2, { usoComercial: false })], {}, 'non-commercial-licence'],
  ['an address outside the source it names', () => [FOUND_CLEAN(), foundEntry(2, { urls: { pagina: 'https://example.com/foto', arquivo: null } })], {}, 'url-outside-source'],
  ['a file that is not in the Vídeo folder', () => [FOUND_CLEAN(), foundEntry(2, { arquivo: 'ativos/ausente.jpg' })], {}, 'asset-not-found'],
  ['a file written outside the Vídeo folder', () => [FOUND_CLEAN(), foundEntry(2, { arquivo: '../licencas.json' })], {}, 'asset-not-found'],
  ['a file of a kind a shot cannot show', () => [FOUND_CLEAN(), foundEntry(2, { tipo: 'musica' })], {}, 'invalid-request'],
  ['a nenhum shot with no card text', () => [FOUND_CLEAN(), noSourceEntry(3)], {}, 'card-text-missing'],
  ['a nenhum shot with a blank card text', () => [FOUND_CLEAN(), noSourceEntry(3)], { 3: '   ' }, 'card-text-missing'],
  ['a card text that is not text', () => [FOUND_CLEAN(), noSourceEntry(3)], { 3: { texto: CARD_TEXT } }, 'card-text-missing'],
  ['a card text of 9 words', () => [FOUND_CLEAN(), noSourceEntry(3)], { 3: 'Pompeia foi soterrada pelo Vesúvio no ano de setenta' }, 'card-text-too-long'],
  ['a found entry for a shot of the Plano that is an ia shot', () => [FOUND_CLEAN(), foundEntry(5)], {}, 'not-arquivo-shot'],
  ['a found entry for a shot of the Plano that is a card', () => [FOUND_CLEAN(), foundEntry(7)], {}, 'not-arquivo-shot'],
  ['a nenhum entry for an ia shot', () => [FOUND_CLEAN(), noSourceEntry(5)], { 5: CARD_TEXT }, 'not-arquivo-shot'],
  ['a shot the Plano does not have', () => [FOUND_CLEAN(), foundEntry(99)], {}, 'not-arquivo-shot'],
];

for (const [label, listaOf, textos, reason] of REFUSALS) {
  test(`receber-lista-de-arquivo refuses ${label} and leaves the Registro and the Plano as they were`, () => {
    const prepared = videoComPlano();
    for (const name of ['cena-1.jpg', 'cena-2.jpg', 'cena-5.jpg', 'cena-7.jpg', 'cena-99.jpg']) ativo(prepared.video, name);
    const before = stateOf(prepared);

    const { code, out } = receber(prepared, listaOf(), textos);

    assert.equal(code, 0);
    assert.equal(out.received, false);
    assert.equal(out.reason, reason);
    assert.equal(out.projeto, PROJETO);
    assert.equal(out.video, VIDEO);
    assert.deepEqual(stateOf(prepared), before);
  });
}

test('receber-lista-de-arquivo names every refused entry at once, the first one as its reason', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-1.jpg');
  const before = stateOf(prepared);

  const { out } = receber(prepared, [foundEntry(1), foundEntry(2, { arquivo: 'ativos/ausente.jpg' }), noSourceEntry(3), noSourceEntry(5)], { 5: CARD_TEXT });

  assert.equal(out.reason, 'asset-not-found');
  assert.equal(out.cena, 2);
  assert.deepEqual(out.recusas.map(({ cena, reason }) => [cena, reason]), [[2, 'asset-not-found'], [3, 'card-text-missing'], [5, 'not-arquivo-shot']]);
  assert.deepEqual(stateOf(prepared), before);
});

test('a Lista file that is not there is refused with the path that was looked for, not as a malformed Lista', () => {
  const prepared = videoComPlano();

  const { out } = run('receber-lista-de-arquivo', prepared.dir, PROJETO, VIDEO, 'construcao/lista-de-arquivo-1-3.json', '{}');

  assert.equal(out.reason, 'invalid-lista');
  assert.ok(out.message.includes(path.join(prepared.dir, 'construcao', 'lista-de-arquivo-1-3.json')), out.message);
  assert.match(out.message, /no file/);
});

test('a card text of exactly 8 words is accepted, trimmed', () => {
  const prepared = videoComPlano();

  const { out } = receber(prepared, [noSourceEntry(3)], { 3: '  Pompeia foi soterrada pelo Vesúvio no ano setenta  ' });

  assert.deepEqual(out.cartoes.map(({ cena, texto }) => ({ cena, texto })), [{ cena: 3, texto: 'Pompeia foi soterrada pelo Vesúvio no ano setenta' }]);
  assert.equal(planoOf(prepared.video).cenas[2].texto, 'Pompeia foi soterrada pelo Vesúvio no ano setenta');
  assert.equal(textOf(registroFile(prepared.dir)), null);
});

test('a text for a card that already holds another text is refused, because that shot is no longer an arquivo shot', () => {
  const prepared = videoComPlano();
  const lista = [noSourceEntry(3)];
  assert.equal(receber(prepared, lista, { 3: CARD_TEXT }).out.received, true);
  const before = stateOf(prepared);

  const { out } = receber(prepared, lista, { 3: 'Herculano' });

  assert.equal(out.received, false);
  assert.equal(out.reason, 'not-arquivo-shot');
  assert.equal(out.tipo, 'cartao');
  assert.deepEqual(stateOf(prepared), before);
});

test('receber-lista-de-arquivo refuses a result the Narrado validation rejects and names the problems', () => {
  const prepared = videoComPlano();
  ativo(prepared.video, 'cena-1.jpg');
  const plano = structuredClone(prepared.plano);
  delete plano.cenas[8].gatilho;
  writePlano(prepared.video, plano);
  const before = stateOf(prepared);

  const { out } = receber(prepared, [foundEntry(1)]);

  assert.equal(out.received, false);
  assert.equal(out.reason, 'not-ready');
  assert.deepEqual(out.problemas, ['cena 9: needs a gatilho {indice, palavra}: every insert starts on a word of the Narração']);
  assert.deepEqual(stateOf(prepared), before);
});

for (const [label, listaText, textosText, reason] of [
  ['a Lista that is not JSON', 'não é JSON', '{}', 'invalid-lista'],
  ['a Lista with no list of entries', '{"entradas": []}', '{}', 'invalid-lista'],
  ['an entry with no status', '{"lista": [{"cena": 1}]}', '{}', 'invalid-lista'],
  ['a shot answered twice', JSON.stringify({ lista: [noSourceEntry(3), noSourceEntry(3)] }), '{"3": "Pompeia"}', 'invalid-lista'],
  ['a map of card texts that is not an object', JSON.stringify({ lista: [noSourceEntry(3)] }), '["Pompeia"]', 'invalid-textos'],
]) {
  test(`receber-lista-de-arquivo refuses ${label} and writes nothing`, () => {
    const prepared = videoComPlano();
    const before = stateOf(prepared);

    const { out } = receberTexto(prepared, listaText, textosText);

    assert.equal(out.received, false);
    assert.equal(out.reason, reason);
    assert.deepEqual(stateOf(prepared), before);
  });
}

test('receber-lista-de-arquivo refuses a Vídeo that does not exist', () => {
  const prepared = videoComPlano();
  const { out } = receberTexto(prepared, JSON.stringify({ lista: [] }), '{}', 'Herculano');
  assert.equal(out.received, false);
  assert.equal(out.reason, 'unknown-video');
});

test('receber-lista-de-arquivo refuses a Vídeo with no Plano', () => {
  const prepared = videoComPlano();
  fs.rmSync(planoFile(prepared.video));
  const { out } = receber(prepared, []);
  assert.equal(out.received, false);
  assert.equal(out.reason, 'no-plano');
});

const REUSED = [1, 2];
const reusing = (prepared, changes = {}) => {
  const plano = { ...prepared.plano, cenas: prepared.plano.cenas.map((cena, index) => (index === REUSED[1] - 1 ? { ...cena, reaproveitamento: REUSED[0], ...changes } : cena)) };
  writePlano(prepared.video, plano);
  return plano;
};

test('on an approved Plano another picture found for a declared reuse is received, and the check says it is no longer the same one', () => {
  const prepared = videoComPlano();
  reusing(prepared);
  REUSED.forEach((cena) => ativo(prepared.video, `cena-${cena}.jpg`));

  assert.equal(receber(prepared, REUSED.map((cena) => foundEntry(cena))).out.received, true);
  const { out } = run('plano', prepared.dir, PROJETO, VIDEO);
  assert.deepEqual(out.problemas.plano, []);
  assert.deepEqual(out.avisos.filter((aviso) => aviso.startsWith('cena 2:')), ['cena 2: reaproveitamento names shot 1, but the two hold different files']);
});

test('a card keeps nothing of the picture it replaced, and the shot that showed that picture again still gets its own', () => {
  const prepared = videoComPlano();
  reusing(prepared, { mudanca: 'a câmera entra na cratera' });
  ativo(prepared.video, 'cena-2.jpg');

  assert.equal(receber(prepared, [noSourceEntry(1), foundEntry(2)], { 1: CARD_TEXT }).out.received, true);
  assert.equal(planoOf(prepared.video).cenas[1].ativo, 'ativos/cena-2.jpg');

  const other = videoComPlano();
  reusing(other, { mudanca: 'a câmera entra na cratera' });
  assert.equal(receber(other, [noSourceEntry(2)], { 2: CARD_TEXT }).out.received, true);
  const card = planoOf(other.video).cenas[1];
  assert.deepEqual([card.tipo, card.reaproveitamento, card.mudanca], ['cartao', undefined, undefined]);
});

const withLook = (cenas) => {
  const prepared = videoComPlano();
  writePlano(prepared.video, { ...prepared.plano, cenas: prepared.plano.cenas.map((cena, index) => ({ ...cena, funcao: 'situar', ...cenas[index + 1] })) });
  return prepared;
};

test('a shot there to show, drawn as a living photo, still becomes a card when nothing was found: a card states, so its purpose is to explain', () => {
  const prepared = withLook({ 3: { funcao: 'mostrar', tratamento: 'viva' } });
  const { out } = receber(prepared, [noSourceEntry(3)], { 3: CARD_TEXT });
  assert.equal(out.received, true, JSON.stringify(out));
  const { tipo, funcao, ...card } = planoOf(prepared.video).cenas[2];
  assert.deepEqual([tipo, funcao, 'tratamento' in card], ['cartao', 'explicar', false]);
});

test('a card keeps the purpose of its shot when a card can do it', () => {
  const prepared = withLook({ 3: { tratamento: 'limpo' } });
  assert.equal(receber(prepared, [noSourceEntry(3)], { 3: CARD_TEXT }).out.received, true);
  assert.equal(planoOf(prepared.video).cenas[2].funcao, 'situar');
});

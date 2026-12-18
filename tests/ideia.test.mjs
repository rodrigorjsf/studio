import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APOSTA_DELA, APOSTA_DO_ESTUDIO } from '../plugin/estudio/scripts/lib/perfil.mjs';
import {
  canalAprovado, cleanup, estudio, gravadoAprovado, projetoDir, run,
} from './support/narrado.mjs';
import { pluginText, sectionOf } from './support/shipped.mjs';
import {
  APOSTA, documento, ESCOLHA, FONTES, json, NICHO, NO_ORIGEM, perfilComAutonomia, PROJETO, videoEm, videoEmIdeia,
} from './support/tema.mjs';

after(cleanup);

function lerOutliers(text, name = 'outliers.txt') {
  const dir = estudio();
  const file = path.join(path.dirname(dir), name);
  fs.writeFileSync(file, text);
  return run('ler-outliers', dir, file);
}

test('pasted lines of title, channel, views, multiplier and age are read into outliers, views and ages normalised', () => {
  const text = [
    'Pompeia: o último dia | Minutos Finais | 1.2M | 16.5x | 3 months ago',
    'O naufrágio do Andrea Doria | Histórias Sombrias | 850K | 8,2x | há 5 meses',
    'Chernobyl, hora a hora | Canal Cinza | 1.234.567 | 12x | 2 years ago',
  ].join('\n');
  const { code, out } = lerOutliers(text);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    read: true,
    outliers: [
      { linha: 1, titulo: 'Pompeia: o último dia', canal: 'Minutos Finais', visualizacoes: 1200000, multiplicador: 16.5, idade: '3 months ago', idadeDias: 90 },
      { linha: 2, titulo: 'O naufrágio do Andrea Doria', canal: 'Histórias Sombrias', visualizacoes: 850000, multiplicador: 8.2, idade: 'há 5 meses', idadeDias: 150 },
      { linha: 3, titulo: 'Chernobyl, hora a hora', canal: 'Canal Cinza', visualizacoes: 1234567, multiplicador: 12, idade: '2 years ago', idadeDias: 730 },
    ],
    recusadas: [],
  });
});

test('a CSV with a header is read by column name, in English or Portuguese, in any order, with quoted commas and extra columns', () => {
  const english = [
    '﻿Title,Channel,Views,Outlier Score,Published,Subscribers',
    '"Pompeia, o último dia",Minutos Finais,1200000,16.5x,3 months ago,45000',
    'Titanic: a última noite,Histórias Sombrias,"1,234,567",9.8,11 months ago,12000',
  ].join('\r\n');
  assert.deepEqual(lerOutliers(english, 'vidiq.csv').out, {
    read: true,
    outliers: [
      { linha: 2, titulo: 'Pompeia, o último dia', canal: 'Minutos Finais', visualizacoes: 1200000, multiplicador: 16.5, idade: '3 months ago', idadeDias: 90, inscritos: 45000 },
      { linha: 3, titulo: 'Titanic: a última noite', canal: 'Histórias Sombrias', visualizacoes: 1234567, multiplicador: 9.8, idade: '11 months ago', idadeDias: 330, inscritos: 12000 },
    ],
    recusadas: [],
  });

  const portuguese = ['Canal;Título;Idade;Visualizações;Multiplicador', 'Canal Cinza;Chernobyl;há 2 anos;2,5 mi;21x'].join('\n');
  assert.deepEqual(lerOutliers(portuguese, 'vidiq-pt.csv').out.outliers, [
    { linha: 2, titulo: 'Chernobyl', canal: 'Canal Cinza', visualizacoes: 2500000, multiplicador: 21, idade: 'há 2 anos', idadeDias: 730 },
  ]);
});

test('the subscribers column is read by its Portuguese name too, in pasted text with a header, and the size is read as views are', () => {
  const portuguese = ['Canal;Título;Idade;Visualizações;Multiplicador;Inscritos', 'Canal Cinza;Chernobyl;há 2 anos;2,5 mi;21x;1,2 mil'].join('\n');
  assert.deepEqual(lerOutliers(portuguese, 'vidiq-pt.csv').out.outliers, [
    {
      linha: 2, titulo: 'Chernobyl', canal: 'Canal Cinza', visualizacoes: 2500000, multiplicador: 21, idade: 'há 2 anos', idadeDias: 730, inscritos: 1200,
    },
  ]);

  const pasted = [
    'Título | Canal | Visualizações | Multiplicador | Idade | Número de inscritos',
    'Pompeia: o último dia | Minutos Finais | 1.2M | 16.5x | 3 months ago | 45K',
    'O naufrágio do Andrea Doria | Histórias Sombrias | 850K | 8,2x | há 5 meses | 1.234.567 inscritos',
  ].join('\n');
  assert.deepEqual(lerOutliers(pasted).out.outliers.map((o) => [o.titulo, o.inscritos]), [
    ['Pompeia: o último dia', 45000],
    ['O naufrágio do Andrea Doria', 1234567],
  ]);
});

test('a subscribers cell that cannot be read keeps its row without the number, and the answer says which cell and why', () => {
  const csv = [
    'Title,Channel,Views,Outlier Score,Published,Subscribers',
    'Pompeia,Minutos Finais,1M,16.5x,3 months ago,45K',
    'Chernobyl,Canal Cinza,2M,21x,2 years ago,muitos',
    'Titanic,Histórias Sombrias,900K,9x,1 year ago,',
    'Hindenburg,Canal X,700K,7x,1 year ago,0',
  ].join('\n');
  const { code, out } = lerOutliers(csv, 'vidiq.csv');
  assert.equal(code, 0);
  assert.equal(out.read, true);
  assert.deepEqual(out.recusadas, []);
  assert.deepEqual(out.outliers.map((o) => [o.linha, o.titulo, o.inscritos]), [
    [2, 'Pompeia', 45000],
    [3, 'Chernobyl', undefined],
    [4, 'Titanic', undefined],
    [5, 'Hindenburg', undefined],
  ]);
  assert.ok(out.outliers.slice(1).every((o) => !('inscritos' in o)));
  assert.deepEqual(out.avisos.map((a) => [a.linha, a.campo, a.motivo, a.celula]), [
    [3, 'inscritos', 'invalid-subscribers', 'muitos'],
    [4, 'inscritos', 'missing-subscribers', ''],
    [5, 'inscritos', 'invalid-subscribers', '0'],
  ]);
  assert.ok(out.avisos.every((a) => typeof a.mensagem === 'string' && a.mensagem !== ''));
});

test('a file with no subscribers column answers exactly as before, with no warning', () => {
  const { out } = lerOutliers('Title,Channel,Views,Outlier Score,Published\nPompeia,Minutos Finais,1M,16.5x,3 months ago');
  assert.deepEqual(Object.keys(out), ['read', 'outliers', 'recusadas']);
  assert.ok(out.outliers.every((o) => !('inscritos' in o)));
});

test('a malformed row is refused with its line and its reason, and the good rows around it are still read', () => {
  const rows = [
    'Pompeia: o último dia | Minutos Finais | 1.2M | 16.5x | 3 months ago',
    'Sem canal |  | 1M | 5x | 1 year ago',
    ' | Canal X | 1M | 5x | 1 year ago',
    'Views com letras | Canal X | muitas | 5x | 1 year ago',
    'Views zeradas | Canal X | 0 | 5x | 1 year ago',
    'Views ambíguas | Canal X | 12.5 | 5x | 1 year ago',
    'Multiplicador ruim | Canal X | 1M | cinco | 1 year ago',
    'Idade ruim | Canal X | 1M | 5x | ontem',
    'Campos demais | Canal X | 1M | 5x | 1 year ago | extra',
    'Campos de menos | Canal X | 1M',
    '"Aspas abertas | Canal X | 1M | 5x | 1 year ago',
    'O naufrágio do Andrea Doria | Histórias Sombrias | 850K | 8,2x | há 5 meses',
  ];
  const { code, out } = lerOutliers(rows.join('\n'));
  assert.equal(code, 0);
  assert.equal(out.read, true);
  assert.deepEqual(out.outliers.map((o) => [o.linha, o.titulo]), [[1, 'Pompeia: o último dia'], [12, 'O naufrágio do Andrea Doria']]);
  assert.deepEqual(out.recusadas.map((r) => [r.linha, r.motivo, r.texto]), [
    [2, 'missing-channel', rows[1]],
    [3, 'missing-title', rows[2]],
    [4, 'invalid-views', rows[3]],
    [5, 'invalid-views', rows[4]],
    [6, 'invalid-views', rows[5]],
    [7, 'invalid-multiplier', rows[6]],
    [8, 'invalid-age', rows[7]],
    [9, 'wrong-field-count', rows[8]],
    [10, 'wrong-field-count', rows[9]],
    [11, 'invalid-row', rows[10]],
  ]);
  assert.ok(out.recusadas.every((r) => typeof r.mensagem === 'string' && r.mensagem !== ''));
});

test('nothing is read from an empty file, from rows that are all malformed, from a missing file or from a header without every column', () => {
  assert.deepEqual(lerOutliers('\n\n').out, { read: false, reason: 'no-outliers', recusadas: [] });

  const allBad = lerOutliers('Sem views | Canal X | | 5x | 1 year ago').out;
  assert.equal(allBad.read, false);
  assert.equal(allBad.reason, 'no-outliers');
  assert.deepEqual(allBad.recusadas.map((r) => [r.linha, r.motivo]), [[1, 'invalid-views']]);

  const semMultiplicador = lerOutliers('Title,Channel,Views,Published\nPompeia,Minutos Finais,1M,3 months ago').out;
  assert.deepEqual(semMultiplicador, { read: false, reason: 'missing-columns', faltam: ['multiplicador'] });

  const dir = estudio();
  const missing = path.join(path.dirname(dir), 'nao-existe.csv');
  assert.deepEqual(run('ler-outliers', dir, missing).out, { read: false, reason: 'file-not-found', arquivo: missing });
});

test('a publication date is read as an age in days', () => {
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const { out } = lerOutliers(`Title,Channel,Views,Outlier Score,Published\nPompeia,Minutos Finais,1M,5x,${daysAgo(400)}\nDo futuro,Canal X,1M,5x,${daysAgo(-3)}`);
  assert.equal(out.outliers.length, 1);
  assert.equal(out.outliers[0].idade, daysAgo(400));
  assert.ok(out.outliers[0].idadeDias >= 400 && out.outliers[0].idadeDias <= 401);
  assert.deepEqual(out.recusadas.map((r) => [r.linha, r.motivo]), [[3, 'invalid-age']]);
});

function canalComHistorico() {
  const dir = canalAprovado();
  for (const [video, status, tema, foco] of [
    ['Pompeia', 'Entregue', 'A erupção do Vesúvio em Pompeia', 'As últimas 24 horas dos moradores'],
    ['Titanic', 'Roteiro', 'O naufrágio do Titanic', 'O rádio que ninguém ouviu'],
  ]) {
    assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
    assert.equal(run('registrar-video', dir, PROJETO, video, json({ status, tema, foco })).out.recorded, true);
  }
  assert.equal(run('novo-video', dir, PROJETO, 'Sem tema ainda').out.created, true);
  return dir;
}

test('a topic already in the channel history is flagged with the Vídeos that cover it, whatever the accents, case or small words', () => {
  const dir = canalComHistorico();
  const { code, out } = run('conferir-temas', dir, PROJETO, json(['Pompeia', 'o NAUFRÁGIO do titanic', 'Chernobyl', 'Vesúvio e Pompeia']));
  assert.equal(code, 0);
  const pompeia = { video: 'Pompeia', status: 'Entregue', tema: 'A erupção do Vesúvio em Pompeia', foco: 'As últimas 24 horas dos moradores' };
  const titanic = { video: 'Titanic', status: 'Roteiro', tema: 'O naufrágio do Titanic', foco: 'O rádio que ninguém ouviu' };
  assert.deepEqual(out, {
    checked: true,
    projeto: PROJETO,
    temas: [
      { tema: 'Pompeia', repetido: true, em: [pompeia] },
      { tema: 'o NAUFRÁGIO do titanic', repetido: true, em: [titanic] },
      { tema: 'Chernobyl', repetido: false, em: [] },
      { tema: 'Vesúvio e Pompeia', repetido: true, em: [pompeia] },
    ],
  });
});

test('conferir-temas refuses what is not a list of one-line topics, and a Projeto that does not exist', () => {
  const dir = canalComHistorico();
  for (const input of ['not json', '{"tema": "Pompeia"}', '[]', '[""]', '[42]', '["duas\\nlinhas"]']) {
    const out = run('conferir-temas', dir, PROJETO, input).out;
    assert.equal(out.checked, false, input);
    assert.equal(out.reason, 'invalid-input', input);
    assert.equal(typeof out.message, 'string');
  }
  assert.deepEqual(run('conferir-temas', dir, 'Sem Projeto', '["Pompeia"]').out, { checked: false, reason: 'unknown-projeto' });
});

const DENTRO = { nicho: 'dentro', nichoMotivo: 'É uma tragédia do século XX, o nicho do canal.' };
const FORA = { nicho: 'fora', nichoMotivo: 'Renda fixa não é uma tragédia do século XX.' };
const OUTLIER = {
  titulo: 'Pompeia: o último dia', canal: 'Minutos Finais', multiplicador: 16.5, inscritos: 45000,
};
const NO_EVIDENCE = {
  outlier: null, volume: null, concorrencia: null, origem: NO_ORIGEM,
};
const ALL_MISSING = ['outlier', 'volume', 'concorrencia'];

test('the topic Gate records the topic, its angle and its sources, closes the Gate, counts it and moves the Vídeo from Ideia to Pesquisa', () => {
  const dir = videoEmIdeia();
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: 'Pompeia', status: 'Ideia' }]);

  const { code, out } = run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    chosen: true,
    projeto: PROJETO,
    video: 'Pompeia',
    status: 'Pesquisa',
    tema: ESCOLHA.tema,
    foco: ESCOLHA.foco,
    fontes: FONTES,
    ...NICHO,
    aposta: APOSTA,
    ...NO_EVIDENCE,
    validacao: 'sem validação',
    faltam: ALL_MISSING,
    gates: 1,
  });

  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.waiting, []);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Pesquisa');
  assert.match(documento(dir, 'Pompeia'), /^gate:$/m);

  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual(
    [entry.video, entry.status, entry.tema, entry.foco, entry.fontes, entry.nicho, entry.nichoMotivo],
    ['Pompeia', 'Pesquisa', ESCOLHA.tema, ESCOLHA.foco, FONTES, NICHO.nicho, NICHO.nichoMotivo],
  );
});

const DECISAO = 'Escolhi Pompeia (outlier 16,5x); a alternativa era o naufrágio do Andrea Doria.';
const aprovarTema = (dir, escolha) => run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha, decisao: DECISAO })).out;

test('with Autonomia alta the Diretor picks the recommended topic, and the record says what he chose and the alternative', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  assert.equal(run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: ESCOLHA })).out.reason, 'invalid-input');
  const out = aprovarTema(dir, ESCOLHA);
  assert.equal(out.approved, true, json(out));
  assert.equal(out.status, 'Pesquisa');
  assert.equal(out.automatica, true);
  const [aprovacao] = run('estado', dir).out.projetos[0].videos[0].aprovacoesAutomaticas;
  assert.deepEqual([aprovacao.gate, aprovacao.decisao], ['tema', DECISAO]);
});

function assertTopicStaysHers(dir, expectedReason) {
  const before = documento(dir, 'Pompeia');
  const out = aprovarTema(dir, { ...ESCOLHA, ...DENTRO });
  assert.deepEqual([out.approved, out.reason, out.projeto, out.video], [false, expectedReason, PROJETO, 'Pompeia'], json(out));
  assert.equal(documento(dir, 'Pompeia'), before);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  assert.deepEqual(videoEm(dir, 'Pompeia').aprovacoesAutomaticas, []);
}

for (const [name, aposta] of [['no option in the Perfil', null], ['the option saying the Aposta is hers', APOSTA_DELA]]) {
  test(`with Autonomia alta and ${name} the automatic approval of the topic is refused with a reason of its own, and the Vídeo stays in Ideia`, () => {
    const dir = videoEmIdeia();
    perfilComAutonomia(dir, 'alta', aposta);
    assertTopicStaysHers(dir, 'aposta-is-hers');
    const hers = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, ...DENTRO })).out;
    assert.deepEqual([hers.chosen, hers.status], [true, 'Pesquisa']);
  });
}

test('with Autonomia alta and the option turned off the topic is approved, recorded and listed among the automatic decisions', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const out = aprovarTema(dir, { ...ESCOLHA, ...DENTRO });
  assert.deepEqual([out.approved, out.status, out.automatica, out.aprovacoesAutomaticas], [true, 'Pesquisa', true, 1]);
  const { aprovacoesAutomaticas } = videoEm(dir, 'Pompeia');
  assert.deepEqual(aprovacoesAutomaticas.map(({ gate, autonomia, decisao }) => [gate, autonomia, decisao]), [['tema', 'alta', DECISAO]]);
});

test('with Autonomia alta the option is read when the topic is approved: turning it on again hands the next topic back to her', () => {
  const dir = videoEmIdeia();
  videoEmIdeia('Titanic', dir);
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  assert.equal(aprovarTema(dir, { ...ESCOLHA, ...DENTRO }).approved, true);
  perfilComAutonomia(dir, 'alta', APOSTA_DELA);
  const titanic = run('aprovar-automatico', dir, PROJETO, 'Titanic', 'tema', json({ escolha: { ...ESCOLHA, ...DENTRO, tema: 'O naufrágio do Titanic' }, decisao: DECISAO })).out;
  assert.deepEqual([titanic.approved, titanic.reason], [false, 'aposta-is-hers']);
  assert.equal(videoEm(dir, 'Titanic').status, 'Ideia');
});

test('with Autonomia alta an option that is not one of the two leaves the topic to her', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', 'talvez');
  assertTopicStaysHers(dir, 'aposta-is-hers');
});

for (const autonomia of ['baixa', 'média']) {
  for (const aposta of [null, APOSTA_DELA, APOSTA_DO_ESTUDIO]) {
    test(`with Autonomia ${autonomia} the topic is not eligible whatever the option says (${aposta ?? 'none'}), as before`, () => {
      const dir = videoEmIdeia();
      perfilComAutonomia(dir, autonomia, aposta);
      assertTopicStaysHers(dir, 'not-eligible');
    });
  }
}

test('with Autonomia alta a topic inside the niche is approved automatically and its class is kept', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const out = aprovarTema(dir, { ...ESCOLHA, ...DENTRO });
  assert.deepEqual([out.approved, out.status, out.nicho], [true, 'Pesquisa', 'dentro']);
  assert.equal(run('historico', dir, PROJETO).out.videos[0].nicho, 'dentro');
});

test('with Autonomia alta a topic outside the niche is refused with and without a confirmation in the request, and the Vídeo stays in Ideia', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const before = documento(dir, 'Pompeia');
  const fora = { ...ESCOLHA, ...FORA };

  for (const escolha of [fora, { ...fora, nichoConfirmado: true }]) {
    const out = aprovarTema(dir, escolha);
    assert.deepEqual([out.approved, out.reason, out.projeto, out.video], [false, 'outside-niche', PROJETO, 'Pompeia'], json(escolha));
    assert.equal(documento(dir, 'Pompeia'), before);
    assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  }
  assert.deepEqual(videoEm(dir, 'Pompeia').aprovacoesAutomaticas, []);

  const hers = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...fora, nichoConfirmado: true })).out;
  assert.deepEqual([hers.chosen, hers.status], [true, 'Pesquisa']);
});

test('the topic Gate refuses a choice that is badly formed or has too few sources, and changes nothing', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  const withFontes = (fontes) => json({ ...ESCOLHA, fontes });
  for (const [input, reason] of [
    ['not json', 'invalid-input'],
    ['["Pompeia"]', 'invalid-input'],
    [json({ ...ESCOLHA, tema: '' }), 'invalid-input'],
    [json({ ...ESCOLHA, foco: 'duas\nlinhas' }), 'invalid-input'],
    [json({ tema: ESCOLHA.tema, fontes: FONTES }), 'invalid-input'],
    [json({ ...ESCOLHA, fontes: 'https://arquivo.example.org/cartas/plinio-a-tacito' }), 'invalid-input'],
    [json({ ...ESCOLHA, status: 'Planejamento' }), 'invalid-input'],
    [json({ ...ESCOLHA, mesmoAssim: 'sim' }), 'invalid-input'],
    [withFontes([]), 'not-documented'],
    [withFontes([FONTES[0]]), 'not-documented'],
    [withFontes([FONTES[0], 'a mesma carta: https://arquivo.example.org/cartas/plinio-a-tacito']), 'not-documented'],
    [withFontes([FONTES[0], 'Plínio, Cartas VI.16 (sem endereço)']), 'not-documented'],
  ]) {
    const out = run('escolher-tema', dir, PROJETO, 'Pompeia', input).out;
    assert.equal(out.chosen, false, input);
    assert.equal(out.reason, reason, input);
    assert.equal(typeof out.message, 'string', input);
  }
  assert.equal(documento(dir, 'Pompeia'), before);
});

test('the topic Gate refuses a topic with no niche class, an unknown class or no reason, and changes nothing', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  const { nicho, nichoMotivo, ...semNicho } = ESCOLHA;
  for (const [input, field] of [
    [json({ ...semNicho, nichoMotivo }), 'nicho'],
    [json({ ...semNicho }), 'nicho'],
    [json({ ...ESCOLHA, nicho: 'perto' }), 'nicho'],
    [json({ ...ESCOLHA, nicho: 'Dentro' }), 'nicho'],
    [json({ ...ESCOLHA, nicho: 7 }), 'nicho'],
    [json({ ...semNicho, nicho }), 'nichoMotivo'],
    [json({ ...ESCOLHA, nichoMotivo: '' }), 'nichoMotivo'],
    [json({ ...ESCOLHA, nichoMotivo: 'duas\nlinhas' }), 'nichoMotivo'],
    [json({ ...ESCOLHA, nichoConfirmado: 'sim' }), 'nichoConfirmado'],
  ]) {
    const out = run('escolher-tema', dir, PROJETO, 'Pompeia', input).out;
    assert.equal(out.chosen, false, input);
    assert.equal(out.reason, 'invalid-input', input);
    assert.ok(out.message.includes(field), `${input}: ${out.message}`);
  }
  assert.equal(documento(dir, 'Pompeia'), before);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
});

test('a topic inside the niche is chosen with no confirmation, and its class and reason are kept in the history', () => {
  const dir = videoEmIdeia();
  const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, ...DENTRO })).out;
  assert.deepEqual([out.chosen, out.nicho, out.nichoMotivo], [true, DENTRO.nicho, DENTRO.nichoMotivo]);
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual([entry.nicho, entry.nichoMotivo], [DENTRO.nicho, DENTRO.nichoMotivo]);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a topic outside the niche is refused with a reason of its own until she confirms it', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  const fora = { ...ESCOLHA, ...FORA };

  for (const input of [fora, { ...fora, nichoConfirmado: false }]) {
    const refused = run('escolher-tema', dir, PROJETO, 'Pompeia', json(input)).out;
    assert.deepEqual(
      [refused.chosen, refused.reason, refused.projeto, refused.video, refused.nichoMotivo],
      [false, 'outside-niche', PROJETO, 'Pompeia', FORA.nichoMotivo],
    );
    assert.equal(typeof refused.message, 'string');
    assert.equal(documento(dir, 'Pompeia'), before);
    assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  }

  const accepted = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...fora, nichoConfirmado: true })).out;
  assert.deepEqual([accepted.chosen, accepted.status, accepted.nicho, accepted.nichoMotivo], [true, 'Pesquisa', 'fora', FORA.nichoMotivo]);
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual([entry.nicho, entry.nichoMotivo], ['fora', FORA.nichoMotivo]);
});

test('a topic both covered and outside the niche needs both confirmations, and either one alone is refused', () => {
  const dir = canalComHistorico();
  const titanicFora = {
    tema: 'O naufrágio do Titanic', foco: 'O preço da passagem como renda fixa', fontes: FONTES, ...FORA, aposta: APOSTA,
  };
  const attempt = (extra) => run('escolher-tema', dir, PROJETO, 'Sem tema ainda', json({ ...titanicFora, ...extra })).out;

  assert.equal(attempt({}).reason, 'topic-covered');
  const coveredConfirmedOnly = attempt({ mesmoAssim: true });
  assert.deepEqual([coveredConfirmedOnly.chosen, coveredConfirmedOnly.reason], [false, 'outside-niche']);
  const nicheConfirmedOnly = attempt({ nichoConfirmado: true });
  assert.deepEqual([nicheConfirmedOnly.chosen, nicheConfirmedOnly.reason], [false, 'topic-covered']);
  assert.equal(videoEm(dir, 'Sem tema ainda').status, 'Ideia');

  const both = attempt({ mesmoAssim: true, nichoConfirmado: true });
  assert.deepEqual([both.chosen, both.status, both.nicho], [true, 'Pesquisa', 'fora']);
});

test('a topic with no evidence is chosen, and the answer calls it sem validação and says all three pieces are missing', () => {
  const dir = videoEmIdeia();
  const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA)).out;
  assert.deepEqual(
    [out.chosen, out.outlier, out.volume, out.concorrencia, out.validacao, out.faltam],
    [true, null, null, null, 'sem validação', ALL_MISSING],
  );
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual(
    [entry.outlier, entry.volume, entry.concorrencia, entry.validacao, entry.faltam],
    [null, null, null, 'sem validação', ALL_MISSING],
  );
});

for (const [name, evidence, validacao, faltam] of [
  ['the outlier alone', { outlier: OUTLIER }, 'parcial', ['volume', 'concorrencia']],
  ['the volume alone', { volume: 12000 }, 'parcial', ['outlier', 'concorrencia']],
  ['the competition alone', { concorrencia: 35 }, 'parcial', ['outlier', 'volume']],
  ['the outlier and the volume', { outlier: OUTLIER, volume: 12000 }, 'parcial', ['concorrencia']],
  ['the volume and the competition', { volume: 0, concorrencia: 0 }, 'parcial', ['outlier']],
  ['the outlier, the volume and the competition', { outlier: OUTLIER, volume: 12000, concorrencia: 35 }, 'validado', []],
]) {
  test(`${name} make a topic ${validacao}, the answer names what is missing and the history keeps both`, () => {
    const dir = videoEmIdeia();
    const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, ...evidence })).out;
    const expected = { ...NO_EVIDENCE, ...evidence };
    assert.deepEqual(
      [out.chosen, out.validacao, out.faltam, out.outlier, out.volume, out.concorrencia],
      [true, validacao, faltam, expected.outlier && { ...OUTLIER }, expected.volume, expected.concorrencia],
    );
    const [entry] = run('historico', dir, PROJETO).out.videos;
    assert.deepEqual(
      [entry.validacao, entry.faltam, entry.outlier, entry.volume, entry.concorrencia],
      [validacao, faltam, expected.outlier && { ...OUTLIER }, expected.volume, expected.concorrencia],
    );
    assert.deepEqual(run('estado', dir).out.errors, []);
  });
}

test('the source outlier keeps its channel size when it is known and reads it as null when it is not', () => {
  const dir = videoEmIdeia();
  const { inscritos, ...semInscritos } = OUTLIER;
  const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, outlier: semInscritos })).out;
  assert.deepEqual(out.outlier, { ...semInscritos, inscritos: null });
  assert.deepEqual(run('historico', dir, PROJETO).out.videos[0].outlier, { ...semInscritos, inscritos: null });
  assert.equal(out.validacao, 'parcial');
});

test('a Validação do tema is never an input: the command refuses it by name, whatever the level, and changes nothing', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  for (const validacao of ['validado', 'parcial', 'sem validação', 7, null]) {
    const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, outlier: OUTLIER, validacao })).out;
    assert.equal(out.chosen, false, json(validacao));
    assert.equal(out.reason, 'invalid-input', json(validacao));
    assert.match(out.message, /^validacao is derived by the command/, out.message);
  }
  assert.equal(documento(dir, 'Pompeia'), before);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
});

const BAD_EVIDENCE = [
  ['a volume that is not a number', { volume: 'alto' }, 'volume'],
  ['a volume that is not whole', { volume: 1200.5 }, 'volume'],
  ['a negative volume', { volume: -1 }, 'volume'],
  ['a null volume', { volume: null }, 'volume'],
  ['a competition above 100', { concorrencia: 101 }, 'concorrencia'],
  ['a negative competition', { concorrencia: -3 }, 'concorrencia'],
  ['a competition that is a word', { concorrencia: 'baixa' }, 'concorrencia'],
  ['an outlier that is not an object', { outlier: 'Pompeia, 16.5x' }, 'outlier'],
  ['an outlier with no title', { outlier: { canal: OUTLIER.canal, multiplicador: 16.5 } }, 'outlier.titulo'],
  ['an outlier with a title on two lines', { outlier: { ...OUTLIER, titulo: 'duas\nlinhas' } }, 'outlier.titulo'],
  ['an outlier with no channel', { outlier: { titulo: OUTLIER.titulo, multiplicador: 16.5 } }, 'outlier.canal'],
  ['an outlier with no multiplier', { outlier: { titulo: OUTLIER.titulo, canal: OUTLIER.canal } }, 'outlier.multiplicador'],
  ['an outlier with a multiplier of zero', { outlier: { ...OUTLIER, multiplicador: 0 } }, 'outlier.multiplicador'],
  ['an outlier with a multiplier written as text', { outlier: { ...OUTLIER, multiplicador: '16.5x' } }, 'outlier.multiplicador'],
  ['an outlier whose subscribers are not whole', { outlier: { ...OUTLIER, inscritos: 45.5 } }, 'outlier.inscritos'],
  ['an outlier whose subscribers are a word', { outlier: { ...OUTLIER, inscritos: 'muitos' } }, 'outlier.inscritos'],
  ['an outlier whose subscribers are zero', { outlier: { ...OUTLIER, inscritos: 0 } }, 'outlier.inscritos'],
  ['an outlier with a field of its own that is not one of the four', { outlier: { ...OUTLIER, visualizacoes: 1200000 } }, 'outlier.visualizacoes'],
];

for (const [name, evidence, field] of BAD_EVIDENCE) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    const before = documento(dir, 'Pompeia');
    const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, ...evidence })).out;
    assert.equal(out.chosen, false, json(evidence));
    assert.equal(out.reason, 'invalid-input', json(evidence));
    assert.ok(out.message.includes(field), `${field}: ${out.message}`);
    assert.equal(documento(dir, 'Pompeia'), before);
    assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  });
}

test('a Vídeo sent back to Ideia that chooses again with less evidence keeps none of the earlier evidence', () => {
  const dir = videoEmIdeia();
  assert.equal(run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, outlier: OUTLIER, volume: 12000, concorrencia: 35 })).out.validacao, 'validado');
  run('registrar-video', dir, PROJETO, 'Pompeia', json({ status: 'Ideia' }));
  const out = run('escolher-tema', dir, PROJETO, 'Pompeia', json({ ...ESCOLHA, volume: 800 })).out;
  assert.deepEqual([out.validacao, out.faltam, out.outlier, out.volume, out.concorrencia], ['parcial', ['outlier', 'concorrencia'], null, 800, null]);
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual([entry.validacao, entry.outlier, entry.volume, entry.concorrencia], ['parcial', null, 800, null]);
});

test('with Autonomia alta the Diretor chooses a topic with no validation at all, and one with evidence keeps it', () => {
  const dir = videoEmIdeia();
  perfilComAutonomia(dir, 'alta', APOSTA_DO_ESTUDIO);
  const semValidacao = aprovarTema(dir, { ...ESCOLHA, ...DENTRO });
  assert.deepEqual([semValidacao.approved, semValidacao.status, semValidacao.validacao], [true, 'Pesquisa', 'sem validação']);

  const outro = videoEmIdeia('Titanic', dir);
  const validado = run('aprovar-automatico', dir, PROJETO, 'Titanic', 'tema', json({
    escolha: {
      ...ESCOLHA, ...DENTRO, tema: 'O naufrágio do Titanic', outlier: OUTLIER, volume: 12000, concorrencia: 35,
    },
    decisao: DECISAO,
  })).out;
  assert.deepEqual([validado.approved, validado.validacao, validado.faltam], [true, 'validado', []]);
  assert.equal(run('historico', outro, PROJETO).out.videos.find((v) => v.video === 'Titanic').volume, 12000);
});

test('the topic Gate refuses a Vídeo that is not in Ideia, one that does not exist and one of a Gravado Projeto', () => {
  const dir = videoEmIdeia();
  run('registrar-video', dir, PROJETO, 'Pompeia', json({ status: 'Pesquisa' }));
  assert.deepEqual(run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA)).out, {
    chosen: false, reason: 'not-ideia', projeto: PROJETO, video: 'Pompeia', status: 'Pesquisa',
  });
  assert.match(documento(dir, 'Pompeia'), /^status: Pesquisa$/m);
  assert.deepEqual(run('escolher-tema', dir, PROJETO, 'Inexistente', json(ESCOLHA)).out, { chosen: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(run('escolher-tema', dir, 'Sem Projeto', 'Pompeia', json(ESCOLHA)).out, { chosen: false, reason: 'unknown-projeto' });

  gravadoAprovado(dir);
  const gravado = path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida');
  fs.mkdirSync(gravado, { recursive: true });
  fs.writeFileSync(path.join(gravado, 'video.md'), '---\nstatus: Briefing\nnivel: 1\n---\n# Dica rápida\n');
  const out = run('escolher-tema', dir, 'Minha Empresa', 'Dica rápida', json(ESCOLHA)).out;
  assert.deepEqual([out.chosen, out.reason, out.status], [false, 'not-ideia', 'Briefing']);
});

test('a topic the channel already covered is refused with the Vídeos that cover it, unless she insists', () => {
  const dir = canalComHistorico();
  const titanic = { tema: 'O naufrágio do Titanic', foco: 'A orquestra que continuou tocando', fontes: FONTES, ...NICHO, aposta: APOSTA };

  const refused = run('escolher-tema', dir, PROJETO, 'Sem tema ainda', json(titanic)).out;
  assert.deepEqual(refused, {
    chosen: false,
    reason: 'topic-covered',
    projeto: PROJETO,
    video: 'Sem tema ainda',
    repetidos: [{ video: 'Titanic', status: 'Roteiro', tema: 'O naufrágio do Titanic', foco: 'O rádio que ninguém ouviu' }],
  });
  assert.equal(videoEm(dir, 'Sem tema ainda').status, 'Ideia');

  const insisted = run('escolher-tema', dir, PROJETO, 'Sem tema ainda', json({ ...titanic, mesmoAssim: true })).out;
  assert.equal(insisted.chosen, true);
  assert.equal(insisted.tema, titanic.tema);
  assert.equal(videoEm(dir, 'Sem tema ainda').status, 'Pesquisa');
});

test('the topic Gate does not choose while the history of the channel cannot be read', () => {
  const dir = canalComHistorico();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'videos', 'Titanic', 'video.md'), '# sem frontmatter\n');
  const before = documento(dir, 'Sem tema ainda');
  const out = run('escolher-tema', dir, PROJETO, 'Sem tema ainda', json({ ...ESCOLHA, tema: 'Chernobyl' })).out;
  assert.deepEqual([out.chosen, out.reason, out.video], [false, 'invalid-document', 'Titanic']);
  assert.equal(documento(dir, 'Sem tema ainda'), before);
});

test('a Vídeo sent back to Ideia can choose its own earlier topic again', () => {
  const dir = canalComHistorico();
  run('registrar-video', dir, PROJETO, 'Titanic', json({ status: 'Ideia' }));
  const out = run('escolher-tema', dir, PROJETO, 'Titanic', json({ tema: 'O naufrágio do Titanic', foco: 'O rádio que ninguém ouviu', fontes: FONTES, ...NICHO, aposta: APOSTA })).out;
  assert.equal(out.chosen, true);
  assert.equal(out.status, 'Pesquisa');
});

for (const autonomia of ['baixa', 'média']) {
  test(`with Autonomia ${autonomia} the topic Gate stays hers, whatever the niche class`, () => {
    const dir = videoEmIdeia();
    perfilComAutonomia(dir, autonomia);
    for (const nicho of [DENTRO, NICHO]) {
      const out = aprovarTema(dir, { ...ESCOLHA, ...nicho });
      assert.equal(out.approved, false);
      assert.equal(out.reason, 'not-eligible');
      assert.match(documento(dir, 'Pompeia'), /^status: Ideia$/m);
    }
  });
}

test('the novo-video skill names the commands of the Ideia stage, and the entry skill sends a Vídeo in Ideia there', () => {
  const ideia = ideiaSection();
  const usage = run('sem-comando', estudio()).out.error;
  for (const command of ['ler-outliers', 'conferir-temas', 'escolher-tema']) {
    assert.ok(ideia.includes(`estudio.mjs" ${command} `), `the Ideia section never runs ${command}`);
    assert.ok(usage.includes(`${command} `), `the CLI does not offer ${command}`);
  }
  assert.ok(pluginText('skills', 'estudio', 'SKILL.md').includes('novo-video/SKILL.md#ideia-the-outliers-and-the-topic'));
});

test('the Ideia section reads the Print, then counts her confirmation of what was read, before the brainstorm checks the history and the Gate runs', () => {
  const ideia = ideiaSection();
  const positions = ['Print', 'ler-outliers', '"somar": {"perguntas": 1}', 'conferir-temas', 'escolher-tema'].map((needle) => ideia.indexOf(needle));
  assert.ok(positions.every((position) => position >= 0), `a step is missing from the Ideia section: ${positions}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});

const ideiaSection = () => sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Ideia: the outliers and the topic');

test('the Ideia section reads the subscribers, asks for the volume and the competition and confirms them with her before escolher-tema takes them', () => {
  const ideia = ideiaSection();
  for (const word of ['inscritos', 'Inscritos', 'Subscribers', 'avisos', 'volume', 'concorrencia', 'source outlier']) {
    assert.ok(ideia.includes(word), `the Ideia section never names ${word}`);
  }
  const checkHistory = ideia.indexOf('estudio.mjs" conferir-temas');
  const askDemand = ideia.indexOf('search volume');
  const choose = ideia.indexOf('estudio.mjs" escolher-tema');
  assert.ok(checkHistory >= 0 && checkHistory < askDemand && askDemand < choose, `the demand step is out of order: ${[checkHistory, askDemand, choose]}`);
  assert.ok(ideia.slice(askDemand, choose).includes('"somar": {"perguntas": 1}'), 'the demand she pasted is not confirmed and counted before the Gate');
});

test('the Ideia section shows the level, what is missing and the outlier with its channel size, derives no level itself and never promises views', () => {
  const ideia = ideiaSection();
  for (const word of ['validado', 'parcial', 'sem validação', 'faltam', 'validacao', 'promise of views']) {
    assert.ok(ideia.includes(word), `the Ideia section never names ${word}`);
  }
  assert.ok(ideia.includes('refuses `validacao` as an input'));
});


test('the Ideia section and the Autonomia reference name the niche class, the confirmation and the refusal that keeps the topic hers', () => {
  const ideia = ideiaSection();
  const autonomia = pluginText('skills', 'estudio', 'references', 'autonomia.md');
  for (const [name, text] of [['the Ideia section', ideia], ['the Autonomia reference', autonomia]]) {
    for (const word of ['nicho', 'nichoMotivo', 'nichoConfirmado', 'outside-niche', 'dentro', 'borda', 'fora']) {
      assert.ok(text.includes(word), `${name} never names ${word}`);
    }
  }
});

test('the Ideia section, the Autonomia reference, the Perfil skill and the entry skill name the Aposta option, its two answers and the refusal that keeps the topic hers', () => {
  const texts = {
    'the Ideia section': ideiaSection(),
    'the Autonomia reference': pluginText('skills', 'estudio', 'references', 'autonomia.md'),
    'the Perfil skill': pluginText('skills', 'perfil', 'SKILL.md'),
    'the entry skill': pluginText('skills', 'estudio', 'SKILL.md'),
  };
  const named = {
    'the Ideia section': ['aposta-is-hers', 'perfil.aposta'],
    'the Autonomia reference': ['aposta-is-hers', '`aposta`', 'minha', 'do estúdio'],
    'the Perfil skill': ['`aposta`', 'minha', 'do estúdio', 'alta'],
    'the entry skill': ['`aposta`', 'minha', 'do estúdio'],
  };
  for (const [name, words] of Object.entries(named)) {
    for (const word of words) assert.ok(texts[name].includes(word), `${name} never names ${word}`);
  }
});

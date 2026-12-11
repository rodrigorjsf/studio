import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, estudio, gravadoAprovado, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const json = (value) => JSON.stringify(value);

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
      { linha: 2, titulo: 'Pompeia, o último dia', canal: 'Minutos Finais', visualizacoes: 1200000, multiplicador: 16.5, idade: '3 months ago', idadeDias: 90 },
      { linha: 3, titulo: 'Titanic: a última noite', canal: 'Histórias Sombrias', visualizacoes: 1234567, multiplicador: 9.8, idade: '11 months ago', idadeDias: 330 },
    ],
    recusadas: [],
  });

  const portuguese = ['Canal;Título;Idade;Visualizações;Multiplicador', 'Canal Cinza;Chernobyl;há 2 anos;2,5 mi;21x'].join('\n');
  assert.deepEqual(lerOutliers(portuguese, 'vidiq-pt.csv').out.outliers, [
    { linha: 2, titulo: 'Chernobyl', canal: 'Canal Cinza', visualizacoes: 2500000, multiplicador: 21, idade: 'há 2 anos', idadeDias: 730 },
  ]);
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

const FONTES = [
  'https://arquivo.example.org/cartas/plinio-a-tacito Carta de Plínio, o Jovem, a Tácito',
  'Museu Arqueológico, Pompeia: a última manhã, https://museu.example.net/pompeia/ultima-manha',
];
const ESCOLHA = { tema: 'A erupção do Vesúvio em Pompeia', foco: 'As últimas 24 horas dos moradores', fontes: FONTES };

const documento = (dir, video) => fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'videos', video, 'video.md'), 'utf8');
const videoEm = (dir, video) => run('estado', dir).out.projetos.find((p) => p.id === PROJETO).videos.find((v) => v.id === video);

function videoEmIdeia(video = 'Pompeia', dir = canalAprovado()) {
  assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  return dir;
}

test('the topic Gate records the topic, its angle and its sources, closes the Gate, counts it and moves the Vídeo from Ideia to Pesquisa', () => {
  const dir = videoEmIdeia();
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: 'Pompeia', status: 'Ideia' }]);

  const { code, out } = run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    chosen: true, projeto: PROJETO, video: 'Pompeia', status: 'Pesquisa', tema: ESCOLHA.tema, foco: ESCOLHA.foco, fontes: FONTES, gates: 1,
  });

  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.waiting, []);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Pesquisa');
  assert.match(documento(dir, 'Pompeia'), /^gate:$/m);

  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual([entry.video, entry.status, entry.tema, entry.foco, entry.fontes], ['Pompeia', 'Pesquisa', ESCOLHA.tema, ESCOLHA.foco, FONTES]);
});

test('with Autonomia alta the Diretor picks the recommended topic, and the record says what he chose and the alternative', () => {
  const dir = videoEmIdeia();
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, 'autonomia: alta'));
  const decisao = 'Escolhi Pompeia (outlier 16,5x); a alternativa era o naufrágio do Andrea Doria.';
  assert.equal(run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: ESCOLHA })).out.reason, 'invalid-input');
  const { out } = run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: ESCOLHA, decisao }));
  assert.equal(out.approved, true, json(out));
  assert.equal(out.status, 'Pesquisa');
  assert.equal(out.automatica, true);
  const [aprovacao] = run('estado', dir).out.projetos[0].videos[0].aprovacoesAutomaticas;
  assert.deepEqual([aprovacao.gate, aprovacao.decisao], ['tema', decisao]);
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
  const titanic = { tema: 'O naufrágio do Titanic', foco: 'A orquestra que continuou tocando', fontes: FONTES };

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
  const out = run('escolher-tema', dir, PROJETO, 'Titanic', json({ tema: 'O naufrágio do Titanic', foco: 'O rádio que ninguém ouviu', fontes: FONTES })).out;
  assert.equal(out.chosen, true);
  assert.equal(out.status, 'Pesquisa');
});

test('with Autonomia média the topic Gate stays hers', () => {
  const dir = videoEmIdeia();
  const decisao = 'Escolhi Pompeia; a alternativa era o Andrea Doria.';
  const out = run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: ESCOLHA, decisao })).out;
  assert.equal(out.approved, false);
  assert.equal(out.reason, 'not-eligible');
  assert.match(documento(dir, 'Pompeia'), /^status: Ideia$/m);
});

const skillText = (name) => fs.readFileSync(path.join(pluginRoot, 'skills', name, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');

test('the novo-video skill names the commands of the Ideia stage, and the entry skill sends a Vídeo in Ideia there', () => {
  const ideia = skillText('novo-video').split('### Ideia: the outliers and the topic\n')[1]?.split('\n### ')[0] ?? '';
  const usage = run('sem-comando', estudio()).out.error;
  for (const command of ['ler-outliers', 'conferir-temas', 'escolher-tema']) {
    assert.ok(ideia.includes(`estudio.mjs" ${command} `), `the Ideia section never runs ${command}`);
    assert.ok(usage.includes(`${command} `), `the CLI does not offer ${command}`);
  }
  assert.ok(skillText('estudio').includes('novo-video/SKILL.md#ideia-the-outliers-and-the-topic'));
});

test('the Ideia section reads the Print, then counts her confirmation of what was read, before the brainstorm checks the history and the Gate runs', () => {
  const ideia = skillText('novo-video').split('### Ideia: the outliers and the topic\n')[1]?.split('\n### ')[0] ?? '';
  const positions = ['Print', 'ler-outliers', '"somar": {"perguntas": 1}', 'conferir-temas', 'escolher-tema'].map((needle) => ideia.indexOf(needle));
  assert.ok(positions.every((position) => position >= 0), `a step is missing from the Ideia section: ${positions}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, gravadoAprovado, run } from './support/narrado.mjs';
import {
  BEATS, CLAIMS, FIRST_SECONDARY, MINIATURAS, PRIMARY_SOURCE, PROJETO, REQUEST,
  folha, roteiroDe, videoParaEmbalar, writeDossie, writeFile,
} from './support/folha.mjs';

after(cleanup);

const SHEET = 'entrega/folha-de-publicacao.md';
const sheetOf = (video) => path.join(video, ...SHEET.split('/'));
const reasonOf = (dir, request = REQUEST) => folha(dir, request).out.reason;

const SOURCE_LINES = [
  '- Carta de Plínio a Tácito (Arquivo Nacional, 106) https://arquivo.example.org/cartas/plinio-a-tacito',
  '- O Vesúvio em 79 (Revista de História, 2019-05) https://jornal.example.com/vesuvio',
  '- Pompeia, a cidade soterrada (Universidade de Nápoles, 2015) https://universidade.example.edu/pompeia',
];

test('the sheet holds three titles and a description with the summary, the Dossiê sources, the credits block and the chapters', () => {
  const { dir, video } = videoParaEmbalar();
  const { code, out } = folha(dir);

  assert.equal(code, 0);
  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.titulos, REQUEST.titulos);
  assert.equal(out.descricao, [
    REQUEST.resumo,
    ['Fontes', ...SOURCE_LINES].join('\n'),
    ['Créditos', '- Imagem 1, domínio público'].join('\n'),
    ['Capítulos', '0:00 A manhã do desastre', '0:15 As últimas horas', '0:40 O que restou'].join('\n'),
  ].join('\n\n'));
  assert.equal(out.arquivo, SHEET);
  assert.equal(fs.existsSync(sheetOf(video)), true);
});

test('the sheet file carries every title, the whole description, the thumbnails and the AI use reminder', () => {
  const { dir, video } = videoParaEmbalar();
  const { out } = folha(dir);
  const text = fs.readFileSync(sheetOf(video), 'utf8').replace(/\r\n/g, '\n');

  for (const title of REQUEST.titulos) assert.ok(text.includes(title), title);
  assert.ok(text.includes(out.descricao));
  for (const thumbnail of MINIATURAS) assert.ok(text.includes(thumbnail), thumbnail);
  assert.match(text, /AI use/);
  assert.deepEqual(out.usoDeIa, { cenas: 1 });
  assert.match(text, /1 cena com imagem gerada por IA/);
});

test('each Dossiê source is listed once, in the order the claims first cite it', () => {
  const { dir } = videoParaEmbalar();
  const { out } = folha(dir);

  assert.equal(out.fontes, 3);
  const listed = out.descricao.split('\n').filter((line) => line.startsWith('- ') && line.includes('https://'));
  assert.deepEqual(listed, SOURCE_LINES);
});

test('a chapter starts where its beat is first spoken in the locked Narração', () => {
  const { dir } = videoParaEmbalar();
  const { out } = folha(dir);

  assert.deepEqual(out.capitulos, [
    { tempo: '0:00', titulo: 'A manhã do desastre' },
    { tempo: '0:15', titulo: 'As últimas horas' },
    { tempo: '0:40', titulo: 'O que restou' },
  ]);
  assert.deepEqual(out.avisos, []);
});

test('a beat shorter than ten seconds is merged into the chapter before it, as YouTube needs', () => {
  const beats = [
    { titulo: 'Abertura', palavras: 30 },
    { titulo: 'Um instante', palavras: 8 },
    { titulo: 'O desenrolar', palavras: 40 },
    { titulo: 'O fim', palavras: 42 },
  ];
  const { dir } = videoParaEmbalar({ beats });
  const { out } = folha(dir);

  assert.deepEqual(out.capitulos.map(({ tempo, titulo }) => `${tempo} ${titulo}`), ['0:00 Abertura', '0:19 O desenrolar', '0:39 O fim']);
  assert.equal(out.avisos.length, 0);
});

test('a script with fewer than three usable beats gets a description with no chapters and says why', () => {
  const { dir } = videoParaEmbalar({ beats: [{ titulo: 'Tudo de uma vez', palavras: 120 }] });
  const { out } = folha(dir);

  assert.equal(out.generated, true);
  assert.deepEqual(out.capitulos, []);
  assert.equal(out.descricao.includes('Capítulos'), false);
  assert.match(out.avisos[0], /^chapters: /);
});

test('a script whose first line has no heading gets no chapters, because the first one must start at 0:00', () => {
  const { dir, video } = videoParaEmbalar();
  fs.writeFileSync(path.join(video, 'roteiro.md'), `palavra0 palavra1.\n\n${roteiroDe(BEATS).replace('palavra0 ', '')}`);
  const { out } = folha(dir);

  assert.deepEqual(out.capitulos, []);
  assert.match(out.avisos[0], /first chapter/);
});

test('a claim with no source stops the sheet, naming the claim, and writes nothing', () => {
  const { dir, video } = videoParaEmbalar({ claims: [...CLAIMS, { id: 'A4', frase: 'palavra100 palavra101', fontes: [] }] });
  const out = folha(dir).out;

  assert.equal(out.generated, false);
  assert.equal(out.reason, 'missing-source');
  assert.deepEqual(out.afirmacoes, ['A4']);
  assert.equal(fs.existsSync(sheetOf(video)), false);
});

test('a source without its publisher counts as missing', () => {
  const { editora, ...withoutPublisher } = FIRST_SECONDARY;
  const { dir } = videoParaEmbalar({ claims: [{ id: 'A1', frase: 'palavra0', fontes: [withoutPublisher] }] });
  const out = folha(dir).out;

  assert.equal(out.reason, 'missing-source');
  assert.deepEqual(out.afirmacoes, ['A1']);
});

test('a Dossiê with no claim, or no Dossiê, leaves the description with no sources and is refused', () => {
  const { dir, video } = videoParaEmbalar({ claims: [] });
  assert.equal(reasonOf(dir), 'no-sources');
  fs.rmSync(path.join(video, 'dossie.json'));
  assert.equal(reasonOf(dir), 'no-dossie');
});

test('an archive shot with no entry in the Registro de licenças has no credit, and the sheet is refused', () => {
  const { dir, video } = videoParaEmbalar({ recorded: false });
  const out = folha(dir).out;

  assert.equal(out.generated, false);
  assert.equal(out.reason, 'missing-credit');
  assert.deepEqual(out.ativos, [{ cena: 1, ativo: 'ativos/vesuvio.png' }]);
  assert.equal(fs.existsSync(sheetOf(video)), false);
});

test('a recorded asset whose file changed after it was recorded has no valid credit either', () => {
  const { dir, video } = videoParaEmbalar();
  fs.writeFileSync(path.join(video, 'ativos', 'vesuvio.png'), 'outra imagem');
  const out = folha(dir).out;

  assert.equal(out.reason, 'missing-credit');
  assert.deepEqual(out.ativos, [{ cena: 1, ativo: 'ativos/vesuvio.png' }]);
});

test('a registry entry placed in the Vídeo with a blank credit line is refused, naming the entry', () => {
  const { dir } = videoParaEmbalar();
  const registro = path.join(dir, 'projetos', PROJETO, 'licencas.json');
  const document = JSON.parse(fs.readFileSync(registro, 'utf8'));
  document.entradas[0].credito = '  ';
  fs.writeFileSync(registro, JSON.stringify(document));
  const out = folha(dir).out;

  assert.equal(out.reason, 'missing-credit');
  assert.deepEqual(out.entradas, ['L001']);
});

test('a Vídeo with no third-party asset has no credits block in its description', () => {
  const { dir, video } = videoParaEmbalar({ recorded: false });
  const plano = JSON.parse(fs.readFileSync(path.join(video, 'plano.json'), 'utf8'));
  plano.cenas = plano.cenas.filter((cena) => cena.tipo !== 'arquivo');
  fs.writeFileSync(path.join(video, 'plano.json'), JSON.stringify(plano));
  const { out } = folha(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.equal(out.descricao.includes('Créditos'), false);
  assert.equal(out.creditos, 0);
});

test('three thumbnails must be in the Entrega: the missing ones are named', () => {
  const { dir } = videoParaEmbalar({ thumbnails: [MINIATURAS[0], MINIATURAS[2]] });
  const out = folha(dir).out;

  assert.equal(out.reason, 'thumbnails-missing');
  assert.deepEqual(out.faltam, [2]);
});

test('a thumbnail above the 2 MB YouTube accepts is refused, naming the file and its size', () => {
  const { dir, video } = videoParaEmbalar();
  writeFile(video, MINIATURAS[1], Buffer.alloc(2 * 1024 * 1024 + 1));
  const out = folha(dir).out;

  assert.equal(out.reason, 'thumbnail-too-large');
  assert.deepEqual(out.miniaturas, [{ arquivo: MINIATURAS[1], bytes: 2 * 1024 * 1024 + 1 }]);
});

for (const [name, request] of [
  ['two titles', { ...REQUEST, titulos: REQUEST.titulos.slice(0, 2) }],
  ['a repeated title', { ...REQUEST, titulos: [REQUEST.titulos[0], REQUEST.titulos[0], REQUEST.titulos[2]] }],
  ['a title of 101 characters', { ...REQUEST, titulos: [REQUEST.titulos[0], REQUEST.titulos[1], 'x'.repeat(101)] }],
  ['a blank title', { ...REQUEST, titulos: [REQUEST.titulos[0], REQUEST.titulos[1], ' '] }],
  ['no summary', { titulos: REQUEST.titulos }],
  ['a field the sheet does not take', { ...REQUEST, tags: ['a'] }],
]) {
  test(`the request is refused as invalid-input with ${name}`, () => {
    const { dir, video } = videoParaEmbalar();
    assert.equal(reasonOf(dir, request), 'invalid-input');
    assert.equal(fs.existsSync(sheetOf(video)), false);
  });
}

test('an angle bracket in a title or in the description is refused, since YouTube does not accept it', () => {
  const { dir } = videoParaEmbalar();
  assert.equal(reasonOf(dir, { ...REQUEST, titulos: [REQUEST.titulos[0], REQUEST.titulos[1], 'O fim <de Pompeia>'] }), 'invalid-text');
  assert.equal(reasonOf(dir, { ...REQUEST, resumo: 'Plínio escreveu <tudo>.' }), 'invalid-text');
});

test('a description longer than the 5000 characters YouTube accepts is refused', () => {
  const { dir } = videoParaEmbalar();
  const out = folha(dir, { ...REQUEST, resumo: 'a'.repeat(5000) }).out;

  assert.equal(out.reason, 'description-too-long');
  assert.equal(out.limite, 5000);
  assert.ok(out.caracteres > 5000);
});

test('the sheet is refused for a Narração not locked, a Gravado Vídeo and an unknown Vídeo', () => {
  const { dir, video } = videoParaEmbalar();
  assert.equal(reasonOf(dir), undefined);
  fs.rmSync(path.join(video, 'narracao', 'narracao.json'));
  assert.equal(reasonOf(dir), 'narracao-not-locked');

  gravadoAprovado(dir, 'Minha Empresa');
  const gravacao = path.join(path.dirname(dir), 'gravação.mp4');
  fs.writeFileSync(gravacao, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, 'Minha Empresa', 'Dica', gravacao).out.created, true);
  assert.equal(run('folha-de-publicacao', dir, 'Minha Empresa', 'Dica', JSON.stringify(REQUEST)).out.reason, 'not-narrado');
  assert.equal(run('folha-de-publicacao', dir, PROJETO, 'Atlantida', JSON.stringify(REQUEST)).out.reason, 'unknown-video');
});

test('a Short has no sheet: its words are the Texto do post', () => {
  const { dir, video } = videoParaEmbalar();
  const record = path.join(video, 'video.md');
  fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/\r?\nstatus:/, `\nvideoLongo: Outro\nstatus:`));

  assert.equal(reasonOf(dir), 'not-long-video');
});

test('running the sheet again after the credits changed writes the new credits', () => {
  const { dir, video } = videoParaEmbalar();
  const first = folha(dir).out;
  writeDossie(video, [{ id: 'A1', frase: 'palavra0', fontes: [PRIMARY_SOURCE] }]);
  const second = folha(dir).out;

  assert.equal(first.fontes, 3);
  assert.equal(second.fontes, 1);
  assert.equal(fs.readFileSync(sheetOf(video), 'utf8').includes('Universidade de Nápoles'), false);
});

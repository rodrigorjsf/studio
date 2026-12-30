import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { planoNarrado, writePlano } from './support/construcao.mjs';
import { cleanup, gravadoAprovado, run } from './support/narrado.mjs';
import { CREDITS_IN_COMMENT } from '../plugin/estudio/scripts/lib/folha-de-publicacao.mjs';
import {
  BEATS, CLAIMS, FIRST_SECONDARY, MINIATURAS, PRIMARY_SOURCE, PROJETO, REQUEST,
  cenasDoVideo, claimsOf, folha, lineOf, manySources, roteiroDe, videoParaEmbalar, writeDossie, writeFile,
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

test('a realistic 3D shot counts in the AI use beside the generated images, and a maquette does not', () => {
  const { dir, video, duracao, palavras } = videoParaEmbalar();
  const facts = { modelo: 'vesuvio', entende: 'a nuvem subiu antes de descer', medidas: ['33 km de altura (Plínio)'], ativo: 'animacoes/01_vesuvio.mp4' };
  const cenas = cenasDoVideo(duracao).map((cena) => (cena.tipo === 'arquivo' ? { ...cena, tipo: 'animacao', nivel: 'realista', ...facts } : cena));
  writeFile(video, facts.ativo, 'clipe');
  const sheetWith = (list) => {
    writePlano(video, planoNarrado({ duracao, palavras, cenas: list }));
    const { out } = folha(dir);
    assert.equal(out.generated, true, JSON.stringify(out));
    return { out, text: fs.readFileSync(sheetOf(video), 'utf8') };
  };

  const realistic = sheetWith(cenas);
  assert.deepEqual(realistic.out.usoDeIa, { cenas: 1, animacoesRealistas: cenas.filter(({ nivel }) => nivel).length });
  assert.match(realistic.text, /de animação 3D realista/);
  const plain = sheetWith(cenas.map((cena) => (cena.nivel ? { ...cena, nivel: 'explicativa' } : cena)));
  assert.deepEqual(plain.out.usoDeIa, { cenas: 1 });
  assert.doesNotMatch(plain.text, /animação 3D/);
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
  assert.match(out.message, /summary has to be shorter/);
});

const MUSIC_CREDIT = 'Trilha: Alone in the Space for Eternity (Biblioteca de Áudio do YouTube)';

function lengthenCredit(dir, credito, { music = false } = {}) {
  const file = path.join(dir, 'projetos', PROJETO, 'licencas.json');
  const registro = JSON.parse(fs.readFileSync(file, 'utf8'));
  registro.entradas = registro.entradas.map((entry) => ({ ...entry, credito }));
  if (music) {
    const [first] = registro.entradas;
    registro.entradas.push({
      ...first, id: 'musica-1', arquivo: 'musica/trilha.mp3', tipo: 'musica', credito: MUSIC_CREDIT, urlDaLicenca: null, modificado: false, humores: ['tenso'],
    });
  }
  fs.writeFileSync(file, `${JSON.stringify(registro, null, 2)}\n`);
}

test('the credits of pictures that would take the description past 5000 characters move whole to a pinned comment, and the description keeps the music credit and points to it', () => {
  const { dir, video } = videoParaEmbalar();
  const credito = `Imagem 1, ${'Autor Muito Longo '.repeat(300).trim()}, CC BY-SA 4.0`;
  lengthenCredit(dir, credito, { music: true });
  const { out } = folha(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.ok(out.descricao.includes(['Créditos', `- ${MUSIC_CREDIT}`, CREDITS_IN_COMMENT].join('\n')), out.descricao.slice(-600));
  assert.equal(out.comentarioFixado.includes(MUSIC_CREDIT), false);
  assert.ok([...out.descricao].length <= 5000, `${[...out.descricao].length} characters`);
  assert.equal(out.descricao.includes(credito), false);
  assert.equal(out.descricao.includes(CREDITS_IN_COMMENT), true);
  assert.ok(out.descricao.includes('Capítulos'), 'the chapters left the description');
  assert.equal(out.comentarioFixado, ['Créditos', `- ${credito}`].join('\n'));
  const sheet = fs.readFileSync(sheetOf(video), 'utf8');
  assert.ok(sheet.includes('## Comentário fixado'), 'the sheet has no pinned comment block');
  assert.ok(sheet.includes(`- ${credito}`), 'the sheet lost the credits');
});

test('credits that fit leave no pinned comment, and credits too long for one comment are refused', () => {
  const { dir } = videoParaEmbalar();
  assert.equal(folha(dir).out.comentarioFixado, null);
  lengthenCredit(dir, `Imagem 1, ${'x'.repeat(10000)}`);
  const out = folha(dir).out;
  assert.equal(out.reason, 'credits-too-long');
  assert.equal(out.limite, 10000);
});

test('when the sources do not fit the description, the ones that back most of the script keep their address, the others are named by publisher, and the sheet lists them', () => {
  const sources = manySources(41);
  const { dir, video } = videoParaEmbalar({ claims: claimsOf(sources) });
  const credito = `Imagem 1, ${'Autor Longo '.repeat(20).trim()}, CC BY-SA 4.0`;
  lengthenCredit(dir, credito, { music: true });
  const { out } = folha(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  const length = [...out.descricao].length;
  assert.ok(length <= 5000, `${length} characters`);
  assert.equal(out.fontes, 41);
  const listed = out.descricao.split('\n').filter((line) => line.startsWith('- Documento'));
  assert.equal(listed.length + out.fontesSemEndereco.length, 41);
  const nextLine = [...lineOf(out.fontesSemEndereco[0])].length + 1;
  assert.ok(length + nextLine > 5000 - ' (2)'.length, `${length} characters: one more source had room`);
  assert.deepEqual(listed, sources.map(lineOf).filter((line) => listed.includes(line)), 'in the order the script cites them');
  assert.ok(listed.includes(lineOf(sources[39])), 'the source behind three claims lost its address');
  assert.ok(listed.includes(lineOf(sources[40])), 'the primary source lost its address');

  const named = out.descricao.split('\n').find((line) => line.startsWith('Também consultadas: '));
  for (const { editora } of out.fontesSemEndereco) assert.ok(named.includes(editora), editora);
  const counted = named.replace('Também consultadas: ', '').split('; ').map((name) => Number(/\((\d+)\)$/.exec(name)?.[1] ?? 1));
  assert.equal(counted.reduce((sum, count) => sum + count, 0), out.fontesSemEndereco.length);

  const sheet = fs.readFileSync(sheetOf(video), 'utf8');
  const section = sheet.slice(sheet.indexOf('## Fontes sem endereço na descrição'), sheet.indexOf('## Tags'));
  for (const source of out.fontesSemEndereco) assert.ok(section.includes(lineOf(source)), source.titulo);
  assert.ok(section.includes(`${listed.length} estão nela com o endereço, e estas ${out.fontesSemEndereco.length}`), section);
});

test('publishers too many for one line end in how many are left, and never take the room of the addresses', () => {
  const sources = manySources(100).map((source, index) => ({ ...source, editora: `Tribunal de Contas do Estado, Coordenadoria de Fiscalização número ${index}` }));
  const { dir } = videoParaEmbalar({ claims: claimsOf(sources) });
  const { out } = folha(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  const lines = out.descricao.split('\n');
  const named = lines.find((line) => line.startsWith('Também consultadas: '));
  assert.ok([...named].length <= 1000, `${[...named].length} characters`);
  const [, left] = /; e mais (\d+) fontes$/.exec(named);
  assert.equal(named.split('; ').length - 1 + Number(left), out.fontesSemEndereco.length);
  assert.ok(lines.filter((line) => line.startsWith('- Documento')).length >= 10);
  assert.equal(out.fontesSemEndereco.length + lines.filter((line) => line.startsWith('- Documento')).length, 100);
});

test('no credit gives way to the sources: the music stays in the description and every picture in the pinned comment', () => {
  const { dir } = videoParaEmbalar({ claims: claimsOf(manySources(41)) });
  const credito = 'Imagem 1, Autora da Foto, CC BY-SA 4.0, https://commons.wikimedia.org/wiki/File:Teste.png';
  lengthenCredit(dir, credito, { music: true });
  const { out } = folha(dir);

  assert.ok(out.fontesSemEndereco.length > 0);
  assert.ok(out.descricao.includes(['Créditos', `- ${MUSIC_CREDIT}`, CREDITS_IN_COMMENT].join('\n')));
  assert.equal(out.comentarioFixado, ['Créditos', `- ${credito}`].join('\n'));
  assert.ok(out.descricao.includes('Capítulos'), 'the chapters left the description');
});

test('sources that fit once the credits are out keep all their addresses, and the sheet says nothing of them', () => {
  const { dir, video } = videoParaEmbalar({ claims: claimsOf(manySources(15)) });
  lengthenCredit(dir, `Imagem 1, ${'Autor Muito Longo '.repeat(100).trim()}, CC BY-SA 4.0`);
  const { out } = folha(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.ok(out.comentarioFixado);
  assert.equal(out.fontesSemEndereco, undefined);
  assert.equal(out.descricao.split('\n').filter((line) => line.startsWith('- Documento')).length, 15);
  assert.doesNotMatch(fs.readFileSync(sheetOf(video), 'utf8'), /Fontes sem endereço|Também consultadas/);
});

test('the sheet carries the tags in one line to paste and the YouTube category', () => {
  const { dir, video } = videoParaEmbalar();
  const { out } = folha(dir);
  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.tags, REQUEST.tags);
  assert.equal(out.categoria, 'Educação');
  const sheet = fs.readFileSync(sheetOf(video), 'utf8');
  assert.ok(sheet.includes(`## Tags\n\n\`\`\`text\n${REQUEST.tags.join(', ')}\n\`\`\``), sheet);
  assert.ok(sheet.includes('## Categoria\n\nEducação\n'), sheet);
});

test('tags past the 500 characters YouTube counts, too few, repeated or with a comma, and an unknown category are refused', () => {
  const { dir } = videoParaEmbalar();
  const message = (request) => folha(dir, { ...REQUEST, ...request }).out.message;
  assert.match(message({ tags: Array.from({ length: 30 }, (_, index) => `tag numero ${index} bem longa`) }), /YouTube accepts 500/);
  assert.match(message({ tags: ['um', 'dois'] }), /at least 5 tags/);
  assert.match(message({ tags: ['Pompeia', 'pompeia', 'a', 'b', 'c'] }), /must not repeat/);
  assert.match(message({ tags: ['a, b', 'c', 'd', 'e', 'f'] }), /comma/);
  assert.match(message({ categoria: 'Documentários' }), /categoria must be one of/);
  assert.match(folha(dir, { titulos: REQUEST.titulos, resumo: REQUEST.resumo }).out.message, /tags is missing/);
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

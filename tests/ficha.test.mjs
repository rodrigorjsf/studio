import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, projetoDir, run } from './support/narrado.mjs';
import {
  BICHO, HEROINA, OUTRA_SERIE, PROJETO, SERIE, elencoPronto, ficcaoAprovada, fichaCriada, ok, personagemDir, readFicha, serieCriada,
} from './support/ficcao.mjs';

after(cleanup);

const edit = (dir, nome, campos) => run('editar-ficha', dir, PROJETO, nome, JSON.stringify(campos)).out;
const sheetOf = (dir, nome) => run('elenco', dir, PROJETO).out.personagens.find((entry) => entry.nome === nome);
const addImage = (dir, nome, file, bytes = 'png') => fs.writeFileSync(path.join(personagemDir(dir, nome), 'imagens', file), bytes);

test('a Projeto holds several series, each with its own rules and styles', () => {
  const dir = elencoPronto();
  ok(run('editar-serie', dir, PROJETO, SERIE, '{"regras":{"nunca":["mostrar o fundo do mar"]}}'), 'edited');
  const { series } = run('elenco', dir, PROJETO).out;
  assert.deepEqual(series.map(({ nome }) => nome).sort(), [OUTRA_SERIE, SERIE].sort());
  const file = (serie) => JSON.parse(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'series', serie, 'serie.json'), 'utf8'));
  assert.deepEqual(file(SERIE).regras, { sempre: [], nunca: ['mostrar o fundo do mar'] });
  assert.deepEqual(file(OUTRA_SERIE).regras.nunca, []);
  assert.equal(run('nova-serie', dir, PROJETO, SERIE.toUpperCase()).out.reason, 'already-exists');
  assert.equal(run('nova-serie', dir, PROJETO, 'a/b').out.reason, 'invalid-name');
});

test('a series with a repeated style or an unknown field is refused and nothing changes', () => {
  const dir = ficcaoAprovada();
  serieCriada(dir);
  const twice = run('editar-serie', dir, PROJETO, SERIE, '{"estilos":[{"nome":"dia"},{"nome":"dia"}]}').out;
  assert.deepEqual(twice.errors, ['estilos[1].nome repeats "dia"']);
  assert.equal(run('editar-serie', dir, PROJETO, SERIE, '{"fornecedor":"x"}').out.reason, 'invalid-edit');
  assert.equal(run('editar-serie', dir, PROJETO, 'Outra', '{}').out.reason, 'unknown-serie');
  assert.equal(run('elenco', dir, PROJETO).out.series[0].estilos.length, 2);
});

test('a new sheet is empty, says every field still open and cannot be approved', () => {
  const dir = ficcaoAprovada();
  const { abertos } = ok(run('nova-ficha', dir, PROJETO, 'Jurema'), 'created');
  assert.deepEqual(abertos, [
    'forma', 'papel', 'series', 'identidade.personalidade', 'visual.rosto', 'visual.corpo',
    'identidade.idade', 'identidade.origem', 'visual.cabelo', 'figurinos', 'fala.jeito', 'voz.descricao',
  ]);
  assert.deepEqual(run('aprovar-ficha', dir, PROJETO, 'Jurema').out, { approved: false, reason: 'open-fields', projeto: PROJETO, personagem: 'Jurema', abertos });
  assert.equal(run('nova-ficha', dir, PROJETO, 'JUREMA').out.reason, 'already-exists');
});

test('a suggestion waits apart and never fills the field it is about', () => {
  const dir = elencoPronto();
  edit(dir, 'Jurema', { visual: { cabelo: '' }, propostas: [{ campo: 'visual.cabelo', valor: 'trança longa', motivo: 'aparece bem no vento' }] });
  assert.deepEqual(sheetOf(dir, 'Jurema').abertos, ['visual.cabelo']);
  assert.equal(readFicha(dir, 'Jurema').visual.cabelo, '');
  assert.equal(run('aprovar-ficha', dir, PROJETO, 'Jurema').out.reason, 'open-fields');
  assert.equal(edit(dir, 'Jurema', { propostas: [{ campo: 'altura', valor: 'x' }] }).reason, 'invalid');
});

test('one character may be in several series, and an animal needs no voice or clothes', () => {
  const dir = elencoPronto();
  assert.deepEqual(sheetOf(dir, 'Garoa').series, [SERIE, OUTRA_SERIE]);
  ok(run('aprovar-ficha', dir, PROJETO, 'Garoa'), 'approved');
});

test('what does not apply is told from what is open, and never covers the face, the body or a filled field', () => {
  const dir = elencoPronto();
  assert.equal(edit(dir, 'Garoa', { naoSeAplica: ['visual.rosto'] }).reason, 'invalid');
  assert.match(edit(dir, 'Jurema', { naoSeAplica: ['voz.descricao'] }).errors[0], /voz\.descricao does not apply, but it is filled/);
});

test('an approval holds until a decided field changes, and a suggestion does not change it', () => {
  const dir = elencoPronto();
  const { aprovadaEm, imagensOficiaisFaltando } = ok(run('aprovar-ficha', dir, PROJETO, 'Jurema'), 'approved');
  assert.deepEqual(imagensOficiaisFaltando, ['rosto', 'corpo']);
  assert.equal(readFicha(dir, 'Jurema').aprovacao.em, aprovadaEm);
  assert.equal(run('aprovar-ficha', dir, PROJETO, 'Jurema').out.reason, 'already-approved');
  assert.equal(edit(dir, 'Jurema', { propostas: [{ campo: 'objetos', valor: 'lanterna' }] }).situacao, 'aprovado');
  assert.equal(edit(dir, 'Jurema', { visual: { cabelo: 'liso' } }).situacao, 'desatualizado');
  assert.deepEqual(run('estado', dir).out.projetos[0].personagens.find(({ nome }) => nome === 'Jurema'), { nome: 'Jurema', situacao: 'desatualizado', abertos: 0 });
  ok(run('aprovar-ficha', dir, PROJETO, 'Jurema'), 'approved');
});

test('the approval cannot be written by an edit', () => {
  const dir = elencoPronto();
  assert.equal(edit(dir, 'Jurema', { aprovacao: { em: '2026-01-01', impressao: 'x' } }).reason, 'invalid-edit');
});

test('a study image changes nothing she approved; an official one, or a change to its file, does', () => {
  const dir = elencoPronto();
  ok(run('aprovar-ficha', dir, PROJETO, 'Jurema'), 'approved');
  addImage(dir, 'Jurema', 'estudo.png');
  const study = { arquivo: 'imagens/estudo.png', uso: 'estudo', vista: 'rosto' };
  const withStudy = edit(dir, 'Jurema', { imagens: [study] });
  assert.equal(withStudy.situacao, 'aprovado');
  assert.deepEqual(withStudy.imagensOficiaisFaltando, ['rosto', 'corpo']);
  addImage(dir, 'Jurema', 'rosto.png');
  const withOfficial = edit(dir, 'Jurema', { imagens: [study, { arquivo: 'imagens/rosto.png', uso: 'oficial', vista: 'rosto' }] });
  assert.equal(withOfficial.situacao, 'desatualizado');
  assert.deepEqual(withOfficial.imagensOficiaisFaltando, ['corpo']);
  ok(run('aprovar-ficha', dir, PROJETO, 'Jurema'), 'approved');
  addImage(dir, 'Jurema', 'rosto.png', 'outro desenho');
  assert.equal(sheetOf(dir, 'Jurema').situacao, 'desatualizado');
});

test('an image outside the folder of the character, or a series the Projeto lacks, is refused', () => {
  const dir = elencoPronto();
  for (const arquivo of ['../rosto.png', 'imagens/../../rosto.png', 'imagens/nada.png', 'imagens/rosto.txt']) {
    assert.equal(edit(dir, 'Jurema', { imagens: [{ arquivo, uso: 'oficial', vista: 'rosto' }] }).reason, 'invalid', arquivo);
  }
  assert.match(edit(dir, 'Jurema', { series: ['Outra Coisa'] }).errors[0], /names "Outra Coisa", which this Projeto does not have/);
});

test('a sheet whose image or series is gone can still be edited back to health, and is not approved before that', () => {
  const dir = elencoPronto();
  addImage(dir, 'Jurema', 'estudo.png');
  edit(dir, 'Jurema', { imagens: [{ arquivo: 'imagens/estudo.png', uso: 'estudo', vista: 'rosto' }] });
  ok(run('aprovar-ficha', dir, PROJETO, 'Jurema'), 'approved');
  fs.rmSync(path.join(personagemDir(dir, 'Jurema'), 'imagens', 'estudo.png'));
  assert.equal(run('aprovar-ficha', dir, PROJETO, 'Jurema').out.reason, 'damaged');
  assert.equal(edit(dir, 'Jurema', { papel: 'heroína' }).reason, 'invalid');
  assert.equal(edit(dir, 'Jurema', { imagens: [] }).situacao, 'aprovado');
  fs.rmSync(path.join(projetoDir(dir, PROJETO), 'series', OUTRA_SERIE), { recursive: true });
  assert.equal(run('estado', dir).out.errors.length, 1);
  assert.equal(edit(dir, 'Garoa', { series: [SERIE] }).edited, true);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a series with a wrong field can be edited back to health', () => {
  const dir = ficcaoAprovada();
  serieCriada(dir);
  const file = path.join(projetoDir(dir, PROJETO), 'series', SERIE, 'serie.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), tom: 3 }));
  assert.equal(run('estado', dir).out.errors.length, 1);
  assert.equal(run('editar-serie', dir, PROJETO, SERIE, '{"tom":"leve"}').out.edited, true);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a damaged sheet is reported by estado and refused by the commands, never overwritten', () => {
  const dir = ficcaoAprovada();
  serieCriada(dir);
  fichaCriada(dir, 'Jurema', HEROINA);
  const file = path.join(personagemDir(dir, 'Jurema'), 'ficha.json');
  fs.writeFileSync(file, '{ quebrado');
  const { errors, projetos } = run('estado', dir).out;
  assert.equal(errors[0].file, `projetos/${PROJETO}/personagens/Jurema/ficha.json`);
  assert.deepEqual(projetos[0].personagens, [{ nome: 'Jurema', situacao: 'invalido', abertos: null }]);
  assert.equal(edit(dir, 'Jurema', BICHO).reason, 'damaged');
  assert.equal(run('aprovar-ficha', dir, PROJETO, 'Jurema').out.reason, 'damaged');
  assert.equal(fs.readFileSync(file, 'utf8'), '{ quebrado');
});

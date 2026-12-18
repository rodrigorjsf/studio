import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { addVideo, cleanup, gravadoAprovado, run } from './support/narrado.mjs';
import {
  COLLAGE_AND_TWO, PLAIN_PACKAGING, PLAIN_THUMBNAILS, PROJETO, THUMBNAILS_OF_THE_KIT_STYLE, VIDEO,
  approveCost, giveAposta, makeThumbnail, packagingRequest, readPackaging, recordFile, recordOf, register, situations, videoToPackage,
} from './support/embalagem.mjs';
import { filesUnder } from './support/files-under.mjs';
import { recordThumbnails } from './support/miniatura.mjs';
import { APOSTA } from './support/tema.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';
import { updateVideoRecord } from '../plugin/estudio/scripts/lib/video.mjs';

after(cleanup);

function assertRefused(fixture, packaging, reason) {
  const before = filesUnder(fixture.video);
  const out = register(fixture.dir, packaging);
  assert.equal(out.registered, false, JSON.stringify(out));
  assert.equal(out.reason, reason, JSON.stringify(out));
  assert.deepEqual(filesUnder(fixture.video), before);
  return out;
}

const raw = (fixture, text) => run('registrar-embalagem', fixture.dir, PROJETO, VIDEO, text).out;

test('the packaging of a long Vídeo is recorded after the cost Gate: three titles, the summary, the keywords, the category and one scene per thumbnail', () => {
  const { dir, video } = videoToPackage();
  const out = register(dir, PLAIN_PACKAGING);

  assert.equal(out.registered, true, JSON.stringify(out));
  assert.deepEqual([out.projeto, out.video, out.arquivo], [PROJETO, VIDEO, 'embalagem.json']);
  assert.deepEqual(situations(out), [[1, 'a-fazer'], [2, 'a-fazer'], [3, 'a-fazer']]);
  assert.deepEqual(out.miniaturas.map(({ cena }) => cena), PLAIN_THUMBNAILS.map(({ cena }) => cena));
  const saved = recordOf(video);
  assert.deepEqual([saved.titulos, saved.resumo, saved.tags, saved.categoria], [PLAIN_PACKAGING.titulos, PLAIN_PACKAGING.resumo, PLAIN_PACKAGING.tags, PLAIN_PACKAGING.categoria]);
  assert.deepEqual(saved.miniaturas, PLAIN_THUMBNAILS);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('reading the packaging answers what was recorded and what each thumbnail still needs, and a Vídeo with none says so', () => {
  const fixture = videoToPackage();
  assert.deepEqual(readPackaging(fixture.dir), {
    found: false, reason: 'no-embalagem', projeto: PROJETO, video: VIDEO,
  });
  register(fixture.dir, PLAIN_PACKAGING);
  const out = readPackaging(fixture.dir);

  assert.equal(out.found, true, JSON.stringify(out));
  assert.deepEqual(out.embalagem, {
    titulos: PLAIN_PACKAGING.titulos, resumo: PLAIN_PACKAGING.resumo, tags: PLAIN_PACKAGING.tags, categoria: PLAIN_PACKAGING.categoria,
  });
  assert.deepEqual(situations(out), [[1, 'a-fazer'], [2, 'a-fazer'], [3, 'a-fazer']]);
});

test('the packaging of a Nível 2 Vídeo is refused before the cost Gate and changes nothing, and accepted once aprovar-custo has recorded it', () => {
  const fixture = videoToPackage({ costApproved: false });
  const out = assertRefused(fixture, PLAIN_PACKAGING, 'no-cost-approval');
  assert.match(out.message, /cost Gate/);
  assert.equal(fs.existsSync(recordFile(fixture.video)), false);

  approveCost(fixture);
  assert.equal(register(fixture.dir, PLAIN_PACKAGING).registered, true);
});

test('a Nível 1 Vídeo pays no image and has no cost Gate, so its packaging starts with the build', () => {
  const { dir } = videoToPackage({ nivel: 1 });
  assert.equal(register(dir, PLAIN_PACKAGING).registered, true);
});

for (const status of ['Planejamento', 'Entregue']) {
  test(`the packaging is refused in ${status}, outside the build and its review`, () => {
    const fixture = videoToPackage({ status });
    const out = assertRefused(fixture, PLAIN_PACKAGING, 'not-building');
    assert.equal(out.status, status);
  });
}

for (const status of ['Construção', 'QC interno', 'Revisão', 'Ajustes', 'Aprovado']) {
  test(`the packaging is accepted in ${status}, while the edit is built, reviewed and approved`, () => {
    const { dir } = videoToPackage({ status });
    assert.equal(register(dir, PLAIN_PACKAGING).registered, true);
  });
}

test('a Vídeo that does not exist, a Short and a Gravado Vídeo have no packaging of their own', () => {
  const fixture = videoToPackage();
  assert.equal(run('registrar-embalagem', fixture.dir, PROJETO, 'Não existe', JSON.stringify(PLAIN_PACKAGING)).out.reason, 'unknown-video');

  updateVideoRecord(fixture.video, (current) => Object.assign(current, { videoLongo: 'Pompeia' }));
  assertRefused(fixture, PLAIN_PACKAGING, 'not-long-video');

  gravadoAprovado(fixture.dir, 'Minha Empresa');
  addVideo(fixture.dir, 'Minha Empresa', 'Dica', 'Construção');
  assert.equal(run('registrar-embalagem', fixture.dir, 'Minha Empresa', 'Dica', JSON.stringify(PLAIN_PACKAGING)).out.reason, 'not-narrado');
});

for (const [name, change, message] of [
  ['two titles', { titulos: ['Um título', 'Outro título'] }, /titulos/],
  ['a repeated title', { titulos: ['Mesmo título', 'MESMO título!', 'Outro título'] }, /differ/],
  ['a title past the limit', { titulos: ['A'.repeat(101), 'B', 'C'] }, /100 characters/],
  ['a summary with no text', { resumo: '  ' }, /resumo/],
  ['four tags', { tags: ['a', 'b', 'c', 'd'] }, /tags/],
  ['a category YouTube does not have', { categoria: 'Culinária' }, /categoria/],
]) {
  test(`${name} is refused as invalid-input with the rule`, () => {
    const out = assertRefused(videoToPackage(), { ...PLAIN_PACKAGING, ...change }, 'invalid-input');
    assert.match(out.message, message);
  });
}

for (const [name, text, message] of [
  ['text that is not JSON', 'not json', /not valid JSON/],
  ['a list', '[]', /JSON object/],
  ['a field that is not one of the packaging', JSON.stringify({ ...PLAIN_PACKAGING, nota: 'x' }), /nota is not accepted/],
  ['no thumbnails', JSON.stringify({ ...PLAIN_PACKAGING, miniaturas: undefined }), /miniaturas is missing/],
]) {
  test(`${name} is refused as invalid-input`, () => {
    const fixture = videoToPackage();
    const before = filesUnder(fixture.video);
    const out = raw(fixture, text);
    assert.equal(out.registered, false);
    assert.equal(out.reason, 'invalid-input');
    assert.match(out.message, message);
    assert.deepEqual(filesUnder(fixture.video), before);
  });
}

for (const [name, thumbnails, message] of [
  ['two thumbnails with no style in the Kit', PLAIN_THUMBNAILS.slice(0, 2), /3 thumbnails/],
  ['a thumbnail with no scene', [{ numero: 1 }, ...PLAIN_THUMBNAILS.slice(1)], /no cena/],
  ['a scene of two lines', [{ numero: 1, cena: 'uma\nduas' }, ...PLAIN_THUMBNAILS.slice(1)], /one line/],
  ['a repeated number', [PLAIN_THUMBNAILS[0], PLAIN_THUMBNAILS[0], PLAIN_THUMBNAILS[2]], /numbers 1 to 3/],
  ['a phrase when the Kit has no style', THUMBNAILS_OF_THE_KIT_STYLE, /is not a field of a thumbnail/],
]) {
  test(`${name} is refused as invalid-input`, () => {
    const out = assertRefused(videoToPackage(), packagingRequest(thumbnails), 'invalid-input');
    assert.match(out.message, message);
  });
}

const styled = (extra = {}) => videoToPackage({ layouts: COLLAGE_AND_TWO, ...extra });
const withPhrase = (frase, at = 0) => THUMBNAILS_OF_THE_KIT_STYLE.map((entry, index) => (index === at ? { ...entry, frase } : entry));
const withLayouts = (layouts) => THUMBNAILS_OF_THE_KIT_STYLE.map((entry, index) => ({ ...entry, layout: layouts[index] }));

test('with a thumbnail style in the Kit the packaging holds a layout, a phrase and a scene for each of the three thumbnails', () => {
  const fixture = styled();
  const out = register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE));

  assert.equal(out.registered, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas.map(({ numero, layout, frase }) => [numero, layout, frase]), THUMBNAILS_OF_THE_KIT_STYLE.map(({ numero, layout, frase }) => [numero, layout, frase]));
  assert.deepEqual(recordOf(fixture.video).miniaturas, THUMBNAILS_OF_THE_KIT_STYLE);
});

for (const [name, thumbnails, reason] of [
  ['a layout the Kit does not list', withLayouts(['colagem', 'documento', 'mapa']), 'unknown-layout'],
  ['a phrase of one word', withPhrase('Pompeia'), 'invalid-phrase'],
  ['a phrase of five words', withPhrase('Pompeia caiu em um dia'), 'invalid-phrase'],
  ['a layout used by two thumbnails', withLayouts(['colagem', 'colagem', 'mapa']), 'layout-already-used'],
]) {
  test(`${name} is refused as ${reason}`, () => {
    const fixture = styled();
    assertRefused(fixture, packagingRequest(thumbnails), reason);
  });
}

test('a phrase equal to a title of the packaging is refused as phrase-equals-title, whatever its case, accents and punctuation', () => {
  const fixture = styled();
  const titulos = ['Pompeia sem aviso', ...PLAIN_PACKAGING.titulos.slice(1)];
  const out = assertRefused(fixture, { ...packagingRequest(withPhrase('POMPEIA, sem aviso!', 1)), titulos }, 'phrase-equals-title');
  assert.equal(out.numero, 2);
  assert.equal(out.titulo, 'Pompeia sem aviso');
});

test('a phrase equal to a title of the Aposta she chose is refused as phrase-equals-title, naming the title', () => {
  const fixture = styled();
  giveAposta(fixture, { ...APOSTA, titulos: ['Eles sabiam de tudo', 'Pompeia e o aviso'] });
  const out = assertRefused(fixture, packagingRequest(withPhrase('Eles sabiam de tudo', 2)), 'phrase-equals-title');
  assert.equal(out.numero, 3);
  assert.equal(out.titulo, 'Eles sabiam de tudo');
});

test('a Kit with the collage and a thumbnail set without it is refused as collage-missing, naming the layouts', () => {
  const fixture = videoToPackage({ layouts: ['colagem', 'objeto-gigante', 'antes-e-depois', 'mapa'] });
  const out = assertRefused(fixture, packagingRequest(withLayouts(['objeto-gigante', 'antes-e-depois', 'mapa'])), 'collage-missing');
  assert.deepEqual(out.layouts, ['objeto-gigante', 'antes-e-depois', 'mapa']);
});

test('a Kit with one layout holds one thumbnail, and two thumbnails for it are refused', () => {
  const fixture = videoToPackage({ layouts: ['colagem'] });
  assert.equal(register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE.slice(0, 1))).registered, true);
  const out = register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE.slice(0, 2)));
  assert.equal(out.reason, 'invalid-input');
  assert.match(out.message, /1 thumbnail/);
});

const phrasesOf = Object.fromEntries(THUMBNAILS_OF_THE_KIT_STYLE.map(({ numero, frase }) => [numero, frase]));
const layoutsOf = { 1: 'colagem', 2: 'objeto-gigante', 3: 'mapa' };

function styledWithThumbnails() {
  const fixture = styled();
  THUMBNAILS_OF_THE_KIT_STYLE.forEach(({ numero }) => makeThumbnail(fixture.video, numero));
  recordThumbnails(fixture.video, layoutsOf, phrasesOf);
  return fixture;
}

test('a thumbnail already made with the layout and the phrase of its entry is kept, however many times the same packaging is recorded', () => {
  const fixture = styledWithThumbnails();
  const packaging = packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE);

  assert.deepEqual(situations(register(fixture.dir, packaging)), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
  assert.deepEqual(situations(register(fixture.dir, packaging)), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
  assert.deepEqual(situations(readPackaging(fixture.dir)), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
});

test('a thumbnail whose phrase or layout changed in the packaging is to be made again, and the others stay', () => {
  const fixture = styledWithThumbnails();
  register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE));
  const changed = THUMBNAILS_OF_THE_KIT_STYLE.map((entry) => (entry.numero === 2 ? { ...entry, frase: 'Plínio escreveu tudo' } : entry));

  assert.deepEqual(situations(register(fixture.dir, packagingRequest(changed))), [[1, 'feita'], [2, 'refazer'], [3, 'feita']]);
  const relaid = THUMBNAILS_OF_THE_KIT_STYLE.map((entry) => (entry.numero === 3 ? { ...entry, layout: 'objeto-gigante' } : entry.numero === 2 ? { ...entry, layout: 'mapa' } : entry));
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(relaid))), [[1, 'feita'], [2, 'refazer'], [3, 'refazer']]);
});

test('a thumbnail made by hand, with no record of its layout, is to be made again while the Kit has a style', () => {
  const fixture = styled();
  makeThumbnail(fixture.video, 1);
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE))), [[1, 'refazer'], [2, 'a-fazer'], [3, 'a-fazer']]);
});

const changeScene = (thumbnails, numero, cena) => thumbnails.map((entry) => (entry.numero === numero ? { ...entry, cena } : entry));

test('a thumbnail whose scene changed is to be made again until its file is replaced, and the other thumbnails stay', () => {
  const fixture = styledWithThumbnails();
  register(fixture.dir, packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE));
  const changed = changeScene(THUMBNAILS_OF_THE_KIT_STYLE, 2, 'Plínio escrevendo a carta à luz de uma lamparina.');

  assert.deepEqual(situations(register(fixture.dir, packagingRequest(changed))), [[1, 'feita'], [2, 'refazer'], [3, 'feita']]);
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(changed))), [[1, 'feita'], [2, 'refazer'], [3, 'feita']]);
  assert.deepEqual(situations(readPackaging(fixture.dir)), [[1, 'feita'], [2, 'refazer'], [3, 'feita']]);

  makeThumbnail(fixture.video, 2, 'a thumbnail drawn from the new scene');
  recordThumbnails(fixture.video, layoutsOf, phrasesOf);
  assert.deepEqual(situations(readPackaging(fixture.dir)), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(changed))), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
});

test('with no style in the Kit a thumbnail is kept while its scene stands, and made again when the scene changes', () => {
  const fixture = videoToPackage();
  PLAIN_THUMBNAILS.forEach(({ numero }) => makeThumbnail(fixture.video, numero));

  assert.deepEqual(situations(register(fixture.dir, packagingRequest(PLAIN_THUMBNAILS))), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
  const changed = changeScene(PLAIN_THUMBNAILS, 3, 'A baía de Nápoles ao entardecer, vazia.');
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(changed))), [[1, 'feita'], [2, 'feita'], [3, 'refazer']]);

  makeThumbnail(fixture.video, 3, 'drawn from the new scene');
  assert.deepEqual(situations(readPackaging(fixture.dir)), [[1, 'feita'], [2, 'feita'], [3, 'feita']]);
});

test('a thumbnail that does not exist yet is to be made, and one that is deleted after being made is to be made again', () => {
  const fixture = videoToPackage();
  makeThumbnail(fixture.video, 1);
  assert.deepEqual(situations(register(fixture.dir, packagingRequest(PLAIN_THUMBNAILS))), [[1, 'feita'], [2, 'a-fazer'], [3, 'a-fazer']]);
  fs.rmSync(`${fixture.video}/entrega/miniatura-1.jpg`);
  assert.deepEqual(situations(readPackaging(fixture.dir)), [[1, 'a-fazer'], [2, 'a-fazer'], [3, 'a-fazer']]);
});

test('the thumbnail command refuses a phrase equal to a title of the packaging, though the sheet that holds the titles is made only after the build', needsFfmpeg, () => {
  const fixture = styled();
  assert.equal(register(fixture.dir, { ...packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE), titulos: ['Pompeia sem aviso', ...PLAIN_PACKAGING.titulos.slice(1)] }).registered, true);
  const request = {
    numero: 1, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg', layout: 'colagem', frase: 'POMPEIA sem aviso!',
  };
  const out = run('miniatura', fixture.dir, PROJETO, VIDEO, JSON.stringify(request), tools.ffmpeg, tools.ffprobe).out;

  assert.equal(out.made, false, JSON.stringify(out));
  assert.equal(out.reason, 'phrase-equals-title');
  assert.equal(out.titulo, 'Pompeia sem aviso');
});
